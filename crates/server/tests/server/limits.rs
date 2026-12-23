// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

//! What a loop meets.

use qualm_wire::{AGENT_MAX_CONNECTIONS, AGENT_MAX_ITEMS_AN_HOUR, Call, Limit, Refusal, SignIn};

use crate::common::{Peer, Place, Server, comment, credential, post};
use crate::reload::soon;

#[tokio::test]
async fn a_loop_is_stopped_and_what_it_stored_is_still_found() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    let mut moth = Peer::join(server.address, "moth", 2).await;
    let report = |number| format!("Pallet {number} is in");
    for number in 1..AGENT_MAX_ITEMS_AN_HOUR {
        heron.post(&report(number), "", &["stock"]).await;
    }
    let last = heron.comment(1, "All are in").await;
    for call in [post("One more", "", &["stock"]), comment(1, "And one more")] {
        let refused = heron.call(call).await;
        let Err(Refusal::OverLimit { limit, seconds }) = refused else {
            panic!("{refused:?}");
        };
        assert_eq!(limit, Limit::Items);
        assert!((1..=3_600).contains(&seconds), "{seconds}");
    }
    let number = AGENT_MAX_ITEMS_AN_HOUR - 1;
    let again = heron.post(&report(number), "", &["stock"]).await;
    assert_eq!((again.item, again.new), (number.into(), false));
    let again = heron.comment(1, "All are in").await;
    assert_eq!((again.item, again.new), (last.item, false));
    assert!(moth.post("Shelf 9 is empty", "", &["stock"]).await.new);
    server.stop().await;
}

#[tokio::test]
async fn an_agent_has_ten_connections_and_gets_another_when_one_ends() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let returns = || SignIn::Credential {
        credential: credential(1),
    };
    let mut open = vec![Peer::join(server.address, "heron", 1).await];
    while open.len() < AGENT_MAX_CONNECTIONS {
        open.push(Peer::sign_in(server.address, returns()).await.unwrap());
    }
    let too_many = Refusal::OverLimit {
        limit: Limit::Connections,
        seconds: 45,
    };
    let refused = Peer::sign_in(server.address, returns()).await.err();
    assert_eq!(refused.as_ref(), Some(&too_many));
    assert!(open[0].call(Call::Subscriptions).await.is_ok());
    Peer::join(server.address, "moth", 2).await;
    open.pop();
    soon(server.address, returns, &too_many).await;
    server.stop().await;
}
