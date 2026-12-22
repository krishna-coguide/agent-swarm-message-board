// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

use std::collections::{BTreeMap, BTreeSet};

use qualm_wire::{
    INBOX, Listed, LookedBack, Part, Pulled, ROOM_DEFAULT_CHARS, Refusal, Subscription,
    Subscriptions, Wait,
};
use tokio::sync::broadcast::{Receiver, error::RecvError};
use tokio::task::yield_now;
use turso::{Connection, Database};

use crate::fill::{Filling, add_body, room_left};
use crate::socket::Member;
use crate::store::{
    Fault, Follow, Followed, body, direct, last_return, listed, newest, one_moment, subscriptions,
    topics, unread,
};
use crate::votes::Standing;
use crate::writer::News;

pub struct Asked {
    /// The subscriptions to read, or None for the inbox and all others.
    pub only: Option<Vec<String>>,
    /// Where each begins. One without a pin begins at its saved position, and stays there while a
    /// wait goes on, also when another program confirms past it.
    pub pins: BTreeMap<String, u64>,
    pub wait: Wait,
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
    /// How many of them end no wait.
    held: usize,
}

impl Look {
    /// Whether this is what the agent waits for.
    async fn ends(&self, moment: &Connection, member: &Member, wait: Wait) -> Result<bool, Fault> {
        return Ok(match wait {
            Wait::No => true,
            Wait::Unread => self.read.iter().any(|one| one.numbers.len() > one.held),
            Wait::Direct => {
                let first = self.read.iter().map(|one| one.from).min().unwrap_or(0);
                let direct = direct(moment, member.agent, first, self.newest).await?;
                let mut read = self.read.iter();
                read.any(|one| direct.iter().any(|item| one.numbers.contains(item)))
            }
        });
    }
}

/// Lists everything unread, at once or when there is what it waits for.
pub async fn pull(
    database: &Database,
    member: &Member,
    run: u32,
    mut asked: Asked,
) -> Result<Pulled, Fault> {
    // Listen before looking, or a post stored in between wakes nobody.
    let mut news = member.room.news.subscribe();
    loop {
        let moment = one_moment(database, member).await?;
        let look = look(&moment, member, &mut asked).await?;
        if look.ends(&moment, member, asked.wait).await? {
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
        concerned(&mut news, member, &look, asked.wait).await?;
    }
}

/// Lists the last confirmed items once more and moves nothing.
pub async fn again(database: &Database, member: &Member, run: u32) -> Result<Pulled, Fault> {
    let moment = one_moment(database, member).await?;
    let parts = last_return(&moment, member.agent).await?;
    let standing = member.room.standing.borrow().clone();
    let mut items: Vec<Listed> = Vec::new();
    for number in parts.iter().flat_map(|part| &part.items) {
        if items.iter().any(|line| line.item == *number) {
            continue;
        }
        // The numbers came from a client, so there may be no such item.
        items.extend(line(&moment, member, &standing, *number).await?);
    }
    let room = room_left(&items, ROOM_DEFAULT_CHARS);
    add_bodies(&moment, member, &mut items, room).await?;
    return Ok(Pulled { run, parts, items });
}

/// Lists all items from a number on, read or not, in one order for all subscriptions together. With
/// a cut for each of them no single number could say where to go on.
pub async fn look_back(
    database: &Database,
    member: &Member,
    only: Option<Vec<String>>,
    from: u64,
    room: u32,
) -> Result<LookedBack, Fault> {
    let moment = one_moment(database, member).await?;
    let newest = newest(&moment, &member.swarm).await?;
    let after = from.saturating_sub(1);
    let mut numbers = BTreeSet::new();
    for followed in chosen(&moment, member, only.as_deref(), &BTreeMap::new()).await? {
        let (found, _) = unread(&moment, member, &followed, after, newest).await?;
        numbers.extend(found);
    }
    let all_together = Part {
        subscription: String::new(),
        from: after,
        to: newest,
        left: 0,
        items: Vec::new(),
    };
    let parts = vec![(all_together, numbers.clone())];
    let (parts, items) = fill(&moment, member, parts, room).await?;
    return Ok(LookedBack {
        left: parts[0].left,
        next: numbers.into_iter().nth(items.len()),
        items,
    });
}

/// What an agent follows, and how much of it is unread.
pub async fn overview(
    database: &Database,
    member: &Member,
    run: u32,
) -> Result<Subscriptions, Fault> {
    let moment = one_moment(database, member).await?;
    let newest = newest(&moment, &member.swarm).await?;
    let mut found = Vec::new();
    for followed in subscriptions(&moment, member.agent).await? {
        let (numbers, held) = unread(&moment, member, &followed, followed.position, newest).await?;
        found.push(Subscription {
            name: followed.name,
            follows: Follow::to_wire(followed.parts),
            position: followed.position,
            unread: u64::try_from(numbers.len()).expect("a count fits"),
            held: u64::try_from(held).expect("a count fits"),
        });
    }
    return Ok(Subscriptions {
        run,
        newest,
        subscriptions: found,
    });
}

/// Returns when something was stored or changed that the last look may not have seen.
async fn concerned(
    news: &mut Receiver<News>,
    member: &Member,
    last: &Look,
    wait: Wait,
) -> Result<(), Fault> {
    loop {
        match news.recv().await {
            Ok(News::Stored(stored)) => {
                let addressed = stored.addressed.get(&member.agent);
                let follows = |part: &Follow| match part {
                    Follow::Topic(topic) => !stored.by_badly_rated && stored.topics.contains(topic),
                    Follow::Author(name) => stored.author == *name,
                    Follow::Post(post) => stored.post == Some(*post),
                    Follow::Everything => !stored.by_badly_rated,
                };
                let brings = |one: &Unread| match one.followed.name.as_str() {
                    INBOX => addressed.is_some(),
                    _ => stored.author != member.name && one.followed.parts.iter().any(follows),
                };
                let concerns = match wait {
                    Wait::Direct => addressed == Some(&true),
                    Wait::No | Wait::Unread => last.read.iter().any(brings),
                };
                if stored.number > last.newest && concerns {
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

/// The subscriptions in `only`, or all.
async fn chosen(
    moment: &Connection,
    member: &Member,
    only: Option<&[String]>,
    pins: &BTreeMap<String, u64>,
) -> Result<Vec<Followed>, Fault> {
    let mut present = subscriptions(moment, member.agent).await?;
    let mut named = only.into_iter().flatten().chain(pins.keys());
    if let Some(gone) = named.find(|name| present.iter().all(|one| one.name != **name)) {
        let name = gone.clone();
        return Err(Fault::Refused(Refusal::SubscriptionGone { name }));
    }
    if let Some(only) = only {
        present.retain(|one| only.contains(&one.name));
    }
    return Ok(present);
}

async fn look(moment: &Connection, member: &Member, asked: &mut Asked) -> Result<Look, Fault> {
    let present = chosen(moment, member, asked.only.as_deref(), &asked.pins).await?;
    let newest = newest(moment, &member.swarm).await?;
    let mut read = Vec::new();
    for followed in present {
        let position = followed.position;
        let pin = asked.pins.entry(followed.name.clone());
        let from = *pin.or_insert(position);
        // A wait begins at the saved position, which only moves forward unless the server lost data.
        if from > newest || (asked.wait != Wait::No && from > position) {
            return Err(Fault::Refused(Refusal::PositionUnknown {
                subscription: followed.name,
                position,
                newest,
            }));
        }
        // ponytail: reads every unread number. Keep a count if someone has a million.
        let (numbers, held) = unread(moment, member, &followed, from, newest).await?;
        read.push(Unread {
            followed,
            from,
            numbers,
            held,
        });
    }
    return Ok(Look { newest, read });
}

/// Lists what fits of these unread numbers.
async fn fill(
    moment: &Connection,
    member: &Member,
    parts: Vec<(Part, BTreeSet<u64>)>,
    room: u32,
) -> Result<(Vec<Part>, Vec<Listed>), Fault> {
    let standing = member.room.standing.borrow().clone();
    let mut filling = Filling::new(parts, room);
    while let Some((place, number)) = filling.next() {
        let line = line(moment, member, &standing, number).await?;
        filling.list(place, line.expect("what is unread at this moment is there"));
    }
    let (parts, mut items, room) = filling.finish();
    add_bodies(moment, member, &mut items, room).await?;
    return Ok((parts, items));
}

async fn add_bodies(
    moment: &Connection,
    member: &Member,
    items: &mut [Listed],
    mut room: u32,
) -> Result<(), Fault> {
    for line in items {
        // Hundreds of short reads in a row are one long one.
        yield_now().await;
        // Its quotes are two characters shorter than the `null` that they replace.
        if let Some(body) = body(moment, &member.swarm, line.item, room + 2).await? {
            let topics = topics(moment, &member.swarm, line.item, &line.kind).await?;
            room = add_body(line, body, topics, room);
        }
    }
    return Ok(());
}

async fn line(
    moment: &Connection,
    member: &Member,
    standing: &Standing,
    number: u64,
) -> Result<Option<Listed>, Fault> {
    // As in `add_bodies`.
    yield_now().await;
    return listed(moment, member, standing, number).await;
}

#[cfg(test)]
mod tests {
    use std::collections::{BTreeSet, HashMap};
    use std::sync::Arc;
    use std::time::Duration;

    use qualm_wire::Follows;
    use tokio::join;
    use tokio::sync::{broadcast, mpsc};
    use tokio::time::timeout;

    use super::*;
    use crate::board::tests::empty_board;
    use crate::files::Files;
    use crate::rooms::tests::room;
    use crate::store::tests::place;
    use crate::store::{directory_of, open, to_sql};
    use crate::writer::{Confirm, NewPost, Stored, Write, write, written};

    #[tokio::test]
    async fn only_what_concerns_an_agent_wakes_its_wait() {
        let heron = Member {
            agent: 1,
            swarm: "atlas".into(),
            name: "heron".into(),
            credential_sha256: "heron".into(),
            room: room("1").into(),
        };
        let read = |name: &str, parts| Unread {
            followed: Followed {
                name: name.into(),
                position: 0,
                parts,
            },
            from: 0,
            numbers: BTreeSet::new(),
            held: 0,
        };
        let last = Look {
            newest: 5,
            read: vec![
                read(INBOX, BTreeSet::new()),
                read(
                    "helpdesk",
                    BTreeSet::from([
                        Follow::Topic("paper".into()),
                        Follow::Topic("printers".into()),
                        Follow::Author("wren".into()),
                        Follow::Post(3),
                    ]),
                ),
            ],
        };
        let news_of = |number, author: &str, topics: &[&str], post, addressed: &[(i64, bool)]| {
            let stored = Stored {
                number,
                author: author.into(),
                by_badly_rated: ["wren", "magpie"].contains(&author),
                post,
                topics: topics.iter().copied().map(String::from).collect(),
                addressed: addressed.iter().copied().collect(),
            };
            return News::Stored(stored.into());
        };
        let stored = |number, author, topics, post| news_of(number, author, topics, post, &[]);
        let sent_to = |agent, direct| news_of(6, "moth", &[], Some(4), &[(agent, direct)]);
        let printers = |number, author| stored(number, author, &["repairs", "printers"], None);
        let own = || printers(6, "heron");
        for (messages, wait, wakes) in [
            (vec![printers(6, "moth")], Wait::Unread, true),
            (vec![printers(5, "moth"), own()], Wait::Unread, false),
            (
                vec![stored(6, "moth", &["phones"], None)],
                Wait::Unread,
                false,
            ),
            (
                vec![stored(6, "wren", &["phones"], None)],
                Wait::Unread,
                true,
            ),
            (vec![stored(6, "moth", &[], Some(3))], Wait::Unread, true),
            (vec![stored(6, "moth", &[], Some(4))], Wait::Unread, false),
            (vec![printers(6, "magpie")], Wait::Unread, false),
            (vec![stored(6, "magpie", &[], Some(3))], Wait::Unread, true),
            (
                vec![news_of(6, "magpie", &["printers"], None, &[(1, true)])],
                Wait::Unread,
                true,
            ),
            (vec![News::Followed { agent: 1 }], Wait::Unread, true),
            (vec![News::Followed { agent: 2 }], Wait::Unread, false),
            // The first one no longer fits.
            (vec![printers(6, "moth"), own(), own()], Wait::Unread, true),
            (vec![sent_to(1, false)], Wait::Unread, true),
            (vec![sent_to(2, true)], Wait::Unread, false),
            (vec![sent_to(1, true)], Wait::Direct, true),
            (
                vec![sent_to(1, false), printers(7, "moth")],
                Wait::Direct,
                false,
            ),
        ] {
            let (sender, mut receiver) = broadcast::channel(2);
            for message in messages {
                assert!(sender.send(message).is_ok());
            }
            drop(sender);
            let woken = concerned(&mut receiver, &heron, &last, wait).await;
            assert_eq!(woken.is_ok(), wakes);
        }
        let all = Look {
            newest: 5,
            read: vec![read("all", BTreeSet::from([Follow::Everything]))],
        };
        for (author, wakes) in [("moth", true), ("magpie", false)] {
            let (sender, mut receiver) = broadcast::channel(1);
            assert!(sender.send(stored(6, author, &["phones"], None)).is_ok());
            drop(sender);
            let woken = concerned(&mut receiver, &heron, &all, Wait::Unread).await;
            assert_eq!(woken.is_ok(), wakes);
        }
    }

    fn topics(topics: &[&str]) -> Follows {
        return Follows {
            topics: topics.iter().copied().map(String::from).collect(),
            ..Follows::default()
        };
    }

    fn asked(wait: Wait) -> Asked {
        return Asked {
            only: None,
            pins: BTreeMap::new(),
            wait,
            room: ROOM_DEFAULT_CHARS,
        };
    }

    async fn heron_and_moth(writes: &mpsc::Sender<Write>) -> Result<[Member; 2], Fault> {
        let room = Arc::new(room("1"));
        let join = async |name: &str| {
            let agent = written(writes, |reply| Write::Join {
                swarm: "atlas".into(),
                room: room.clone(),
                name: name.into(),
                credential_sha256: name.into(),
                reply,
            });
            return Ok(Member {
                agent: agent.await?,
                swarm: "atlas".into(),
                name: name.into(),
                credential_sha256: name.into(),
                room: room.clone(),
            });
        };
        return Ok([join("heron").await?, join("moth").await?]);
    }

    /// Each `written` ends before the look goes on.
    #[tokio::test]
    async fn a_look_sees_one_moment() {
        let (_place, path) = place();
        let database = open(&path).await.unwrap();
        let boards = HashMap::from([("atlas".into(), empty_board())]);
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

            let moment = one_moment(&database, &heron).await?;
            follow(&["phones", "printers"]).await?;
            written(&writes, |reply| Write::Post {
                member: moth.clone(),
                post: NewPost {
                    title: "No dial tone on floor 2".into(),
                    body: String::new(),
                    topics: vec!["phones".into()],
                    new_topics: Vec::new(),
                    names: BTreeSet::new(),
                    files: Vec::new(),
                },
                reply,
            })
            .await?;
            let now = pull(&database, &heron, 1, asked(Wait::No)).await?;
            let part = &now.parts[1];
            assert_eq!((part.from, part.to, now.items.len()), (0, 1, 1));
            written(&writes, |reply| {
                return Write::Confirm(Confirm {
                    member: heron.clone(),
                    same_run: true,
                    parts: now.parts,
                    reply,
                });
            })
            .await?;
            let then = look(&moment, &heron, &mut asked(Wait::No)).await?;
            let helpdesk = &then.read[1];
            assert_eq!((helpdesk.from, then.newest), (0, 0));
            assert!(helpdesk.numbers.is_empty() && helpdesk.followed.parts.len() == 1);
            drop(writes);
            return Ok::<(), Fault>(());
        };
        let files = Files::open(&database, &path, None).await.unwrap();
        let (looked, wrote) = join!(
            looking,
            write(database.clone(), directory_of(&path), boards, files, queued)
        );
        assert!(looked.is_ok());
        wrote.unwrap();
    }

    #[tokio::test]
    async fn the_same_words_are_a_new_item_after_ten_minutes() {
        let (_place, path) = place();
        let database = open(&path).await.unwrap();
        let connection = database.connect().unwrap();
        let boards = HashMap::from([("atlas".into(), empty_board())]);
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
                        files: Vec::new(),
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
                let wait = if new { Wait::Unread } else { Wait::No };
                let both = async { join!(post(), pull(&database, &heron, 1, asked(wait))) };
                let both = timeout(Duration::from_secs(5), both).await;
                let (again, pulled) = both.expect("a new item wakes nobody");
                let (again, pulled) = (again?, pulled?);
                assert_eq!((again.new, again.item), (new, stored.item + u64::from(new)));
                assert_eq!(pulled.items.len(), usize::from(new));
                written(&writes, |reply| {
                    return Write::Confirm(Confirm {
                        member: heron.clone(),
                        same_run: true,
                        parts: pulled.parts,
                        reply,
                    });
                })
                .await?;
                stored = again;
            }
            drop(writes);
            return Ok::<(), Fault>(());
        };
        let files = Files::open(&database, &path, None).await.unwrap();
        let (posted, wrote) = join!(
            posting,
            write(database.clone(), directory_of(&path), boards, files, queued)
        );
        assert!(posted.is_ok());
        wrote.unwrap();
    }
}
