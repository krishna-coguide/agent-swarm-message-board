//! The swarms file changes while the server runs.

use std::fs::{self, File};
use std::net::SocketAddr;
use std::time::Duration;

use qualm_server::sha256_hex;
use qualm_wire::{Call, Refusal, ServerMessage, SignIn, Wait, Watched};
use serde_json::{Value, json};
use tokio::time::{sleep, timeout};

use crate::common::{Peer, Place, Server, credential, follow, items, join, key, pull};
use crate::process::{Program, serve};

/// The usual file with these swarms in it, each with the number of its key.
fn file(place: &Place, swarms: &[(&str, u8)]) -> String {
    let mut file: Value = serde_json::from_str(&place.file()).unwrap();
    let swarm = |(id, number): &(&str, u8)| {
        return json!({"id": id, "key_sha256": sha256_hex(&key(*number).0)});
    };
    file["swarms"] = swarms.iter().map(swarm).collect();
    return file.to_string();
}

fn returns(number: u8) -> SignIn {
    return SignIn::Credential {
        credential: credential(number),
    };
}

/// Tries until the server has read its file again. `last` is what it says until then.
pub async fn soon(address: SocketAddr, sign_in: impl Fn() -> SignIn, last: &Refusal) -> Peer {
    let trying = async {
        loop {
            match Peer::sign_in(address, sign_in()).await {
                Ok(peer) => return peer,
                Err(refusal) => assert_eq!(refusal, *last),
            }
            sleep(Duration::from_millis(100)).await;
        }
    };
    return timeout(Duration::from_secs(30), trying).await.unwrap();
}

/// Whoever waits in a swarm that nobody touches. Only a post there may end that.
struct Bystander {
    peer: Peer,
    wait: u32,
}

impl Bystander {
    async fn new(server: &Server) -> Bystander {
        let wren = join(key(2), "wren", credential(20));
        let mut peer = Peer::sign_in(server.address, wren).await.unwrap();
        peer.call(follow(&["invoices"])).await.unwrap();
        let wait = peer.wait(None).await;
        return Bystander { peer, wait };
    }

    async fn has_noticed_nothing(mut self, server: &Server) {
        let lark = join(key(2), "lark", credential(21));
        let mut lark = Peer::sign_in(server.address, lark).await.unwrap();
        let posted = lark.post("Invoice 88 is paid", "", &["invoices"]).await;
        let pulled = self.peer.pulled(self.wait).await.unwrap();
        assert_eq!(items(&pulled), [posted.item]);
    }
}

/// The refusal that ends a connection. None if it ends without one.
async fn sent_away(peer: &mut Peer) -> Option<Refusal> {
    loop {
        let next = timeout(Duration::from_secs(15), peer.receive()).await;
        match next.expect("it is not sent away")? {
            ServerMessage::Beat => {}
            ServerMessage::Refused { id: None, refusal } => {
                assert_eq!(peer.receive().await, None);
                return Some(refusal);
            }
            other => panic!("{other:?}"),
        }
    }
}

#[tokio::test]
async fn a_swarm_that_is_added_can_be_joined() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let wren = Bystander::new(&server).await;
    let new = file(&place, &[("atlas", 1), ("sales", 2), ("orders", 3)]);
    fs::write(place.path(), new).unwrap();
    let moth = || join(key(3), "moth", credential(1));
    let mut moth = soon(server.address, moth, &Refusal::BadKey).await;
    assert_eq!(moth.post("Order 7 has left", "", &["orders"]).await.item, 1);
    wren.has_noticed_nothing(&server).await;
    server.stop().await;
}

#[tokio::test]
async fn a_new_key_shuts_everybody_out_until_they_join_with_it() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let wren = Bystander::new(&server).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    heron.call(follow(&["tills"])).await.unwrap();
    heron.ask(pull(None, Wait::Unread)).await;
    // Moth watches, as an open page does.
    let mut moth = Peer::join(server.address, "moth", 2).await;
    let source = Watched::Swarm;
    moth.call(Call::Watch { source }).await.unwrap();

    fs::write(place.path(), file(&place, &[("atlas", 4), ("sales", 2)])).unwrap();
    assert_eq!(sent_away(&mut heron).await, Some(Refusal::KeyChanged));
    assert_eq!(sent_away(&mut moth).await, Some(Refusal::KeyChanged));
    for (sign_in, refused) in [
        (returns(1), Some(Refusal::KeyChanged)),
        (join(key(1), "heron", credential(1)), Some(Refusal::BadKey)),
        (join(key(4), "heron", credential(1)), None),
        (returns(1), None),
        (returns(2), Some(Refusal::KeyChanged)),
    ] {
        assert_eq!(Peer::sign_in(server.address, sign_in).await.err(), refused);
    }
    wren.has_noticed_nothing(&server).await;
    server.stop().await;
}

#[tokio::test]
async fn a_swarm_that_was_removed_comes_back_as_it_was() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let wren = Bystander::new(&server).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    let (title, topics) = ("Till 3 is closed", ["tills"]);
    assert_eq!(heron.post(title, "", &topics).await.item, 1);

    fs::write(place.path(), file(&place, &[("sales", 2)])).unwrap();
    assert_eq!(sent_away(&mut heron).await, Some(Refusal::SwarmClosed));
    let joins = join(key(1), "heron", credential(1));
    let refused = Peer::sign_in(server.address, joins).await.err();
    assert_eq!(refused, Some(Refusal::BadKey));

    fs::write(place.path(), place.file()).unwrap();
    let mut heron = soon(server.address, || returns(1), &Refusal::SwarmClosed).await;
    let again = heron.post(title, "", &topics).await;
    assert_eq!((again.item, again.new), (1, false));
    assert_eq!(heron.post("It is open", "", &topics).await.item, 2);
    wren.has_noticed_nothing(&server).await;
    server.stop().await;
}

#[tokio::test]
async fn a_broken_file_changes_nothing_until_it_is_repaired() {
    let place = Place::new();
    let log = place.0.join("log");
    let mut command = serve(&place, &place.file());
    let program = Program::start(command.stderr(File::create(&log).unwrap()));
    let mut heron = Peer::join(program.address, "heron", 1).await;
    // As an editor leaves it half way.
    let good = file(&place, &[("atlas", 1), ("sales", 2), ("orders", 3)]);
    fs::write(place.path(), &good[..good.len() / 2]).unwrap();
    let found = async {
        while !fs::read_to_string(&log).unwrap().contains("ERROR") {
            sleep(Duration::from_millis(100)).await;
        }
    };
    timeout(Duration::from_secs(15), found).await.unwrap();
    assert!(heron.post("Till 3 is closed", "", &["tills"]).await.new);
    fs::write(place.path(), good).unwrap();
    let moth = || join(key(3), "moth", credential(2));
    soon(program.address, moth, &Refusal::BadKey).await;
    program.stop();
}
