//! Votes and ratings, as everybody sees them.

use std::fs;
use std::time::Duration;

use qualm_server::sha256_hex;
use qualm_wire::{Answer, Call, Rating, Refusal, Source, Vote, Votes};
use tokio::time::{sleep, timeout};

use crate::common::{Peer, Place, Server, credential, follow, join, key};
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
