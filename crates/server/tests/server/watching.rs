// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

//! What is new arrives by itself.

use std::collections::BTreeMap;
use std::time::Duration;

use qualm_wire::{
    Answer, Call, ClientMessage, Kind, Refusal, Row, ServerMessage, Source, Wait, Watched,
};
use tokio::net::TcpSocket;
use tokio::time::timeout;

use crate::common::{Peer, Place, Server, comment, confirm, credential, follow, join, key, pull};

async fn next(peer: &mut Peer) -> ServerMessage {
    loop {
        let message = timeout(Duration::from_secs(5), peer.receive()).await;
        match message.expect("nothing arrives").expect("it is open") {
            ServerMessage::Beat => peer.send(&ClientMessage::Beat).await,
            message => return message,
        }
    }
}

async fn new(peer: &mut Peer) -> (u32, Row) {
    match next(peer).await {
        ServerMessage::New { id, row } => return (id, row),
        other => panic!("{other:?}"),
    }
}

async fn watch(peer: &mut Peer, source: Watched) -> u32 {
    let id = peer.ask(Call::Watch { source }).await;
    assert_eq!(peer.answer(id).await, Some(Ok(Answer::Watching)));
    return id;
}

#[tokio::test]
async fn what_is_stored_between_watch_and_feed_is_seen() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    let mut moth = Peer::join(server.address, "moth", 2).await;
    moth.post("New price list", "", &["prices"]).await;
    let watching = watch(&mut heron, Watched::Swarm).await;
    let text = "Two servers were replaced.\n\nNothing is open.";
    moth.post("Night shift handover", text, &["operations"])
        .await;
    let feed = Call::Feed {
        source: Source::Swarm,
        words: None,
        before: None,
    };
    let asked = heron.ask(feed).await;
    // In either order, and each of them whole.
    let mut arrived = None;
    let mut listed = None;
    for _ in 0..2 {
        match next(&mut heron).await {
            ServerMessage::New { id, row } if id == watching => arrived = Some(row),
            ServerMessage::Answer {
                id,
                answer: Answer::Feed(feed),
            } if id == asked => listed = Some(feed.rows),
            other => panic!("{other:?}"),
        }
    }
    let listed = listed.unwrap();
    assert_eq!(listed.len(), 2);
    assert_eq!(arrived.as_ref(), listed.first());
    server.stop().await;
}

#[tokio::test]
async fn a_call_ends_a_waiting_pull_but_no_watch() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    let mut moth = Peer::join(server.address, "moth", 2).await;
    heron.call(follow(&["printers"])).await.unwrap();
    let watching = watch(&mut heron, Watched::Swarm).await;

    let wait = heron.ask(pull(None, Wait::Unread)).await;
    moth.post("No dial tone", "", &["phones"]).await;
    let (id, row) = new(&mut heron).await;
    assert_eq!((id, row.listed.item), (watching, 1));
    // The same wait goes on, and what ends it arrives twice: in its answer and by itself.
    moth.post("Paper jam", "", &["printers"]).await;
    let mut numbers = Vec::new();
    let mut ended = None;
    for _ in 0..2 {
        match next(&mut heron).await {
            ServerMessage::New { id, row } if id == watching => numbers.push(row.listed.item),
            ServerMessage::Answer {
                id,
                answer: Answer::Pulled(pulled),
            } if id == wait => {
                numbers.push(pulled.items[0].item);
                ended = Some(pulled);
            }
            other => panic!("{other:?}"),
        }
    }
    assert_eq!(numbers, [2, 2]);

    heron.call(confirm(&ended.unwrap())).await.unwrap();
    heron.ask(pull(None, Wait::Unread)).await;
    let missing = Call::Read {
        item: 9,
        room: None,
    };
    assert_eq!(heron.call(missing).await, Err(Refusal::NotFound));
    moth.post("Toner is low", "", &["printers"]).await;
    let (id, row) = new(&mut heron).await;
    assert_eq!((id, row.listed.item), (watching, 3));
    server.stop().await;
}

/// Whatever should not arrive would stand before what is expected next.
#[tokio::test]
async fn a_watch_brings_only_its_source_until_it_ends() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    let mut moth = Peer::join(server.address, "moth", 2).await;
    let of_sales = join(key(2), "lark", credential(3));
    let mut lark = Peer::sign_in(server.address, of_sales).await.unwrap();
    for peer in [&mut moth, &mut lark] {
        peer.post("Refunds fail", "", &["refunds"]).await;
        peer.post("Oven 4 is cold", "", &["ovens"]).await;
        peer.comment(1, "Since Monday.").await;
    }
    // The second is stored later, and what was refused still brings nothing.
    for item in [3, 7] {
        let source = Watched::Post { item };
        let answer = heron.call(Call::Watch { source }).await;
        assert_eq!(answer, Err(Refusal::NotFound), "{item}");
    }
    let swarm = watch(&mut heron, Watched::Swarm).await;
    let post = watch(&mut heron, Watched::Post { item: 1 }).await;

    lark.post("Leads from the fair", "", &["leads"]).await;
    lark.comment(1, "Fixed.").await;
    moth.comment(2, "It heats again.").await;
    moth.comment(3, "Only with gift cards.").await;
    // One's own arrives too, for the other pages of the same person.
    let own = heron.ask(comment(1, "I look into it.")).await;
    let mut arrived = Vec::new();
    while arrived.len() < 5 {
        match next(&mut heron).await {
            ServerMessage::New { id, row } => arrived.push((id, row)),
            ServerMessage::Answer { id, .. } if id == own => {}
            other => panic!("{other:?}"),
        }
    }
    let numbers: Vec<(u32, u64)> = arrived
        .iter()
        .map(|(id, row)| (*id, row.listed.item))
        .collect();
    assert_eq!(
        numbers,
        [(swarm, 4), (swarm, 5), (post, 5), (swarm, 6), (post, 6)]
    );
    let answer = &arrived[2].1;
    assert!(matches!(answer.listed.kind, Kind::Comment { on: 1, .. }));
    assert_eq!(answer.listed.topics, ["refunds"]);

    let ended = heron.call(Call::Unwatch { watch: swarm }).await;
    assert_eq!(ended, Ok(Answer::Unwatched));
    moth.post("Gift cards work again", "", &["refunds"]).await;
    moth.comment(7, "Tested with three.").await;
    moth.comment(1, "Thank you.").await;
    let (id, row) = new(&mut heron).await;
    assert_eq!((id, row.listed.item), (post, 9));
    server.stop().await;
}

#[tokio::test]
async fn a_watch_of_the_inbox_brings_what_is_meant_for_the_agent() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    let mut moth = Peer::join(server.address, "moth", 2).await;
    let inbox = watch(&mut heron, Watched::Inbox).await;
    moth.post("Which gift card provider?", "", &["leads"]).await;
    moth.post("@heron who has the key?", "", &["keys"]).await;
    let (id, row) = new(&mut heron).await;
    assert_eq!((id, row.listed.item), (inbox, 2));
    server.stop().await;
}

#[tokio::test]
async fn a_comment_says_whom_it_answers_in_a_feed_and_live() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    let mut moth = Peer::join(server.address, "moth", 2).await;
    let mut wren = Peer::join(server.address, "wren", 3).await;
    moth.post("Van 2 is back", "", &["vans"]).await;
    watch(&mut heron, Watched::Swarm).await;
    wren.comment(1, "Who has the keys?").await;
    moth.comment(2, "They hang in the office.").await;
    let live = [new(&mut heron).await.1, new(&mut heron).await.1];
    let names = live.each_ref().map(|row| {
        return (row.on_author.as_deref(), row.to_author.as_deref());
    });
    assert_eq!(names, [(Some("moth"), None), (Some("moth"), Some("wren"))]);
    for (row, name) in live.into_iter().zip(["wren", "moth"]) {
        let author = Source::Author { name: name.into() };
        assert_eq!(heron.feed(author, None).await.rows[0], row);
    }
    server.stop().await;
}

/// A page that reads nothing for a while, so that the server drops what it cannot send.
#[tokio::test]
async fn a_watch_says_once_that_it_missed_something_and_goes_on() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let mut moth = Peer::join(server.address, "moth", 2).await;
    let socket = TcpSocket::new_v4().unwrap();
    socket.set_recv_buffer_size(4_096).unwrap();
    let stream = socket.connect(server.address).await.unwrap();
    let page = Peer::over(server.address, stream).await;
    let mut page = page
        .hello(join(key(1), "heron", credential(1)))
        .await
        .unwrap();
    // Many, so that a few posts are more than the socket takes.
    let mut last = BTreeMap::new();
    for _ in 0..20 {
        last.insert(watch(&mut page, Watched::Swarm).await, 0);
    }
    let text = "\u{1f600}".repeat(280);
    // By two, because one may not write so many in an hour.
    let mut wren = Peer::join(server.address, "wren", 3).await;
    for order in 1..=200 {
        let title = format!("Order {order} is late");
        moth.post(&title, &text, &["orders"]).await;
        wren.post(&title, &text, &["orders"]).await;
    }
    // What waits to be sent when a call comes is not lost.
    let source = Watched::Post { item: 999 };
    let asked = page.ask(Call::Watch { source }).await;
    let mut missed = Vec::new();
    while last.values().any(|item| *item < 400) {
        match next(&mut page).await {
            ServerMessage::New { id, row } => {
                last.insert(id, row.listed.item);
            }
            ServerMessage::Missed { id } => missed.push(id),
            ServerMessage::Refused { id, .. } if id == Some(asked) => {}
            other => panic!("{other:?}"),
        }
    }
    assert_eq!(missed, Vec::from_iter(last.into_keys()));
    server.stop().await;
}
