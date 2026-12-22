use std::collections::{BTreeSet, HashMap};
use std::io::ErrorKind;
use std::sync::Arc;
use std::time::SystemTime;

use qualm_wire::{
    Field, Follows, Part, Posted, Problem, Refusal, SAME_ITEM_WITHIN, SUBSCRIPTION_MAX_PARTS,
    Subscribed, Topics,
};
use tokio::sync::{broadcast, mpsc, oneshot};
use tokio::task::yield_now;
use tracing::{debug, error, info};
use turso::{Connection, Database, Error, IntoParams};

use crate::board::Board;
use crate::sha256_hex;
use crate::socket::Member;
use crate::store::{
    Fault, agent, agent_named, connect, mentions, newest, number, one, subscriptions, to_sql,
    unanswered,
};

/// Dropped without an answer when the server cannot tell whether the write is stored.
pub type Reply<T> = oneshot::Sender<Result<T, Refusal>>;

pub enum Write {
    Join {
        swarm: String,
        key_sha256: String,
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
    Subscribe {
        member: Member,
        name: String,
        topics: Vec<String>,
        reply: Reply<Subscribed>,
    },
    Confirm {
        member: Member,
        /// False when what it confirms was handed over before the server's last start.
        same_run: bool,
        parts: Vec<Part>,
        reply: Reply<()>,
    },
    /// Writes nothing. It stands in the queue because only the writer has the boards.
    Topics { swarm: String, reply: Reply<Topics> },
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
}

/// What waits have to hear of. Told after the commit, so whoever looks then finds it.
#[derive(Clone)]
pub enum News {
    Stored {
        number: u64,
        agent: i64,
        topics: Arc<[String]>,
    },
    /// An agent changed what it follows.
    Followed { agent: i64 },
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

/// The only one that writes. Ends when the last sender is gone, or with an error when the disk may
/// hold something other than what the server shows. `boards` has one for each swarm, and hears of a
/// write after its commit and before anyone else does.
// ponytail: one commit for each write, about 200 a second. Group them if the queue fills.
pub async fn write(
    database: Database,
    mut boards: HashMap<String, Board>,
    mut writes: mpsc::Receiver<Write>,
) -> Result<(), String> {
    while let Some(write) = writes.recv().await {
        match write {
            Write::Join {
                swarm,
                key_sha256,
                name,
                credential_sha256,
                reply,
            } => {
                let joined = join(&database, &swarm, &key_sha256, &name, &credential_sha256).await;
                if let Ok(agent) = joined {
                    let board = boards.get_mut(&swarm).expect("each swarm has a board");
                    board.add_agent(agent, name);
                }
                answer(reply, joined)?;
            }
            Write::Post {
                member,
                post: new,
                reply,
            } => {
                let topics = new.topics.clone();
                let board = boards
                    .get_mut(&member.swarm)
                    .expect("each swarm has a board");
                let posted = post(&database, board, &member, new).await;
                if let Ok(Posted {
                    item, new: true, ..
                }) = posted
                {
                    let stored = News::Stored {
                        number: item,
                        agent: member.agent,
                        topics: topics.into(),
                    };
                    tell(&member.news, stored);
                }
                answer(reply, posted)?;
            }
            Write::Subscribe {
                member,
                name,
                topics,
                reply,
            } => {
                let board = &boards[&member.swarm];
                let subscribed = subscribe(&database, board, &member, &name, &topics).await;
                if subscribed.is_ok() {
                    let agent = member.agent;
                    tell(&member.news, News::Followed { agent });
                }
                answer(reply, subscribed)?;
            }
            Write::Confirm {
                member,
                same_run,
                parts,
                reply,
            } => {
                let confirmed = confirm(&database, &member, same_run, &parts).await;
                answer(reply, confirmed)?;
            }
            Write::Topics { swarm, reply } => {
                answer(reply, Ok(boards[&swarm].topics(now())))?;
            }
        }
        // Turso holds the thread while it writes, so `run` gets to take new connections in between.
        yield_now().await;
    }
    return Ok(());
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

fn now() -> u64 {
    return SystemTime::now()
        .duration_since(SystemTime::UNIX_EPOCH)
        .map_or(0, |since| since.as_secs());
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

/// Only after the lookup of an earlier try: then a failure here means that nothing is stored.
async fn change(connection: &Connection, sql: &str, params: impl IntoParams) -> Result<(), Fault> {
    if let Err(error) = connection.execute(sql, params).await {
        error!(%error, "a write failed");
        return Err(Fault::Refused(Refusal::CannotStore));
    }
    return Ok(());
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
    swarm: &str,
    key_sha256: &str,
    name: &str,
    credential_sha256: &str,
) -> Result<i64, Fault> {
    let connection = begin(database).await?;
    if let Some(known) = agent(&connection, credential_sha256).await? {
        if known.swarm != swarm || known.name != name {
            return Err(Fault::Refused(Refusal::Invalid {
                field: Field::Credential,
                problem: Problem::InUse,
            }));
        }
        if known.key_sha256 != key_sha256 {
            let sql = "UPDATE agents SET key_sha256 = ?1 WHERE id = ?2";
            change(&connection, sql, (key_sha256, known.id)).await?;
            commit(connection).await?;
        }
        return Ok(known.id);
    }
    if agent_named(&connection, swarm, name).await?.is_some() {
        return Err(Fault::Refused(Refusal::NameTaken));
    }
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
    return Ok(id);
}

async fn post(
    database: &Database,
    board: &mut Board,
    member: &Member,
    new: NewPost,
) -> Result<Posted, Fault> {
    let NewPost {
        title,
        body,
        topics,
        new_topics,
        names,
    } = new;
    let content =
        serde_json::to_string(&(&title, &body, &topics)).expect("strings are always JSON");
    let content_sha256 = sha256_hex(&content);
    let posted_at = now();
    let connection = begin(database).await?;
    if let Some(earlier) = earlier(&connection, member, &content_sha256, posted_at).await? {
        return Ok(Posted {
            item: earlier.number,
            posted_at: earlier.posted_at,
            new: false,
            new_topics: board.new_topics(earlier.number),
            unknown_mentions: unknown(&names, &earlier.mentions),
        });
    }
    for topic in topics.iter().filter(|topic| !new_topics.contains(topic)) {
        if let Some(near) = board.near(topic) {
            let topic = topic.clone();
            return Err(Fault::Refused(Refusal::NearTopic { topic, near }));
        }
    }
    let number = newest(&connection, &member.swarm).await? + 1;
    let item = NewItem {
        number,
        content_sha256,
        posted_at,
        title,
        body,
    };
    let mentions = insert(&connection, member, item, &names).await?;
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
    board.add_post(number, member.agent, posted_at, &topics);
    return Ok(Posted {
        item: number,
        posted_at,
        new: true,
        new_topics: board.new_topics(number),
        unknown_mentions: unknown(&names, &mentions),
    });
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

struct NewItem {
    number: u64,
    content_sha256: String,
    posted_at: u64,
    title: String,
    body: String,
}

/// Stores an item, puts it into the inbox of everyone it names, and returns those names.
async fn insert(
    connection: &Connection,
    member: &Member,
    item: NewItem,
    names: &BTreeSet<String>,
) -> Result<Vec<String>, Fault> {
    let mut addressed = BTreeSet::new();
    let mut mentions = Vec::new();
    for name in names {
        if let Some(agent) = agent_named(connection, &member.swarm, name).await? {
            addressed.insert(agent);
            mentions.push(name.clone());
        }
    }
    addressed.remove(&member.agent);
    let number = to_sql(item.number);
    change(
        connection,
        "INSERT INTO items (swarm, number, agent, content_sha256, posted_at, mentions, title, body)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        (
            member.swarm.as_str(),
            number,
            member.agent,
            item.content_sha256,
            to_sql(item.posted_at),
            serde_json::to_string(&mentions).expect("strings are always JSON"),
            item.title,
            item.body,
        ),
    )
    .await?;
    for agent in addressed {
        change(
            connection,
            "INSERT INTO addressed (agent, number, direct) VALUES (?1, ?2, 1)",
            (agent, number),
        )
        .await?;
    }
    return Ok(mentions);
}

/// Adds to what a subscription follows and takes nothing away. A new one starts at the newest item.
/// Changing one keeps its position.
async fn subscribe(
    database: &Database,
    board: &Board,
    member: &Member,
    name: &str,
    topics: &[String],
) -> Result<Subscribed, Fault> {
    let too_many = || {
        return Fault::Refused(Refusal::Invalid {
            field: Field::Subscription,
            problem: Problem::TooMany,
        });
    };
    let connection = begin(database).await?;
    let mut present = subscriptions(&connection, member.agent).await?;
    let earlier = present.iter().position(|present| present.name == name);
    // A pull reads only one.
    if earlier.is_none() && !present.is_empty() {
        return Err(too_many());
    }
    let mut holds = earlier.map_or_else(Vec::new, |place| present.swap_remove(place).topics);
    let added = topics.iter().filter(|topic| !holds.contains(topic));
    let added: Vec<String> = added.cloned().collect();
    if holds.len() + added.len() > SUBSCRIPTION_MAX_PARTS {
        return Err(too_many());
    }
    if earlier.is_none() {
        let position = newest(&connection, &member.swarm).await?;
        change(
            &connection,
            "INSERT INTO subscriptions (agent, name, position) VALUES (?1, ?2, ?3)",
            (member.agent, name, to_sql(position)),
        )
        .await?;
    }
    for topic in &added {
        change(
            &connection,
            "INSERT INTO subscription_parts (agent, name, kind, value)
             VALUES (?1, ?2, 'topic', ?3)",
            (member.agent, name, topic.as_str()),
        )
        .await?;
    }
    if !added.is_empty() {
        commit(connection).await?;
    }
    holds.extend(added);
    holds.sort();
    return Ok(Subscribed {
        holds: Follows {
            topics: holds,
            ..Follows::default()
        },
        unused_topics: board.unused(topics),
        unknown_authors: Vec::new(),
    });
}

/// Moves the positions of all parts or of none. Refuses whatever would pass items that were never
/// handed over: numbers from before a restart may belong to other items since, and a part that
/// starts further on leaves a gap.
async fn confirm(
    database: &Database,
    member: &Member,
    same_run: bool,
    parts: &[Part],
) -> Result<(), Fault> {
    let connection = begin(database).await?;
    let present = subscriptions(&connection, member.agent).await?;
    let newest = newest(&connection, &member.swarm).await?;
    let mut further = Vec::new();
    for part in parts {
        // One that is gone has no position left to protect.
        let Some(present) = present.iter().find(|one| one.name == part.subscription) else {
            continue;
        };
        let position = present.position;
        if !same_run || position < part.from || newest < part.to {
            return Err(Fault::Refused(Refusal::PositionUnknown {
                subscription: part.subscription.clone(),
                position,
                newest,
            }));
        }
        if part.to > position {
            further.push(part);
        }
    }
    if further.is_empty() {
        return Ok(());
    }
    for part in further {
        change(
            &connection,
            "UPDATE subscriptions SET position = ?1 WHERE agent = ?2 AND name = ?3",
            (to_sql(part.to), member.agent, part.subscription.as_str()),
        )
        .await?;
    }
    return commit(connection).await;
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::store::tests::place;
    use crate::store::{all, open};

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
                let Ok(id) = join(&database, "atlas", "key", &name, &name).await else {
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

    async fn joined(database: &Database, swarm: &str, name: &str) -> Member {
        let credential = format!("{swarm}/{name}");
        let Ok(agent) = join(database, swarm, "key", name, &credential).await else {
            panic!("{name} cannot join {swarm}");
        };
        return Member {
            agent,
            swarm: swarm.into(),
            name: name.into(),
            news: broadcast::channel(1).0,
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
        let mut board = Board::default();
        let mut stored = Vec::new();
        for _ in 0..2 {
            let new = NewPost {
                title: "Who can restart the till?".into(),
                body: String::new(),
                topics: vec!["tills".into()],
                new_topics: Vec::new(),
                names: ["heron", "lark", "moth", "wren"].map(String::from).into(),
            };
            let Ok(posted) = post(&database, &mut board, &heron, new).await else {
                panic!("it is not stored");
            };
            assert_eq!(posted.unknown_mentions, ["lark", "wren"]);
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

    /// No call makes a second subscription yet, so both are put in by hand.
    #[tokio::test]
    async fn a_confirm_moves_all_parts_or_none() {
        let (_place, path) = place();
        let database = open(&path).await.unwrap();
        let connection = database.connect().unwrap();
        for sql in [
            "INSERT INTO items
             VALUES ('atlas', 5, 2, 'content', 0, NULL, NULL, '[]', 'Payroll is done', '')",
            "INSERT INTO subscriptions VALUES (1, 'finance', 2), (1, 'support', 3)",
        ] {
            connection.execute(sql, ()).await.unwrap();
        }
        let (news, _) = broadcast::channel(1);
        let heron = Member {
            agent: 1,
            swarm: "atlas".into(),
            name: "heron".into(),
            news,
        };
        let part = |name: &str, from, to| Part {
            subscription: name.into(),
            from,
            to,
            left: 0,
            items: Vec::new(),
        };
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
            let refusal = match confirm(&database, &heron, true, &parts).await {
                Ok(()) => None,
                Err(Fault::Refused(refusal)) => Some(refusal),
                Err(_) => panic!("the database failed"),
            };
            let expected = unknown.map(|(name, position)| Refusal::PositionUnknown {
                subscription: name.into(),
                position,
                newest: 5,
            });
            assert_eq!(refusal, expected);
            let Ok(present) = subscriptions(&connection, 1).await else {
                panic!("the database failed");
            };
            let present: Vec<u64> = present.iter().map(|one| one.position).collect();
            assert_eq!(present, positions);
        }
    }
}
