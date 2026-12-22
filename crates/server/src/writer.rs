use std::io::ErrorKind;
use std::sync::Arc;
use std::time::SystemTime;

use qualm_wire::{AGENT_MAX_SUBSCRIPTIONS, Field, Posted, Problem, Refusal};
use tokio::sync::{broadcast, mpsc, oneshot};
use tokio::task::yield_now;
use tracing::{debug, error, info};
use turso::{Connection, Database, Error, IntoParams};

use crate::sha256_hex;
use crate::socket::Member;
use crate::store::{Fault, agent, connect, newest, number, one, subscriptions, to_sql, unanswered};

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
        topics: Vec<String>,
        reply: Reply<()>,
    },
    Confirm {
        member: Member,
        name: String,
        /// False when what it confirms was handed over before the server's last start.
        same_run: bool,
        from: u64,
        to: u64,
        reply: Reply<()>,
    },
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
                let subscribed = subscribe(&database, &member, &name, &topics).await;
                if subscribed.is_ok() {
                    let agent = member.agent;
                    tell(&member.news, News::Followed { agent });
                }
                answer(reply, subscribed)?;
            }
            Write::Confirm {
                member,
                name,
                same_run,
                from,
                to,
                reply,
            } => {
                let confirmed = confirm(&database, &member, &name, same_run, from, to).await;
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
    let sql = "SELECT id FROM agents WHERE swarm = ?1 AND name = ?2";
    let taken: Option<i64> = one(&connection, sql, (swarm, name), |row| row.get(0)).await?;
    if taken.is_some() {
        return Err(Fault::Refused(Refusal::NameTaken));
    }
    change(
        &connection,
        "INSERT INTO agents (swarm, name, credential_sha256, key_sha256) VALUES (?1, ?2, ?3, ?4)",
        (swarm, name, credential_sha256, key_sha256),
    )
    .await?;
    let id = connection.last_insert_rowid();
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
    let connection = begin(database).await?;
    let earlier = one(
        &connection,
        "SELECT number, posted_at FROM items WHERE agent = ?1 AND content_sha256 = ?2",
        (member.agent, content_sha256.as_str()),
        |row| {
            return Ok(Posted {
                item: number(row, 0)?,
                posted_at: number(row, 1)?,
                new: false,
            });
        },
    )
    .await?;
    if let Some(earlier) = earlier {
        return Ok(earlier);
    }
    let swarm = member.swarm.as_str();
    let item = newest(&connection, swarm).await? + 1;
    let posted_at = SystemTime::now()
        .duration_since(SystemTime::UNIX_EPOCH)
        .map_or(0, |since| since.as_secs());
    change(
        &connection,
        "INSERT INTO items (swarm, number, agent, content_sha256, posted_at, title, body)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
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
    });
}

/// A new subscription starts at the newest item. Changing one keeps its position.
async fn subscribe(
    database: &Database,
    member: &Member,
    name: &str,
    topics: &[String],
) -> Result<(), Fault> {
    let connection = begin(database).await?;
    let present = subscriptions(&connection, member.agent).await?;
    let earlier = present.iter().find(|present| present.name == name);
    if earlier.is_some_and(|earlier| earlier.topics == topics) {
        return Ok(());
    }
    if earlier.is_none() {
        if present.len() >= AGENT_MAX_SUBSCRIPTIONS {
            return Err(Fault::Refused(Refusal::Invalid {
                field: Field::Subscription,
                problem: Problem::TooMany,
            }));
        }
        let position = newest(&connection, &member.swarm).await?;
        change(
            &connection,
            "INSERT INTO subscriptions (agent, name, position) VALUES (?1, ?2, ?3)",
            (member.agent, name, to_sql(position)),
        )
        .await?;
    }
    change(
        &connection,
        "DELETE FROM subscription_topics WHERE agent = ?1 AND name = ?2",
        (member.agent, name),
    )
    .await?;
    for topic in topics {
        change(
            &connection,
            "INSERT INTO subscription_topics (agent, name, topic) VALUES (?1, ?2, ?3)",
            (member.agent, name, topic.as_str()),
        )
        .await?;
    }
    return commit(connection).await;
}

/// Refuses whatever would pass items that were never handed over: numbers from before a restart
/// may belong to other items since, and a part that starts further on leaves a gap.
async fn confirm(
    database: &Database,
    member: &Member,
    name: &str,
    same_run: bool,
    from: u64,
    to: u64,
) -> Result<(), Fault> {
    let connection = begin(database).await?;
    let present = subscriptions(&connection, member.agent).await?;
    let Some(present) = present.iter().find(|present| present.name == name) else {
        return Err(Fault::Refused(Refusal::NoSubscription));
    };
    let position = present.position;
    let newest = newest(&connection, &member.swarm).await?;
    if !same_run || position < from || newest < to {
        return Err(Fault::Refused(Refusal::PositionUnknown {
            position,
            newest,
        }));
    }
    if to <= position {
        return Ok(());
    }
    change(
        &connection,
        "UPDATE subscriptions SET position = ?1 WHERE agent = ?2 AND name = ?3",
        (to_sql(to), member.agent, name),
    )
    .await?;
    return commit(connection).await;
}

#[cfg(test)]
mod tests {
    use super::*;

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
}
