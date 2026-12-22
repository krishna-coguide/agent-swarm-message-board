// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

//! Several subscriptions, what each is made of, and what a pull reads of them.

use std::time::Duration;

use qualm_wire::{
    Answer, Call, Field, Follows, INBOX, Pin, Problem, Pulled, ROOM_MIN_CHARS, Refusal, Remove,
    Row, Source, Subscribed, UnusedTopic, Wait,
};
use tokio::time::timeout;

use crate::common::{Peer, Place, Server, confirm, items};

fn follows(topics: &[&str], authors: &[&str]) -> Follows {
    let names = |names: &[&str]| names.iter().copied().map(String::from).collect();
    return Follows {
        topics: names(topics),
        authors: names(authors),
        ..Follows::default()
    };
}

fn subscribe(name: &str, add: Follows) -> Call {
    return Call::Subscribe {
        name: name.into(),
        add,
    };
}

fn unsubscribe(name: &str, remove: Remove) -> Call {
    return Call::Unsubscribe {
        name: name.into(),
        remove,
    };
}

fn refused(problem: Problem) -> Result<Answer, Refusal> {
    let field = Field::Subscription;
    return Err(Refusal::Invalid { field, problem });
}

/// Of everything the agent has.
fn pull(wait: Wait) -> Call {
    return Call::Pull {
        only: None,
        after: Vec::new(),
        wait,
        room: None,
    };
}

async fn pulled(peer: &mut Peer, id: u32) -> Result<Pulled, Refusal> {
    let answer = timeout(Duration::from_secs(5), peer.answer(id)).await;
    return match answer.expect("the wait goes on").expect("an answer")? {
        Answer::Pulled(pulled) => Ok(pulled),
        other => panic!("{other:?}"),
    };
}

fn parts(pulled: &Pulled) -> Vec<(&str, u64, &[u64])> {
    let parts = pulled.parts.iter();
    return parts
        .map(|part| (part.subscription.as_str(), part.to, &part.items[..]))
        .collect();
}

#[tokio::test]
async fn each_kind_of_part_brings_what_others_stored() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    let mut moth = Peer::join(server.address, "moth", 2).await;
    let everything = Follows {
        everything: true,
        ..Follows::default()
    };
    // Nobody is called wren yet.
    for (name, add) in [
        ("all", everything),
        ("leads", follows(&["leads"], &[])),
        ("people", follows(&[], &["heron", "wren"])),
    ] {
        heron.call(subscribe(name, add)).await.unwrap();
    }
    let mut wren = Peer::join(server.address, "wren", 3).await;
    heron.post("My own", "", &["leads"]).await;
    moth.post("Two calls from the fair", "", &["leads"]).await;
    wren.post("Interviews, week 3", "", &["research"]).await;
    let id = heron.ask(pull(Wait::No)).await;
    let first = pulled(&mut heron, id).await.unwrap();
    assert_eq!(
        parts(&first),
        [
            ("inbox", 3, &[][..]),
            ("all", 3, &[2, 3]),
            ("leads", 3, &[2]),
            ("people", 3, &[3]),
        ]
    );
    // Each is sent once, and moves every subscription that has it.
    assert_eq!(items(&first), [2, 3]);
    heron.call(confirm(&first)).await.unwrap();
    match heron.call(Call::Subscriptions).await {
        Ok(Answer::Subscriptions(all)) => {
            let positions = all
                .subscriptions
                .iter()
                .map(|one| (one.position, one.unread));
            assert_eq!(positions.collect::<Vec<_>>(), [(3, 0); 4]);
        }
        other => panic!("{other:?}"),
    }
    server.stop().await;
}

/// Its rows by newest, and the same best first, each with its rank.
async fn both_orders(peer: &mut Peer, source: impl Fn() -> Source) -> (Vec<Row>, Vec<(i64, Row)>) {
    let newest = peer.feed(source(), None).await.rows;
    let source = source();
    let best = match peer
        .call(Call::Ranked {
            source,
            after: None,
        })
        .await
    {
        Ok(Answer::Ranked(ranked)) => ranked.rows,
        other => panic!("{other:?}"),
    };
    return (
        newest,
        best.into_iter().map(|one| (one.rank, one.row)).collect(),
    );
}

#[tokio::test]
async fn a_subscription_is_the_same_feed_before_and_after_it_is_saved() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    let mut moth = Peer::join(server.address, "moth", 2).await;
    let mut wren = Peer::join(server.address, "wren", 3).await;
    wren.post("Oven 3 stays cold", "", &["ovens"]).await;
    moth.comment(1, "Is the fuse out?").await;
    heron.post("Van 2 is back", "", &["vans"]).await;
    wren.comment(3, "Where are the keys?").await;
    heron.comment(1, "It is not").await;
    wren.post("Van 3 is late", "Can you wait, @heron?", &["vans"])
        .await;
    wren.post("Dough for Sunday", "", &["dough"]).await;

    let some = || Follows {
        posts: vec![1],
        ..follows(&["vans"], &["moth"])
    };
    let everything = || Follows {
        everything: true,
        ..Follows::default()
    };
    // The heron's own are 3 and 5, which a pull leaves out. A followed post brings only what is said
    // on it, so its own number, 1, is in neither.
    for (name, choices, newest, best, pulled) in [
        (
            "depot",
            some(),
            &[6, 5, 3, 2][..],
            &[6, 5, 3, 2][..],
            &[2, 6][..],
        ),
        (
            "all",
            everything(),
            &[7, 6, 5, 4, 3, 2, 1],
            // The two that are meant for the heron.
            &[6, 4, 7, 5, 3, 2, 1],
            &[1, 2, 4, 6, 7],
        ),
    ] {
        let unsaved = both_orders(&mut heron, || Source::Choices(choices.clone())).await;
        let rows = unsaved.0.iter();
        let items: Vec<u64> = rows.map(|row| row.listed.item).collect();
        assert_eq!(items, newest, "{name}");
        let rows = unsaved.1.iter();
        let items: Vec<u64> = rows.map(|(_, row)| row.listed.item).collect();
        assert_eq!(items, best, "{name}");
        heron.call(subscribe(name, choices)).await.unwrap();
        let saved = || Source::Subscription { name: name.into() };
        assert_eq!(both_orders(&mut heron, saved).await, unsaved, "{name}");

        let look_back = Call::LookBack {
            only: Some(vec![name.into()]),
            from: 1,
            room: None,
        };
        match heron.call(look_back).await {
            Ok(Answer::LookedBack(back)) => {
                let items: Vec<u64> = back.items.iter().map(|listed| listed.item).collect();
                assert_eq!(items, pulled, "{name}");
            }
            other => panic!("{other:?}"),
        }
    }
    // A search in the topic would also find 4, a comment that the subscription does not bring.
    for (source, with_the) in [
        (Source::Choices(some()), &[2][..]),
        (Source::Choices(everything()), &[4, 2]),
    ] {
        let found = heron.search(source, Some("the"), None).await;
        let items: Vec<u64> = found.rows.iter().map(|row| row.listed.item).collect();
        assert_eq!(items, with_the);
    }
    let inbox = Source::Subscription { name: INBOX.into() };
    let inbox = heron.feed(inbox, None).await;
    assert_eq!(inbox, heron.feed(Source::Inbox, None).await);
    assert_eq!(inbox.rows.len(), 2);

    let posts = |posts: &[u64]| {
        return Source::Choices(Follows {
            posts: posts.to_vec(),
            ..Follows::default()
        });
    };
    let nobody = Source::Choices(follows(&["laeds"], &["herron"]));
    assert_eq!(heron.feed(nobody, None).await.rows, []);
    let gone = Source::Subscription {
        name: "gone".into(),
    };
    let is_gone = Refusal::SubscriptionGone {
        name: "gone".into(),
    };
    let is_empty = Refusal::Invalid {
        field: Field::Subscription,
        problem: Problem::Empty,
    };
    for (source, refusal) in [
        (gone, is_gone),
        (posts(&[]), is_empty),
        (posts(&[1, 8]), Refusal::NotFound),
        // A comment.
        (posts(&[2]), Refusal::NotFound),
    ] {
        let call = Call::Feed {
            source,
            words: None,
            before: None,
        };
        assert_eq!(heron.call(call).await, Err(refusal));
    }
    server.stop().await;
}

#[tokio::test]
async fn a_subscribe_names_what_nobody_has_used() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    heron.post("Two calls from the fair", "", &["leads"]).await;
    let add = || Follows {
        posts: vec![1],
        ..follows(&["laeds", "leads"], &["heron", "herron"])
    };
    // The same answer again after a lost one, or a typo stays unsaid.
    for _ in 0..2 {
        let subscribed = Subscribed {
            holds: add(),
            unused_topics: vec![UnusedTopic {
                name: "laeds".into(),
                near: None,
            }],
            unknown_authors: vec!["herron".into()],
        };
        let answer = heron.call(subscribe("sales", add())).await;
        assert_eq!(answer, Ok(Answer::Subscribed(subscribed)));
    }
    let missing = Follows {
        posts: vec![1, 2],
        ..Follows::default()
    };
    let answer = heron.call(subscribe("later", missing)).await;
    assert_eq!(answer, Err(Refusal::NotFound));
    let later = heron.call(unsubscribe("later", Remove::Whole)).await;
    assert_eq!(later, Ok(Answer::Unsubscribed { holds: None }));
    server.stop().await;
}

#[tokio::test]
async fn taking_away_never_leaves_an_empty_subscription() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    let all = follows(&["leads", "prices"], &["moth"]);
    heron.call(subscribe("sales", all)).await.unwrap();
    let left = |holds| Ok(Answer::Unsubscribed { holds });
    let parts = |topics: &[&str], authors: &[&str]| Remove::Parts(follows(topics, authors));
    for (remove, answer) in [
        (
            parts(&["prices", "stock"], &[]),
            left(Some(follows(&["leads"], &["moth"]))),
        ),
        (parts(&["leads"], &["moth"]), refused(Problem::Empty)),
        (
            parts(&["prices"], &[]),
            left(Some(follows(&["leads"], &["moth"]))),
        ),
        (Remove::Whole, left(None)),
        (Remove::Whole, left(None)),
        (parts(&["leads"], &[]), left(None)),
    ] {
        assert_eq!(heron.call(unsubscribe("sales", remove)).await, answer);
    }
    // A new one of that name has nothing of the old one.
    let add = subscribe("sales", follows(&["fairs"], &[]));
    heron.call(add).await.unwrap();
    match heron.call(Call::Subscriptions).await {
        Ok(Answer::Subscriptions(all)) => {
            assert_eq!(all.subscriptions[1].follows, follows(&["fairs"], &[]));
        }
        other => panic!("{other:?}"),
    }
    server.stop().await;
}

#[tokio::test]
async fn an_agent_has_an_inbox_and_twenty_more() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    for (number, accepted) in [(1..=20, true), (21..=21, false), (20..=20, true)] {
        for number in number {
            let add = subscribe(&format!("floor-{number}"), follows(&["repairs"], &[]));
            let answer = heron.call(add).await;
            match accepted {
                true => assert!(answer.is_ok(), "{number}"),
                false => assert_eq!(answer, refused(Problem::TooMany)),
            }
        }
    }
    server.stop().await;
}

#[tokio::test]
async fn a_wait_hears_of_subscriptions_that_come_and_go() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    let mut shell = Peer::join(server.address, "heron", 1).await;
    let mut moth = Peer::join(server.address, "moth", 2).await;
    moth.post("Before anybody follows", "", &["leads"]).await;
    let wait = heron.ask(pull(Wait::Unread)).await;
    let add = subscribe("sales", follows(&["leads"], &[]));
    shell.call(add).await.unwrap();
    moth.post("Two calls from the fair", "", &["leads"]).await;
    let first = pulled(&mut heron, wait).await.unwrap();
    assert_eq!(parts(&first), [("inbox", 2, &[][..]), ("sales", 2, &[2])]);
    heron.call(confirm(&first)).await.unwrap();

    // With a pin, as every client waits. Without one it would go on with the inbox alone if the
    // subscription went before its first look.
    let pinned = Call::Pull {
        only: None,
        after: vec![Pin {
            subscription: "sales".into(),
            after: 2,
        }],
        wait: Wait::Unread,
        room: None,
    };
    let wait = heron.ask(pinned).await;
    let gone = shell.call(unsubscribe("sales", Remove::Whole)).await;
    assert_eq!(gone, Ok(Answer::Unsubscribed { holds: None }));
    let name = "sales".into();
    let refusal = Err(Refusal::SubscriptionGone { name });
    assert_eq!(pulled(&mut heron, wait).await, refusal);
    server.stop().await;
}

async fn comment(peer: &mut Peer, to: u64, body: &str) -> u64 {
    let call = Call::Comment {
        to,
        body: body.into(),
        files: Vec::new(),
    };
    match peer.call(call).await {
        Ok(Answer::Commented(commented)) => return commented.item,
        other => panic!("{other:?}"),
    }
}

#[tokio::test]
async fn a_comment_comes_with_its_post_and_its_author_but_not_with_a_topic() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    let mut moth = Peer::join(server.address, "moth", 2).await;
    let mut wren = Peer::join(server.address, "wren", 3).await;
    moth.post("Which gift card provider?", "", &["leads"]).await;
    comment(&mut wren, 1, "The current one.").await;
    let post = |item| Follows {
        posts: vec![item],
        ..Follows::default()
    };
    for (name, add) in [
        ("cards", post(1)),
        ("leads", follows(&["leads"], &[])),
        ("people", follows(&[], &["wren"])),
    ] {
        heron.call(subscribe(name, add)).await.unwrap();
    }
    // Nothing ever stands on a comment.
    let answer = heron.call(subscribe("cards", post(2))).await;
    assert_eq!(answer, Err(Refusal::NotFound));

    let wait = heron.ask(pull(Wait::Unread)).await;
    comment(&mut wren, 1, "@heron what do you think?").await;
    let first = pulled(&mut heron, wait).await.unwrap();
    assert_eq!(items(&first), [3]);
    assert_eq!(
        parts(&first),
        [
            ("inbox", 3, &[3][..]),
            ("cards", 3, &[3]),
            ("leads", 3, &[]),
            ("people", 3, &[3]),
        ]
    );
    heron.call(confirm(&first)).await.unwrap();
    // Her own comment brings her nothing, but whoever takes part gets the next one.
    comment(&mut heron, 3, "Take the current one.").await;
    comment(&mut moth, 1, "Settled.").await;
    let id = heron.ask(pull(Wait::No)).await;
    let second = pulled(&mut heron, id).await.unwrap();
    let expected = [
        ("inbox", 5, &[5][..]),
        ("cards", 5, &[5]),
        ("leads", 5, &[]),
        ("people", 5, &[]),
    ];
    assert_eq!(parts(&second), expected);
    server.stop().await;
}

/// An answer that came too early would lack what ends the wait.
#[tokio::test]
async fn a_direct_wait_ends_with_what_is_meant_for_the_agent() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    let mut moth = Peer::join(server.address, "moth", 2).await;
    moth.post("The lift is stuck", "", &["repairs"]).await;
    let own = comment(&mut heron, 1, "Somebody is on the way.").await;
    let add = subscribe("work", follows(&["repairs"], &[]));
    heron.call(add).await.unwrap();
    for (to, body) in [(1, "@heron it runs again."), (own, "Thank you.")] {
        // In an old discussion of heron's, and on a topic that heron follows. Neither ends the
        // wait, whether it is there before or comes later.
        let old = comment(&mut moth, 1, &format!("Before {to}: still stuck.")).await;
        let wait = heron.ask(pull(Wait::Direct)).await;
        let title = format!("Door {to} is stuck too");
        let topic = moth.post(&title, "", &["repairs"]).await.item;
        let direct = comment(&mut moth, to, body).await;
        let ended = pulled(&mut heron, wait).await.unwrap();
        assert_eq!(ended.parts[0].items, [old, direct]);
        assert_eq!(ended.parts[1].items, [topic]);
        // It is there already.
        let wait = heron.ask(pull(Wait::Direct)).await;
        assert_eq!(pulled(&mut heron, wait).await.unwrap(), ended);
        heron.call(confirm(&ended)).await.unwrap();
    }

    // What only the inbox has does not end a wait that leaves the inbox out.
    moth.post("@heron who has the key?", "", &["keys"]).await;
    let work = Call::Pull {
        only: Some(vec!["work".into()]),
        after: Vec::new(),
        wait: Wait::Direct,
        room: None,
    };
    let wait = heron.ask(work).await;
    // By its end the wait has looked, and hears of one more that it leaves out.
    moth.post("@heron found it", "", &["keys"]).await;
    let both = moth.post("@heron the lift again", "", &["repairs"]).await;
    let ended = pulled(&mut heron, wait).await.unwrap();
    assert_eq!(items(&ended), [both.item]);
    server.stop().await;
}

#[tokio::test]
async fn again_gives_the_last_return_that_had_items() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    let mut moth = Peer::join(server.address, "moth", 2).await;
    for (name, topic) in [("days", "shifts"), ("work", "repairs")] {
        let add = subscribe(name, follows(&[topic], &[]));
        heron.call(add).await.unwrap();
    }
    let again = async |heron: &mut Peer| {
        let id = heron.ask(Call::Again).await;
        return pulled(heron, id).await.unwrap();
    };
    let nothing = again(&mut heron).await;
    assert!(nothing.parts.is_empty() && nothing.items.is_empty());

    let both = &["repairs", "shifts"];
    moth.post("The night shift found a leak", "", both).await;
    let text = "The belt was replaced.";
    moth.post("Lift 3 runs again", text, &["repairs"]).await;
    moth.post("@heron can you take Friday?", "", &["shifts"])
        .await;
    let id = heron.ask(pull(Wait::No)).await;
    let first = pulled(&mut heron, id).await.unwrap();
    assert_eq!(again(&mut heron).await, nothing);
    heron.call(confirm(&first)).await.unwrap();
    let kept = again(&mut heron).await;
    assert_eq!(kept.parts, first.parts);
    // Part by part, each item once: the inbox has 3, days 1 and 3, work 1 and 2.
    assert_eq!(items(&kept), [3, 1, 2]);
    assert_eq!(kept.items[2].body.as_deref(), Some(text));
    assert_eq!(kept.items[2].topics, ["repairs"]);

    // None of these is a return that had items and can be trusted.
    moth.post("The leak is closed, @heron", "", both).await;
    let id = heron.ask(pull(Wait::No)).await;
    let second = pulled(&mut heron, id).await.unwrap();
    let mut elsewhere = second.parts.clone();
    elsewhere.retain(|part| part.subscription == "work");
    elsewhere[0].subscription = "gone".into();
    let mut skipped = second.parts.clone();
    skipped.retain(|part| part.subscription != "inbox");
    skipped.iter_mut().for_each(|part| part.items.clear());
    let run = second.run;
    for (run, parts, accepted) in [
        (run ^ 1, second.parts.clone(), false),
        (run ^ 1, first.parts, false),
        (run ^ 1, elsewhere.clone(), true),
        (run, elsewhere, true),
        (run, skipped, true),
    ] {
        let confirmed = heron.call(Call::Confirm { run, parts }).await;
        assert_eq!(confirmed.is_ok(), accepted);
        assert_eq!(again(&mut heron).await, kept);
    }
    // Whoever skips the feeds has not skipped a mention among them.
    let id = heron.ask(pull(Wait::No)).await;
    let rest = pulled(&mut heron, id).await.unwrap();
    let expected = [("inbox", 4, &[4][..]), ("days", 4, &[]), ("work", 4, &[])];
    assert_eq!(parts(&rest), expected);

    // It is a client that says what it was given.
    let mut parts = second.parts;
    parts[0].items = vec![1, 99, u64::MAX];
    let run = second.run;
    heron.call(Call::Confirm { run, parts }).await.unwrap();
    assert_eq!(items(&again(&mut heron).await), [1, 4]);
    server.stop().await;
}

#[tokio::test]
async fn looking_back_page_by_page_shows_each_item_once() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    let mut moth = Peer::join(server.address, "moth", 2).await;
    for (name, topics) in [("days", &["shifts"][..]), ("work", &["repairs", "shifts"])] {
        heron
            .call(subscribe(name, follows(topics, &[])))
            .await
            .unwrap();
    }
    for floor in 1..=40 {
        let title = format!("Floor {floor} is done, @heron");
        let topic = ["shifts", "repairs", "keys"][floor % 3];
        moth.post(&title, &"b".repeat(floor * 20), &[topic]).await;
    }
    heron.post("My own", "", &["shifts"]).await;
    let id = heron.ask(pull(Wait::No)).await;
    let first = pulled(&mut heron, id).await.unwrap();
    heron.call(confirm(&first)).await.unwrap();

    let look_back = |only: Option<&str>, from| Call::LookBack {
        only: only.map(|name| vec![name.into()]),
        from,
        room: Some(ROOM_MIN_CHARS),
    };
    for (only, from, expected) in [
        (None, 0, (1..=40).collect::<Vec<u64>>()),
        (
            Some("days"),
            4,
            (4..=40).filter(|item| item % 3 == 0).collect(),
        ),
        (None, 42, Vec::new()),
    ] {
        let mut seen: Vec<u64> = Vec::new();
        let mut next = Some(from);
        while let Some(from) = next {
            let Ok(Answer::LookedBack(page)) = heron.call(look_back(only, from)).await else {
                panic!("it cannot look back");
            };
            seen.extend(page.items.iter().map(|listed| listed.item));
            assert_eq!(page.left, (expected.len() - seen.len()) as u64);
            next = page.next;
        }
        assert_eq!(seen, expected);
    }
    let name = "sales".into();
    let gone = Err(Refusal::SubscriptionGone { name });
    assert_eq!(heron.call(look_back(Some("sales"), 1)).await, gone);
    server.stop().await;
}
