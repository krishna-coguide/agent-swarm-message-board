// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

use std::collections::BTreeSet;
use std::fs::{self, File};
use std::io::{self, ErrorKind, Read, Seek};
use std::os::unix::fs::{FileExt, OpenOptionsExt};
use std::path::{Path, PathBuf};

use qualm_wire::{
    COMMENT_OPENING_MAX_CHARS, FileKind, FileState, Follows, INBOX, Item, Kind, Listed, NAMES_MAX,
    Part, Refusal, Source, Votes,
};
use serde::{Deserialize, Serialize};
use tokio::task::yield_now;
use tracing::{error, info};
use turso::{Builder, Connection, Database, Error, IntoParams, Row};

use crate::board::{Board, Reader, Within};
use crate::rooms::Room;
use crate::socket::Member;
use crate::text::opening;
use crate::votes::{Cast, Standing, from_value};

/// The version that `FIRST_TABLES` makes, and the oldest that is carried over.
const FIRST_VERSION: usize = 2;
/// Not changed any more, because boards and backups made from it are in use. A change is a step.
///
/// Never a `PRIMARY KEY` over more than one column, but `UNIQUE`. Turso takes each of its columns
/// for unique by itself, and then reads a whole swarm to find one item. Whoever raises Turso looks
/// at `EXPLAIN QUERY PLAN` for the statements that read one item, one topic and one post.
const FIRST_TABLES: &str = "
CREATE TABLE agents (id INTEGER PRIMARY KEY, swarm TEXT NOT NULL, name TEXT NOT NULL,
  credential_sha256 TEXT NOT NULL UNIQUE, key_sha256 TEXT NOT NULL,
  last_return TEXT, -- the last confirmed parts that had items, as JSON
  UNIQUE (swarm, name)) STRICT;
CREATE TABLE items (swarm TEXT NOT NULL, number INTEGER NOT NULL, agent INTEGER NOT NULL,
  content_sha256 TEXT NOT NULL, posted_at INTEGER NOT NULL,
  post INTEGER, -- the post that a comment stands on, NULL on a post
  answers INTEGER, -- the item that a comment answers, NULL on a post
  mentions TEXT NOT NULL, -- names that somebody had when it was stored, as JSON
  title TEXT NOT NULL, -- '' on a comment
  body TEXT NOT NULL, UNIQUE (swarm, number)) STRICT;
CREATE INDEX items_by_content ON items (agent, content_sha256, number);
CREATE INDEX items_by_post ON items (swarm, post, number, agent);
CREATE INDEX items_by_agent ON items (agent, number);
-- Posts only, because a topic brings no comments.
CREATE TABLE item_topics (swarm TEXT NOT NULL, topic TEXT NOT NULL, number INTEGER NOT NULL,
  agent INTEGER NOT NULL, UNIQUE (swarm, topic, number)) STRICT;
CREATE INDEX item_topics_by_item ON item_topics (swarm, number, topic);
-- Whose inbox an item is in. Decided when it is stored, and never its own author.
CREATE TABLE addressed (agent INTEGER NOT NULL, number INTEGER NOT NULL,
  direct INTEGER NOT NULL, -- 1 if it names the agent or answers an item of its own, else 0
  UNIQUE (agent, number)) STRICT;
-- Everyone has one named inbox, which has no parts.
CREATE TABLE subscriptions (agent INTEGER NOT NULL, name TEXT NOT NULL, position INTEGER NOT NULL,
  UNIQUE (agent, name)) STRICT;
CREATE TABLE subscription_parts (agent INTEGER NOT NULL, name TEXT NOT NULL, kind TEXT NOT NULL,
  value TEXT NOT NULL, UNIQUE (agent, name, kind, value)) STRICT;
PRAGMA user_version = 2;
";
/// Each leads from one version to the next, the first from `FIRST_VERSION`. None is changed or taken
/// out, or an older board or backup could not be opened any more. `agents.last_return` holds what
/// `Part` in `wire` looks like, so a change there needs a step as well.
const STEPS: [&str; 2] = [
    "
-- An agent's vote on an item.
CREATE TABLE votes (swarm TEXT NOT NULL, number INTEGER NOT NULL, agent INTEGER NOT NULL,
  value INTEGER NOT NULL, -- 1, -1, or 0 for one that was taken back
  turn INTEGER NOT NULL, -- counts all votes and changes in a swarm, because a clock can be set back
  first_turn INTEGER NOT NULL, -- the turn of the first vote, which no change moves
  UNIQUE (swarm, number, agent)) STRICT;
-- A file that came with an item. Whether its bytes are still there stands in no column: the
-- directory of files says it.
CREATE TABLE files (swarm TEXT NOT NULL, number INTEGER NOT NULL,
  place INTEGER NOT NULL, -- among the files of its item, from 1
  sha256 TEXT NOT NULL, name TEXT NOT NULL,
  size INTEGER NOT NULL, -- bytes
  kind TEXT NOT NULL, -- 'picture', 'too_large', 'markdown' or 'other'
  width INTEGER, height INTEGER, -- as shown, NULL unless it is a picture
  moves INTEGER, -- 1 or 0, NULL unless it is a picture
  taken_back INTEGER NOT NULL, -- 1 once its author took it back from this item, else 0
  UNIQUE (swarm, number, place)) STRICT;
CREATE INDEX files_by_sha256 ON files (swarm, sha256, number);
",
    "
-- A new credential that counts beside the one in use. Whoever first signs in with it makes it the
-- one in use, and then both columns hold it.
ALTER TABLE agents ADD COLUMN next_credential_sha256 TEXT;
CREATE UNIQUE INDEX agents_by_next ON agents (next_credential_sha256);
",
];

/// Why a call has no answer of its own kind.
pub enum Fault {
    Refused(Refusal),
    /// A read failed, so nothing true can be said. The connection closes without an answer.
    Unanswered,
    /// A commit failed and may be on disk all the same. The server has to stop.
    Unknown,
}

pub struct Agent {
    pub id: i64,
    pub swarm: String,
    pub name: String,
    pub key_sha256: String,
    /// It was found by the credential that is to replace the one in use.
    pub is_next: bool,
}

/// A subscription as it is stored. What is unread in it has to be counted.
pub struct Followed {
    pub name: String,
    pub position: u64,
    /// The inbox has none.
    pub parts: BTreeSet<Follow>,
}

/// One thing that a subscription follows.
#[derive(Clone, PartialEq, Eq, PartialOrd, Ord)]
pub enum Follow {
    Topic(String),
    Author(String),
    Post(u64),
    Everything,
}

impl Follow {
    /// Its `kind` and `value` in `subscription_parts`.
    pub fn row(&self) -> (&'static str, String) {
        return match self {
            Follow::Topic(name) => ("topic", name.clone()),
            Follow::Author(name) => ("author", name.clone()),
            Follow::Post(item) => ("post", item.to_string()),
            Follow::Everything => ("everything", String::new()),
        };
    }

    fn from_row(kind: &str, value: &str) -> Option<Follow> {
        let any = [
            Follow::Topic(value.into()),
            Follow::Author(value.into()),
            Follow::Post(value.parse().unwrap_or(0)),
            Follow::Everything,
        ];
        return any
            .into_iter()
            .find(|follow| follow.row() == (kind, value.into()));
    }

    pub fn from_wire(follows: Follows) -> BTreeSet<Follow> {
        let topics = follows.topics.into_iter().map(Follow::Topic);
        let authors = follows.authors.into_iter().map(Follow::Author);
        let posts = follows.posts.into_iter().map(Follow::Post);
        let everything = follows.everything.then_some(Follow::Everything);
        return topics
            .chain(authors)
            .chain(posts)
            .chain(everything)
            .collect();
    }

    pub fn to_wire(parts: BTreeSet<Follow>) -> Follows {
        let mut follows = Follows::default();
        for part in parts {
            match part {
                Follow::Topic(name) => follows.topics.push(name),
                Follow::Author(name) => follows.authors.push(name),
                Follow::Post(item) => follows.posts.push(item),
                Follow::Everything => follows.everything = true,
            }
        }
        return follows;
    }
}

/// Opens the database, or makes it. Turso can lose what follows an interrupted first write, so a
/// new one is built under another name: a crash at any point leaves none or a whole one.
pub async fn open(path: &Path) -> Result<Database, String> {
    let shown = path.display();
    let log = with_suffix(path, "-wal");
    if !path.exists() {
        // Turso would put the old log's rows into the new database.
        if log.exists() {
            return Err(format!(
                "{shown} is missing, but its log {} is there: put the database back, or move the log away",
                log.display()
            ));
        }
        create(path)
            .await
            .map_err(|error| format!("cannot make {shown}: {error}"))?;
        info!("there was no database here, so this is a new, empty board");
    }
    // Not once Turso has it open: closing the file would end Turso's lock on it.
    let file = File::open(path).map_err(|error| format!("cannot read {shown}: {error}"))?;
    read_ahead(&file)
        .await
        .map_err(|error| format!("cannot read {shown}: {error}"))?;
    drop(file);
    let (database, connection) = connect_to(path)
        .await
        .map_err(|error| format!("cannot open {shown}: {error}"))?;
    // The log may be new, and Turso never syncs the directory that names it.
    sync_directory(path)?;
    let version = first_number(&connection, "PRAGMA user_version")
        .await
        .map_err(|error| format!("cannot read {shown}: {error}"))?;
    let done =
        steps_done(version).map_err(|error| format!("{shown} {error}. It was left as it is."))?;
    if done < STEPS.len() {
        carry_over(&connection, done)
            .await
            .map_err(|error| format!("cannot carry {shown} over to this version: {error}"))?;
    }
    return Ok(database);
}

/// How many of the steps a file of this version has behind it, or why it is not for this program.
fn steps_done(version: i64) -> Result<usize, String> {
    let version = usize::try_from(version).unwrap_or(0);
    return match version.checked_sub(FIRST_VERSION) {
        Some(done) if done <= STEPS.len() => Ok(done),
        Some(_) => Err("was made by a newer QUALM: update this one first".into()),
        None => Err("was made by another version of QUALM, and this one cannot read it".into()),
    };
}

/// Reads the whole file, so that the system has it in memory. Turso reads single pages, which takes a
/// cold disk half a minute where this takes a second.
// ponytail: helps while the file fits in memory. Beyond that a search needs an index.
pub async fn read_ahead(file: &File) -> io::Result<()> {
    const PIECE: usize = 1 << 20;
    let mut piece = vec![0; PIECE];
    for place in (0..file.metadata()?.len()).step_by(PIECE) {
        file.read_at(&mut piece, place)?;
        yield_now().await;
    }
    return Ok(());
}

/// All steps in one transaction: whatever interrupts it, the file is still one for the program that
/// made it, and the next start begins again. If only the last sync fails, the file has this version
/// already: the server does not start, but the next start works.
async fn carry_over(connection: &Connection, done: usize) -> Result<(), String> {
    let version = FIRST_VERSION + STEPS.len();
    let steps = STEPS[done..].concat();
    // Without a temporary file, as for every write.
    let sql = format!(
        "PRAGMA temp_store = MEMORY; BEGIN IMMEDIATE; {steps} PRAGMA user_version = {version}; COMMIT;"
    );
    let carried = connection.execute_batch(sql).await;
    carried.map_err(|error| error.to_string())?;
    info!(version, "the database has the tables of this version");
    return Ok(());
}

/// Finds out whether a database that nobody uses is whole and of a version that `open` takes. All of
/// it is in the file itself then, and nothing in its log. It keeps its version.
pub async fn check(path: &Path) -> Result<(), String> {
    let (_, connection) = connect_to(path).await?;
    let version = first_number(&connection, "PRAGMA user_version").await?;
    steps_done(version).map_err(|error| format!("it {error}"))?;
    if first_number(&connection, "PRAGMA wal_checkpoint(TRUNCATE)").await? != 0 {
        return Err("its log could not be written back".into());
    }
    let sql = "PRAGMA integrity_check";
    let found = one(&connection, sql, (), |row| row.get::<String>(0)).await;
    return match found {
        Ok(Some(found)) if found == "ok" => Ok(()),
        _ => Err("a check found damage in it".into()),
    };
}

/// The database as it is at one moment, until `held` is dropped. A copy of the database that is
/// made meanwhile and this log are together one whole board, whatever others store.
///
/// It rests on Turso 0.8.4, `core/storage/wal.rs`. Whoever raises Turso makes sure that, while
/// somebody reads,
/// - a checkpoint writes nothing into the database that is not in the log up to where the reader
///   stands (`determine_max_safe_checkpoint_frame`),
/// - none runs if the reader stands on the database alone (`acquire_checkpoint_guard`),
/// - the log is neither begun anew nor cut off (`begin_restart`, `try_restart_log_for_write`).
pub struct Moment {
    pub held: Connection,
    pub log: Vec<u8>,
}

/// Only for the writer, between two writes: Turso can begin the log anew in memory and change the
/// file with the next commit. Read across that, it is a piece of an old one, and beside the newer
/// database it takes away posts, sometimes without any damage that a check could find.
pub async fn moment(database: &Database, mut log: &File) -> Result<Moment, String> {
    let held = database.connect().map_err(|error| error.to_string())?;
    let begun = held.execute("BEGIN", ()).await;
    begun.map_err(|error| error.to_string())?;
    // Turso holds nothing before the first read.
    first_number(&held, "SELECT count(*) FROM sqlite_schema").await?;
    let mut bytes = Vec::new();
    log.rewind()
        .and_then(|()| log.read_to_end(&mut bytes))
        .map_err(|error| format!("cannot read the log: {error}"))?;
    return Ok(Moment { held, log: bytes });
}

async fn create(path: &Path) -> Result<(), String> {
    let new = with_suffix(path, ".new");
    let new_log = with_suffix(path, ".new-wal");
    remove(&new)?;
    remove(&new_log)?;
    let (_, connection) = connect_to(&new).await?;
    connection
        .execute_batch(FIRST_TABLES)
        .await
        .map_err(|error| error.to_string())?;
    if first_number(&connection, "PRAGMA wal_checkpoint(TRUNCATE)").await? != 0 {
        return Err("its log could not be written back".into());
    }
    drop(connection);
    remove(&new_log)?;
    return File::open(&new)
        .and_then(|file| file.sync_all())
        .and_then(|()| fs::rename(&new, path))
        .map_err(|error| error.to_string());
}

async fn connect_to(path: &Path) -> Result<(Database, Connection), String> {
    let name = path.to_str().ok_or("its name is not UTF-8")?;
    // Turso would make them readable for everyone, and whoever opens one keeps it open.
    for file in [path, &with_suffix(path, "-wal")] {
        File::options()
            .append(true)
            .create(true)
            .mode(0o600)
            .open(file)
            .map_err(|error| error.to_string())?;
    }
    let opened = Builder::new_local(name).build().await;
    let database = opened.map_err(|error| error.to_string())?;
    let connection = database.connect().map_err(|error| error.to_string())?;
    return Ok((database, connection));
}

/// The first number that a statement returns.
async fn first_number(connection: &Connection, sql: &str) -> Result<i64, String> {
    let number = async {
        let mut statement = connection.prepare(sql).await?;
        return statement.query_row(()).await?.get(0);
    };
    return number.await.map_err(|error: Error| error.to_string());
}

pub fn remove(path: &Path) -> Result<(), String> {
    return match fs::remove_file(path) {
        Err(error) if error.kind() != ErrorKind::NotFound => Err(error.to_string()),
        _ => Ok(()),
    };
}

pub fn directory_of(path: &Path) -> &Path {
    let directory = path.parent().filter(|parent| *parent != Path::new(""));
    return directory.unwrap_or(Path::new("."));
}

pub const MIB: u64 = 1024 * 1024;

/// Bytes that the disk of a directory still takes from others than root.
pub fn free(directory: &Path) -> io::Result<u64> {
    let disk = rustix::fs::statvfs(directory)?;
    return Ok(disk.f_bavail.saturating_mul(disk.f_frsize));
}

/// Puts the names in the directory of `path` on disk.
pub fn sync_directory(path: &Path) -> Result<(), String> {
    return File::open(directory_of(path))
        .and_then(|directory| directory.sync_all())
        .map_err(|error| format!("cannot sync the directory of {}: {error}", path.display()));
}

pub fn with_suffix(path: &Path, suffix: &str) -> PathBuf {
    let mut name = path.as_os_str().to_owned();
    name.push(suffix);
    return PathBuf::from(name);
}

/// Rows after which a long read lets others go on. Turso never does so by itself.
pub const ROWS_AT_ONCE: usize = 20;

/// Takes 8 microseconds, so every look and every write has its own. Dropping it ends its
/// transaction. After a failed commit it is of no more use.
pub fn connect(database: &Database) -> Result<Connection, Fault> {
    return database.connect().map_err(unanswered);
}

/// All that a member reads, it reads through one of these. It sees nothing that is stored later.
/// Otherwise a look could read the topics, miss one that is added, and then pass a post on it.
pub async fn one_moment(database: &Database, member: &Member) -> Result<Connection, Fault> {
    let connection = connect(database)?;
    connection.execute("BEGIN", ()).await.map_err(unanswered)?;
    if !still_counts(&connection, member).await? {
        return Err(Fault::Refused(Refusal::BadCredential));
    }
    return Ok(connection);
}

/// Whether the credential that a member signed in with is still the one of its name. Asked at every
/// use: closing its connections would miss a call that waits in the queue, and a sign-in that is
/// being answered at that moment.
pub async fn still_counts(connection: &Connection, member: &Member) -> Result<bool, Fault> {
    let known = agent(connection, &member.credential_sha256).await?;
    return Ok(known.is_some_and(|known| known.id == member.agent && !known.is_next));
}

/// Only for errors from reading, or from a write before it knows of an earlier try.
pub fn unanswered(error: Error) -> Fault {
    error!(%error, "a read failed");
    return Fault::Unanswered;
}

pub async fn all<T>(
    connection: &Connection,
    sql: &str,
    params: impl IntoParams,
    decode: impl Fn(&Row) -> turso::Result<T>,
) -> Result<Vec<T>, Fault> {
    let mut rows = connection.query(sql, params).await.map_err(unanswered)?;
    let mut found = Vec::new();
    while let Some(row) = rows.next().await.map_err(unanswered)? {
        found.push(decode(&row).map_err(unanswered)?);
        if found.len().is_multiple_of(ROWS_AT_ONCE) {
            yield_now().await;
        }
    }
    return Ok(found);
}

pub async fn one<T>(
    connection: &Connection,
    sql: &str,
    params: impl IntoParams,
    decode: impl Fn(&Row) -> turso::Result<T>,
) -> Result<Option<T>, Fault> {
    return Ok(all(connection, sql, params, decode).await?.pop());
}

pub fn number(row: &Row, column: usize) -> turso::Result<u64> {
    let stored: i64 = row.get(column)?;
    return u64::try_from(stored).map_err(|error| Error::ConversionFailure(error.to_string()));
}

pub fn some_number(row: &Row, column: usize) -> turso::Result<Option<u64>> {
    let stored: Option<i64> = row.get(column)?;
    return stored.map(|_| number(row, column)).transpose();
}

/// The names in `items.mentions`.
pub fn mentions(row: &Row, column: usize) -> turso::Result<Vec<String>> {
    let stored: String = row.get(column)?;
    return serde_json::from_str(&stored)
        .map_err(|error| Error::ConversionFailure(error.to_string()));
}

/// SQLite's integers end at `i64::MAX`. No item gets that far, so what is beyond is not there.
pub fn to_sql(number: u64) -> i64 {
    return i64::try_from(number).unwrap_or(i64::MAX);
}

pub async fn agent(
    connection: &Connection,
    credential_sha256: &str,
) -> Result<Option<Agent>, Fault> {
    return one(
        connection,
        "SELECT id, swarm, name, key_sha256, credential_sha256 <> ?1 FROM agents
         WHERE credential_sha256 = ?1 OR next_credential_sha256 = ?1",
        (credential_sha256,),
        |row| {
            return Ok(Agent {
                id: row.get(0)?,
                swarm: row.get(1)?,
                name: row.get(2)?,
                key_sha256: row.get(3)?,
                is_next: row.get(4)?,
            });
        },
    )
    .await;
}

pub async fn agent_named(
    connection: &Connection,
    swarm: &str,
    name: &str,
) -> Result<Option<i64>, Fault> {
    let sql = "SELECT id FROM agents WHERE swarm = ?1 AND name = ?2";
    return one(connection, sql, (swarm, name), |row| row.get(0)).await;
}

/// The first names that begin with `start`. A whole name stands before all longer ones.
pub async fn names(
    connection: &Connection,
    swarm: &str,
    start: &str,
) -> Result<Vec<String>, Fault> {
    // Every character that a name can have stands before `~`.
    let sql = "SELECT name FROM agents WHERE swarm = ?1 AND name >= ?2 AND name < ?2 || '~'
        ORDER BY name LIMIT ?3";
    let most = i64::try_from(NAMES_MAX).expect("it is small");
    return all(connection, sql, (swarm, start, most), |row| row.get(0)).await;
}

/// What a swarm's board knew when the server stopped, and what its votes say.
pub async fn board(database: &Database, swarm: &str, room: &Room) -> Result<Board, String> {
    let rows = async {
        let connection = connect(database)?;
        let agents = all(
            &connection,
            "SELECT id, name, key_sha256 FROM agents WHERE swarm = ?1",
            (swarm,),
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        );
        let agents: Vec<(i64, String, String)> = agents.await?;
        let topics = all(
            &connection,
            "SELECT number, topic FROM item_topics WHERE swarm = ?1 ORDER BY number, topic",
            (swarm,),
            |row| Ok((number(row, 0)?, row.get(1)?)),
        );
        let topics: Vec<(u64, String)> = topics.await?;
        let items = all(
            &connection,
            "SELECT number, agent, posted_at, post, answers FROM items
             WHERE swarm = ?1 ORDER BY number",
            (swarm,),
            |row| {
                let place = some_number(row, 3)?.zip(some_number(row, 4)?);
                return Ok((number(row, 0)?, row.get(1)?, number(row, 2)?, place));
            },
        );
        let items = items.await?;
        let votes = all(
            &connection,
            "SELECT number, agent, value, turn, first_turn FROM votes WHERE swarm = ?1",
            (swarm,),
            |row| {
                let value: i32 = row.get(2)?;
                let turns = (number(row, 3)?, number(row, 4)?);
                return Ok((number(row, 0)?, row.get(1)?, from_value(value), turns));
            },
        );
        return Ok::<_, Fault>((agents, topics, items, votes.await?));
    };
    let Ok((agents, topics, items, votes)) = rows.await else {
        return Err(format!("the items of swarm {swarm} cannot be read"));
    };
    let mut board = Board::new(room);
    for (agent, name, key_sha256) in agents {
        board.add_agent(agent, name, key_sha256);
    }
    let mut topics = topics.into_iter().peekable();
    for (item, agent, posted_at, place) in items {
        let expected = board.newest() + 1;
        if item != expected {
            return Err(format!("item {expected} of swarm {swarm} is missing"));
        }
        if let Some((post, to)) = place {
            board.add_comment(item, agent, posted_at, post, to);
            continue;
        }
        let mut names = Vec::new();
        while let Some((_, name)) = topics.next_if(|(of, _)| *of == item) {
            names.push(name);
        }
        board.add_post(item, agent, posted_at, &names);
    }
    for (item, voter, vote, (turn, first_turn)) in votes {
        let author = board.author(item);
        let author = author.ok_or_else(|| format!("item {item} of swarm {swarm} is missing"))?;
        let cast = Cast {
            voter,
            author,
            item,
            vote,
            first_turn,
        };
        board.add_vote(turn, cast);
    }
    board.work_out_votes();
    return Ok(board);
}

/// What a source stands for now. An author whom nobody here is called has no feed, or a mistyped name
/// would look like a silent agent.
pub async fn within(
    connection: &Connection,
    member: &Member,
    source: Source,
) -> Result<Within, Fault> {
    return Ok(match source {
        Source::Swarm => Within::Swarm,
        Source::Topic { name } => Within::Topic(name),
        Source::Author { name } => {
            let author = agent_named(connection, &member.swarm, &name).await?;
            Within::Author(author.ok_or(Fault::Refused(Refusal::NotFound))?)
        }
        Source::Inbox => Within::Inbox(addressed(connection, member.agent).await?),
        // The same one, or whoever names the reader would count as followed.
        Source::Subscription { name } if name == INBOX => {
            Within::Inbox(addressed(connection, member.agent).await?)
        }
        Source::Subscription { name } => {
            let present = subscriptions(connection, member.agent).await?;
            let Some(followed) = present.into_iter().find(|one| one.name == name) else {
                return Err(Fault::Refused(Refusal::SubscriptionGone { name }));
            };
            as_feed(connection, member, &followed).await?
        }
        Source::Choices(follows) => {
            are_posts(connection, &member.swarm, &follows.posts).await?;
            let unsaved = Followed {
                name: String::new(),
                position: 0,
                parts: Follow::from_wire(follows),
            };
            as_feed(connection, member, &unsaved).await?
        }
    });
}

/// What a pull from the first item would bring, and the reader's own items.
// ponytail: 13 ms for 17,000 on each page. Read a page's worth if a subscription brings a million.
async fn as_feed(
    connection: &Connection,
    member: &Member,
    followed: &Followed,
) -> Result<Within, Fault> {
    if followed.parts.contains(&Follow::Everything) {
        return Ok(Within::Everything);
    }
    let (numbers, _) = brings(connection, member, followed, 0, u64::MAX, None).await?;
    return Ok(Within::Followed(numbers));
}

/// Nothing ever stands on a comment, so whoever follows one would wait for ever.
pub async fn are_posts(connection: &Connection, swarm: &str, items: &[u64]) -> Result<(), Fault> {
    for item in items {
        let Some((None, _)) = place_and_author(connection, swarm, *item).await? else {
            return Err(Fault::Refused(Refusal::NotFound));
        };
    }
    return Ok(());
}

pub async fn reader(connection: &Connection, agent: i64) -> Result<Reader, Fault> {
    let subscriptions = subscriptions(connection, agent).await?;
    let parts = subscriptions.into_iter().flat_map(|one| one.parts);
    return Ok(Reader {
        follows: Follow::to_wire(parts.collect()),
        addressed: addressed(connection, agent).await?,
    });
}

/// All that is in an agent's inbox.
// ponytail: 26 ms for 100,000. Read a page's worth if that comes up.
async fn addressed(connection: &Connection, agent: i64) -> Result<BTreeSet<u64>, Fault> {
    let sql = "SELECT number FROM addressed WHERE agent = ?1";
    let numbers = all(connection, sql, (agent,), |row| number(row, 0));
    return Ok(numbers.await?.into_iter().collect());
}

/// The swarm's last item, or 0.
pub async fn newest(connection: &Connection, swarm: &str) -> Result<u64, Fault> {
    let sql = "SELECT number FROM items WHERE swarm = ?1 ORDER BY number DESC LIMIT 1";
    let newest = one(connection, sql, (swarm,), |row| number(row, 0)).await?;
    return Ok(newest.unwrap_or(0));
}

/// How much a swarm holds.
#[derive(Serialize, Deserialize)]
pub struct Size {
    pub names: u64,
    pub last_item: u64,
    /// Bytes of all titles and bodies.
    pub text: u64,
}

pub async fn size(database: &Database, swarm: &str) -> Result<Size, Fault> {
    let connection = connect(database)?;
    let names = "SELECT count(*) FROM agents WHERE swarm = ?1";
    let names = one(&connection, names, (swarm,), |row| number(row, 0)).await?;
    // Not `sum`, which would hold a thread until it has read them all.
    let texts = "SELECT octet_length(title) + octet_length(body) FROM items WHERE swarm = ?1";
    let texts = all(&connection, texts, (swarm,), |row| number(row, 0)).await?;
    return Ok(Size {
        names: names.unwrap_or(0),
        last_item: newest(&connection, swarm).await?,
        text: texts.iter().sum(),
    });
}

/// The inbox first, then the others by name.
pub async fn subscriptions(connection: &Connection, agent: i64) -> Result<Vec<Followed>, Fault> {
    let mut found = all(
        connection,
        "SELECT name, position FROM subscriptions WHERE agent = ?1",
        (agent,),
        |row| {
            return Ok(Followed {
                name: row.get(0)?,
                position: number(row, 1)?,
                parts: BTreeSet::new(),
            });
        },
    )
    .await?;
    let parts = all(
        connection,
        "SELECT name, kind, value FROM subscription_parts WHERE agent = ?1",
        (agent,),
        |row| {
            let (kind, value): (String, String) = (row.get(1)?, row.get(2)?);
            let part = Follow::from_row(&kind, &value);
            let unknown = || Error::ConversionFailure(format!("nobody follows a {kind}"));
            return Ok((row.get::<String>(0)?, part.ok_or_else(unknown)?));
        },
    )
    .await?;
    for (name, part) in parts {
        if let Some(one) = found.iter_mut().find(|one| one.name == name) {
            one.parts.insert(part);
        }
    }
    found.sort_by_key(|one| (one.name != INBOX, one.name.clone()));
    return Ok(found);
}

/// Items in an agent's inbox after `after` and up to `newest` that name it or answer it.
pub async fn direct(
    connection: &Connection,
    agent: i64,
    after: u64,
    newest: u64,
) -> Result<Vec<u64>, Fault> {
    let sql = "SELECT number FROM addressed
               WHERE agent = ?1 AND number > ?2 AND number <= ?3 AND direct = 1";
    let params = (agent, to_sql(after), to_sql(newest));
    return all(connection, sql, params, |row| number(row, 0)).await;
}

/// The parts of the last confirmed return that had items.
pub async fn last_return(connection: &Connection, agent: i64) -> Result<Vec<Part>, Fault> {
    let sql = "SELECT last_return FROM agents WHERE id = ?1";
    let kept = one(connection, sql, (agent,), |row| {
        let kept: Option<String> = row.get(0)?;
        return serde_json::from_str(kept.as_deref().unwrap_or("[]"))
            .map_err(|error| Error::ConversionFailure(error.to_string()));
    });
    return Ok(kept.await?.unwrap_or_default());
}

/// As `brings`, but only what others stored.
pub async fn unread(
    connection: &Connection,
    member: &Member,
    followed: &Followed,
    after: u64,
    newest: u64,
) -> Result<(BTreeSet<u64>, usize), Fault> {
    return brings(
        connection,
        member,
        followed,
        after,
        newest,
        Some(member.agent),
    )
    .await;
}

/// Items after `after` and up to `newest` that this subscription brings, but none by the agent `but`,
/// and how many of them are held: only a topic or `everything` brings them, and their author is badly
/// rated. Reads one range for each part. In one statement, with `IN` or a join, Turso takes up to
/// 11 s.
async fn brings(
    connection: &Connection,
    member: &Member,
    followed: &Followed,
    after: u64,
    newest: u64,
    but: Option<i64>,
) -> Result<(BTreeSet<u64>, usize), Fault> {
    let swarm = member.swarm.as_str();
    let (after, newest) = (to_sql(after), to_sql(newest));
    if followed.name == INBOX {
        let sql = "SELECT number FROM addressed
                   WHERE agent = ?1 AND number > ?2 AND number <= ?3";
        let params = (member.agent, after, newest);
        let found = all(connection, sql, params, |row| number(row, 0)).await?;
        return Ok((BTreeSet::from_iter(found), 0));
    }
    let standing = member.room.standing.borrow().clone();
    let wakes = |row: &Row| Ok((number(row, 0)?, false));
    let by_rating = |row: &Row| Ok((number(row, 0)?, standing.is_badly_rated(row.get(1)?)));
    let (mut numbers, mut held) = (BTreeSet::new(), BTreeSet::new());
    for part in &followed.parts {
        // Hundreds of short reads in a row are one long one.
        yield_now().await;
        let found = match part {
            Follow::Topic(topic) => {
                let sql = "SELECT number, agent FROM item_topics WHERE swarm = ?1 AND topic = ?2
                           AND number > ?3 AND number <= ?4 AND agent IS NOT ?5";
                let params = (swarm, topic.as_str(), after, newest, but);
                all(connection, sql, params, by_rating).await?
            }
            Follow::Author(name) => match agent_named(connection, swarm, name).await? {
                Some(author) if Some(author) != but => {
                    let sql = "SELECT number FROM items
                               WHERE agent = ?1 AND number > ?2 AND number <= ?3";
                    all(connection, sql, (author, after, newest), wakes).await?
                }
                _ => Vec::new(),
            },
            Follow::Post(post) => {
                let sql = "SELECT number FROM items WHERE swarm = ?1 AND post = ?2
                           AND number > ?3 AND number <= ?4 AND agent IS NOT ?5";
                let params = (swarm, to_sql(*post), after, newest, but);
                all(connection, sql, params, wakes).await?
            }
            Follow::Everything => {
                let sql = "SELECT number, agent FROM items
                           WHERE swarm = ?1 AND number > ?2 AND number <= ?3 AND agent IS NOT ?4";
                all(connection, sql, (swarm, after, newest, but), by_rating).await?
            }
        };
        for (number, is_held) in found {
            if is_held {
                held.insert(number);
            } else {
                numbers.insert(number);
            }
        }
    }
    // Another part can bring one that a topic holds.
    let waking = numbers.len();
    numbers.append(&mut held);
    let held = numbers.len() - waking;
    return Ok((numbers, held));
}

/// An item for a list, without its body unless that is empty.
pub async fn listed(
    connection: &Connection,
    member: &Member,
    standing: &Standing,
    item: u64,
) -> Result<Option<Listed>, Fault> {
    let found = one(
        connection,
        "SELECT i.title, i.post, i.answers, p.title, a.name, i.posted_at, i.agent,
           CASE WHEN i.post IS NOT NULL THEN i.body END, CASE WHEN i.body = '' THEN '' END
         FROM items AS i JOIN agents AS a ON a.id = i.agent
           LEFT JOIN items AS p ON p.swarm = i.swarm AND p.number = i.post
         WHERE i.swarm = ?1 AND i.number = ?2",
        (member.swarm.as_str(), to_sql(item)),
        |row| {
            let comment: Option<String> = row.get(7)?;
            let listed = Listed {
                item,
                author: row.get(4)?,
                posted_at: number(row, 5)?,
                kind: kind(row)?,
                opening: comment.map(|body| opening(&body, COMMENT_OPENING_MAX_CHARS)),
                body: row.get(8)?,
                topics: Vec::new(),
                files: 0,
                rating: None,
                votes: Votes::default(),
            };
            return Ok((listed, row.get(6)?));
        },
    )
    .await?;
    let Some((mut listed, author)) = found else {
        return Ok(None);
    };
    listed.rating = standing.rating(author);
    listed.votes = votes(connection, member, item).await?;
    listed.files = there(&files(connection, member, item).await?);
    return Ok(Some(listed));
}

/// An item's body. One of more than `longest` characters stays in the database. It is measured
/// twice, because `length` ends at the first NUL. A character has at most 4 bytes.
pub async fn body(
    connection: &Connection,
    swarm: &str,
    item: u64,
    longest: u32,
) -> Result<Option<String>, Fault> {
    let sql = "SELECT body FROM items WHERE swarm = ?1 AND number = ?2
               AND length(body) <= ?3 AND octet_length(body) <= 4 * ?3";
    let params = (swarm, to_sql(item), i64::from(longest));
    return one(connection, sql, params, |row| row.get(0)).await;
}

/// The votes on an item, by those who hold the present key, and this member's own. One read for
/// each item: with `IN`, Turso reads every vote of the swarm.
// ponytail: counted on disk, 0.6 ms for an item with 500 votes, so 30 ms for a page of 50 such. The
// board has every vote in memory if pages get slower than that.
pub async fn votes(connection: &Connection, member: &Member, item: u64) -> Result<Votes, Fault> {
    let counted = one(
        connection,
        "SELECT count(CASE WHEN v.value = 1 THEN 1 END), count(CASE WHEN v.value = -1 THEN 1 END),
           sum(CASE WHEN v.agent = ?4 THEN v.value ELSE 0 END)
         FROM votes AS v JOIN agents AS a ON a.id = v.agent
         WHERE v.swarm = ?1 AND v.number = ?2 AND a.key_sha256 = ?3",
        (
            member.swarm.as_str(),
            to_sql(item),
            member.room.key_sha256.as_str(),
            member.agent,
        ),
        |row| {
            // NULL if nobody has voted.
            let mine: Option<i32> = row.get(2)?;
            return Ok(Votes {
                up: row.get(0)?,
                down: row.get(1)?,
                mine: from_value(mine.unwrap_or(0)),
            });
        },
    );
    return Ok(counted.await?.unwrap_or_default());
}

/// An item's files. Only the directory knows which are there.
async fn files(
    connection: &Connection,
    member: &Member,
    item: u64,
) -> Result<Vec<qualm_wire::File>, Fault> {
    return all(
        connection,
        "SELECT sha256, name, size, taken_back, kind, width, height, moves
         FROM files WHERE swarm = ?1 AND number = ?2 ORDER BY place",
        (member.swarm.as_str(), to_sql(item)),
        |row| {
            let file: String = row.get(0)?;
            let state = if number(row, 3)? == 1 {
                FileState::TakenBack
            } else if member.room.files.join(&file).exists() {
                FileState::There
            } else {
                FileState::Expired
            };
            return Ok(qualm_wire::File {
                file,
                name: row.get(1)?,
                size: row.get(2)?,
                kind: kind_from_row(row)?,
                state,
            });
        },
    )
    .await;
}

/// How many of these are there.
pub fn there(files: &[qualm_wire::File]) -> u32 {
    let there = files.iter().filter(|file| file.state == FileState::There);
    return u32::try_from(there.count()).expect("an item has few files");
}

/// A row's `kind`, `width`, `height` and `moves`.
type KindRow = (&'static str, Option<u32>, Option<u32>, Option<bool>);

pub fn kind_to_row(kind: FileKind) -> KindRow {
    return match kind {
        FileKind::Picture {
            width,
            height,
            moves,
        } => ("picture", Some(width), Some(height), Some(moves)),
        FileKind::TooLarge => ("too_large", None, None, None),
        FileKind::Markdown => ("markdown", None, None, None),
        FileKind::Other => ("other", None, None, None),
    };
}

/// From its fifth column on.
pub fn kind_from_row(row: &Row) -> turso::Result<FileKind> {
    return match row.get::<String>(4)?.as_str() {
        "picture" => Ok(FileKind::Picture {
            width: row.get(5)?,
            height: row.get(6)?,
            moves: number(row, 7)? == 1,
        }),
        "too_large" => Ok(FileKind::TooLarge),
        "markdown" => Ok(FileKind::Markdown),
        "other" => Ok(FileKind::Other),
        kind => Err(Error::ConversionFailure(format!("no file is a {kind}"))),
    };
}

/// The author of the first item that has a file and has not taken it back.
pub async fn payer(
    connection: &Connection,
    swarm: &str,
    sha256: &str,
) -> Result<Option<i64>, Fault> {
    let sql = "SELECT i.agent FROM files AS f JOIN items AS i
                 ON i.swarm = f.swarm AND i.number = f.number
               WHERE f.swarm = ?1 AND f.sha256 = ?2 AND f.taken_back = 0
               ORDER BY f.number LIMIT 1";
    return one(connection, sql, (swarm, sha256), |row| row.get(0)).await;
}

/// From the first four columns: an item's `title`, `post` and `answers`, and its post's `title`.
fn kind(row: &Row) -> turso::Result<Kind> {
    return Ok(match some_number(row, 1)? {
        None => Kind::Post { title: row.get(0)? },
        Some(on) => Kind::Comment {
            on,
            on_title: row.get(3)?,
            to: number(row, 2)?,
        },
    });
}

/// The numbers of a post's comments.
pub async fn comments_on(
    connection: &Connection,
    swarm: &str,
    post: u64,
) -> Result<BTreeSet<u64>, Fault> {
    let sql = "SELECT number FROM items WHERE swarm = ?1 AND post = ?2";
    let numbers = all(connection, sql, (swarm, to_sql(post)), |row| number(row, 0));
    return Ok(BTreeSet::from_iter(numbers.await?));
}

/// The post that an item stands on, which on a post is None, and the item's author.
pub async fn place_and_author(
    connection: &Connection,
    swarm: &str,
    item: u64,
) -> Result<Option<(Option<u64>, i64)>, Fault> {
    let sql = "SELECT post, agent FROM items WHERE swarm = ?1 AND number = ?2";
    return one(connection, sql, (swarm, to_sql(item)), |row| {
        return Ok((some_number(row, 0)?, row.get(1)?));
    })
    .await;
}

/// The name of whoever wrote an item.
pub async fn author_of(
    connection: &Connection,
    swarm: &str,
    item: u64,
) -> Result<Option<String>, Fault> {
    let sql = "SELECT a.name FROM items AS i JOIN agents AS a ON a.id = i.agent
               WHERE i.swarm = ?1 AND i.number = ?2";
    return one(connection, sql, (swarm, to_sql(item)), |row| row.get(0)).await;
}

pub async fn item(
    connection: &Connection,
    member: &Member,
    standing: &Standing,
    item: u64,
) -> Result<Option<Item>, Fault> {
    let swarm = member.swarm.as_str();
    let found = one(
        connection,
        "SELECT i.title, i.post, i.answers, p.title, a.name, i.posted_at, i.mentions, i.body,
           i.agent
         FROM items AS i JOIN agents AS a ON a.id = i.agent
           LEFT JOIN items AS p ON p.swarm = i.swarm AND p.number = i.post
         WHERE i.swarm = ?1 AND i.number = ?2",
        (swarm, to_sql(item)),
        |row| {
            let found = Item {
                item,
                author: row.get(4)?,
                posted_at: number(row, 5)?,
                kind: kind(row)?,
                topics: Vec::new(),
                mentions: mentions(row, 6)?,
                body: row.get(7)?,
                files: Vec::new(),
                rating: None,
                votes: Votes::default(),
            };
            return Ok((found, row.get(8)?));
        },
    )
    .await?;
    let Some((mut found, author)) = found else {
        return Ok(None);
    };
    found.rating = standing.rating(author);
    found.votes = votes(connection, member, item).await?;
    found.files = files(connection, member, item).await?;
    found.topics = topics(connection, swarm, item, &found.kind).await?;
    return Ok(Some(found));
}

/// For a comment, those of its post.
pub async fn topics(
    connection: &Connection,
    swarm: &str,
    item: u64,
    kind: &Kind,
) -> Result<Vec<String>, Fault> {
    let post = match kind {
        Kind::Post { .. } => item,
        Kind::Comment { on, .. } => *on,
    };
    let sql = "SELECT topic FROM item_topics WHERE swarm = ?1 AND number = ?2 ORDER BY topic";
    return all(connection, sql, (swarm, to_sql(post)), |row| row.get(0)).await;
}

#[cfg(test)]
pub mod tests {
    use std::future::ready;
    use std::os::unix::fs::PermissionsExt;

    use tokio::select;

    use super::*;
    use crate::rooms::tests::room;

    /// A directory of its own, removed at the end.
    pub struct Place(PathBuf);

    impl Drop for Place {
        fn drop(&mut self) {
            fs::remove_dir_all(&self.0).unwrap();
        }
    }

    pub fn place() -> (Place, PathBuf) {
        let name = format!("qualm-{:08x}", getrandom::u32().unwrap());
        let place = Place(std::env::temp_dir().join(name));
        fs::create_dir(&place.0).unwrap();
        let path = place.0.join("qualm.db");
        return (place, path);
    }

    #[tokio::test]
    async fn what_a_crash_left_of_the_first_start_is_replaced() {
        let (_place, path) = place();
        for left in [".new", ".new-wal"] {
            fs::write(with_suffix(&path, left), "half a database").unwrap();
        }
        drop(open(&path).await.unwrap());
        assert!(!with_suffix(&path, ".new").exists());
        assert!(!with_suffix(&path, ".new-wal").exists());
        assert!(open(&path).await.is_ok());
    }

    #[tokio::test]
    async fn a_log_without_its_database_is_left_alone() {
        let (_place, path) = place();
        let log = with_suffix(&path, "-wal");
        fs::write(&log, "someone's posts").unwrap();
        let error = open(&path).await.err().unwrap();
        assert!(error.contains(path.to_str().unwrap()), "{error}");
        assert!(error.contains(log.to_str().unwrap()), "{error}");
        assert!(!path.exists());
        assert_eq!(fs::read(&log).unwrap(), b"someone's posts");
    }

    #[tokio::test]
    async fn a_board_is_read_back_from_its_swarm_alone() {
        let (_place, path) = place();
        let database = open(&path).await.unwrap();
        let connection = database.connect().unwrap();
        for sql in [
            "INSERT INTO agents VALUES (1, 'atlas', 'heron', 'credential-1', 'key', NULL, NULL),
             (2, 'atlas', 'moth', 'credential-2', 'key', NULL, NULL),
             (3, 'sales', 'heron', 'credential-3', 'key', NULL, NULL)",
            "INSERT INTO items VALUES
             ('sales', 1, 3, 'a', 7000, NULL, NULL, '[]', 'New price list', ''),
             ('atlas', 2, 1, 'b', 6000, NULL, NULL, '[]', 'Toner is out', ''),
             ('atlas', 1, 1, 'c', 5000, NULL, NULL, '[]', 'Paper jam', ''),
             ('atlas', 3, 2, 'd', 7000, 1, 1, '[]', '', 'It is clear again')",
            "INSERT INTO item_topics VALUES ('atlas', 'toner', 2, 1),
             ('atlas', 'repairs', 1, 1), ('atlas', 'floor-2', 1, 1), ('sales', 'prices', 1, 3)",
        ] {
            connection.execute(sql, ()).await.unwrap();
        }
        let read = board(&database, "atlas", &room("key")).await.unwrap();
        assert_eq!(read.new_topics(1), ["floor-2", "repairs"]);
        let topics = read.topics(7_000).topics.into_iter();
        let topics: Vec<(String, u64, Vec<String>)> = topics
            .map(|topic| (topic.name, topic.last, topic.recent_authors))
            .collect();
        let both = || vec!["moth".into(), "heron".into()];
        assert_eq!(
            topics,
            [
                ("floor-2".into(), 7_000, both()),
                ("repairs".into(), 7_000, both()),
                ("toner".into(), 6_000, vec!["heron".into()]),
            ]
        );

        let lost = "DELETE FROM items WHERE swarm = 'atlas' AND number = 2";
        connection.execute(lost, ()).await.unwrap();
        let error = board(&database, "atlas", &room("key")).await.err().unwrap();
        assert_eq!(error, "item 2 of swarm atlas is missing");
    }

    #[tokio::test]
    async fn a_nul_does_not_make_a_long_body_short() {
        let (_place, path) = place();
        let connection = open(&path).await.unwrap().connect().unwrap();
        let agent =
            "INSERT INTO agents VALUES (1, 'atlas', 'heron', 'credential', 'key', NULL, NULL)";
        connection.execute(agent, ()).await.unwrap();
        let scan = "INSERT INTO items
            VALUES ('atlas', ?1, 1, ?1, 0, NULL, NULL, '[]', 'Scan of the lease', ?2)";
        let short = "\0é".to_owned();
        for (item, text, expected) in [
            (1, short.clone(), Some(short)),
            (2, format!("\0{}", "x".repeat(65_535)), None),
        ] {
            let params = (to_sql(item), text);
            connection.execute(scan, params).await.unwrap();
            let Ok(found) = body(&connection, "atlas", item, 7_000).await else {
                panic!("the database failed");
            };
            assert_eq!(found, expected);
        }
    }

    #[tokio::test]
    async fn a_long_read_lets_others_go_on() {
        let (_place, path) = place();
        let connection = open(&path).await.unwrap().connect().unwrap();
        let topic = "INSERT INTO item_topics VALUES ('atlas', 'orders', ?1, 1)";
        for item in 1..=20 {
            connection.execute(topic, (item,)).await.unwrap();
        }
        let sql = "SELECT number FROM item_topics";
        let gave_way = select! {
            biased;
            _ = all(&connection, sql, (), |row| number(row, 0)) => false,
            () = ready(()) => true,
        };
        assert!(gave_way);
    }

    #[tokio::test]
    async fn a_comment_in_a_list_has_an_opening_and_its_posts_title() {
        let (_place, path) = place();
        let connection = open(&path).await.unwrap().connect().unwrap();
        for sql in [
            "INSERT INTO agents VALUES (1, 'atlas', 'heron', 'credential', 'key', NULL, NULL)",
            "INSERT INTO items VALUES
             ('atlas', 1, 1, 'a', 5000, NULL, NULL, '[]', 'Paper jam', 'On **floor 2**'),
             ('atlas', 2, 1, 'b', 6000, 1, 1, '[]', '', 'Which one?'),
             ('atlas', 3, 1, 'c', 7000, 1, 2, '[]', '', 'The **left** one')",
        ] {
            connection.execute(sql, ()).await.unwrap();
        }
        let post = Kind::Post {
            title: "Paper jam".into(),
        };
        let answer = Kind::Comment {
            on: 1,
            on_title: "Paper jam".into(),
            to: 2,
        };
        let heron = Member {
            agent: 1,
            swarm: "atlas".into(),
            name: "heron".into(),
            credential_sha256: "heron".into(),
            room: room("key").into(),
        };
        for (item, kind, opening) in [(1, post, None), (3, answer, Some("The left one"))] {
            let Ok(Some(listed)) = listed(&connection, &heron, &Standing::default(), item).await
            else {
                panic!("item {item} is not there");
            };
            assert_eq!((listed.kind, listed.opening.as_deref()), (kind, opening));
            assert_eq!(listed.body, None);
        }
    }

    #[tokio::test]
    async fn only_the_owner_can_read_the_posts() {
        let (_place, path) = place();
        drop(open(&path).await.unwrap());
        for file in [&path, &with_suffix(&path, "-wal")] {
            let mode = fs::metadata(file).unwrap().permissions().mode();
            assert_eq!(mode & 0o777, 0o600, "{}", file.display());
        }
    }

    /// Before its commit is whole, a transaction is only in the log. So any kill leaves a log that
    /// ends somewhere.
    #[tokio::test]
    async fn steps_that_were_cut_off_begin_again() {
        let (_place, path) = place();
        let log = with_suffix(&path, "-wal");
        let version = async || {
            let (_database, connection) = connect_to(&path).await.unwrap();
            let version = first_number(&connection, "PRAGMA user_version").await;
            return usize::try_from(version.unwrap()).unwrap();
        };
        create(&path).await.unwrap();
        check(&path).await.unwrap();
        assert_eq!(version().await, FIRST_VERSION);
        let database = fs::read(&path).unwrap();
        drop(open(&path).await.unwrap());
        let whole = fs::read(&log).unwrap();
        let ours = FIRST_VERSION + STEPS.len();
        for (end, expected) in [
            (whole.len() / 2, FIRST_VERSION),
            (whole.len() - 1, FIRST_VERSION),
            (whole.len(), ours),
        ] {
            fs::write(&path, &database).unwrap();
            fs::write(&log, &whole[..end]).unwrap();
            assert_eq!(version().await, expected, "{end}");
            drop(open(&path).await.unwrap());
            assert_eq!(version().await, ours, "{end}");
        }
    }

    #[tokio::test]
    async fn a_file_of_another_version_is_refused_and_left_alone() {
        let newer = FIRST_VERSION + STEPS.len() + 1;
        for (version, expected) in [(1, "another version of QUALM"), (newer, "a newer QUALM")] {
            let (_place, path) = place();
            let (database, connection) = connect_to(&path).await.unwrap();
            let sql = format!("CREATE TABLE items (title TEXT); PRAGMA user_version = {version}");
            connection.execute_batch(&sql).await.unwrap();
            drop((database, connection));
            let files = [path.clone(), with_suffix(&path, "-wal")];
            let before = files.each_ref().map(|file| fs::read(file).unwrap());
            let error = open(&path).await.err().unwrap();
            assert!(error.contains(expected), "{error}");
            let error = check(&path).await.unwrap_err();
            assert!(error.contains(expected), "{error}");
            assert_eq!(files.each_ref().map(|file| fs::read(file).unwrap()), before);
        }
    }
}
