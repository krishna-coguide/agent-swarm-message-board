use qualm_wire::{Answer, Listed, PULLED_MAX_CHARS, Part, Refusal, ServerMessage};
use serde::Serialize;
use turso::{Connection, Database};

use crate::socket::Member;
use crate::store::{Fault, connect, listed, newest, subscriptions, unanswered, unread};

/// The shortest entry of a list, so no list has more than `PULLED_MAX_CHARS` divided by this.
const LISTED_MIN_CHARS: usize = 70;

struct Look {
    position: u64,
    newest: u64,
    part: Part,
}

/// Lists what is unread after `after`, or after the saved position.
pub async fn pull(
    database: &Database,
    member: &Member,
    run: u32,
    after: Option<u64>,
) -> Result<Part, Fault> {
    let moment = one_moment(database).await?;
    let look = look(&moment, member, run, after).await?;
    if look.part.from > look.newest {
        return Err(Fault::Refused(Refusal::PositionUnknown {
            position: look.position,
            newest: look.newest,
        }));
    }
    return Ok(look.part);
}

/// Whatever is stored from here on, this connection does not see. Otherwise a look could read the
/// topics, miss one that is added, and then pass a post on it.
async fn one_moment(database: &Database) -> Result<Connection, Fault> {
    let connection = connect(database)?;
    connection.execute("BEGIN", ()).await.map_err(unanswered)?;
    return Ok(connection);
}

async fn look(
    moment: &Connection,
    member: &Member,
    run: u32,
    after: Option<u64>,
) -> Result<Look, Fault> {
    let Some(subscription) = subscriptions(moment, member.agent).await?.pop() else {
        return Err(Fault::Refused(Refusal::NoSubscription));
    };
    let position = subscription.position;
    let from = after.unwrap_or(position);
    let newest = newest(moment, &member.swarm).await?;
    // ponytail: reads every unread number. Keep a count if someone has a million.
    let numbers = unread(moment, member, &subscription.topics, from, newest).await?;
    let mut candidates = Vec::new();
    for number in numbers.iter().take(PULLED_MAX_CHARS / LISTED_MIN_CHARS) {
        candidates.extend(listed(moment, &member.swarm, *number).await?);
    }
    let nothing_listed = Part {
        subscription: subscription.name,
        run,
        from,
        to: newest,
        left: u64::try_from(numbers.len()).expect("a count fits"),
        items: Vec::new(),
    };
    return Ok(Look {
        position,
        newest,
        part: fill(nothing_listed, candidates),
    });
}

/// Lists as many of the unread items as fit, then adds each body that still fits whole.
fn fill(mut part: Part, unread: Vec<Listed>) -> Part {
    let around = ServerMessage::Answer {
        id: u32::MAX,
        answer: Answer::Pulled { parts: Vec::new() },
    };
    let mut room = PULLED_MAX_CHARS - chars(&around) - chars(&part);
    let mut bodies = Vec::new();
    for mut listed in unread {
        let body = listed.body.take();
        let size = chars(&listed) + ",".len();
        if size > room {
            break;
        }
        room -= size;
        part.left -= 1;
        part.items.push(listed);
        bodies.push(body);
    }
    for (listed, body) in part.items.iter_mut().zip(bodies) {
        let size = chars(&body).saturating_sub("null".len());
        if size <= room {
            room -= size;
            listed.body = body;
        }
    }
    if part.left > 0
        && let Some(last) = part.items.last()
    {
        part.to = last.item;
    }
    return part;
}

fn chars(value: &impl Serialize) -> usize {
    let json = serde_json::to_string(value).expect("wire types are always JSON");
    return json.chars().count();
}

#[cfg(test)]
mod tests {
    use tokio::join;
    use tokio::sync::mpsc;

    use super::*;
    use crate::store::open;
    use crate::store::tests::place;
    use crate::writer::{Write, write, written};

    fn unread_items(titles: &[&str], body: &str) -> (Part, Vec<Listed>) {
        let part = Part {
            subscription: "helpdesk".into(),
            run: u32::MAX,
            from: 0,
            to: 1_000,
            left: titles.len() as u64,
            items: Vec::new(),
        };
        let listed = |(item, title): (u64, &&str)| Listed {
            item,
            author: "a".into(),
            posted_at: 1_797_902_000,
            title: (*title).into(),
            body: Some(body.into()),
        };
        return (part, (1..).zip(titles).map(listed).collect());
    }

    fn size(part: Part) -> usize {
        return chars(&ServerMessage::Answer {
            id: u32::MAX,
            answer: Answer::Pulled { parts: vec![part] },
        });
    }

    #[test]
    fn an_answer_lists_first_and_adds_bodies_while_they_fit() {
        let quotes = "\"".repeat(120);
        for (titles, body, listed, bodies, to) in [
            (vec![], "", 0, 0, 1_000),
            (vec!["Printer"], "", 1, 1, 1_000),
            (vec!["Printer"; 3], &*"é".repeat(3_000), 3, 2, 1_000),
            (vec!["Printer"; 3], &*"\"".repeat(3_000), 3, 1, 1_000),
            (
                vec![&*quotes; 200],
                "The paper tray on floor 2 is empty.",
                22,
                0,
                22,
            ),
        ] {
            let (part, unread) = unread_items(&titles, body);
            let count = unread.len();
            let part = fill(part, unread);
            assert_eq!(part.items.len(), listed);
            let whole = part.items.iter().filter(|item| item.body.is_some());
            assert_eq!(whole.count(), bodies);
            assert_eq!((part.left as usize, part.to), (count - listed, to));
            assert!(size(part) <= PULLED_MAX_CHARS);
        }
    }

    #[test]
    fn a_body_fits_whole_or_not_at_all() {
        let filled = |length| {
            let (part, unread) = unread_items(&["Printer"], &"b".repeat(length));
            return fill(part, unread);
        };
        let longest = (0..PULLED_MAX_CHARS)
            .rfind(|length| filled(*length).items[0].body.is_some())
            .unwrap();
        // One is kept for the comma that a second item would need.
        assert_eq!(size(filled(longest)), PULLED_MAX_CHARS - 1);
    }

    #[test]
    fn no_list_has_room_for_more_than_is_read() {
        let (_, mut unread) = unread_items(&["P"], "");
        unread[0].body = None;
        assert!(chars(&unread[0]) + ",".len() >= LISTED_MIN_CHARS);
    }

    /// Each `written` ends before the look goes on.
    #[tokio::test]
    async fn a_look_sees_one_moment() {
        let (_place, path) = place();
        let database = open(&path).await.unwrap();
        let (writes, queued) = mpsc::channel(1);
        let looking = async {
            let mut members = Vec::new();
            for (name, credential) in [("heron", "1"), ("moth", "2")] {
                let agent = written(&writes, |reply| Write::Join {
                    swarm: "atlas".into(),
                    key_sha256: "1".into(),
                    name: name.into(),
                    credential_sha256: credential.into(),
                    reply,
                });
                members.push(Member {
                    agent: agent.await?,
                    swarm: "atlas".into(),
                    name: name.into(),
                });
            }
            let [heron, moth] = &members[..] else {
                panic!("two have joined");
            };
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
            let part = look(&moment, heron, 1, None).await?.part;
            assert_eq!((part.to, part.left, part.items.len()), (0, 0, 0));
            let part = pull(&database, heron, 1, None).await?;
            assert_eq!((part.to, part.left, part.items.len()), (1, 0, 1));
            drop(writes);
            return Ok::<(), Fault>(());
        };
        let (looked, wrote) = join!(looking, write(database.clone(), queued));
        assert!(looked.is_ok());
        wrote.unwrap();
    }
}
