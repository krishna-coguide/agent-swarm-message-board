use std::collections::{BTreeMap, BTreeSet};

use qualm_wire::{Listed, Part, Pulled, Refusal, Subscription, Subscriptions};
use tokio::sync::broadcast::{Receiver, error::RecvError};
use tokio::task::yield_now;
use turso::{Connection, Database};

use crate::fill::{Filling, add_body};
use crate::socket::Member;
use crate::store::{
    Fault, Follow, Followed, connect, listed, newest, subscriptions, unanswered, unread,
};
use crate::writer::News;

pub struct Asked {
    /// The subscriptions to read, or None for the inbox and all others.
    pub only: Option<Vec<String>>,
    /// Where each begins. One without a pin begins at its saved position, and stays there while a
    /// wait goes on, also when another program confirms past it.
    pub pins: BTreeMap<String, u64>,
    pub waits: bool,
    /// Characters of JSON in `items`.
    pub room: u32,
}

struct Look {
    newest: u64,
    read: Vec<Unread>,
}

struct Unread {
    followed: Followed,
    from: u64,
    numbers: BTreeSet<u64>,
}

/// Lists what is unread. If it waits, it answers once there is something.
pub async fn pull(
    database: &Database,
    member: &Member,
    run: u32,
    mut asked: Asked,
) -> Result<Pulled, Fault> {
    // Listen before looking, or a post stored in between wakes nobody.
    let mut news = member.news.subscribe();
    loop {
        let moment = one_moment(database).await?;
        let look = look(&moment, member, &mut asked).await?;
        if !asked.waits || look.read.iter().any(|one| !one.numbers.is_empty()) {
            let parts = look.read.into_iter().map(|one| {
                let nothing_unread = Part {
                    subscription: one.followed.name,
                    from: one.from,
                    to: look.newest,
                    left: 0,
                    items: Vec::new(),
                };
                return (nothing_unread, one.numbers);
            });
            let (parts, items) = fill(&moment, member, parts.collect(), asked.room).await?;
            return Ok(Pulled { run, parts, items });
        }
        // Its transaction must not last as long as the wait.
        drop(moment);
        concerned(&mut news, member, &look).await?;
    }
}

/// What an agent follows, and how much of it is unread.
pub async fn overview(
    database: &Database,
    member: &Member,
    run: u32,
) -> Result<Subscriptions, Fault> {
    let moment = one_moment(database).await?;
    let newest = newest(&moment, &member.swarm).await?;
    let mut found = Vec::new();
    for followed in subscriptions(&moment, member.agent).await? {
        let numbers = unread(&moment, member, &followed, followed.position, newest).await?;
        found.push(Subscription {
            name: followed.name,
            follows: Follow::to_wire(followed.parts),
            position: followed.position,
            unread: u64::try_from(numbers.len()).expect("a count fits"),
        });
    }
    return Ok(Subscriptions {
        run,
        newest,
        subscriptions: found,
    });
}

/// Returns when something was stored or changed that the last look may not have seen.
async fn concerned(news: &mut Receiver<News>, member: &Member, last: &Look) -> Result<(), Fault> {
    loop {
        match news.recv().await {
            Ok(News::Stored(stored)) => {
                let brings = |part: &Follow| match part {
                    Follow::Topic(topic) => stored.topics.contains(topic),
                    Follow::Author(name) => stored.author == *name,
                    Follow::Post(post) => stored.post == Some(*post),
                    Follow::Everything => true,
                };
                if stored.number > last.newest
                    && stored.author != member.name
                    && last
                        .read
                        .iter()
                        .any(|one| one.followed.parts.iter().any(brings))
                {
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

async fn look(moment: &Connection, member: &Member, asked: &mut Asked) -> Result<Look, Fault> {
    let mut present = subscriptions(moment, member.agent).await?;
    let mut named = asked.only.iter().flatten().chain(asked.pins.keys());
    if let Some(gone) = named.find(|name| present.iter().all(|one| one.name != **name)) {
        let name = gone.clone();
        return Err(Fault::Refused(Refusal::SubscriptionGone { name }));
    }
    if let Some(only) = &asked.only {
        present.retain(|one| only.contains(&one.name));
    }
    let newest = newest(moment, &member.swarm).await?;
    let mut read = Vec::new();
    for followed in present {
        let position = followed.position;
        let pin = asked.pins.entry(followed.name.clone());
        let from = *pin.or_insert(position);
        // A wait begins at the saved position, which only moves forward unless the server lost data.
        if from > newest || (asked.waits && from > position) {
            return Err(Fault::Refused(Refusal::PositionUnknown {
                subscription: followed.name,
                position,
                newest,
            }));
        }
        // ponytail: reads every unread number. Keep a count if someone has a million.
        let numbers = unread(moment, member, &followed, from, newest).await?;
        read.push(Unread {
            followed,
            from,
            numbers,
        });
    }
    return Ok(Look { newest, read });
}

/// Lists what fits of these unread numbers, reading one item at a time.
async fn fill(
    moment: &Connection,
    member: &Member,
    parts: Vec<(Part, BTreeSet<u64>)>,
    room: u32,
) -> Result<(Vec<Part>, Vec<Listed>), Fault> {
    let whole = async |number, longest| {
        // Hundreds of short reads in a row are one long one.
        yield_now().await;
        let found = listed(moment, &member.swarm, number, longest).await?;
        return Ok(found.expect("what is unread at this moment is there"));
    };
    let mut filling = Filling::new(parts, room);
    while let Some((place, number)) = filling.next() {
        filling.list(place, whole(number, 0).await?);
    }
    let (parts, mut items, mut room) = filling.finish();
    for line in &mut items {
        // Its quotes are two characters shorter than the `null` that they replace.
        room = add_body(line, whole(line.item, room + 2).await?, room);
    }
    return Ok((parts, items));
}

#[cfg(test)]
mod tests {
    use std::collections::{BTreeSet, HashMap};
    use std::time::Duration;

    use qualm_wire::{Follows, ROOM_DEFAULT_CHARS};
    use tokio::join;
    use tokio::sync::{broadcast, mpsc};
    use tokio::time::timeout;

    use super::*;
    use crate::board::Board;
    use crate::store::tests::place;
    use crate::store::{open, to_sql};
    use crate::writer::{NewPost, Stored, Write, write, written};

    #[tokio::test]
    async fn only_what_concerns_an_agent_wakes_its_wait() {
        let (news, _) = broadcast::channel(2);
        let heron = Member {
            agent: 1,
            swarm: "atlas".into(),
            name: "heron".into(),
            news: news.clone(),
        };
        let last = Look {
            newest: 5,
            read: vec![Unread {
                followed: Followed {
                    name: "helpdesk".into(),
                    position: 0,
                    parts: BTreeSet::from([
                        Follow::Topic("paper".into()),
                        Follow::Topic("printers".into()),
                        Follow::Author("wren".into()),
                        Follow::Post(3),
                    ]),
                },
                from: 0,
                numbers: BTreeSet::new(),
            }],
        };
        let stored = |number, author: &str, topics: &[&str], post| {
            let stored = Stored {
                number,
                author: author.into(),
                post,
                topics: topics.iter().copied().map(String::from).collect(),
            };
            return News::Stored(stored.into());
        };
        let printers = |number, author| stored(number, author, &["repairs", "printers"], None);
        let own = || printers(6, "heron");
        for (messages, wakes) in [
            (vec![printers(6, "moth")], true),
            (vec![printers(5, "moth"), own()], false),
            (vec![stored(6, "moth", &["phones"], None)], false),
            (vec![stored(6, "wren", &["phones"], None)], true),
            (vec![stored(6, "moth", &[], Some(3))], true),
            (vec![stored(6, "moth", &[], Some(4))], false),
            (vec![News::Followed { agent: 1 }], true),
            (vec![News::Followed { agent: 2 }], false),
            // The first one no longer fits.
            (vec![printers(6, "moth"), own(), own()], true),
        ] {
            let (sender, mut receiver) = broadcast::channel(2);
            for message in messages {
                assert!(sender.send(message).is_ok());
            }
            drop(sender);
            let woken = concerned(&mut receiver, &heron, &last).await;
            assert_eq!(woken.is_ok(), wakes);
        }
    }

    fn topics(topics: &[&str]) -> Follows {
        return Follows {
            topics: topics.iter().copied().map(String::from).collect(),
            ..Follows::default()
        };
    }

    fn asked(waits: bool) -> Asked {
        return Asked {
            only: None,
            pins: BTreeMap::new(),
            waits,
            room: ROOM_DEFAULT_CHARS,
        };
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
        let boards = HashMap::from([("atlas".into(), Board::default())]);
        let (writes, queued) = mpsc::channel(1);
        let looking = async {
            let [heron, moth] = heron_and_moth(&writes).await?;
            let follow = async |add: &[&str]| {
                return written(&writes, |reply| Write::Subscribe {
                    member: heron.clone(),
                    name: "helpdesk".into(),
                    add: topics(add),
                    reply,
                })
                .await;
            };
            follow(&["printers"]).await?;

            let moment = one_moment(&database).await?;
            // Its first read. The moment is this one from here on.
            assert_eq!(newest(&moment, "atlas").await?, 0);
            follow(&["phones", "printers"]).await?;
            written(&writes, |reply| Write::Post {
                member: moth.clone(),
                post: NewPost {
                    title: "No dial tone on floor 2".into(),
                    body: String::new(),
                    topics: vec!["phones".into()],
                    new_topics: Vec::new(),
                    names: BTreeSet::new(),
                },
                reply,
            })
            .await?;
            let now = pull(&database, &heron, 1, asked(false)).await?;
            let part = &now.parts[1];
            assert_eq!((part.from, part.to, now.items.len()), (0, 1, 1));
            written(&writes, |reply| Write::Confirm {
                member: heron.clone(),
                same_run: true,
                parts: now.parts,
                reply,
            })
            .await?;
            let then = look(&moment, &heron, &mut asked(false)).await?;
            let helpdesk = &then.read[1];
            assert_eq!((helpdesk.from, then.newest), (0, 0));
            assert!(helpdesk.numbers.is_empty() && helpdesk.followed.parts.len() == 1);
            drop(writes);
            return Ok::<(), Fault>(());
        };
        let (looked, wrote) = join!(looking, write(database.clone(), boards, queued));
        assert!(looked.is_ok());
        wrote.unwrap();
    }

    #[tokio::test]
    async fn the_same_words_are_a_new_item_after_ten_minutes() {
        let (_place, path) = place();
        let database = open(&path).await.unwrap();
        let connection = database.connect().unwrap();
        let boards = HashMap::from([("atlas".into(), Board::default())]);
        let (writes, queued) = mpsc::channel(1);
        let posting = async {
            let [heron, moth] = heron_and_moth(&writes).await?;
            let post = || {
                return written(&writes, |reply| Write::Post {
                    member: moth.clone(),
                    post: NewPost {
                        title: "The nightly build failed".into(),
                        body: String::new(),
                        topics: vec!["builds".into()],
                        new_topics: Vec::new(),
                        names: BTreeSet::new(),
                    },
                    reply,
                });
            };
            let mut stored = post().await?;
            assert!(stored.new);
            written(&writes, |reply| Write::Subscribe {
                member: heron.clone(),
                name: "nights".into(),
                add: topics(&["builds"]),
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
                let both = async { join!(post(), pull(&database, &heron, 1, asked(new))) };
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
        let (posted, wrote) = join!(posting, write(database.clone(), boards, queued));
        assert!(posted.is_ok());
        wrote.unwrap();
    }
}
