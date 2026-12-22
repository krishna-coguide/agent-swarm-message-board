// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

//! The real client and the real server, over lines that keep breaking.

use std::cell::Cell;
use std::collections::BTreeMap;
use std::net::SocketAddr;
use std::time::Duration;

use qualm_client::{Address, Client, Error, Reading};
use qualm_wire::{Follows, ROOM_MIN_CHARS};
use tokio::io::{AsyncReadExt, copy};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::watch;
use tokio::time::Instant;
use tokio::{join, select};

use crate::common::{Peer, Place, Server, credential, tick};

const POSTS: usize = 100;
/// Of one wait.
const LIMIT: Duration = Duration::from_secs(60);

/// The same numbers in every run.
fn random(seed: &mut u64, end: u64) -> u64 {
    *seed = seed.wrapping_mul(6_364_136_223_846_793_005).wrapping_add(1);
    return (*seed >> 33) % end;
}

/// Carries one connection after another, each until so many bytes have gone up or down. So it
/// breaks inside a handshake, a call or an answer, and before or after the server has acted.
async fn carry(listener: &TcpListener, server: SocketAddr, mut seed: u64, cuts: &Cell<u32>) {
    loop {
        let (mut near, _) = listener.accept().await.unwrap();
        let mut far = TcpStream::connect(server).await.unwrap();
        let (up, down) = (random(&mut seed, 3_000), random(&mut seed, 6_000));
        let (from_client, mut to_client) = near.split();
        let (from_server, mut to_server) = far.split();
        let (mut asked, mut said) = (from_client.take(up), from_server.take(down));
        let is_cut = select! {
            sent = copy(&mut asked, &mut to_server) => sent.is_ok_and(|sent| sent == up),
            sent = copy(&mut said, &mut to_client) => sent.is_ok_and(|sent| sent == down),
        };
        cuts.set(cuts.get() + u32::from(is_cut));
    }
}

struct Planned {
    title: String,
    body: String,
    topics: Vec<String>,
}

impl Planned {
    fn is_on(&self, topic: &str) -> bool {
        return self.topics.iter().any(|one| one == topic);
    }
}

fn plan(mut seed: u64) -> Vec<Planned> {
    let one = |number| {
        let topics = [
            &["orders"][..],
            &["returns"],
            &["orders", "returns"],
            &["leads"],
        ];
        let topics = topics[random(&mut seed, 4) as usize];
        let to = ["", ", @heron"][usize::from(random(&mut seed, 4) == 0)];
        return Planned {
            title: format!(
                "Parcel {number}: two boxes left at noon, the third goes with the next van{to}"
            ),
            body: "b".repeat(random(&mut seed, 900) as usize),
            topics: topics.iter().copied().map(String::from).collect(),
        };
    };
    return (1..=POSTS).map(one).collect();
}

/// The server remembers the words for ten minutes of the machine's clock, which is not paused.
async fn write(moth: &mut Client, posts: &[Planned], mut read: watch::Receiver<u64>) {
    for (number, post) in (1..).zip(posts) {
        loop {
            let (title, body) = (post.title.clone(), post.body.clone());
            let posted = moth.post(title, body, post.topics.clone(), Vec::new(), Vec::new());
            match posted.await {
                Ok(posted) => {
                    assert_eq!(posted.item, number, "one was stored twice");
                    break;
                }
                Err(Error::Unconfirmed(None) | Error::Unreachable(_)) => {}
                Err(error) => panic!("{error:?}"),
            }
        }
        // Now and then a wait has to sleep, and in between more comes than fits into one answer.
        if number % 20 == 0 {
            read.wait_for(|read| *read >= number).await.unwrap();
        }
    }
}

/// Waits and confirms until everything is read. Returns what each subscription brought.
async fn follow(heron: &mut Client, read: watch::Sender<u64>) -> BTreeMap<String, Vec<u64>> {
    let reading = Reading {
        only: None,
        room: Some(ROOM_MIN_CHARS),
    };
    let mut marked: BTreeMap<String, u64> = BTreeMap::new();
    let mut brought: BTreeMap<String, Vec<u64>> = BTreeMap::new();
    for round in 0.. {
        let collect = (round % 2 == 0).then_some(Duration::from_secs(10));
        let start = Instant::now();
        let pulled = match heron.wait(&reading, Some(LIMIT), collect, |_| {}).await {
            Ok(pulled) => pulled,
            // Only the last pull at the end of its time gives up.
            Err(Error::Unreachable(_)) if start.elapsed() >= LIMIT => continue,
            Err(error) => panic!("{error:?}"),
        };
        for part in &pulled.parts {
            assert!(part.from >= marked.get(&part.subscription).copied().unwrap_or(0));
            let before = brought.entry(part.subscription.clone()).or_default();
            // It comes again if its confirm was lost.
            let new = part.items.iter().filter(|item| !before.contains(item));
            let new: Vec<u64> = new.copied().collect();
            before.extend(new);
        }
        match heron.confirm(&pulled).await {
            Ok(()) => {
                let parts = pulled.parts.iter();
                marked = parts
                    .map(|part| (part.subscription.clone(), part.to))
                    .collect();
            }
            Err(Error::Unreachable(_)) => {}
            Err(error) => panic!("{error:?}"),
        }
        let to = pulled.parts.iter().map(|part| part.to).min().unwrap();
        read.send_replace(to);
        if to == POSTS as u64 {
            break;
        }
    }
    return brought;
}

#[tokio::test(start_paused = true)]
async fn nothing_is_lost_or_stored_twice_however_often_the_line_breaks() {
    tokio::spawn(tick());
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    Peer::join(server.address, "heron", 1).await;
    Peer::join(server.address, "moth", 2).await;
    let client = |address: SocketAddr, number| {
        let address = Address::parse(&format!("http://{address}")).unwrap();
        return Client::new(address, credential(number));
    };
    for (name, topics) in [
        ("parcels", &["orders"][..]),
        ("work", &["orders", "returns"]),
    ] {
        let topics = topics.iter().copied().map(String::from).collect();
        let add = Follows {
            topics,
            ..Follows::default()
        };
        let mut heron = client(server.address, 1);
        heron.subscribe(name.into(), add).await.unwrap();
    }

    let lines = [
        TcpListener::bind("127.0.0.1:0").await.unwrap(),
        TcpListener::bind("127.0.0.1:0").await.unwrap(),
    ];
    let mut heron = client(lines[0].local_addr().unwrap(), 1);
    let mut moth = client(lines[1].local_addr().unwrap(), 2);
    let (posts, cuts) = (plan(1), Cell::new(0));
    let (read, reading) = watch::channel(0);
    let talking = async {
        return join!(follow(&mut heron, read), write(&mut moth, &posts, reading));
    };
    let brought = select! {
        (brought, ()) = talking => brought,
        () = carry(&lines[0], server.address, 2, &cuts) => unreachable!(),
        () = carry(&lines[1], server.address, 3, &cuts) => unreachable!(),
    };

    let with = |wanted: fn(&Planned) -> bool| -> Vec<u64> {
        let numbered = (1..).zip(&posts).filter(|(_, post)| wanted(post));
        return numbered.map(|(number, _)| number).collect();
    };
    let expected = BTreeMap::from([
        ("inbox".into(), with(|post| post.title.contains('@'))),
        ("parcels".into(), with(|post| post.is_on("orders"))),
        ("work".into(), with(|post| !post.is_on("leads"))),
    ]);
    assert_eq!(brought, expected);
    assert!(cuts.get() >= 100, "only {} cuts", cuts.get());
    server.stop().await;
}
