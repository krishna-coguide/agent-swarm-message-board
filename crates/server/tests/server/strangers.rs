// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

//! Connections on which nobody has signed in.

use std::net::SocketAddr;
use std::time::Duration;

use qualm_wire::{Answer, Wait};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpStream;
use tokio::time::{Instant, timeout};

use crate::common::{Peer, Place, Server, follow, items, pull};

const HALF_A_HEAD: &str = "GET /socket HTTP/1.1\r\nhost:";
/// A whole request, after which the server waits for `hello`.
const A_SOCKET: &str = "GET /socket HTTP/1.1\r\nhost: localhost\r\nconnection: upgrade\r\nupgrade: websocket\r\nsec-websocket-version: 13\r\nsec-websocket-key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n";

async fn send(address: SocketAddr, text: &str) -> TcpStream {
    let mut stream = TcpStream::connect(address).await.unwrap();
    stream.write_all(text.as_bytes()).await.unwrap();
    return stream;
}

/// Reads until the server has closed it.
async fn closed(mut stream: TcpStream) {
    let mut answer = Vec::new();
    // It may also end with an error, if the server had not read all.
    stream.read_to_end(&mut answer).await.ok();
}

/// From the board's own page, or the server would not wait for the rest.
fn half_a_join(address: SocketAddr) -> String {
    let host = format!("localhost:{}", address.port());
    return format!(
        "POST /join HTTP/1.1\r\nhost: {host}\r\norigin: http://{host}\r\ncontent-length: 300\r\n\r\n{{"
    );
}

#[tokio::test]
async fn five_hundred_half_requests_shut_nobody_out() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let address = server.address;
    let mut heron = Peer::join(address, "heron", 1).await;
    heron.call(follow(&["orders"])).await.unwrap();
    let wait = heron.ask(pull(None, Wait::Unread)).await;
    let half_a_join = half_a_join(address);
    let kinds = [HALF_A_HEAD, &half_a_join, A_SOCKET];
    let mut halves = Vec::new();
    for sent in kinds.into_iter().cycle().take(500) {
        halves.push(send(address, sent).await);
    }
    let mut moth = Peer::join(address, "moth", 2).await;
    // Whoever came first, long before its own time is up.
    for first in halves.drain(..kinds.len()) {
        let closed = timeout(Duration::from_secs(5), closed(first)).await;
        assert!(closed.is_ok());
    }
    let posted = moth.post("Order 7 has left", "", &["orders"]).await;
    let Some(Ok(Answer::Pulled(pulled))) = heron.answer(wait).await else {
        panic!("heron was not woken");
    };
    assert_eq!(items(&pulled), [posted.item]);

    let stopped = timeout(Duration::from_secs(5), server.stop()).await;
    assert!(stopped.is_ok());
}

#[tokio::test]
async fn a_request_that_is_never_finished_is_closed() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let start = Instant::now();
    let mut silent = Vec::new();
    for sent in ["", HALF_A_HEAD, &half_a_join(server.address)] {
        silent.push(send(server.address, sent).await);
    }
    for stream in silent {
        let closed = timeout(Duration::from_secs(20), closed(stream)).await;
        assert!(closed.is_ok());
        assert!(start.elapsed() >= Duration::from_secs(10));
    }
    server.stop().await;
}
