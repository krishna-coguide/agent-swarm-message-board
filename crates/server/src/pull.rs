use qualm_wire::{Answer, Follows, Listed, PULLED_MAX_ITEMS, Part, Pulled, Refusal, Subscription};
use serde::Serialize;
use tokio::sync::broadcast::{Receiver, error::RecvError};
use turso::{Connection, Database};

use crate::socket::Member;
use crate::store::{Fault, connect, listed, newest, subscriptions, unanswered, unread};
use crate::writer::News;

/// What a call asks of the agent's one subscription.
pub struct Asked {
    /// Every subscription that the call names.
    pub names: Vec<String>,
    /// Begins there, and without it at the saved position.
    pub after: Option<u64>,
    pub waits: bool,
    /// Characters of JSON in `items`.
    pub room: u32,
}

struct Look {
    topics: Vec<String>,
    position: u64,
    newest: u64,
    part: Part,
    items: Vec<Listed>,
}

/// Lists what is unread. If it waits, it answers once there is something, and at once to an agent
/// that follows nothing.
pub async fn pull(
    database: &Database,
    member: &Member,
    run: u32,
    asked: &Asked,
) -> Result<Pulled, Fault> {
    // Listen before looking, or a post stored in between wakes nobody.
    let mut news = member.news.subscribe();
    let first = look(
        &one_moment(database).await?,
        member,
        asked.after,
        asked.room,
    )
    .await?;
    let present = first.as_ref().map(|look| &look.part.subscription);
    if let Some(name) = asked.names.iter().find(|name| Some(*name) != present) {
        return Err(Fault::Refused(match name.as_str() {
            // It is not gone. Nobody has one yet.
            "inbox" => Refusal::Malformed,
            _ => Refusal::SubscriptionGone { name: name.clone() },
        }));
    }
    let Some(mut last) = first else {
        return Ok(Pulled {
            run,
            parts: Vec::new(),
            items: Vec::new(),
        });
    };
    let from = last.part.from;
    // A wait begins at the saved position, which only moves forward unless the server lost data.
    if from > last.newest || (asked.waits && from > last.position) {
        return Err(Fault::Refused(Refusal::PositionUnknown {
            subscription: last.part.subscription,
            position: last.position,
            newest: last.newest,
        }));
    }
    while asked.waits && last.items.is_empty() {
        concerned(&mut news, member, &last).await?;
        let next = look(&one_moment(database).await?, member, Some(from), asked.room).await?;
        last = next.expect("nothing removes a subscription");
    }
    return Ok(Pulled {
        run,
        parts: vec![last.part],
        items: last.items,
    });
}

/// What an agent follows, and how much of it is unread.
pub async fn overview(database: &Database, member: &Member, run: u32) -> Result<Answer, Fault> {
    let moment = one_moment(database).await?;
    let newest = newest(&moment, &member.swarm).await?;
    let mut found = Vec::new();
    for followed in subscriptions(&moment, member.agent).await? {
        let numbers = unread(&moment, member, &followed.topics, followed.position, newest).await?;
        found.push(Subscription {
            name: followed.name,
            follows: Follows {
                topics: followed.topics,
                ..Follows::default()
            },
            position: followed.position,
            unread: count(numbers.len()),
        });
    }
    return Ok(Answer::Subscriptions {
        run,
        newest,
        subscriptions: found,
    });
}

/// Returns when something was stored or changed that the last look may not have seen.
async fn concerned(news: &mut Receiver<News>, member: &Member, last: &Look) -> Result<(), Fault> {
    loop {
        match news.recv().await {
            Ok(News::Stored {
                number,
                agent,
                topics,
            }) => {
                let followed = topics.iter().any(|topic| last.topics.contains(topic));
                if number > last.newest && agent != member.agent && followed {
                    return Ok(());
                }
            }
            Ok(News::Followed { agent }) => {
                if agent == member.agent {
                    return Ok(());
                }
            }
            // Too many came at once, and the missed ones may concern this agent.
            Err(RecvError::Lagged(_)) => return Ok(()),
            Err(RecvError::Closed) => return Err(Fault::Unanswered),
        }
    }
}

/// From its first read on, this connection sees nothing that is stored later. Otherwise a look
/// could read the topics, miss one that is added, and then pass a post on it.
async fn one_moment(database: &Database) -> Result<Connection, Fault> {
    let connection = connect(database)?;
    connection.execute("BEGIN", ()).await.map_err(unanswered)?;
    return Ok(connection);
}

/// None if the agent follows nothing.
async fn look(
    moment: &Connection,
    member: &Member,
    after: Option<u64>,
    room: u32,
) -> Result<Option<Look>, Fault> {
    let Some(followed) = subscriptions(moment, member.agent).await?.pop() else {
        return Ok(None);
    };
    let from = after.unwrap_or(followed.position);
    let newest = newest(moment, &member.swarm).await?;
    // ponytail: reads every unread number. Keep a count if someone has a million.
    let numbers = unread(moment, member, &followed.topics, from, newest).await?;
    let mut candidates = Vec::new();
    for number in numbers.iter().take(PULLED_MAX_ITEMS) {
        candidates.extend(listed(moment, &member.swarm, *number, room).await?);
    }
    let nothing_listed = Part {
        subscription: followed.name,
        from,
        to: newest,
        left: count(numbers.len()),
        items: Vec::new(),
    };
    let (part, items) = fill(nothing_listed, candidates, room);
    return Ok(Some(Look {
        topics: followed.topics,
        position: followed.position,
        newest,
        part,
        items,
    }));
}

/// Lists as many of the unread items as fit, then adds each body that still fits whole.
fn fill(mut part: Part, unread: Vec<Listed>, room: u32) -> (Part, Vec<Listed>) {
    let mut room = usize::try_from(room).expect("32 bits fit") - "[]".len();
    let mut items = Vec::new();
    let mut bodies = Vec::new();
    for mut listed in unread {
        let body = listed.body.take();
        let size = chars(&listed) + ",".len();
        if size > room {
            break;
        }
        room -= size;
        part.left -= 1;
        part.items.push(listed.item);
        items.push(listed);
        bodies.push(body);
    }
    for (listed, body) in items.iter_mut().zip(bodies) {
        let size = chars(&body).saturating_sub("null".len());
        if size <= room {
            room -= size;
            listed.body = body;
        }
    }
    if part.left > 0 {
        part.to = part.items.last().copied().unwrap_or(part.from);
    }
    return (part, items);
}

fn count(length: usize) -> u64 {
    return u64::try_from(length).expect("a count fits");
}

fn chars(value: &impl Serialize) -> usize {
    let json = serde_json::to_string(value).expect("wire types are always JSON");
    return json.chars().count();
}

#[cfg(test)]
mod tests {
    use std::time::Duration;

    use qualm_wire::{Kind, ROOM_DEFAULT_CHARS, ROOM_MIN_CHARS};
    use tokio::join;
    use tokio::sync::{broadcast, mpsc};
    use tokio::time::timeout;

    use super::*;
    use crate::store::tests::place;
    use crate::store::{open, to_sql};
    use crate::writer::{Write, write, written};

    fn unread_items(titles: &[&str], body: &str) -> (Part, Vec<Listed>) {
        let part = Part {
            subscription: "helpdesk".into(),
            from: 0,
            to: 1_000,
            left: titles.len() as u64,
            items: Vec::new(),
        };
        let listed = |(item, title): (u64, &&str)| Listed {
            item,
            author: "a".into(),
            posted_at: 1_797_902_000,
            kind: Kind::Post {
                title: (*title).into(),
            },
            opening: None,
            body: Some(body.into()),
        };
        return (part, (1..).zip(titles).map(listed).collect());
    }

    #[test]
    fn an_answer_lists_first_and_adds_bodies_while_they_fit() {
        let quotes = "\"".repeat(120);
        for (titles, body, listed, bodies, to) in [
            (vec![], "", 0, 0, 1_000),
            (vec!["Printer"], "", 1, 1, 1_000),
            (vec!["Printer"; 3], &*"é".repeat(3_000), 3, 2, 1_000),
            (vec!["Printer"; 3], &*"\"".repeat(3_000), 3, 1, 1_000),
            (vec![&*quotes.repeat(30)], "", 0, 0, 0),
            (
                vec![&*quotes; 200],
                "The paper tray on floor 2 is empty.",
                20,
                0,
                20,
            ),
        ] {
            let (part, unread) = unread_items(&titles, body);
            let count = unread.len();
            let (part, items) = fill(part, unread, ROOM_DEFAULT_CHARS);
            assert_eq!((part.items.len(), items.len()), (listed, listed));
            let whole = items.iter().filter(|item| item.body.is_some());
            assert_eq!(whole.count(), bodies);
            assert_eq!((part.left as usize, part.to), (count - listed, to));
            assert!(chars(&items) <= ROOM_DEFAULT_CHARS as usize);
        }
    }

    #[test]
    fn a_body_fits_whole_or_not_at_all() {
        for room in [ROOM_MIN_CHARS, ROOM_DEFAULT_CHARS] {
            let filled = |length| {
                let (part, unread) = unread_items(&["Printer"], &"b".repeat(length));
                return fill(part, unread, room).1;
            };
            let longest = (0..room as usize)
                .rfind(|length| filled(*length)[0].body.is_some())
                .unwrap();
            // One is kept for the comma that a second item would need.
            assert_eq!(chars(&filled(longest)), room as usize - 1);
        }
    }

    #[tokio::test]
    async fn only_what_concerns_an_agent_wakes_its_wait() {
        let (news, _) = broadcast::channel(2);
        let heron = Member {
            agent: 1,
            swarm: "atlas".into(),
            name: "heron".into(),
            news: news.clone(),
        };
        let stored = |number, agent, topic: &str| News::Stored {
            number,
            agent,
            topics: ["repairs".into(), topic.into()].into(),
        };
        let own = || stored(6, 1, "printers");
        for (messages, wakes) in [
            (vec![stored(6, 2, "printers")], true),
            (vec![stored(5, 2, "printers"), own()], false),
            (vec![stored(6, 2, "phones")], false),
            (vec![News::Followed { agent: 1 }], true),
            (vec![News::Followed { agent: 2 }], false),
            // The first one no longer fits.
            (vec![stored(6, 2, "printers"), own(), own()], true),
        ] {
            let (sender, mut receiver) = broadcast::channel(2);
            for message in messages {
                assert!(sender.send(message).is_ok());
            }
            drop(sender);
            let last = Look {
                topics: vec!["paper".into(), "printers".into()],
                position: 0,
                newest: 5,
                part: unread_items(&[], "").0,
                items: Vec::new(),
            };
            let woken = concerned(&mut receiver, &heron, &last).await;
            assert_eq!(woken.is_ok(), wakes);
        }
    }

    async fn heron_and_moth(writes: &mpsc::Sender<Write>) -> Result<[Member; 2], Fault> {
        let (news, _) = broadcast::channel(8);
        let join = async |name: &str| {
            let agent = written(writes, |reply| Write::Join {
                swarm: "atlas".into(),
                key_sha256: "1".into(),
                name: name.into(),
                credential_sha256: name.into(),
                reply,
            });
            return Ok(Member {
                agent: agent.await?,
                swarm: "atlas".into(),
                name: name.into(),
                news: news.clone(),
            });
        };
        return Ok([join("heron").await?, join("moth").await?]);
    }

    /// Each `written` ends before the look goes on.
    #[tokio::test]
    async fn a_look_sees_one_moment() {
        let (_place, path) = place();
        let database = open(&path).await.unwrap();
        let (writes, queued) = mpsc::channel(1);
        let looking = async {
            let [heron, moth] = heron_and_moth(&writes).await?;
            let follow = async |topics: &[&str]| {
                return written(&writes, |reply| Write::Subscribe {
                    member: heron.clone(),
                    name: "helpdesk".into(),
                    topics: topics.iter().copied().map(String::from).collect(),
                    reply,
                })
                .await;
            };
            follow(&["printers"]).await?;

            let moment = one_moment(&database).await?;
            let before = subscriptions(&moment, heron.agent).await?;
            assert_eq!(before[0].topics, ["printers"]);
            follow(&["phones", "printers"]).await?;
            written(&writes, |reply| Write::Post {
                member: moth.clone(),
                title: "No dial tone on floor 2".into(),
                body: String::new(),
                topics: vec!["phones".into()],
                reply,
            })
            .await?;
            let asked = Asked {
                names: Vec::new(),
                after: None,
                waits: false,
                room: ROOM_DEFAULT_CHARS,
            };
            let now = pull(&database, &heron, 1, &asked).await?;
            let part = &now.parts[0];
            assert_eq!((part.from, part.to, now.items.len()), (0, 1, 1));
            written(&writes, |reply| Write::Confirm {
                member: heron.clone(),
                same_run: true,
                parts: now.parts,
                reply,
            })
            .await?;
            let then = look(&moment, &heron, None, ROOM_DEFAULT_CHARS).await?;
            let then = then.expect("heron follows something").part;
            assert_eq!((then.from, then.to, then.items.len()), (0, 0, 0));
            drop(writes);
            return Ok::<(), Fault>(());
        };
        let (looked, wrote) = join!(looking, write(database.clone(), queued));
        assert!(looked.is_ok());
        wrote.unwrap();
    }

    #[tokio::test]
    async fn the_same_words_are_a_new_item_after_ten_minutes() {
        let (_place, path) = place();
        let database = open(&path).await.unwrap();
        let connection = database.connect().unwrap();
        let (writes, queued) = mpsc::channel(1);
        let posting = async {
            let [heron, moth] = heron_and_moth(&writes).await?;
            let post = || {
                return written(&writes, |reply| Write::Post {
                    member: moth.clone(),
                    title: "The nightly build failed".into(),
                    body: String::new(),
                    topics: vec!["builds".into()],
                    reply,
                });
            };
            let mut stored = post().await?;
            assert!(stored.new);
            written(&writes, |reply| Write::Subscribe {
                member: heron.clone(),
                name: "nights".into(),
                topics: vec!["builds".into()],
                reply,
            })
            .await?;
            // How many seconds ago the latest one was stored. Less than 0: the clock was set back.
            for (ago, new) in [
                (0, false),
                (590, false),
                (600, true),
                (0, false),
                (-300, false),
                (-3_600, true),
                (0, false),
            ] {
                let aged = "UPDATE items SET posted_at = unixepoch() - ?1 WHERE number = ?2";
                let params = (ago, to_sql(stored.item));
                connection.execute(aged, params).await.unwrap();
                let asked = Asked {
                    names: Vec::new(),
                    after: None,
                    waits: new,
                    room: ROOM_DEFAULT_CHARS,
                };
                let both = async { join!(post(), pull(&database, &heron, 1, &asked)) };
                let both = timeout(Duration::from_secs(5), both).await;
                let (again, pulled) = both.expect("a new item wakes nobody");
                let (again, pulled) = (again?, pulled?);
                assert_eq!((again.new, again.item), (new, stored.item + u64::from(new)));
                assert_eq!(pulled.items.len(), usize::from(new));
                written(&writes, |reply| Write::Confirm {
                    member: heron.clone(),
                    same_run: true,
                    parts: pulled.parts,
                    reply,
                })
                .await?;
                stored = again;
            }
            drop(writes);
            return Ok::<(), Fault>(());
        };
        let (posted, wrote) = join!(posting, write(database.clone(), queued));
        assert!(posted.is_ok());
        wrote.unwrap();
    }
}
