// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

//! A post with its comments, whole and in order.

use qualm_wire::{
    Answer, CLIENT_MESSAGE_MAX_BYTES, Call, Discussion, ROOM_MAX_CHARS, Refusal,
    SERVER_MESSAGE_MAX_BYTES,
};

use crate::common::{Peer, Place, Server};

async fn read(peer: &mut Peer, item: u64, room: Option<u32>) -> Discussion {
    match peer.call(Call::Read { item, room }).await {
        Ok(Answer::Read(discussion)) => return discussion,
        other => panic!("{other:?}"),
    }
}

async fn comment(peer: &mut Peer, to: u64, body: String) -> Result<Answer, Refusal> {
    let files = Vec::new();
    return peer.call(Call::Comment { to, body, files }).await;
}

#[tokio::test]
async fn going_on_with_next_shows_every_comment_whole() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    heron.post("Interview notes", "", &["research"]).await;
    heron.post("Another discussion", "", &["research"]).await;
    let mut said = Vec::new();
    for number in 0..30 {
        // One is longer than the whole room.
        let length = if number == 12 { 16_000 } else { 1_500 };
        let body = format!("{number} {}", "n".repeat(length));
        comment(&mut heron, 1, body.clone()).await.unwrap();
        comment(&mut heron, 2, body.clone()).await.unwrap();
        said.push(body);
    }

    let first = read(&mut heron, 1, None).await;
    assert_eq!((first.earlier, first.comments.len()), (0, 4));
    let mut seen: Vec<String> = Vec::new();
    let mut page = first;
    loop {
        seen.extend(page.comments.into_iter().map(|comment| comment.body));
        assert_eq!(page.left, (said.len() - seen.len()) as u64);
        let Some(next) = page.next else {
            break;
        };
        page = read(&mut heron, next, None).await;
        assert_eq!(page.item.item, next);
        assert_eq!(page.earlier, seen.len() as u64);
        seen.push(page.item.body.clone());
    }
    assert_eq!(seen, said);
    server.stop().await;
}

/// More than a client may send, and less than the server may.
#[tokio::test]
async fn the_largest_answer_arrives() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    let escaped = "\u{1}".repeat(65_536);
    heron
        .post("Output of the scanner", &escaped, &["research"])
        .await;
    for number in 10..50 {
        let body = format!("{number}{}", "\u{1f600}".repeat(4_000));
        comment(&mut heron, 1, body).await.unwrap();
    }
    let answer = read(&mut heron, 1, Some(ROOM_MAX_CHARS)).await;
    assert_eq!(answer.item.body, escaped);
    let bytes = serde_json::to_string(&answer).unwrap().len();
    assert!(
        (CLIENT_MESSAGE_MAX_BYTES..SERVER_MESSAGE_MAX_BYTES).contains(&bytes),
        "{bytes}"
    );
    assert!(answer.next.is_some(), "the room was not full");
    server.stop().await;
}
