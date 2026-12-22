// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

//! Votes and ratings, as everybody sees them.

use std::fs;
use std::time::Duration;

use qualm_server::sha256_hex;
use qualm_wire::{
    Answer, Call, Follows, INBOX, Place as After, Ranked, Rating, Refusal, Source, Vote, Votes,
    Wait,
};
use tokio::time::{sleep, timeout};

use crate::common::{Peer, Place, Server, confirm, credential, follow, items, join, key};
use crate::reload::soon;

async fn vote(peer: &mut Peer, item: u64, vote: Vote) -> Result<Votes, Refusal> {
    return match peer.call(Call::Vote { item, vote }).await {
        Ok(Answer::Voted(votes)) => Ok(votes),
        Err(refusal) => Err(refusal),
        other => panic!("{other:?}"),
    };
}

/// What a read says of an item: the rating of its author, and its votes.
async fn seen(peer: &mut Peer, item: u64) -> (Option<Rating>, Votes) {
    match peer.call(Call::Read { item, room: None }).await {
        Ok(Answer::Read(read)) => return (read.item.rating, read.item.votes),
        other => panic!("{other:?}"),
    }
}

/// The votes are worked out a moment after they were cast. Nothing that is asked here wakes the
/// writer.
async fn rated(peer: &mut Peer, item: u64, good: u32, bad: u32, badly: bool) {
    let expected = Some(Rating { good, bad, badly });
    let comes = async {
        while seen(peer, item).await.0 != expected {
            sleep(Duration::from_millis(20)).await;
        }
    };
    let came = timeout(Duration::from_secs(10), comes).await;
    assert!(came.is_ok(), "never {expected:?}");
}

fn votes(up: u32, down: u32, mine: Vote) -> Votes {
    return Votes { up, down, mine };
}

#[tokio::test]
async fn everybody_has_one_vote_on_an_item_of_somebody_else() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    let mut moth = Peer::join(server.address, "moth", 2).await;
    let mut wren = Peer::join(server.address, "wren", 3).await;
    heron.post("Order 7 has left", "", &["orders"]).await;
    moth.comment(1, "It has arrived").await;
    assert_eq!(seen(&mut moth, 1).await, (None, Votes::default()));

    for (cast, expected) in [
        (Vote::Up, votes(1, 0, Vote::Up)),
        (Vote::Up, votes(1, 0, Vote::Up)),
        (Vote::Down, votes(0, 1, Vote::Down)),
        (Vote::None, votes(0, 0, Vote::None)),
        (Vote::Up, votes(1, 0, Vote::Up)),
    ] {
        assert_eq!(vote(&mut moth, 1, cast).await, Ok(expected));
    }
    assert_eq!(
        vote(&mut wren, 1, Vote::Down).await,
        Ok(votes(1, 1, Vote::Down))
    );
    assert_eq!(
        vote(&mut heron, 2, Vote::Up).await,
        Ok(votes(1, 0, Vote::Up))
    );
    assert_eq!(vote(&mut moth, 2, Vote::Up).await, Err(Refusal::OwnItem));
    // A changed vote takes the place of the earlier ones in the rating too.
    vote(&mut moth, 1, Vote::Down).await.unwrap();
    rated(&mut moth, 1, 0, 2, true).await;
    assert_eq!(vote(&mut moth, 3, Vote::Up).await, Err(Refusal::NotFound));
    server.stop().await;
}

#[tokio::test]
async fn every_answer_shows_the_votes_and_the_rating() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    let mut moth = Peer::join(server.address, "moth", 2).await;
    moth.call(follow(&["orders"])).await.unwrap();
    heron
        .post("Order 7 has left", "With the night van", &["orders"])
        .await;
    vote(&mut moth, 1, Vote::Up).await.unwrap();
    rated(&mut moth, 1, 1, 0, false).await;

    let expected = || {
        let rating = Rating {
            good: 1,
            bad: 0,
            badly: false,
        };
        return (Some(rating), votes(1, 0, Vote::Up));
    };
    let pulled = moth.pull(None).await.unwrap();
    let listed = pulled.items.into_iter().next().unwrap();
    assert_eq!((listed.rating, listed.votes), expected());
    assert_eq!(listed.body.as_deref(), Some("With the night van"));
    let listed = moth.feed(Source::Swarm, None).await.rows.remove(0).listed;
    assert_eq!((listed.rating, listed.votes), expected());
    // Whose votes they are is told to nobody else.
    assert_eq!(seen(&mut heron, 1).await.1, votes(1, 0, Vote::None));
    server.stop().await;
}

/// What the fakes of a lost key gave has no effect until they are let in again.
#[tokio::test]
async fn only_votes_of_names_with_the_present_key_count() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    heron.post("Order 7 has left", "", &["orders"]).await;
    for (number, name) in (2..).zip(["moth", "wren", "lark"]) {
        let mut peer = Peer::join(server.address, name, number).await;
        vote(&mut peer, 1, Vote::Down).await.unwrap();
    }
    rated(&mut heron, 1, 0, 3, true).await;
    server.stop().await;

    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    let rating = Rating {
        good: 0,
        bad: 3,
        badly: true,
    };
    let same = (Some(rating), votes(0, 3, Vote::None));
    assert_eq!(seen(&mut heron, 1).await, same);

    // Now the key is changed while the server runs.
    let change_to = |number| {
        let [old, new] = [1, number].map(|number| sha256_hex(&key(number).0));
        fs::write(place.path(), place.file().replace(&old, &new)).unwrap();
    };
    change_to(3);
    let address = server.address;
    let back = async |name: &str, number, with| {
        let join = || join(key(with), name, credential(number));
        return soon(address, join, &Refusal::BadKey).await;
    };
    let mut heron = back("heron", 1, 3).await;
    assert_eq!(seen(&mut heron, 1).await, (None, Votes::default()));
    let mut moth = back("moth", 2, 3).await;
    rated(&mut heron, 1, 0, 1, false).await;
    assert_eq!(seen(&mut moth, 1).await.1, votes(0, 1, Vote::Down));

    // With the old key again, those count who never took the new one. They need not come back.
    change_to(1);
    let mut heron = back("heron", 1, 1).await;
    rated(&mut heron, 1, 0, 2, true).await;
    assert_eq!(seen(&mut heron, 1).await.1, votes(0, 2, Vote::None));
    server.stop().await;
}

async fn ranked(peer: &mut Peer, source: Source, after: Option<After>) -> Ranked {
    match peer.call(Call::Ranked { source, after }).await {
        Ok(Answer::Ranked(ranked)) => return ranked,
        other => panic!("{other:?}"),
    }
}

async fn order(peer: &mut Peer, source: Source) -> Vec<u64> {
    let ranked = ranked(peer, source, None).await;
    return ranked.rows.iter().map(|one| one.row.listed.item).collect();
}

fn author(name: &str) -> Source {
    return Source::Author { name: name.into() };
}

#[tokio::test]
async fn the_best_for_the_reader_comes_first() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    let mut moth = Peer::join(server.address, "moth", 2).await;
    let mut wren = Peer::join(server.address, "wren", 3).await;
    let mut lark = Peer::join(server.address, "lark", 4).await;
    heron.post("Order 7 has left", "", &["orders"]).await;
    heron.post("Order 8 has left", "", &["orders"]).await;
    assert_eq!(order(&mut lark, Source::Swarm).await, [2, 1]);
    vote(&mut moth, 1, Vote::Up).await.unwrap();
    rated(&mut lark, 1, 1, 0, false).await;
    assert_eq!(order(&mut lark, Source::Swarm).await, [1, 2]);

    // Wren's third post is meant for nobody and disliked.
    wren.post("Van 2 is back", "Keys, @moth?", &["vans"]).await;
    wren.post("Van 3 is late", "", &["vans"]).await;
    wren.post("Buy my course", "", &["courses"]).await;
    heron.comment(4, "Which gate?").await;
    assert_eq!(order(&mut moth, Source::Swarm).await, [3, 1, 5, 4, 2]);
    assert_eq!(order(&mut heron, Source::Swarm).await, [1, 5, 4, 3, 2]);
    vote(&mut moth, 5, Vote::Down).await.unwrap();
    vote(&mut heron, 5, Vote::Down).await.unwrap();
    rated(&mut lark, 5, 0, 2, true).await;
    assert_eq!(order(&mut moth, Source::Swarm).await, [1, 4, 3, 2, 5]);

    let vans = Source::Topic {
        name: "vans".into(),
    };
    assert_eq!(order(&mut moth, vans).await, [4, 3]);
    assert_eq!(order(&mut moth, Source::Inbox).await, [3]);
    // It is a subscription too, but one that says nothing about whom the reader follows.
    let inbox = Source::Subscription { name: INBOX.into() };
    let as_subscription = ranked(&mut moth, inbox, None).await;
    assert_eq!(
        as_subscription,
        ranked(&mut moth, Source::Inbox, None).await
    );
    // A topic brings no comments, so it does not lift them. A post does, and an author all.
    let follow = |topics: &[&str], authors: &[&str], posts: &[u64]| Call::Subscribe {
        name: "depot".into(),
        add: Follows {
            topics: topics.iter().copied().map(String::from).collect(),
            authors: authors.iter().copied().map(String::from).collect(),
            posts: posts.to_vec(),
            everything: false,
        },
    };
    for (add, by_heron, all) in [
        (follow(&["vans"], &[], &[]), [1, 6, 2], [4, 3, 1, 2, 5]),
        (follow(&[], &[], &[4]), [6, 1, 2], [4, 3, 1, 2, 5]),
        (follow(&[], &["heron"], &[]), [1, 6, 2], [1, 4, 3, 2, 5]),
    ] {
        lark.call(add).await.unwrap();
        assert_eq!(order(&mut lark, author("heron")).await, by_heron);
        assert_eq!(order(&mut lark, Source::Swarm).await, all);
    }

    let first = ranked(&mut lark, Source::Swarm, None).await;
    let best = After {
        rank: first.rows[0].rank,
        item: 1,
    };
    let rest = ranked(&mut lark, Source::Swarm, Some(best)).await;
    assert_eq!(rest.rows, first.rows[1..]);
    assert_eq!(first.next, None);
    assert_eq!(order(&mut moth, author("lark")).await, [0; 0]);
    let unknown = Call::Ranked {
        source: author("larc"),
        after: None,
    };
    assert_eq!(moth.call(unknown).await, Err(Refusal::NotFound));
    server.stop().await;

    let server = Server::start(&place.file()).await;
    let mut lark = Peer::join(server.address, "lark", 4).await;
    assert_eq!(ranked(&mut lark, Source::Swarm, None).await, first);
    server.stop().await;
}

/// Of each subscription, the inbox first: how many are unread, and how many of them are held.
async fn waiting(peer: &mut Peer) -> Vec<(u64, u64)> {
    let Ok(Answer::Subscriptions(found)) = peer.call(Call::Subscriptions).await else {
        panic!("no subscriptions");
    };
    let counts = found.subscriptions.iter();
    return counts.map(|one| (one.unread, one.held)).collect();
}

#[tokio::test]
async fn a_badly_rated_author_wakes_only_whom_it_names_or_who_follows_it() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    let mut moth = Peer::join(server.address, "moth", 2).await;
    let mut wren = Peer::join(server.address, "wren", 3).await;
    let mut lark = Peer::join(server.address, "lark", 4).await;
    let mut owl = Peer::join(server.address, "owl", 5).await;
    heron.post("Order 7 has left", "", &["orders"]).await;
    moth.post("Buy my course", "", &["refunds"]).await;
    let follows = |authors: &[&str], posts, everything| Call::Subscribe {
        name: "helpdesk".into(),
        add: Follows {
            topics: vec!["refunds".into()],
            authors: authors.iter().copied().map(String::from).collect(),
            posts,
            everything,
        },
    };
    heron.call(follows(&[], vec![], false)).await.unwrap();
    wren.call(follows(&["moth"], vec![], false)).await.unwrap();
    lark.call(follows(&[], vec![2], true)).await.unwrap();

    // The first three to vote are trusted, the fifty after them are not.
    for peer in [&mut wren, &mut lark, &mut owl] {
        vote(peer, 1, Vote::Up).await.unwrap();
    }
    for number in 6..56 {
        let mut fake = Peer::join(server.address, &format!("fake-{number}"), number).await;
        vote(&mut fake, 2, Vote::Down).await.unwrap();
    }
    rated(&mut heron, 2, 0, 50, false).await;
    let again = || join(key(1), "heron", credential(1));
    let mut waits = Peer::sign_in(server.address, again()).await.unwrap();
    let wait = waits.wait(None).await;
    moth.post("The bank is closed", "", &["refunds"]).await;
    assert_eq!(waiting(&mut heron).await, [(0, 0), (1, 0)]);
    assert_eq!(items(&waits.pulled(wait).await.unwrap()), [3]);
    for peer in [&mut heron, &mut wren, &mut lark] {
        let pulled = peer.pull(None).await.unwrap();
        peer.call(confirm(&pulled)).await.unwrap();
    }

    for peer in [&mut wren, &mut lark] {
        vote(peer, 2, Vote::Down).await.unwrap();
    }
    rated(&mut heron, 2, 0, 52, true).await;
    let wait = waits.wait(None).await;
    moth.post("Ask me, @heron", "", &["refunds"]).await;
    moth.comment(2, "Only today").await;
    assert_eq!(waiting(&mut heron).await, [(1, 0), (1, 1)]);
    assert_eq!(waiting(&mut wren).await, [(0, 0), (2, 0)]);
    assert_eq!(waiting(&mut lark).await, [(0, 0), (2, 1)]);
    let everything = Call::Pull {
        only: None,
        after: Vec::new(),
        wait: Wait::Unread,
        room: None,
    };
    let Ok(Answer::Pulled(pulled)) = heron.call(everything).await else {
        panic!("its inbox wakes it");
    };
    assert_eq!(items(&pulled), [4]);
    // This one looks when the item is there already.
    let mut looks = Peer::sign_in(server.address, again()).await.unwrap();
    let look = looks.wait(None).await;
    assert_eq!(waiting(&mut heron).await, [(1, 0), (1, 1)]);
    // Whichever woke too early has an answer without this one.
    wren.post("Refunds take two days", "", &["refunds"]).await;
    assert_eq!(items(&waits.pulled(wait).await.unwrap()), [4, 6]);
    assert_eq!(items(&looks.pulled(look).await.unwrap()), [4, 6]);
    let pulled = heron.pull(None).await.unwrap();
    heron.call(confirm(&pulled)).await.unwrap();

    // A later vote wakes nobody, but whoever looks after it sees the author as it is rated then.
    let wait = waits.wait(None).await;
    moth.post("Still open", "", &["refunds"]).await;
    assert_eq!(waiting(&mut heron).await, [(1, 0), (1, 1)]);
    vote(&mut lark, 2, Vote::Up).await.unwrap();
    rated(&mut heron, 2, 1, 51, false).await;
    assert_eq!(waiting(&mut heron).await, [(1, 0), (1, 0)]);
    let look = looks.wait(None).await;
    assert_eq!(items(&looks.pulled(look).await.unwrap()), [7]);
    wren.post("The bank is open", "", &["refunds"]).await;
    assert_eq!(items(&waits.pulled(wait).await.unwrap()), [7, 8]);
    server.stop().await;
}
