use std::collections::BTreeSet;
use std::io::ErrorKind;
use std::sync::Arc;
use std::time::SystemTime;

use qualm_wire::{
    AGENT_MAX_SUBSCRIPTIONS, Field, Follows, INBOX, Part, Posted, Problem, Refusal, Remove,
    SAME_ITEM_WITHIN, SUBSCRIPTION_MAX_PARTS, Subscribed, UnusedTopic,
};
use tokio::sync::{broadcast, mpsc, oneshot};
use tokio::task::yield_now;
use tracing::{debug, error, info};
use turso::{Connection, Database, Error, IntoParams};

use crate::sha256_hex;
use crate::socket::Member;
use crate::store::{
    Fault, Follow, agent, agent_named, connect, newest, number, one, subscriptions, to_sql,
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
        title: String,
        body: String,
        topics: Vec<String>,
        reply: Reply<Posted>,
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
    Confirm {
        member: Member,
        /// False when what it confirms was handed over before the server's last start.
        same_run: bool,
        parts: Vec<Part>,
        reply: Reply<()>,
    },
}

/// What waits have to hear of. Told after the commit, so whoever looks then finds it.
#[derive(Clone)]
pub enum News {
    Stored(Arc<Stored>),
    /// An agent changed what it follows.
    Followed {
        agent: i64,
    },
}

pub struct Stored {
    pub number: u64,
    pub author: String,
    /// The post that a comment stands on. None for a post.
    pub post: Option<u64>,
    /// A post's. A topic brings no comments.
    pub topics: Vec<String>,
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
/// hold something other than what the server shows.
// ponytail: one commit for each write, about 200 a second. Group them if the queue fills.
pub async fn write(database: Database, mut writes: mpsc::Receiver<Write>) -> Result<(), String> {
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
                answer(reply, joined)?;
            }
            Write::Post {
                member,
                title,
                body,
                topics,
                reply,
            } => {
                let posted = post(&database, &member, &title, &body, &topics).await;
                if let Ok(Posted {
                    item, new: true, ..
                }) = posted
                {
                    let stored = Stored {
                        number: item,
                        author: member.name.clone(),
                        post: None,
                        topics,
                    };
                    tell(&member.news, News::Stored(stored.into()));
                }
                answer(reply, posted)?;
            }
            Write::Subscribe {
                member,
                name,
                add,
                reply,
            } => {
                let subscribed = subscribe(&database, &member, &name, add).await;
                if subscribed.is_ok() {
                    let agent = member.agent;
                    tell(&member.news, News::Followed { agent });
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
                    tell(&member.news, News::Followed { agent });
                }
                answer(reply, unsubscribed)?;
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

/// `topics` are sorted, so an agent's same post always has the same hash.
async fn post(
    database: &Database,
    member: &Member,
    title: &str,
    body: &str,
    topics: &[String],
) -> Result<Posted, Fault> {
    let content = serde_json::to_string(&(title, body, topics)).expect("strings are always JSON");
    let content_sha256 = sha256_hex(&content);
    let posted_at = SystemTime::now()
        .duration_since(SystemTime::UNIX_EPOCH)
        .map_or(0, |since| since.as_secs());
    let connection = begin(database).await?;
    let latest = one(
        &connection,
        "SELECT number, posted_at FROM items WHERE agent = ?1 AND content_sha256 = ?2
         ORDER BY number DESC LIMIT 1",
        (member.agent, content_sha256.as_str()),
        |row| {
            return Ok(Posted {
                item: number(row, 0)?,
                posted_at: number(row, 1)?,
                new: false,
                new_topics: Vec::new(),
                unknown_mentions: Vec::new(),
            });
        },
    )
    .await?;
    // In both directions, or a clock that is set back makes every later report a repeat.
    let recent = |earlier: &Posted| {
        return posted_at.abs_diff(earlier.posted_at) < SAME_ITEM_WITHIN.as_secs();
    };
    if let Some(earlier) = latest.filter(recent) {
        return Ok(earlier);
    }
    let swarm = member.swarm.as_str();
    let item = newest(&connection, swarm).await? + 1;
    change(
        &connection,
        "INSERT INTO items (swarm, number, agent, content_sha256, posted_at, mentions, title, body)
         VALUES (?1, ?2, ?3, ?4, ?5, '[]', ?6, ?7)",
        (
            swarm,
            to_sql(item),
            member.agent,
            content_sha256,
            to_sql(posted_at),
            title,
            body,
        ),
    )
    .await?;
    for topic in topics {
        change(
            &connection,
            "INSERT INTO item_topics (swarm, topic, number, agent) VALUES (?1, ?2, ?3, ?4)",
            (swarm, topic.as_str(), to_sql(item), member.agent),
        )
        .await?;
    }
    commit(connection).await?;
    return Ok(Posted {
        item,
        posted_at,
        new: true,
        new_topics: Vec::new(),
        unknown_mentions: Vec::new(),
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
    member: &Member,
    name: &str,
    add: Follows,
) -> Result<Subscribed, Fault> {
    let swarm = member.swarm.as_str();
    let connection = begin(database).await?;
    let mut present = subscriptions(&connection, member.agent).await?;
    let others = present
        .iter()
        .filter(|one| one.name != INBOX && one.name != name);
    if others.count() >= AGENT_MAX_SUBSCRIPTIONS {
        return Err(bad_subscription(Problem::TooMany));
    }
    for post in &add.posts {
        // Nothing ever stands on a comment, so whoever follows one would wait for ever.
        let sql = "SELECT number FROM items WHERE swarm = ?1 AND number = ?2 AND post IS NULL";
        let there = one(&connection, sql, (swarm, to_sql(*post)), |row| {
            number(row, 0)
        })
        .await?;
        there.ok_or(Fault::Refused(Refusal::NotFound))?;
    }
    let mut unused_topics = Vec::new();
    for topic in &add.topics {
        let sql = "SELECT number FROM item_topics WHERE swarm = ?1 AND topic = ?2 LIMIT 1";
        let used = one(&connection, sql, (swarm, topic.as_str()), |row| {
            number(row, 0)
        })
        .await?;
        if used.is_none() {
            let (name, near) = (topic.clone(), None);
            unused_topics.push(UnusedTopic { name, near });
        }
    }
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
    let connection = begin(database).await?;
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
