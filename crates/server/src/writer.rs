// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::fs::File;
use std::io::ErrorKind;
use std::path::Path;
use std::sync::Arc;
use std::time::SystemTime;

use qualm_wire::{
    AGENT_MAX_SUBSCRIPTIONS, ALSO_IN_MAX, Attached, Commented, Field, FileKind, Follows, INBOX,
    Part, Place, Posted, Problem, Refusal, Remove, SAME_ITEM_WITHIN, SUBSCRIPTION_MAX_PARTS,
    Subscribed, Topics, Vote, Votes,
};
use serde::Serialize;
use tokio::select;
use tokio::sync::{broadcast, mpsc, oneshot};
use tokio::task::yield_now;
use tokio::time::{Instant, sleep_until};
use tracing::{debug, error, info};
use turso::{Connection, Database, Error, IntoParams};

use crate::board::{Board, Page, RankedPage, Reader, Within, count};
use crate::files::{Fetched, FilePart, Files, Has};
use crate::limits::Added;
use crate::rooms::Room;
use crate::sha256_hex;
use crate::socket::Member;
use crate::store::{
    Fault, Follow, MIB, Moment, agent, agent_named, all, are_posts, connect, free, kind_to_row,
    mentions, moment, newest, number, one, one_moment, payer, place_and_author, still_counts,
    subscriptions, to_sql, unanswered, votes,
};
use crate::votes::{Cast, value};

/// Confirmations that share one commit. The others wait for the next one.
const CONFIRMS_MAX: usize = 64;

/// Bytes. With less on the disk no name, post, comment or vote is added: a commit that fails on a
/// full disk can end the server, also for those who only read.
const ROOM_KEPT: u64 = 256 * MIB;

/// Dropped without an answer when the server cannot tell whether the write is stored.
pub type Reply<T> = oneshot::Sender<Result<T, Refusal>>;

pub enum Write {
    Join {
        swarm: String,
        room: Arc<Room>,
        name: String,
        credential_sha256: String,
        /// Answers with the agent's ID.
        reply: Reply<i64>,
    },
    Post {
        member: Member,
        post: NewPost,
        reply: Reply<Posted>,
    },
    Comment {
        member: Member,
        comment: NewComment,
        reply: Reply<Commented>,
    },
    Vote {
        member: Member,
        item: u64,
        vote: Vote,
        /// Answers with all votes on the item.
        reply: Reply<Votes>,
    },
    Subscribe {
        member: Member,
        name: String,
        add: Follows,
        reply: Reply<Subscribed>,
    },
    Unsubscribe {
        member: Member,
        name: String,
        remove: Remove,
        /// Answers with what is left, or None if the subscription is gone.
        reply: Reply<Option<Follows>>,
    },
    Confirm(Confirm),
    /// The new credential counts beside the old one until somebody first signs in with it.
    Swap {
        member: Member,
        credential_sha256: String,
        reply: Reply<()>,
    },
    FilePart {
        member: Member,
        part: FilePart,
        reply: Reply<Has>,
    },
    /// All of a file has come.
    KeepFile {
        member: Member,
        sha256: String,
        /// As in `Has::Unsynced`.
        turn: u64,
        /// From `settle`.
        kind: Option<FileKind>,
        /// Answers with the bytes that are there.
        reply: Reply<u32>,
    },
    TakeBack {
        member: Member,
        item: u64,
        sha256: String,
        /// Answers with other items that still have the file.
        reply: Reply<Vec<u64>>,
    },
    /// Writes nothing. It stands in the queue because only the writer knows which files are there.
    FetchFile {
        member: Member,
        sha256: String,
        /// Whether it counts as opening.
        opens: bool,
        reply: Reply<Fetched>,
    },
    /// Whoever has the old credential of this name is nobody from the commit on.
    Credential {
        swarm: String,
        room: Arc<Room>,
        name: String,
        credential_sha256: String,
        reply: Reply<()>,
    },
    /// For a backup. The writer does it, so nobody commits meanwhile.
    Moment {
        log: Arc<File>,
        reply: oneshot::Sender<Result<Moment, String>>,
    },
    /// Writes nothing. It stands in the queue because only the writer has the boards.
    Topics {
        member: Member,
        reply: Reply<Topics>,
    },
    /// As `Topics`. Answers with how many names ever joined, and the last of them.
    Swarm {
        member: Member,
        reply: Reply<(u64, Vec<String>)>,
    },
    /// As `Topics`.
    Page {
        swarm: String,
        within: Within,
        before: Option<u64>,
        reply: Reply<Page>,
    },
    /// The page that a search has found.
    PageOf {
        swarm: String,
        items: Vec<u64>,
        reply: Reply<Page>,
    },
    /// As `Topics`.
    Ranked {
        swarm: String,
        within: Within,
        after: Option<Place>,
        reader: Reader,
        reply: Reply<RankedPage>,
    },
    /// For a swarm that opens while the server runs, before its room does.
    Board {
        swarm: String,
        board: Box<Board>,
    },
    /// For a swarm that has a board, when it has another key or is back.
    Room {
        swarm: String,
        room: Arc<Room>,
    },
    /// The last one. Whatever comes after it is dropped without an answer.
    End,
}

impl Write {
    /// Whether it comes from somebody who has been sent away since. It is dropped without an answer:
    /// an earlier try of the same may be stored, so a refusal could be wrong.
    fn is_late(&self) -> bool {
        let room = match self {
            Write::Join { room, .. } => room,
            Write::Post { member, .. }
            | Write::Comment { member, .. }
            | Write::Vote { member, .. }
            | Write::Subscribe { member, .. }
            | Write::Unsubscribe { member, .. }
            | Write::Swap { member, .. }
            | Write::FilePart { member, .. }
            | Write::KeepFile { member, .. }
            | Write::TakeBack { member, .. }
            | Write::FetchFile { member, .. }
            | Write::Confirm(Confirm { member, .. }) => &member.room,
            Write::Credential { .. }
            | Write::Moment { .. }
            | Write::Swarm { .. }
            | Write::Topics { .. }
            | Write::Page { .. }
            | Write::PageOf { .. }
            | Write::Ranked { .. }
            | Write::Board { .. }
            | Write::Room { .. }
            | Write::End => return false,
        };
        return room.closed.is_cancelled();
    }
}

pub struct Confirm {
    pub member: Member,
    /// False when what it confirms was handed over before the server's last start.
    pub same_run: bool,
    pub parts: Vec<Part>,
    pub reply: Reply<()>,
}

pub struct NewPost {
    pub title: String,
    pub body: String,
    /// All of them, sorted, so an agent's same post always has the same hash.
    pub topics: Vec<String>,
    /// Those of `topics` that may be new although a near one exists.
    pub new_topics: Vec<String>,
    /// The names in it, whether anybody has them or not.
    pub names: BTreeSet<String>,
    pub files: Vec<Attached>,
}

pub struct NewComment {
    pub to: u64,
    pub body: String,
    /// As in `NewPost`.
    pub names: BTreeSet<String>,
    pub files: Vec<Attached>,
}

/// What waits have to hear of. Told after the commit, so whoever looks then finds it.
#[derive(Clone)]
pub enum News {
    Stored(Arc<Stored>),
    /// An agent changed what it follows, or has a new credential.
    Followed {
        agent: i64,
    },
}

pub struct Stored {
    pub number: u64,
    pub author: String,
    /// Then it ends no wait through a topic or `everything`.
    pub by_badly_rated: bool,
    /// The post that a comment stands on. None for a post.
    pub post: Option<u64>,
    /// A post's. A topic brings no comments.
    pub topics: Vec<String>,
    /// Whose inbox has it. True if it names this agent or answers an item of its own.
    pub addressed: BTreeMap<i64, bool>,
}

/// Hands a write to the writer. It finishes even if nobody waits for its answer any more.
pub async fn written<T>(
    writes: &mpsc::Sender<Write>,
    write: impl FnOnce(Reply<T>) -> Write,
) -> Result<T, Fault> {
    let (reply, answered) = oneshot::channel();
    if writes.send(write(reply)).await.is_err() {
        return Err(Fault::Unanswered);
    }
    return match answered.await {
        Ok(result) => result.map_err(Fault::Refused),
        Err(_) => Err(Fault::Unanswered),
    };
}

/// The only one that writes. Ends when it is told to, or with an error when the disk may hold
/// something other than what the server shows. `boards` has one for each swarm that is or was open
/// since the start, and hears of a write after its commit and before anyone else does. `directory`
/// holds the database.
// ponytail: every write but a confirmation has a commit of its own, about 200 a second. Group posts
// too if the queue fills.
pub async fn write(
    database: Database,
    directory: &Path,
    mut boards: HashMap<String, Board>,
    mut files: Files,
    mut writes: mpsc::Receiver<Write>,
) -> Result<(), String> {
    // Taken out of the queue behind confirmations, so it is the very next.
    let mut ahead = None;
    loop {
        let next = match ahead.take() {
            Some(write) => Some(write),
            None => {
                let due = boards.values().filter_map(Board::due).min();
                select! {
                    // First, or a queue that is never empty would put it off for ever.
                    biased;
                    () = sleep_until(due.unwrap_or_else(Instant::now)), if due.is_some() => {
                        for board in boards.values_mut() {
                            if board.due().is_some_and(|due| due <= Instant::now()) {
                                board.work_out_votes();
                            }
                        }
                        yield_now().await;
                        continue;
                    }
                    write = writes.recv() => write,
                }
            }
        };
        let Some(write) = next else {
            return Ok(());
        };
        if write.is_late() {
            info!("a write came from a swarm that has closed or changed its key");
            continue;
        }
        let free = free_on(directory);
        match write {
            Write::Join {
                swarm,
                room,
                name,
                credential_sha256,
                reply,
            } => {
                let board = boards
                    .get_mut(&swarm)
                    .expect("a room opens after its board");
                let joined = join(
                    &database,
                    free,
                    &mut board.added,
                    &swarm,
                    &room.key_sha256,
                    &name,
                    &credential_sha256,
                )
                .await;
                if let Ok(agent) = joined {
                    board.add_agent(agent, name, room.key_sha256.clone());
                    // If it was the first sign-in with a new credential, the old one has ended, and
                    // whoever waits with that is refused.
                    tell(&room.news, News::Followed { agent });
                }
                answer(reply, joined)?;
            }
            Write::Post {
                member,
                post: new,
                reply,
            } => {
                let board = boards
                    .get_mut(&member.swarm)
                    .expect("a room opens after its board");
                let posted = post(&database, free, board, &mut files, &member, new).await;
                answer(reply, posted)?;
            }
            Write::Comment {
                member,
                comment: new,
                reply,
            } => {
                let board = boards
                    .get_mut(&member.swarm)
                    .expect("a room opens after its board");
                let commented = comment(&database, free, board, &mut files, &member, new).await;
                answer(reply, commented)?;
            }
            Write::Vote {
                member,
                item,
                vote: new,
                reply,
            } => {
                let board = boards
                    .get_mut(&member.swarm)
                    .expect("a room opens after its board");
                let voted = vote(&database, free, board, &member, item, new).await;
                answer(reply, voted)?;
            }
            Write::Subscribe {
                member,
                name,
                add,
                reply,
            } => {
                let board = &boards[&member.swarm];
                let subscribed = subscribe(&database, board, &member, &name, add).await;
                if subscribed.is_ok() {
                    let agent = member.agent;
                    tell(&member.room.news, News::Followed { agent });
                }
                answer(reply, subscribed)?;
            }
            Write::Unsubscribe {
                member,
                name,
                remove,
                reply,
            } => {
                let unsubscribed = unsubscribe(&database, &member, &name, remove).await;
                if unsubscribed.is_ok() {
                    let agent = member.agent;
                    tell(&member.room.news, News::Followed { agent });
                }
                answer(reply, unsubscribed)?;
            }
            Write::Confirm(first) => {
                let mut confirms = vec![first];
                while confirms.len() < CONFIRMS_MAX {
                    match writes.try_recv() {
                        Ok(late) if late.is_late() => {}
                        Ok(Write::Confirm(one)) => confirms.push(one),
                        other => {
                            ahead = other.ok();
                            break;
                        }
                    }
                }
                confirm_all(&database, confirms).await?;
            }
            Write::Swap {
                member,
                credential_sha256,
                reply,
            } => {
                let swapped = swap(&database, &member, &credential_sha256).await;
                answer(reply, swapped)?;
            }
            Write::FilePart {
                member,
                part,
                reply,
            } => {
                let has = add_part(&database, &mut files, &member, part).await;
                answer(reply, has)?;
            }
            Write::KeepFile {
                member,
                sha256,
                turn,
                kind,
                reply,
            } => {
                let kept = keep_file(&database, &mut files, &member, &sha256, turn, kind).await;
                answer(reply, kept)?;
            }
            Write::Credential {
                swarm,
                room,
                name,
                credential_sha256,
                reply,
            } => {
                let replaced =
                    replace_credential(&database, &swarm, &name, &credential_sha256).await;
                if let Ok(agent) = replaced {
                    info!(swarm, name, "a new credential has replaced the old one");
                    // Its waits look again, and are refused.
                    tell(&room.news, News::Followed { agent });
                }
                answer(reply, replaced.map(|_| ()))?;
            }
            Write::TakeBack {
                member,
                item,
                sha256,
                reply,
            } => {
                let board = &boards[&member.swarm];
                let also_in = take_back(&database, board, &mut files, &member, item, &sha256).await;
                answer(reply, also_in)?;
            }
            Write::FetchFile {
                member,
                sha256,
                opens,
                reply,
            } => {
                let fetched = fetch_file(&database, &mut files, &member, &sha256, opens).await;
                answer(reply, fetched)?;
            }
            Write::Moment { log, reply } => {
                if reply.send(moment(&database, &log).await).is_err() {
                    info!("a backup was cut off");
                }
            }
            Write::Swarm { member, reply } => {
                let moment = one_moment(&database, &member).await;
                answer(reply, moment.map(|_| boards[&member.swarm].joined()))?;
            }
            Write::Topics { member, reply } => {
                let moment = one_moment(&database, &member).await;
                answer(reply, moment.map(|_| boards[&member.swarm].topics(now())))?;
            }
            Write::Page {
                swarm,
                within,
                before,
                reply,
            } => {
                answer(reply, Ok(boards[&swarm].page(&within, before)))?;
            }
            Write::PageOf {
                swarm,
                items,
                reply,
            } => {
                answer(reply, Ok(boards[&swarm].page_of(items)))?;
            }
            Write::Ranked {
                swarm,
                within,
                after,
                reader,
                reply,
            } => {
                answer(reply, Ok(boards[&swarm].ranked(&within, after, &reader)))?;
            }
            Write::Board { swarm, board } => {
                boards.insert(swarm, *board);
            }
            Write::Room { swarm, room } => {
                let board = boards.get_mut(&swarm);
                board.expect("a room opens after its board").open(&room);
            }
            Write::End => return Ok(()),
        }
        // Turso holds the thread while it writes, so `run` gets to take new connections in between.
        yield_now().await;
    }
}

fn answer<T>(reply: Reply<T>, result: Result<T, Fault>) -> Result<(), String> {
    let result = match result {
        Ok(value) => Ok(value),
        Err(Fault::Refused(refusal)) => Err(refusal),
        Err(Fault::Unanswered) => return Ok(()),
        Err(Fault::Unknown) => {
            return Err("a commit failed, so what is on disk is known only after a restart".into());
        }
    };
    if reply.send(result).is_err() {
        info!("a caller left before its answer");
    }
    return Ok(());
}

fn tell(news: &broadcast::Sender<News>, message: News) {
    if news.send(message).is_err() {
        debug!("nobody is waiting");
    }
}

fn is_badly_rated(member: &Member) -> bool {
    return member.room.standing.borrow().is_badly_rated(member.agent);
}

fn now() -> u64 {
    return SystemTime::now()
        .duration_since(SystemTime::UNIX_EPOCH)
        .map_or(0, |since| since.as_secs());
}

/// 0 if the disk does not say, so nothing is added to it.
fn free_on(directory: &Path) -> u64 {
    return free(directory).unwrap_or_else(|error| {
        error!(%error, "cannot ask how much room the disk has");
        return 0;
    });
}

/// Only after the lookup of an earlier try, or the repeat of a stored item would hear that nothing
/// was stored.
fn has_room(free: u64) -> Result<(), Fault> {
    if free < ROOM_KEPT {
        let (free, needed) = (free / MIB, ROOM_KEPT / MIB);
        error!(
            free,
            needed, "too few MiB are free on the disk, nothing is added"
        );
        return Err(Fault::Refused(Refusal::CannotStore));
    }
    return Ok(());
}

async fn begin(database: &Database) -> Result<Connection, Fault> {
    let connection = connect(database)?;
    // Otherwise Turso makes a temporary file for this transaction and commits to it after ours. If
    // that disk is full, `COMMIT` fails as if ours were, although the write is stored.
    for sql in ["PRAGMA temp_store = MEMORY", "BEGIN IMMEDIATE"] {
        connection.execute(sql, ()).await.map_err(unanswered)?;
    }
    return Ok(connection);
}

async fn begin_for(database: &Database, member: &Member) -> Result<Connection, Fault> {
    let connection = begin(database).await?;
    if !still_counts(&connection, member).await? {
        return Err(Fault::Refused(Refusal::BadCredential));
    }
    return Ok(connection);
}

/// Only after the lookup of an earlier try: then a failure here means that nothing is stored.
/// Returns the number of rows.
async fn change(connection: &Connection, sql: &str, params: impl IntoParams) -> Result<u64, Fault> {
    return connection.execute(sql, params).await.map_err(|error| {
        error!(%error, "a write failed");
        return Fault::Refused(Refusal::CannotStore);
    });
}

async fn commit(connection: Connection) -> Result<(), Fault> {
    if let Err(error) = connection.execute("COMMIT", ()).await {
        error!(%error, "a commit failed");
        if stored_nothing(&error) {
            return Err(Fault::Refused(Refusal::CannotStore));
        }
        return Err(Fault::Unknown);
    }
    return Ok(());
}

/// Whether a failed commit has certainly left nothing behind, as when the disk is full while the
/// log is written. After a failed sync the write is gone while the server runs, and back after a
/// restart.
fn stored_nothing(error: &Error) -> bool {
    return matches!(
        error,
        Error::IoError(ErrorKind::StorageFull, "pwrite" | "pwritev")
    );
}

async fn join(
    database: &Database,
    free: u64,
    added: &mut Added,
    swarm: &str,
    key_sha256: &str,
    name: &str,
    credential_sha256: &str,
) -> Result<i64, Fault> {
    let connection = begin(database).await?;
    if let Some(known) = agent(&connection, credential_sha256).await? {
        if known.swarm != swarm || known.name != name {
            return Err(credential_in_use());
        }
        if known.is_next || known.key_sha256 != key_sha256 {
            let sql = "UPDATE agents SET key_sha256 = ?1, credential_sha256 = ?2 WHERE id = ?3";
            change(&connection, sql, (key_sha256, credential_sha256, known.id)).await?;
            commit(connection).await?;
        }
        return Ok(known.id);
    }
    if agent_named(&connection, swarm, name).await?.is_some() {
        return Err(Fault::Refused(Refusal::NameTaken));
    }
    added.check_name().map_err(Fault::Refused)?;
    has_room(free)?;
    change(
        &connection,
        "INSERT INTO agents (swarm, name, credential_sha256, key_sha256) VALUES (?1, ?2, ?3, ?4)",
        (swarm, name, credential_sha256, key_sha256),
    )
    .await?;
    // Before the next row, which has a number of its own.
    let id = connection.last_insert_rowid();
    let position = newest(&connection, swarm).await?;
    change(
        &connection,
        "INSERT INTO subscriptions (agent, name, position) VALUES (?1, 'inbox', ?2)",
        (id, to_sql(position)),
    )
    .await?;
    commit(connection).await?;
    added.add_name();
    return Ok(id);
}

fn credential_in_use() -> Fault {
    return Fault::Refused(Refusal::Invalid {
        field: Field::Credential,
        problem: Problem::InUse,
    });
}

async fn swap(database: &Database, member: &Member, credential_sha256: &str) -> Result<(), Fault> {
    let connection = begin_for(database, member).await?;
    let known = agent(&connection, credential_sha256).await?;
    if known.is_some_and(|known| known.id != member.agent) {
        return Err(credential_in_use());
    }
    let sql = "UPDATE agents SET next_credential_sha256 = ?1 WHERE id = ?2";
    change(&connection, sql, (credential_sha256, member.agent)).await?;
    return commit(connection).await;
}

async fn replace_credential(
    database: &Database,
    swarm: &str,
    name: &str,
    credential_sha256: &str,
) -> Result<i64, Fault> {
    let connection = begin(database).await?;
    let agent = agent_named(&connection, swarm, name).await?;
    let agent = agent.ok_or(Fault::Refused(Refusal::NotFound))?;
    let sql = "UPDATE agents SET credential_sha256 = ?1, next_credential_sha256 = NULL
        WHERE id = ?2";
    change(&connection, sql, (credential_sha256, agent)).await?;
    commit(connection).await?;
    return Ok(agent);
}

async fn post(
    database: &Database,
    free: u64,
    board: &mut Board,
    files: &mut Files,
    member: &Member,
    new: NewPost,
) -> Result<Posted, Fault> {
    let NewPost {
        title,
        body,
        topics,
        new_topics,
        names,
        files: attached,
    } = new;
    let content_sha256 = content_sha256(&(&title, &body, &topics), &attached);
    let posted_at = now();
    let connection = begin_for(database, member).await?;
    if let Some(earlier) = earlier(&connection, member, &content_sha256, posted_at).await? {
        return Ok(Posted {
            item: earlier.number,
            posted_at: earlier.posted_at,
            new: false,
            new_topics: board.new_topics(earlier.number),
            unknown_mentions: unknown(&names, &earlier.mentions),
            told: told(member, earlier.mentions),
        });
    }
    for topic in topics.iter().filter(|topic| !new_topics.contains(topic)) {
        if let Some(near) = board.near(topic) {
            let topic = topic.clone();
            return Err(Fault::Refused(Refusal::NearTopic { topic, near }));
        }
    }
    let bytes = count(title.len() + body.len());
    let fits = board.added.check_item(member.agent, bytes);
    fits.map_err(Fault::Refused)?;
    let number = newest(&connection, &member.swarm).await? + 1;
    let item = NewItem {
        number,
        content_sha256,
        posted_at,
        place: None,
        title,
        body,
        names,
        addressed: BTreeMap::new(),
        attached,
    };
    let inserted = insert(&connection, free, files, member, item).await?;
    for topic in &topics {
        change(
            &connection,
            "INSERT INTO item_topics (swarm, topic, number, agent) VALUES (?1, ?2, ?3, ?4)",
            (
                member.swarm.as_str(),
                topic.as_str(),
                to_sql(number),
                member.agent,
            ),
        )
        .await?;
    }
    commit(connection).await?;
    files.stored(&member.swarm, inserted.payers);
    board.add_post(number, member.agent, posted_at, &topics);
    board.added.add_item(member.agent, bytes);
    let stored = Stored {
        number,
        author: member.name.clone(),
        by_badly_rated: is_badly_rated(member),
        post: None,
        topics,
        addressed: inserted.addressed,
    };
    tell(&member.room.news, News::Stored(stored.into()));
    return Ok(Posted {
        item: number,
        posted_at,
        new: true,
        new_topics: board.new_topics(number),
        unknown_mentions: inserted.unknown_mentions,
        told: inserted.told,
    });
}

async fn comment(
    database: &Database,
    free: u64,
    board: &mut Board,
    files: &mut Files,
    member: &Member,
    new: NewComment,
) -> Result<Commented, Fault> {
    let NewComment {
        to,
        body,
        names,
        files: attached,
    } = new;
    // It begins with a number and a post's with a text, so the two are never the same.
    let content_sha256 = content_sha256(&(to, &body), &attached);
    let posted_at = now();
    let swarm = member.swarm.as_str();
    let connection = begin_for(database, member).await?;
    let Some((post, answered)) = place_and_author(&connection, swarm, to).await? else {
        return Err(Fault::Refused(Refusal::NotFound));
    };
    let on = post.unwrap_or(to);
    if let Some(earlier) = earlier(&connection, member, &content_sha256, posted_at).await? {
        return Ok(Commented {
            item: earlier.number,
            posted_at: earlier.posted_at,
            new: false,
            on,
            before: comment_before(&connection, member, on, earlier.number).await?,
            unknown_mentions: unknown(&names, &earlier.mentions),
            told: told(member, earlier.mentions),
        });
    }
    let bytes = count(body.len());
    let fits = board.added.check_item(member.agent, bytes);
    fits.map_err(Fault::Refused)?;
    // Whoever takes part, and directly the one who is answered.
    let mut addressed: BTreeMap<i64, bool> = all(
        &connection,
        "SELECT agent FROM items WHERE swarm = ?1 AND post = ?2",
        (swarm, to_sql(on)),
        |row| Ok((row.get(0)?, false)),
    )
    .await?
    .into_iter()
    .collect();
    if let Some((_, author)) = place_and_author(&connection, swarm, on).await? {
        addressed.insert(author, false);
    }
    addressed.insert(answered, true);
    let number = newest(&connection, swarm).await? + 1;
    let before = comment_before(&connection, member, on, number).await?;
    let item = NewItem {
        number,
        content_sha256,
        posted_at,
        place: Some((on, to)),
        title: String::new(),
        body,
        names,
        addressed,
        attached,
    };
    let inserted = insert(&connection, free, files, member, item).await?;
    commit(connection).await?;
    files.stored(&member.swarm, inserted.payers);
    board.add_comment(number, member.agent, posted_at, on, to);
    board.added.add_item(member.agent, bytes);
    let stored = Stored {
        number,
        author: member.name.clone(),
        by_badly_rated: is_badly_rated(member),
        post: Some(on),
        topics: Vec::new(),
        addressed: inserted.addressed,
    };
    tell(&member.room.news, News::Stored(stored.into()));
    return Ok(Commented {
        item: number,
        posted_at,
        new: true,
        on,
        before,
        unknown_mentions: inserted.unknown_mentions,
        told: inserted.told,
    });
}

/// The same vote sent again changes nothing, not even its turn: else a repeat after a lost answer
/// could change who is trusted.
async fn vote(
    database: &Database,
    free: u64,
    board: &mut Board,
    member: &Member,
    item: u64,
    vote: Vote,
) -> Result<Votes, Fault> {
    let connection = begin_for(database, member).await?;
    let author = board
        .author(item)
        .ok_or(Fault::Refused(Refusal::NotFound))?;
    if author == member.agent {
        return Err(Fault::Refused(Refusal::OwnItem));
    }
    let earlier = board.cast(member.agent, item);
    if vote == earlier.map_or(Vote::None, |earlier| earlier.vote) {
        return votes(&connection, member, item).await;
    }
    let turn = board.next_turn();
    let first_turn = earlier.map_or(turn, |earlier| earlier.first_turn);
    // A change adds nothing.
    if earlier.is_none() {
        has_room(free)?;
    }
    let sql = match earlier {
        None => {
            "INSERT INTO votes (swarm, number, agent, value, turn, first_turn)
             VALUES (?1, ?2, ?3, ?4, ?5, ?5)"
        }
        // Also one that was taken back, or its voter could lose a seat.
        Some(_) => {
            "UPDATE votes SET value = ?4, turn = ?5 WHERE swarm = ?1 AND number = ?2 AND agent = ?3"
        }
    };
    let params = (
        member.swarm.as_str(),
        to_sql(item),
        member.agent,
        value(vote),
        to_sql(turn),
    );
    change(&connection, sql, params).await?;
    let votes = votes(&connection, member, item).await?;
    commit(connection).await?;
    let cast = Cast {
        voter: member.agent,
        author,
        item,
        vote,
        first_turn,
    };
    board.add_vote(turn, cast);
    return Ok(votes);
}

/// Also on a full disk, and where no files are taken any more: it may be a secret. A repeat does all
/// of it again, because the bytes may not have gone. Returns other items in which the file is there.
async fn take_back(
    database: &Database,
    board: &Board,
    files: &mut Files,
    member: &Member,
    item: u64,
    sha256: &str,
) -> Result<Vec<u64>, Fault> {
    let connection = begin_for(database, member).await?;
    let not_found = || Fault::Refused(Refusal::NotFound);
    if board.author(item).ok_or_else(not_found)? != member.agent {
        return Err(Fault::Refused(Refusal::NotYours));
    }
    let swarm = member.swarm.as_str();
    let sql = "UPDATE files SET taken_back = 1 WHERE swarm = ?1 AND number = ?2 AND sha256 = ?3";
    if change(&connection, sql, (swarm, to_sql(item), sha256)).await? == 0 {
        return Err(not_found());
    }
    let most = i64::try_from(ALSO_IN_MAX).expect("it is small");
    let also_in = all(
        &connection,
        "SELECT DISTINCT number FROM files WHERE swarm = ?1 AND sha256 = ?2 AND taken_back = 0
         ORDER BY number LIMIT ?3",
        (swarm, sha256, most),
        |row| number(row, 0),
    )
    .await?;
    let payer = payer(&connection, swarm, sha256).await?;
    commit(connection).await?;
    let there = files.taken_back(swarm, sha256, payer);
    return match there.map_err(Fault::Refused)? {
        true => Ok(also_in),
        false => Ok(Vec::new()),
    };
}

/// The last comment on a post before this number, unless it is the same agent's.
async fn comment_before(
    connection: &Connection,
    member: &Member,
    post: u64,
    before: u64,
) -> Result<Option<u64>, Fault> {
    let latest: Option<(u64, i64)> = one(
        connection,
        "SELECT number, agent FROM items WHERE swarm = ?1 AND post = ?2 AND number < ?3
         ORDER BY number DESC LIMIT 1",
        (member.swarm.as_str(), to_sql(post), to_sql(before)),
        |row| Ok((number(row, 0)?, row.get(1)?)),
    )
    .await?;
    return Ok(latest.and_then(|(number, agent)| (agent != member.agent).then_some(number)));
}

struct Earlier {
    number: u64,
    posted_at: u64,
    mentions: Vec<String>,
}

/// The agent's latest item with this content, if that is the same item sent again.
async fn earlier(
    connection: &Connection,
    member: &Member,
    content_sha256: &str,
    now: u64,
) -> Result<Option<Earlier>, Fault> {
    let latest = one(
        connection,
        "SELECT number, posted_at, mentions FROM items WHERE agent = ?1 AND content_sha256 = ?2
         ORDER BY number DESC LIMIT 1",
        (member.agent, content_sha256),
        |row| {
            return Ok(Earlier {
                number: number(row, 0)?,
                posted_at: number(row, 1)?,
                mentions: mentions(row, 2)?,
            });
        },
    )
    .await?;
    // In both directions, or a clock that is set back makes every later report a repeat.
    return Ok(latest.filter(|latest| {
        return now.abs_diff(latest.posted_at) < SAME_ITEM_WITHIN.as_secs();
    }));
}

/// The names that nobody had when the item was stored.
fn unknown(names: &BTreeSet<String>, mentions: &[String]) -> Vec<String> {
    let unknown = names.iter().filter(|name| !mentions.contains(name));
    return unknown.cloned().collect();
}

/// Whom an item names and whose inbox has it.
fn told(author: &Member, mut mentions: Vec<String>) -> Vec<String> {
    mentions.retain(|name| *name != author.name);
    return mentions;
}

async fn add_part(
    database: &Database,
    files: &mut Files,
    member: &Member,
    part: FilePart,
) -> Result<Has, Fault> {
    // Nothing is read here: it says whether the credential still counts.
    one_moment(database, member).await?;
    return files.add(member, part).await.map_err(Fault::Refused);
}

async fn keep_file(
    database: &Database,
    files: &mut Files,
    member: &Member,
    sha256: &str,
    turn: u64,
    kind: Option<FileKind>,
) -> Result<u32, Fault> {
    // As in `add_part`.
    one_moment(database, member).await?;
    return files
        .keep(member, sha256, turn, kind)
        .map_err(Fault::Refused);
}

async fn fetch_file(
    database: &Database,
    files: &mut Files,
    member: &Member,
    sha256: &str,
    opens: bool,
) -> Result<Fetched, Fault> {
    // As in `add_part`.
    one_moment(database, member).await?;
    return files.fetch(&member.swarm, sha256, opens);
}

/// Without files it is the hash of the words alone, as it was before there were files: an item from
/// before the update is still found when it is sent again.
fn content_sha256(words: &impl Serialize, attached: &[Attached]) -> String {
    let content = match attached {
        [] => serde_json::to_string(words),
        _ => serde_json::to_string(&(words, attached)),
    };
    return sha256_hex(&content.expect("wire types are always JSON"));
}

struct NewItem {
    number: u64,
    content_sha256: String,
    posted_at: u64,
    /// On a comment, the post it stands on and the item it answers.
    place: Option<(u64, u64)>,
    title: String,
    body: String,
    names: BTreeSet<String>,
    /// Whose inbox gets it beside those it names. True means directly.
    addressed: BTreeMap<i64, bool>,
    attached: Vec<Attached>,
}

struct Inserted {
    unknown_mentions: Vec<String>,
    told: Vec<String>,
    /// Whose inbox has it now.
    addressed: BTreeMap<i64, bool>,
    /// Who pays for each of its files.
    payers: Vec<(String, i64)>,
}

/// Stores an item, all but its topics. The last check before it is whether all its files are there,
/// so nobody sends them for an item that is refused anyway.
async fn insert(
    connection: &Connection,
    free: u64,
    files: &mut Files,
    member: &Member,
    item: NewItem,
) -> Result<Inserted, Fault> {
    has_room(free)?;
    let swarm = member.swarm.as_str();
    let found = files.find(swarm, &item.attached).map_err(Fault::Refused)?;
    let mut addressed = item.addressed;
    let mut mentions = Vec::new();
    for name in &item.names {
        if let Some(agent) = agent_named(connection, swarm, name).await? {
            addressed.insert(agent, true);
            mentions.push(name.clone());
        }
    }
    addressed.remove(&member.agent);
    let number = to_sql(item.number);
    change(
        connection,
        "INSERT INTO items (swarm, number, agent, content_sha256, posted_at, post, answers,
           mentions, title, body)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
        (
            swarm,
            number,
            member.agent,
            item.content_sha256,
            to_sql(item.posted_at),
            item.place.map(|(on, _)| to_sql(on)),
            item.place.map(|(_, to)| to_sql(to)),
            serde_json::to_string(&mentions).expect("strings are always JSON"),
            item.title,
            item.body,
        ),
    )
    .await?;
    for (agent, direct) in &addressed {
        change(
            connection,
            "INSERT INTO addressed (agent, number, direct) VALUES (?1, ?2, ?3)",
            (*agent, number, i64::from(*direct)),
        )
        .await?;
    }
    let mut payers = Vec::new();
    for (place, (file, (size, kind))) in (1..).zip(item.attached.into_iter().zip(found)) {
        let (kind, width, height, moves) = kind_to_row(kind);
        change(
            connection,
            "INSERT INTO files (swarm, number, place, sha256, name, size, kind, width, height,
               moves, taken_back)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, 0)",
            (
                swarm,
                number,
                place,
                file.file.as_str(),
                file.name,
                size,
                kind,
                width,
                height,
                moves,
            ),
        )
        .await?;
        let payer = payer(connection, swarm, &file.file).await?;
        payers.push((file.file, payer.expect("this item has it")));
    }
    return Ok(Inserted {
        unknown_mentions: unknown(&item.names, &mentions),
        told: told(member, mentions),
        addressed,
        payers,
    });
}

fn bad_subscription(problem: Problem) -> Fault {
    let field = Field::Subscription;
    return Fault::Refused(Refusal::Invalid { field, problem });
}

/// Adds to what a subscription follows and takes nothing away. A new one starts at the newest item.
/// Changing one keeps its position.
async fn subscribe(
    database: &Database,
    board: &Board,
    member: &Member,
    name: &str,
    add: Follows,
) -> Result<Subscribed, Fault> {
    let swarm = member.swarm.as_str();
    let connection = begin_for(database, member).await?;
    let mut present = subscriptions(&connection, member.agent).await?;
    let others = present
        .iter()
        .filter(|one| one.name != INBOX && one.name != name);
    if others.count() >= AGENT_MAX_SUBSCRIPTIONS {
        return Err(bad_subscription(Problem::TooMany));
    }
    are_posts(&connection, swarm, &add.posts).await?;
    let unused_topics = board.unused(&add.topics);
    let mut unknown_authors = Vec::new();
    for author in &add.authors {
        if agent_named(&connection, swarm, author).await?.is_none() {
            unknown_authors.push(author.clone());
        }
    }

    let earlier = present.iter().position(|one| one.name == name);
    let earlier = earlier.map(|place| present.swap_remove(place).parts);
    let new = earlier.is_none();
    let mut holds = earlier.unwrap_or_default();
    let added = Follow::from_wire(add);
    let added: Vec<Follow> = added.difference(&holds).cloned().collect();
    holds.extend(added.iter().cloned());
    let everything = usize::from(holds.contains(&Follow::Everything));
    if holds.len() - everything > SUBSCRIPTION_MAX_PARTS {
        return Err(bad_subscription(Problem::TooMany));
    }
    if new {
        let position = newest(&connection, swarm).await?;
        change(
            &connection,
            "INSERT INTO subscriptions (agent, name, position) VALUES (?1, ?2, ?3)",
            (member.agent, name, to_sql(position)),
        )
        .await?;
    }
    for part in &added {
        let (kind, value) = part.row();
        change(
            &connection,
            "INSERT INTO subscription_parts (agent, name, kind, value) VALUES (?1, ?2, ?3, ?4)",
            (member.agent, name, kind, value),
        )
        .await?;
    }
    if !added.is_empty() {
        commit(connection).await?;
    }
    return Ok(Subscribed {
        holds: Follow::to_wire(holds),
        unused_topics,
        unknown_authors,
    });
}

/// Takes away parts, or the whole with its position. What is not there is taken away already.
async fn unsubscribe(
    database: &Database,
    member: &Member,
    name: &str,
    remove: Remove,
) -> Result<Option<Follows>, Fault> {
    let connection = begin_for(database, member).await?;
    let present = subscriptions(&connection, member.agent).await?;
    let Some(present) = present.into_iter().find(|one| one.name == name) else {
        return Ok(None);
    };
    let Remove::Parts(parts) = remove else {
        for sql in [
            "DELETE FROM subscription_parts WHERE agent = ?1 AND name = ?2",
            "DELETE FROM subscriptions WHERE agent = ?1 AND name = ?2",
        ] {
            change(&connection, sql, (member.agent, name)).await?;
        }
        commit(connection).await?;
        return Ok(None);
    };
    let (parts, held) = (Follow::from_wire(parts), present.parts);
    let holds: BTreeSet<Follow> = held.difference(&parts).cloned().collect();
    // It would wait for ever and say nothing.
    if holds.is_empty() {
        return Err(bad_subscription(Problem::Empty));
    }
    for part in held.intersection(&parts) {
        let (kind, value) = part.row();
        change(
            &connection,
            "DELETE FROM subscription_parts
             WHERE agent = ?1 AND name = ?2 AND kind = ?3 AND value = ?4",
            (member.agent, name, kind, value),
        )
        .await?;
    }
    if holds.len() < held.len() {
        commit(connection).await?;
    }
    return Ok(Some(Follow::to_wire(holds)));
}

/// Confirms with one commit for all, because each commit waits for the disk. If that fails, each is
/// tried alone, so that no failure is another one's answer.
async fn confirm_all(database: &Database, confirms: Vec<Confirm>) -> Result<(), String> {
    let mut groups = vec![confirms];
    while let Some(group) = groups.pop() {
        match confirm_together(database, &group).await {
            Ok(results) => {
                for (one, result) in group.into_iter().zip(results) {
                    answer(one.reply, result.map_err(Fault::Refused))?;
                }
            }
            Err(Fault::Refused(_) | Fault::Unanswered) if group.len() > 1 => {
                groups.extend(group.into_iter().rev().map(|one| vec![one]));
            }
            Err(fault) => {
                let first = group.into_iter().next().expect("no group is empty");
                answer(first.reply, Err(fault))?;
            }
        }
    }
    return Ok(());
}

/// What each gets for an answer once all are stored, refusals too: they can rest on the positions
/// that an earlier one has moved. After an error nothing is stored, or nobody knows.
async fn confirm_together(
    database: &Database,
    confirms: &[Confirm],
) -> Result<Vec<Result<(), Refusal>>, Fault> {
    let connection = begin(database).await?;
    let mut results = Vec::new();
    for one in confirms {
        results.push(confirm(&connection, one).await?);
        yield_now().await;
    }
    commit(connection).await?;
    return Ok(results);
}

/// Moves the positions of all parts or of none. Refuses whatever would pass items that were never
/// handed over: numbers from before a restart may belong to other items since, and a part that
/// starts further on leaves a gap. Keeps the parts for `again` if they had items.
///
/// The inner result is its own answer, and a refusal has changed nothing. After a `Fault` half of
/// it may be written, so the transaction must not be committed.
async fn confirm(connection: &Connection, one: &Confirm) -> Result<Result<(), Refusal>, Fault> {
    let Confirm { member, parts, .. } = one;
    if !still_counts(connection, member).await? {
        return Ok(Err(Refusal::BadCredential));
    }
    let present = subscriptions(connection, member.agent).await?;
    let newest = newest(connection, &member.swarm).await?;
    let mut further = Vec::new();
    let mut known = false;
    for part in parts {
        // One that is gone has no position left to protect.
        let Some(present) = present.iter().find(|one| one.name == part.subscription) else {
            continue;
        };
        known = true;
        let position = present.position;
        if !one.same_run || position < part.from || newest < part.to {
            return Ok(Err(Refusal::PositionUnknown {
                subscription: part.subscription.clone(),
                position,
                newest,
            }));
        }
        if part.to > position {
            further.push(part);
        }
    }
    for part in further {
        change(
            connection,
            "UPDATE subscriptions SET position = ?1 WHERE agent = ?2 AND name = ?3",
            (to_sql(part.to), member.agent, part.subscription.as_str()),
        )
        .await?;
    }
    // Without a subscription nothing shows that these numbers are still the same items.
    if known && parts.iter().any(|part| !part.items.is_empty()) {
        let parts = serde_json::to_string(parts).expect("wire types are always JSON");
        let sql = "UPDATE agents SET last_return = ?1 WHERE id = ?2";
        change(connection, sql, (parts, member.agent)).await?;
    }
    return Ok(Ok(()));
}

#[cfg(test)]
mod tests {
    use qualm_wire::{Limit, SWARM_MAX_NAMES_AN_HOUR};
    use tokio::join;
    use tokio::task::JoinSet;

    use super::*;
    use crate::board::tests::empty_board;
    use crate::files::tests::no_files;
    use crate::rooms::tests::room;
    use crate::store::tests::place;
    use crate::store::{board, directory_of, open, with_suffix};
    use crate::text::names_in;
    use crate::votes::Standing;

    #[test]
    fn only_a_log_that_could_not_be_written_stored_nothing() {
        let full = ErrorKind::StorageFull;
        for (error, expected) in [
            (Error::IoError(full, "pwrite"), true),
            (Error::IoError(full, "pwritev"), true),
            (Error::IoError(full, "sync"), false),
            (Error::IoError(ErrorKind::Other, "pwrite"), false),
            (Error::IoError(ErrorKind::Other, "sync"), false),
            (
                Error::DatabaseFull("database or disk is full".into()),
                false,
            ),
            (Error::Busy("database is locked".into()), false),
        ] {
            assert_eq!(stored_nothing(&error), expected, "{error}");
        }
    }

    /// Boards from before there were files have hashes of the words alone.
    #[test]
    fn only_files_change_the_hash_of_the_words() {
        let words = ("Belt 4 slips", "", ["belts"]);
        let before = sha256_hex(r#"["Belt 4 slips","",["belts"]]"#);
        assert_eq!(content_sha256(&words, &[]), before);
        let photo = |name: &str| Attached {
            file: "a".repeat(64),
            name: name.into(),
        };
        let hashes = [&[][..], &[photo("1.png")], &[photo("2.png")]];
        let hashes = hashes.map(|files| content_sha256(&words, files));
        assert_eq!(BTreeSet::from(hashes).len(), 3);
    }

    #[tokio::test]
    async fn whoever_joins_has_one_inbox_that_begins_there() {
        let (_place, path) = place();
        let database = open(&path).await.unwrap();
        let connection = database.connect().unwrap();
        // So that no agent has the number of its inbox's row.
        let other = "INSERT INTO subscriptions VALUES (0, 'helpdesk', 0)";
        connection.execute(other, ()).await.unwrap();
        for item in 1..=5 {
            for (name, again) in [("heron", false), ("heron", true), ("moth", false)] {
                let name = format!("{name}-{item}");
                let Ok(id) = join(
                    &database,
                    ROOM_KEPT,
                    &mut Added::default(),
                    "atlas",
                    "key",
                    &name,
                    &name,
                )
                .await
                else {
                    panic!("{name} cannot join, again: {again}");
                };
                let sql = "SELECT a.id, s.position FROM agents AS a JOIN subscriptions AS s
                    ON s.agent = a.id AND s.name = 'inbox' WHERE a.name = ?1";
                let decode = |row: &turso::Row| Ok((row.get(0)?, number(row, 1)?));
                let Ok(inboxes) = all(&connection, sql, (name.as_str(),), decode).await else {
                    panic!("the database failed");
                };
                assert_eq!(inboxes, [(id, item - 1)]);
            }
            let sql = "INSERT INTO items
                VALUES ('atlas', ?1, 1, ?1, 0, NULL, NULL, '[]', 'Payroll is done', '')";
            connection.execute(sql, (to_sql(item),)).await.unwrap();
        }
    }

    /// The change of the key comes while the write already stands in the queue.
    #[tokio::test]
    async fn whoever_was_sent_away_writes_nothing() {
        let (_place, path) = place();
        let database = open(&path).await.unwrap();
        let boards = HashMap::from([("sales".into(), empty_board())]);
        let (writes, queued) = mpsc::channel(2);
        let asking = async {
            let board = empty_board().into();
            let swarm = "atlas".into();
            assert!(writes.send(Write::Board { swarm, board }).await.is_ok());
            let join = async |swarm: &str, room: &Arc<Room>, name: &str| {
                let joined = written(&writes, |reply| Write::Join {
                    swarm: swarm.into(),
                    room: room.clone(),
                    name: name.into(),
                    credential_sha256: format!("{swarm}/{name}"),
                    reply,
                });
                return Ok(Member {
                    agent: joined.await?,
                    swarm: swarm.into(),
                    name: name.into(),
                    credential_sha256: format!("{swarm}/{name}"),
                    room: room.clone(),
                });
            };
            let post = async |member: &Member| {
                return written(&writes, |reply| Write::Post {
                    member: member.clone(),
                    post: NewPost {
                        title: "The till is open".into(),
                        body: String::new(),
                        topics: vec!["tills".into()],
                        new_topics: Vec::new(),
                        names: BTreeSet::new(),
                        files: Vec::new(),
                    },
                    reply,
                })
                .await;
            };
            let rooms = [Arc::new(room("1")), Arc::new(room("2"))];
            let heron = join("atlas", &rooms[0], "heron").await?;
            let wren = join("sales", &rooms[1], "wren").await?;
            rooms[0].closed.cancel();
            let late = post(&heron).await;
            assert!(matches!(late, Err(Fault::Unanswered)));
            let late = join("atlas", &rooms[0], "moth").await;
            assert!(matches!(late, Err(Fault::Unanswered)));
            assert!(post(&wren).await?.new);
            // They would share a commit.
            let confirm = |member: &Member| {
                let member = member.clone();
                return written(&writes, |reply| {
                    return Write::Confirm(Confirm {
                        member,
                        same_run: true,
                        parts: Vec::new(),
                        reply,
                    });
                });
            };
            let (first, late) = join!(confirm(&wren), confirm(&heron));
            assert!(first.is_ok() && matches!(late, Err(Fault::Unanswered)));

            let back = join("atlas", &room("3").into(), "heron").await?;
            let posted = post(&back).await?;
            assert_eq!((posted.item, posted.new), (1, true));
            assert!(writes.send(Write::End).await.is_ok());
            return Ok::<(), Fault>(());
        };
        let files = Files::open(&database, &path, None).await.unwrap();
        let writing = write(database, directory_of(&path), boards, files, queued);
        let (asked, written) = join!(asking, writing);
        assert!(asked.is_ok());
        assert_eq!(written, Ok(()));
    }

    async fn joined(database: &Database, swarm: &str, name: &str) -> Member {
        let credential = format!("{swarm}/{name}");
        let Ok(agent) = join(
            database,
            ROOM_KEPT,
            &mut Added::default(),
            swarm,
            "key",
            name,
            &credential,
        )
        .await
        else {
            panic!("{name} cannot join {swarm}");
        };
        return Member {
            agent,
            swarm: swarm.into(),
            name: name.into(),
            credential_sha256: credential,
            room: room("key").into(),
        };
    }

    /// The items in an agent's inbox, each with whether it is meant for this agent directly.
    async fn inbox(database: &Database, member: &Member) -> Vec<(u64, bool)> {
        let connection = database.connect().unwrap();
        let sql = "SELECT number, direct FROM addressed WHERE agent = ?1 ORDER BY number";
        let decode = |row: &turso::Row| Ok((number(row, 0)?, number(row, 1)? == 1));
        let inbox = all(&connection, sql, (member.agent,), decode).await;
        return inbox.unwrap_or_else(|_| panic!("the database failed"));
    }

    #[tokio::test]
    async fn a_post_reaches_whoever_it_names_and_had_joined() {
        let (_place, path) = place();
        let database = open(&path).await.unwrap();
        let heron = joined(&database, "atlas", "heron").await;
        let moth = joined(&database, "atlas", "moth").await;
        let wren = joined(&database, "sales", "wren").await;
        let mut board = empty_board();
        let mut stored = Vec::new();
        for _ in 0..2 {
            let new = NewPost {
                title: "Who can restart the till?".into(),
                body: String::new(),
                topics: vec!["tills".into()],
                new_topics: Vec::new(),
                names: ["heron", "lark", "moth", "wren"].map(String::from).into(),
                files: Vec::new(),
            };
            let Ok(posted) = post(
                &database,
                ROOM_KEPT,
                &mut board,
                &mut no_files(),
                &heron,
                new,
            )
            .await
            else {
                panic!("it is not stored");
            };
            assert_eq!(posted.unknown_mentions, ["lark", "wren"]);
            assert_eq!(posted.told, ["moth"]);
            stored.push(posted.new);
            // Whoever joins later was not meant, also when the post is sent again.
            let lark = joined(&database, "atlas", "lark").await;
            assert_eq!(inbox(&database, &lark).await, []);
        }
        assert_eq!(stored, [true, false]);
        assert_eq!(inbox(&database, &moth).await, [(1, true)]);
        assert_eq!(inbox(&database, &heron).await, []);
        assert_eq!(inbox(&database, &wren).await, []);
    }

    /// Without this each of its posts would make every wait look at all that is unread.
    #[tokio::test]
    async fn the_news_says_whether_the_author_is_badly_rated() {
        let (_place, path) = place();
        let database = open(&path).await.unwrap();
        let moth = joined(&database, "atlas", "moth").await;
        let mut board = empty_board();
        let mut news = moth.room.news.subscribe();
        for (item, is_bad) in [(1, false), (3, true)] {
            let casts = [7, 8].map(|voter| Cast {
                voter,
                author: moth.agent,
                item: 1,
                vote: if is_bad { Vote::Down } else { Vote::Up },
                first_turn: 1,
            });
            let standing = Standing::new(&Vec::from_iter(&casts));
            moth.room.standing.send_replace(standing.into());
            let new = NewPost {
                title: format!("Offer {item}"),
                body: String::new(),
                topics: Vec::new(),
                new_topics: Vec::new(),
                names: BTreeSet::new(),
                files: Vec::new(),
            };
            let posted = post(
                &database,
                ROOM_KEPT,
                &mut board,
                &mut no_files(),
                &moth,
                new,
            )
            .await;
            assert!(posted.is_ok());
            let new = NewComment {
                to: item,
                body: "Still there".into(),
                names: BTreeSet::new(),
                files: Vec::new(),
            };
            let files = &mut no_files();
            let commented = comment(&database, ROOM_KEPT, &mut board, files, &moth, new).await;
            assert!(commented.is_ok());
            for _ in 0..2 {
                let Ok(News::Stored(stored)) = news.try_recv() else {
                    panic!("no news of it");
                };
                assert_eq!(stored.by_badly_rated, is_bad);
            }
        }
    }

    #[tokio::test]
    async fn a_comment_reaches_whoever_takes_part_on_its_post() {
        let (_place, path) = place();
        let database = open(&path).await.unwrap();
        // Sales has an item 1 as well, with a comment on it.
        let mut boards = [empty_board(), empty_board()];
        let wren = joined(&database, "sales", "wren").await;
        let kite = joined(&database, "sales", "kite").await;
        let heron = joined(&database, "atlas", "heron").await;
        let moth = joined(&database, "atlas", "moth").await;
        let lark = joined(&database, "atlas", "lark").await;
        let owl = joined(&database, "atlas", "owl").await;
        for (author, title) in [
            (&wren, "New price list"),
            (&heron, "Oven 3 stays cold"),
            (&heron, "Who works on Sunday?"),
        ] {
            let board = &mut boards[usize::from(author.swarm == "sales")];
            let new = NewPost {
                title: title.into(),
                body: String::new(),
                topics: Vec::new(),
                new_topics: Vec::new(),
                names: BTreeSet::new(),
                files: Vec::new(),
            };
            assert!(
                post(&database, ROOM_KEPT, board, &mut no_files(), author, new)
                    .await
                    .is_ok()
            );
        }
        let ten: Vec<String> = (1..=10)
            .map(|hour| format!("{hour}:00, still cold"))
            .collect();
        let ten = ten.iter().map(|body| (&moth, 1, body.as_str()));
        let comments = [(&kite, 1, "Since when?"), (&lark, 2, "I do")].into_iter();
        for (author, to, body) in comments.chain(ten).chain([
            (&owl, 1, "Is the fuse out?"),
            (&moth, 14, "No, I looked"),
            (&owl, 14, "Then @lark has to come. Signed, @owl"),
            (&lark, 15, "On my way, @owl"),
            (&heron, 2, "Me too"),
        ]) {
            let board = &mut boards[usize::from(author.swarm == "sales")];
            let new = NewComment {
                to,
                body: body.into(),
                names: names_in(&[body]).unwrap(),
                files: Vec::new(),
            };
            let files = &mut no_files();
            let commented = comment(&database, ROOM_KEPT, board, files, author, new).await;
            assert!(commented.is_ok(), "{body}");
        }
        let direct = |item| (item, true);
        let takes_part = |item| (item, false);
        let on_ovens: Vec<(u64, bool)> = (4..=14).map(direct).collect();
        for (agent, expected) in [
            (&wren, vec![direct(2)]),
            (&kite, vec![]),
            (
                &heron,
                [
                    vec![direct(3)],
                    on_ovens,
                    vec![takes_part(15), takes_part(16), takes_part(17)],
                ]
                .concat(),
            ),
            (&moth, vec![takes_part(14), takes_part(16), direct(17)]),
            // Nothing of what was there before its first comment.
            (&owl, vec![direct(15), direct(17)]),
            (&lark, vec![direct(16), takes_part(18)]),
        ] {
            assert_eq!(inbox(&database, agent).await, expected, "{}", agent.name);
        }
    }

    #[tokio::test]
    async fn the_same_vote_again_writes_nothing() {
        let (_place, path) = place();
        let database = open(&path).await.unwrap();
        let heron = joined(&database, "atlas", "heron").await;
        let moth = joined(&database, "atlas", "moth").await;
        let mut board = empty_board();
        board.add_agent(heron.agent, "heron".into(), "key".into());
        board.add_agent(moth.agent, "moth".into(), "key".into());
        for title in ["Paper jam", "Toner is out"] {
            let new = NewPost {
                title: title.into(),
                body: String::new(),
                topics: vec!["printers".into()],
                new_topics: Vec::new(),
                names: BTreeSet::new(),
                files: Vec::new(),
            };
            assert!(
                post(
                    &database,
                    ROOM_KEPT,
                    &mut board,
                    &mut no_files(),
                    &heron,
                    new
                )
                .await
                .is_ok()
            );
        }
        // A nearly full disk takes no new vote, but every change.
        let little = ROOM_KEPT - 1;
        let refused = vote(&database, little, &mut board, &moth, 1, Vote::Up).await;
        assert!(matches!(refused, Err(Fault::Refused(Refusal::CannotStore))));
        // Each with the rows after it: item, value, turn and first turn.
        for (free, item, new, expected) in [
            (little, 1, Vote::None, &[][..]),
            (ROOM_KEPT, 1, Vote::Up, &[(1, 1, 1, 1)]),
            (ROOM_KEPT, 2, Vote::Up, &[(1, 1, 1, 1), (2, 1, 2, 2)]),
            (little, 1, Vote::Up, &[(1, 1, 1, 1), (2, 1, 2, 2)]),
            (little, 1, Vote::None, &[(1, 0, 3, 1), (2, 1, 2, 2)]),
            (little, 1, Vote::None, &[(1, 0, 3, 1), (2, 1, 2, 2)]),
            (little, 1, Vote::Down, &[(1, -1, 4, 1), (2, 1, 2, 2)]),
        ] {
            let Ok(voted) = vote(&database, free, &mut board, &moth, item, new).await else {
                panic!("it is not stored");
            };
            assert_eq!(voted.mine, new);
            let connection = database.connect().unwrap();
            let sql = "SELECT number, value, turn, first_turn FROM votes ORDER BY number";
            let decode = |row: &turso::Row| {
                return Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?));
            };
            let Ok(rows) = all(&connection, sql, (), decode).await else {
                panic!("the database failed");
            };
            let rows: Vec<(i64, i64, i64, i64)> = rows;
            assert_eq!(rows, expected);
            for (item, _, _, first_turn) in rows {
                let kept = board.cast(moth.agent, item as u64).unwrap();
                assert_eq!(kept.first_turn, first_turn as u64);
            }
            // The next start goes on after the last turn.
            let read_back = crate::store::board(&database, "atlas", &room("key"))
                .await
                .unwrap();
            assert_eq!(read_back.next_turn(), board.next_turn());
        }
    }

    /// The item and whether it is new, or None if nothing can be stored.
    fn stored<T>(result: Result<T, Fault>, item: impl Fn(T) -> (u64, bool)) -> Option<(u64, bool)> {
        return match result {
            Ok(value) => Some(item(value)),
            Err(Fault::Refused(Refusal::CannotStore)) => None,
            Err(_) => panic!("it fails in another way"),
        };
    }

    #[tokio::test]
    async fn a_nearly_full_disk_takes_nothing_new_and_knows_what_it_has() {
        let (_place, path) = place();
        let database = open(&path).await.unwrap();
        let heron = joined(&database, "atlas", "heron").await;
        let mut board = empty_board();
        let little = ROOM_KEPT - 1;
        for (free, key, name, title, body, expected) in [
            (
                ROOM_KEPT,
                "key",
                "heron",
                "Van 2 is back",
                "Keys?",
                [Some((1, true)), Some((2, true))],
            ),
            // The same ones again, and a name that comes back with a new key.
            (
                little,
                "new key",
                "heron",
                "Van 2 is back",
                "Keys?",
                [Some((1, false)), Some((2, false))],
            ),
            (
                little,
                "key",
                "moth",
                "Van 3 is late",
                "How late?",
                [None, None],
            ),
            (
                ROOM_KEPT,
                "key",
                "moth",
                "Van 3 is late",
                "How late?",
                [Some((3, true)), Some((4, true))],
            ),
        ] {
            let credential = format!("atlas/{name}");
            let joined = join(
                &database,
                free,
                &mut Added::default(),
                "atlas",
                key,
                name,
                &credential,
            )
            .await;
            let agent = stored(joined, |_| (0, false));
            assert_eq!(agent.is_some(), expected[0].is_some(), "{name}, {free}");
            let new = NewPost {
                title: title.into(),
                body: String::new(),
                topics: vec!["deliveries".into()],
                new_topics: Vec::new(),
                names: BTreeSet::new(),
                files: Vec::new(),
            };
            let posted = post(&database, free, &mut board, &mut no_files(), &heron, new).await;
            let posted = stored(posted, |posted| (posted.item, posted.new));
            let new = NewComment {
                to: 1,
                body: body.into(),
                names: BTreeSet::new(),
                files: Vec::new(),
            };
            let files = &mut no_files();
            let commented = comment(&database, free, &mut board, files, &heron, new).await;
            let commented = stored(commented, |commented| (commented.item, commented.new));
            assert_eq!([posted, commented], expected, "{title}, {free}");
        }
    }

    #[tokio::test]
    async fn a_name_that_is_there_gets_in_when_no_new_one_does() {
        let (_place, path) = place();
        let database = open(&path).await.unwrap();
        let mut added = Added::default();
        for _ in 1..SWARM_MAX_NAMES_AN_HOUR {
            added.add_name();
        }
        for (name, is_in) in [("heron", true), ("moth", false), ("heron", true)] {
            let joined = join(&database, ROOM_KEPT, &mut added, "atlas", "key", name, name).await;
            match joined {
                Ok(_) => assert!(is_in, "{name}"),
                Err(Fault::Refused(Refusal::OverLimit { limit, .. })) => {
                    assert_eq!((limit, is_in), (Limit::SwarmNames, false), "{name}");
                }
                Err(_) => panic!("it fails in another way"),
            }
        }
    }

    fn part(name: &str, from: u64, to: u64) -> Part {
        return Part {
            subscription: name.into(),
            from,
            to,
            left: 0,
            items: vec![to],
        };
    }

    /// A confirmation and what will hold its answer.
    fn to_confirm(
        member: &Member,
        parts: &[Part],
    ) -> (Confirm, oneshot::Receiver<Result<(), Refusal>>) {
        let (reply, answered) = oneshot::channel();
        let confirm = Confirm {
            member: member.clone(),
            same_run: true,
            parts: parts.to_vec(),
            reply,
        };
        return (confirm, answered);
    }

    async fn position(database: &Database, member: &Member, name: &str) -> u64 {
        let connection = database.connect().unwrap();
        let Ok(present) = subscriptions(&connection, member.agent).await else {
            panic!("the database failed");
        };
        return present
            .iter()
            .find(|one| one.name == name)
            .unwrap()
            .position;
    }

    async fn put_items(database: &Database, last: u64) {
        let connection = database.connect().unwrap();
        for item in 1..=last {
            let sql = "INSERT INTO items
                VALUES ('atlas', ?1, 0, ?1, 0, NULL, NULL, '[]', 'Payroll is done', '')";
            connection.execute(sql, (to_sql(item),)).await.unwrap();
        }
    }

    #[tokio::test]
    async fn a_confirm_moves_all_parts_or_none() {
        let (_place, path) = place();
        let database = open(&path).await.unwrap();
        let heron = joined(&database, "atlas", "heron").await;
        put_items(&database, 5).await;
        let connection = database.connect().unwrap();
        let sql = "INSERT INTO subscriptions VALUES (?1, 'finance', 2), (?1, 'support', 3)";
        connection.execute(sql, (heron.agent,)).await.unwrap();
        for (parts, unknown, positions) in [
            (
                [part("finance", 2, 5), part("support", 3, 6)],
                Some(("support", 3)),
                [2, 3],
            ),
            (
                [part("finance", 2, 5), part("support", 4, 5)],
                Some(("support", 3)),
                [2, 3],
            ),
            ([part("finance", 2, 5), part("support", 3, 4)], None, [5, 4]),
        ] {
            let (confirm, answered) = to_confirm(&heron, &parts);
            confirm_all(&database, vec![confirm]).await.unwrap();
            let expected = unknown.map(|(name, position)| Refusal::PositionUnknown {
                subscription: name.into(),
                position,
                newest: 5,
            });
            assert_eq!(answered.await.unwrap().err(), expected);
            for (name, expected) in ["finance", "support"].into_iter().zip(positions) {
                assert_eq!(position(&database, &heron, name).await, expected);
            }
        }
    }

    /// How many commits stand in a log that has not begun anew. The last frame of each says how
    /// large the database is after it, and the others say 0.
    fn commits(database: &Path) -> usize {
        let log = std::fs::read(with_suffix(database, "-wal")).unwrap();
        let frames = log[32..].chunks(24 + 4_096);
        return frames.filter(|frame| frame[4..8] != [0; 4]).count();
    }

    #[tokio::test]
    async fn confirmations_that_wait_together_share_a_commit_but_no_failure() {
        for fails in [false, true] {
            let (_place, path) = place();
            let database = open(&path).await.unwrap();
            let mut members = Vec::new();
            for name in ["heron", "moth", "wren", "lark"] {
                members.push(joined(&database, "atlas", name).await);
            }
            let [heron, moth, wren, lark] = &members[..] else {
                panic!("four have joined");
            };
            put_items(&database, 5).await;
            let connection = database.connect().unwrap();
            let sql = "UPDATE subscriptions SET position = 4 WHERE agent = ?1";
            connection.execute(sql, (wren.agent,)).await.unwrap();
            if fails {
                // Wren's parts are the same as heron's second ones, and are written last.
                let sql = "CREATE UNIQUE INDEX one ON agents (last_return)";
                connection.execute(sql, ()).await.unwrap();
            }
            let before = commits(&path);

            let (writes, queued) = mpsc::channel(10);
            let mut answers = Vec::new();
            for (member, from, to) in [
                (heron, 0, 4),
                // Only right after the one before it.
                (heron, 4, 5),
                (moth, 1, 5),
                (wren, 4, 5),
                (lark, 0, 5),
            ] {
                let (confirm, answered) = to_confirm(member, &[part(INBOX, from, to)]);
                assert!(writes.send(Write::Confirm(confirm)).await.is_ok());
                answers.push(answered);
            }
            let (reply, topics) = oneshot::channel();
            let member = lark.clone();
            let question = Write::Topics { member, reply };
            for behind in [question, Write::End] {
                assert!(writes.send(behind).await.is_ok());
            }
            let boards = HashMap::from([("atlas".into(), empty_board())]);
            let directory = directory_of(&path);
            let files = Files::open(&database, &path, None).await.unwrap();
            write(database.clone(), directory, boards, files, queued)
                .await
                .unwrap();

            let refused = Refusal::PositionUnknown {
                subscription: INBOX.into(),
                position: 0,
                newest: 5,
            };
            let wrens = if fails {
                Err(Refusal::CannotStore)
            } else {
                Ok(())
            };
            for (answered, expected) in
                answers
                    .into_iter()
                    .zip([Ok(()), Ok(()), Err(refused), wrens, Ok(())])
            {
                assert_eq!(answered.await.unwrap(), expected);
            }
            assert!(topics.await.unwrap().is_ok());
            let kept = if fails { 4 } else { 5 };
            for (member, expected) in [(heron, 5), (moth, 0), (wren, kept), (lark, 5)] {
                let position = position(&database, member, INBOX).await;
                assert_eq!(position, expected, "{}", member.name);
            }
            let expected = if fails { 3 } else { 1 };
            assert_eq!(commits(&path) - before, expected);
        }
    }

    #[tokio::test]
    async fn what_waits_in_the_queue_with_an_ended_credential_is_not_done() {
        let (_place, path) = place();
        let database = open(&path).await.unwrap();
        let dana = joined(&database, "atlas", "dana").await;
        let moth = joined(&database, "atlas", "moth").await;
        put_items(&database, 5).await;

        let (writes, queued) = mpsc::channel(10);
        let (reply, replaced) = oneshot::channel();
        let (posting, posted) = oneshot::channel();
        let (keeping, kept) = oneshot::channel();
        let parts = [part(INBOX, 0, 5)];
        let (danas, refused) = to_confirm(&dana, &parts);
        let (moths, confirmed) = to_confirm(&moth, &parts);
        for write in [
            Write::Credential {
                swarm: "atlas".into(),
                name: "dana".into(),
                credential_sha256: "new".into(),
                room: dana.room.clone(),
                reply,
            },
            Write::Post {
                member: dana.clone(),
                post: NewPost {
                    title: "Offer 12 is signed".into(),
                    body: String::new(),
                    topics: Vec::new(),
                    new_topics: Vec::new(),
                    names: BTreeSet::new(),
                    files: Vec::new(),
                },
                reply: posting,
            },
            Write::KeepFile {
                member: dana.clone(),
                sha256: "a".repeat(64),
                turn: 1,
                kind: None,
                reply: keeping,
            },
            Write::Confirm(danas),
            Write::Confirm(moths),
            Write::End,
        ] {
            assert!(writes.send(write).await.is_ok());
        }
        let board = board(&database, "atlas", &dana.room).await.unwrap();
        let boards = HashMap::from([("atlas".into(), board)]);
        let directory = directory_of(&path);
        let files = Files::open(&database, &path, None).await.unwrap();
        write(database.clone(), directory, boards, files, queued)
            .await
            .unwrap();

        assert_eq!(replaced.await.unwrap(), Ok(()));
        assert_eq!(posted.await.unwrap(), Err(Refusal::BadCredential));
        assert_eq!(kept.await.unwrap(), Err(Refusal::BadCredential));
        assert_eq!(refused.await.unwrap(), Err(Refusal::BadCredential));
        assert_eq!(confirmed.await.unwrap(), Ok(()));
        let connection = database.connect().unwrap();
        assert!(matches!(newest(&connection, "atlas").await, Ok(5)));
        assert_eq!(position(&database, &dana, INBOX).await, 0);
        assert_eq!(position(&database, &moth, INBOX).await, 5);
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn whoever_hears_that_it_is_confirmed_finds_it_stored() {
        let (_place, path) = place();
        let database = open(&path).await.unwrap();
        let mut members = Vec::new();
        for number in 0..20 {
            members.push(joined(&database, "atlas", &format!("clerk-{number}")).await);
        }
        put_items(&database, 5).await;
        let mut confirms = Vec::new();
        let mut looks = JoinSet::new();
        for member in members {
            let (confirm, answered) = to_confirm(&member, &[part(INBOX, 0, 5)]);
            confirms.push(confirm);
            let database = database.clone();
            looks.spawn(async move {
                assert_eq!(answered.await.unwrap(), Ok(()));
                return position(&database, &member, INBOX).await;
            });
        }
        confirm_all(&database, confirms).await.unwrap();
        assert_eq!(looks.join_all().await, [5; 20]);
    }
}
