// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: Apache-2.0

use std::future::pending;
use std::net::SocketAddr;

use futures_util::{SinkExt, StreamExt};
use qualm_wire::{
    BODY_MAX_BYTES, CLIENT_MESSAGE_MAX_BYTES, Item, Kind, Listed, Part, ROOM_MAX_CHARS, Row,
    SERVER_MESSAGE_MAX_BYTES, ServerMessage, Subscription,
};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpSocket, TcpStream};
use tokio::time::timeout;
use tokio::{join, select};
use tokio_tungstenite::{WebSocketStream, accept_async};

use super::*;
use crate::connection::tests::with_an_unknown_certificate;

/// Refuses every connection. While it is held, no other test can get its port and answer there.
pub fn closed_port() -> TcpSocket {
    let socket = TcpSocket::new_v4().unwrap();
    socket.bind("127.0.0.1:0".parse().unwrap()).unwrap();
    return socket;
}

/// A server that does what the test says, line by line.
pub struct Peer(TcpListener);

impl Peer {
    pub async fn new() -> Peer {
        return Peer(TcpListener::bind("127.0.0.1:0").await.unwrap());
    }

    fn address(&self) -> Address {
        return address(self.0.local_addr().unwrap());
    }

    pub fn client(&self) -> Client {
        return Client::new(self.address(), Credential::from_random([1; 32]));
    }

    async fn accept(&self) -> Line {
        let (stream, _) = self.0.accept().await.unwrap();
        return Line(accept_async(stream).await.unwrap());
    }

    pub async fn welcome(&self) -> Line {
        let mut line = self.accept().await;
        line.hear().await;
        line.say(welcome()).await;
        return line;
    }
}

pub struct Line(WebSocketStream<TcpStream>);

impl Line {
    async fn hear(&mut self) -> String {
        return self
            .0
            .next()
            .await
            .unwrap()
            .unwrap()
            .into_text()
            .unwrap()
            .to_string();
    }

    pub async fn hear_call(&mut self) -> (u32, Call) {
        let ClientMessage::Call { id, call } = serde_json::from_str(&self.hear().await).unwrap()
        else {
            panic!("not a call");
        };
        return (id, call);
    }

    pub async fn say(&mut self, message: ServerMessage) {
        let text = serde_json::to_string(&message).unwrap();
        self.0.send(Message::text(text)).await.unwrap();
    }

    /// Hears one call, answers it and returns it.
    pub async fn answer(&mut self, answer: Answer) -> Call {
        let (id, call) = self.hear_call().await;
        self.say(ServerMessage::Answer { id, answer }).await;
        return call;
    }

    pub async fn refuse(&mut self, refusal: Refusal) {
        let (id, _) = self.hear_call().await;
        let id = Some(id);
        self.say(ServerMessage::Refused { id, refusal }).await;
    }
}

fn address(socket: SocketAddr) -> Address {
    return Address::parse(&format!("http://{socket}")).unwrap();
}

fn welcome() -> ServerMessage {
    return ServerMessage::Welcome {
        swarm: "atlas".into(),
        name: "reviewer".into(),
        takes_files: false,
    };
}

fn posted(item: u64) -> Posted {
    return Posted {
        item,
        posted_at: 1_797_902_000,
        new: true,
        new_topics: Vec::new(),
        told: Vec::new(),
        unknown_mentions: Vec::new(),
    };
}

fn part(name: &str, from: u64, items: &[u64]) -> Part {
    return Part {
        subscription: name.into(),
        from,
        to: items.last().copied().unwrap_or(from),
        left: 0,
        items: items.to_vec(),
    };
}

fn pull_of(from: u64, items: &[u64]) -> Pulled {
    return Pulled {
        run: 7,
        parts: vec![part("payments", from, items)],
        items: items.iter().copied().map(listed).collect(),
    };
}

fn listed(item: u64) -> Listed {
    return Listed {
        item,
        author: "heron".into(),
        posted_at: 1_797_902_000,
        kind: Kind::Post {
            title: "Refunds fail".into(),
        },
        opening: None,
        body: None,
        topics: Vec::new(),
        files: 0,
        rating: None,
        votes: Votes::default(),
    };
}

fn on_refunds() -> Follows {
    return Follows {
        topics: vec!["refunds".into()],
        ..Follows::default()
    };
}

fn following(positions: &[(&str, u64)]) -> Answer {
    let subscription = |(name, position): &(&str, u64)| Subscription {
        name: (*name).into(),
        follows: on_refunds(),
        position: *position,
        unread: 0,
        held: 0,
    };
    return Answer::Subscriptions(Subscriptions {
        run: 7,
        newest: 57,
        subscriptions: positions.iter().map(subscription).collect(),
    });
}

fn at(position: u64) -> Answer {
    return following(&[("payments", position)]);
}

fn pulled(from: u64, items: &[u64]) -> Answer {
    return Answer::Pulled(pull_of(from, items));
}

fn answer_text(id: u32, answer: Answer) -> String {
    return serde_json::to_string(&ServerMessage::Answer { id, answer }).unwrap();
}

fn pins(after: &[(&str, u64)]) -> Vec<Pin> {
    let pin = |(name, after): &(&str, u64)| Pin {
        subscription: (*name).into(),
        after: *after,
    };
    return after.iter().map(pin).collect();
}

fn pull_after(after: u64, wait: Wait) -> Call {
    return Reading::default().pull(pins(&[("payments", after)]), wait);
}

async fn post(client: &mut Client) -> Result<Posted, Error> {
    let topics = vec!["refunds".into()];
    return client
        .post(
            "Refunds fail".into(),
            "Since Monday.".into(),
            topics,
            Vec::new(),
            Vec::new(),
        )
        .await;
}

async fn pull(client: &mut Client) -> Result<Pulled, Error> {
    return client.pull(&Reading::default()).await;
}

async fn wait(client: &mut Client, limit: Option<Duration>) -> Result<Pulled, Error> {
    return client.wait(&Reading::default(), limit, None, |_| {}).await;
}

async fn collect(
    client: &mut Client,
    limit: Option<Duration>,
    collect: Duration,
) -> Result<Pulled, Error> {
    let reading = Reading::default();
    return client.wait(&reading, limit, Some(collect), |_| {}).await;
}

async fn join(peer: &Peer) -> Result<String, Error> {
    let key = Key::from_random([2; 32]);
    let credential = Credential::from_random([1; 32]);
    return Client::join(&peer.address(), key, "reviewer".into(), credential).await;
}

fn place(item: u64) -> Place {
    return Place {
        rank: 20_700_123,
        item,
    };
}

/// Every call, in the order in which `every_call` makes them, and an answer to each.
fn exchanges() -> Vec<(Call, Answer)> {
    let post = Kind::Post {
        title: "Refunds fail".into(),
    };
    let comment = Kind::Comment {
        on: 52,
        on_title: "Refunds fail".into(),
        to: 52,
    };
    let item = |item, kind, body| Item {
        item,
        author: "heron".into(),
        posted_at: 1_797_902_000,
        kind,
        topics: vec!["refunds".into()],
        body,
        mentions: Vec::new(),
        files: Vec::new(),
        rating: None,
        votes: Votes::default(),
    };
    let discussion = Discussion {
        // Each of these takes six characters of JSON.
        item: item(52, post, "\u{1}".repeat(BODY_MAX_BYTES)),
        earlier: 0,
        comments: vec![item(
            55,
            comment,
            "\u{1f600}".repeat(ROOM_MAX_CHARS as usize - 1_000),
        )],
        left: 1,
        next: Some(57),
    };
    // More than a client may send.
    assert!(serde_json::to_vec(&discussion).unwrap().len() > CLIENT_MESSAGE_MAX_BYTES);
    let confirmed = pull_of(40, &[52]);
    return vec![
        (
            Call::Post {
                title: "Refunds fail".into(),
                body: "Since Monday.".into(),
                topics: vec!["refunds".into()],
                new_topics: vec!["gift-cards".into()],
                files: vec![till_receipt()],
            },
            Answer::Posted(posted(12)),
        ),
        (
            Call::Comment {
                to: 52,
                body: "Gift cards too.".into(),
                files: vec![till_receipt()],
            },
            Answer::Commented(Commented {
                item: 57,
                posted_at: 1_797_902_090,
                new: true,
                on: 52,
                before: Some(55),
                told: Vec::new(),
                unknown_mentions: Vec::new(),
            }),
        ),
        (
            Call::Subscribe {
                name: "payments".into(),
                add: on_refunds(),
            },
            Answer::Subscribed(Subscribed {
                holds: on_refunds(),
                unused_topics: Vec::new(),
                unknown_authors: Vec::new(),
            }),
        ),
        (
            Call::Unsubscribe {
                name: "payments".into(),
                remove: Remove::Parts(on_refunds()),
            },
            Answer::Unsubscribed {
                holds: Some(Follows {
                    authors: vec!["heron".into()],
                    ..Follows::default()
                }),
            },
        ),
        (Call::Subscriptions, at(40)),
        (pull_after(40, Wait::No), pulled(40, &[52])),
        (
            Call::Confirm {
                run: confirmed.run,
                parts: confirmed.parts,
            },
            Answer::Confirmed,
        ),
        (Call::Again, pulled(31, &[33, 40])),
        (
            Call::LookBack {
                only: Some(vec!["inbox".into()]),
                from: 20,
                room: Some(1_700),
            },
            Answer::LookedBack(LookedBack {
                items: vec![listed(24)],
                left: 6,
                next: Some(29),
            }),
        ),
        (
            Call::Read {
                item: 52,
                room: Some(128_000),
            },
            Answer::Read(discussion),
        ),
        (
            Call::Feed {
                source: Source::Topic {
                    name: "refunds".into(),
                },
                words: Some("gift card".into()),
                before: Some(52),
            },
            Answer::Feed(Feed {
                rows: vec![Row {
                    listed: listed(48),
                    on_author: None,
                    to_author: None,
                    comments: 0,
                    last_item: 0,
                    last: 0,
                }],
                next: Some(48),
                talks_with: None,
            }),
        ),
        (
            Call::Ranked {
                source: Source::Swarm,
                after: Some(place(52)),
            },
            Answer::Ranked(Ranked {
                rows: Vec::new(),
                next: Some(place(48)),
            }),
        ),
        (
            Call::Vote {
                item: 52,
                vote: Vote::Down,
            },
            Answer::Voted(Votes {
                up: 2,
                down: 1,
                mine: Vote::Down,
            }),
        ),
        (
            Call::Names { start: "he".into() },
            Answer::Names {
                names: vec!["heron".into()],
            },
        ),
        (
            Call::Topics,
            Answer::Topics(Topics {
                topics: Vec::new(),
                total: 812,
            }),
        ),
        (
            Call::TakeBack {
                item: 52,
                file: "3f".repeat(32),
            },
            Answer::TakenBack { also_in: vec![31] },
        ),
        (
            // As in the examples of `wire`.
            Call::Swap {
                credential_sha256:
                    "c47d44289e33b5933f82e0477d696b32a48e8db668c98750eb75ba9dc1a63ad5".into(),
            },
            Answer::Swapped,
        ),
    ];
}

fn till_receipt() -> Attached {
    return Attached {
        file: "3f".repeat(32),
        name: "till-receipt.png".into(),
    };
}

async fn every_call(client: &mut Client) -> Vec<Result<Answer, Error>> {
    let usual = Reading::default();
    let inbox = Reading {
        only: Some(vec!["inbox".into()]),
        room: Some(1_700),
    };
    let source = Source::Topic {
        name: "refunds".into(),
    };
    let words = Some("gift card".into());
    let (topics, new_topics) = (vec!["refunds".into()], vec!["gift-cards".into()]);
    let remove = Remove::Parts(on_refunds());
    return vec![
        client
            .post(
                "Refunds fail".into(),
                "Since Monday.".into(),
                topics,
                new_topics,
                vec![till_receipt()],
            )
            .await
            .map(Answer::Posted),
        client
            .comment(52, "Gift cards too.".into(), vec![till_receipt()])
            .await
            .map(Answer::Commented),
        client
            .subscribe("payments".into(), on_refunds())
            .await
            .map(Answer::Subscribed),
        client
            .unsubscribe("payments".into(), remove)
            .await
            .map(|holds| Answer::Unsubscribed { holds }),
        client.subscriptions().await.map(Answer::Subscriptions),
        client
            .pull_after(&usual, pins(&[("payments", 40)]))
            .await
            .map(Answer::Pulled),
        client
            .confirm(&pull_of(40, &[52]))
            .await
            .map(|()| Answer::Confirmed),
        client.again().await.map(Answer::Pulled),
        client.look_back(&inbox, 20).await.map(Answer::LookedBack),
        client.read(52, Some(128_000)).await.map(Answer::Read),
        client.feed(source, words, Some(52)).await.map(Answer::Feed),
        client
            .ranked(Source::Swarm, Some(place(52)))
            .await
            .map(Answer::Ranked),
        client.vote(52, Vote::Down).await.map(Answer::Voted),
        client
            .names("he".into())
            .await
            .map(|names| Answer::Names { names }),
        client.topics().await.map(Answer::Topics),
        client
            .take_back(52, "3f".repeat(32))
            .await
            .map(|also_in| Answer::TakenBack { also_in }),
        client
            .swap(&Credential::from_random([0x5f; 32]))
            .await
            .map(|()| Answer::Swapped),
    ];
}

#[tokio::test(start_paused = true)]
async fn every_lost_call_is_sent_again_word_for_word() {
    let peer = Peer::new().await;
    let mut client = peer.client();
    let (results, ()) = join!(every_call(&mut client), async {
        let mut line = peer.welcome().await;
        for (id, (call, answer)) in (1..).zip(exchanges()) {
            let lost = line.hear().await;
            drop(line);
            line = peer.welcome().await;
            assert_eq!(line.hear().await, lost);
            let expected = ClientMessage::Call { id, call };
            assert_eq!(lost, serde_json::to_string(&expected).unwrap());
            line.say(ServerMessage::Answer { id, answer }).await;
        }
    });
    let answers = exchanges().into_iter().map(|(_, answer)| Ok(answer));
    assert_eq!(results, answers.collect::<Vec<_>>());
}

/// What every call ends as when `error` is all that is known.
fn assert_in_doubt(results: Vec<Result<Answer, Error>>, error: fn() -> Error) {
    for (result, (call, _)) in results.into_iter().zip(exchanges()) {
        let expected = match call {
            Call::Post { .. } | Call::Comment { .. } => Error::Unconfirmed(None),
            _ => error(),
        };
        assert_eq!(result, Err(expected), "{call:?}");
    }
}

#[tokio::test(start_paused = true)]
async fn a_lost_join_is_sent_again_word_for_word() {
    let peer = Peer::new().await;
    let (result, ()) = join!(join(&peer), async {
        let lost = peer.accept().await.hear().await;
        let mut line = peer.accept().await;
        assert_eq!(line.hear().await, lost);
        line.say(welcome()).await;
    });
    assert_eq!(result, Ok("atlas".into()));
}

#[tokio::test(start_paused = true)]
async fn a_refused_repeat_of_a_join_is_its_answer() {
    let peer = Peer::new().await;
    let (result, ()) = join!(join(&peer), async {
        peer.accept().await.hear().await;
        let mut line = peer.accept().await;
        line.hear().await;
        let refusal = Refusal::NameTaken;
        line.say(ServerMessage::Refused { id: None, refusal }).await;
    });
    assert_eq!(result, Err(Error::Refused(Refusal::NameTaken)));
}

#[tokio::test(start_paused = true)]
async fn a_lost_post_stays_unconfirmed_when_the_door_is_shut() {
    let peer = Peer::new().await;
    let mut client = peer.client();
    let (result, ()) = join!(post(&mut client), async {
        peer.welcome().await.hear().await;
        let mut line = peer.accept().await;
        line.hear().await;
        let refusal = Refusal::KeyChanged;
        line.say(ServerMessage::Refused { id: None, refusal }).await;
    });
    assert_eq!(result, Err(Error::Unconfirmed(Some(Refusal::KeyChanged))));
}

#[tokio::test(start_paused = true)]
async fn what_was_sent_stays_unconfirmed_when_a_proxy_refuses_the_repeat() {
    for (stores, expected) in [
        (true, Error::Unconfirmed(None)),
        (false, Error::ProxyRefused),
    ] {
        let mut tries = Tries::new(stores);
        tries.unanswered = Some(Cause::Silent);
        let dropped = Error::Unreachable(Cause::Dropped);
        assert_eq!(tries.settle::<()>(Ok(Err(dropped))).await, None);
        let refused = tries.settle::<()>(Ok(Err(Error::ProxyRefused))).await;
        assert_eq!(refused, Some(Err(expected)));
    }
}

#[tokio::test(start_paused = true)]
async fn a_lost_post_is_settled_by_a_refusal_of_the_post() {
    let peer = Peer::new().await;
    let mut client = peer.client();
    let (result, ()) = join!(post(&mut client), async {
        peer.welcome().await.hear().await;
        peer.welcome().await.refuse(Refusal::CannotStore).await;
    });
    assert_eq!(result, Err(Error::Refused(Refusal::CannotStore)));
}

#[tokio::test(start_paused = true)]
async fn a_lost_post_is_not_settled_by_a_credential_that_ended() {
    let peer = Peer::new().await;
    let mut client = peer.client();
    let ended = Refusal::BadCredential;
    let (result, ()) = join!(post(&mut client), async {
        peer.welcome().await.hear().await;
        peer.welcome().await.refuse(Refusal::BadCredential).await;
    });
    assert_eq!(result, Err(Error::Unconfirmed(Some(ended))));

    let (result, ()) = join!(post(&mut client), async {
        peer.welcome().await.refuse(Refusal::BadCredential).await;
    });
    assert_eq!(result, Err(Error::Refused(Refusal::BadCredential)));
}

#[tokio::test(start_paused = true)]
async fn a_credential_says_whose_it_is() {
    let peer = Peer::new().await;
    let address = peer.address();
    let credential = || Credential::from_random([1; 32]);
    let (who, ()) = join!(Client::who(&address, credential()), async {
        // The answer is lost, and nothing can be stored.
        peer.accept().await.hear().await;
        peer.welcome().await;
    });
    let identity = Identity {
        swarm: "atlas".into(),
        name: "reviewer".into(),
    };
    assert_eq!(who, Ok(identity));

    let (who, ()) = join!(Client::who(&address, credential()), async {
        let mut line = peer.accept().await;
        line.hear().await;
        let refusal = Refusal::BadCredential;
        line.say(ServerMessage::Refused { id: None, refusal }).await;
    });
    assert_eq!(who, Err(Error::Refused(Refusal::BadCredential)));
}

#[tokio::test(start_paused = true)]
async fn without_an_answer_a_call_ends_after_30_s() {
    let peer = Peer::new().await;
    let mut client = peer.client();
    let start = Instant::now();
    let (result, _line) = join!(post(&mut client), async {
        // All tries share the 30 s.
        for _ in 0..2 {
            peer.welcome().await.hear().await;
        }
        let mut line = peer.welcome().await;
        line.hear().await;
        return line;
    });
    assert_eq!(result, Err(Error::Unconfirmed(None)));
    assert_eq!(start.elapsed().as_secs(), 30);

    let start = Instant::now();
    let losing = async {
        loop {
            peer.welcome().await.hear().await;
        }
    };
    let results = select! {
        results = every_call(&mut client) => results,
        () = losing => unreachable!(),
    };
    assert_eq!(start.elapsed().as_secs(), 30 * results.len() as u64);
    assert_in_doubt(results, || Error::Unreachable(Cause::Dropped));
}

#[tokio::test(start_paused = true)]
async fn without_a_server_a_call_fails_at_once_and_a_wait_goes_on() {
    let closed = closed_port();
    let server = address(closed.local_addr().unwrap());
    let mut client = Client::new(server, Credential::from_random([1; 32]));
    let start = Instant::now();
    let result = post(&mut client).await;
    assert_eq!(result, Err(Error::Unreachable(Cause::NoServer)));
    assert_eq!(start.elapsed().as_secs(), 0);

    let mut links = Vec::new();
    let reading = Reading::default();
    let waiting = client.wait(&reading, None, None, |link| links.push(link));
    let (result, ()) = join!(waiting, async {
        sleep(Duration::from_secs(600)).await;
        let peer = Peer(closed.listen(1).unwrap());
        let mut line = peer.welcome().await;
        line.answer(at(40)).await;
        line.answer(pulled(40, &[52])).await;
    });
    assert_eq!(result, Ok(pull_of(40, &[52])));
    assert_eq!(links, [Link::Lost(Cause::NoServer), Link::Back]);
}

#[tokio::test(start_paused = true)]
async fn whoever_is_dropped_before_the_call_was_sent_tries_three_times_more() {
    let peer = Peer::new().await;
    let mut client = peer.client();
    let answering = async {
        for _ in 0..3 {
            peer.0.accept().await.unwrap();
        }
        let mut line = peer.welcome().await;
        line.answer(Answer::Posted(posted(52))).await;
        pending::<()>().await;
    };
    let result = select! {
        result = post(&mut client) => result,
        () = answering => unreachable!(),
    };
    assert_eq!(result, Ok(posted(52)));

    let mut client = peer.client();
    let mut tries = 0;
    let dropping = async {
        loop {
            peer.accept().await.hear().await;
            tries += 1;
        }
    };
    let result = select! {
        result = post(&mut client) => result,
        () = dropping => unreachable!(),
    };
    // Nothing was sent, so nothing can be stored.
    assert_eq!(result, Err(Error::Unreachable(Cause::Dropped)));
    assert_eq!(tries, 4);
}

#[tokio::test(start_paused = true)]
async fn a_wait_keeps_its_first_positions() {
    let peer = Peer::new().await;
    let mut client = peer.client();
    let first = [("inbox", 31), ("payments", 40), ("hiring", 12)];
    let expected = Reading::default().pull(pins(&first), Wait::Unread);
    // The last one was made while this wait ran.
    let answer = || Pulled {
        parts: vec![
            part("inbox", 31, &[]),
            part("payments", 40, &[52]),
            part("hiring", 12, &[52]),
            part("offers", 50, &[52]),
        ],
        ..pull_of(40, &[52])
    };
    let (result, ()) = join!(wait(&mut client, None), async {
        let mut line = peer.welcome().await;
        line.answer(following(&first)).await;
        assert_eq!(line.hear_call().await.1, expected);
        drop(line);
        // Another program may confirm 52 now. This wait never asks for the positions again.
        for _ in 0..2 {
            assert_eq!(peer.welcome().await.hear_call().await.1, expected);
        }
        let call = peer.welcome().await.answer(Answer::Pulled(answer())).await;
        assert_eq!(call, expected);
    });
    assert_eq!(result, Ok(answer()));
}

#[tokio::test(start_paused = true)]
async fn a_wait_pins_only_what_it_reads() {
    let peer = Peer::new().await;
    let mut client = peer.client();
    let reading = Reading {
        only: Some(vec!["inbox".into(), "payments".into()]),
        room: Some(1_700),
    };
    let (result, ()) = join!(client.wait(&reading, None, None, |_| {}), async {
        let mut line = peer.welcome().await;
        line.answer(following(&[
            ("inbox", 31),
            ("hiring", 12),
            ("payments", 40),
        ]))
        .await;
        let expected = Call::Pull {
            only: Some(vec!["inbox".into(), "payments".into()]),
            after: pins(&[("inbox", 31), ("payments", 40)]),
            wait: Wait::Unread,
            room: Some(1_700),
        };
        assert_eq!(line.answer(pulled(40, &[52])).await, expected);
    });
    assert_eq!(result, Ok(pull_of(40, &[52])));
}

fn position_unknown() -> Refusal {
    return Refusal::PositionUnknown {
        subscription: "payments".into(),
        position: 40,
        newest: 50,
    };
}

#[tokio::test(start_paused = true)]
async fn a_wait_ends_when_the_server_lost_what_it_waits_for() {
    let gone = || Refusal::SubscriptionGone {
        name: "payments".into(),
    };
    for refusal in [position_unknown, gone] {
        let peer = Peer::new().await;
        let mut client = peer.client();
        let (result, ()) = join!(wait(&mut client, None), async {
            let mut line = peer.welcome().await;
            line.answer(at(57)).await;
            line.hear_call().await;
            drop(line);
            peer.welcome().await.refuse(refusal()).await;
        });
        assert_eq!(result, Err(Error::Refused(refusal())));
    }
}

#[tokio::test(start_paused = true)]
async fn a_wait_goes_on_past_something_that_is_not_qualm() {
    let peer = Peer::new().await;
    let mut client = peer.client();
    let mut links = Vec::new();
    let reading = Reading::default();
    let waiting = client.wait(&reading, None, None, |link| links.push(link));
    // As a proxy answers while the server behind it starts.
    let not_found = async || {
        let (mut stream, _) = peer.0.accept().await.unwrap();
        assert!(stream.read(&mut [0; 4096]).await.unwrap() > 0);
        let reply = b"HTTP/1.1 404 Not Found\r\ncontent-length: 0\r\n\r\n";
        stream.write_all(reply).await.unwrap();
    };
    let (result, ()) = join!(waiting, async {
        not_found().await;
        let mut line = peer.welcome().await;
        line.answer(at(40)).await;
        line.hear_call().await;
        drop(line);
        not_found().await;
        peer.welcome().await.answer(pulled(40, &[52])).await;
    });
    assert_eq!(result, Ok(pull_of(40, &[52])));
    let lost = [Cause::NotQualm, Cause::Dropped];
    let expected = lost.map(|cause| [Link::Lost(cause), Link::Back]);
    assert_eq!(links, expected.as_flattened());
}

#[tokio::test(start_paused = true)]
async fn a_wait_outlasts_too_many_connections_and_a_call_does_not() {
    let limit = Limit::Connections;
    let too_many = || Refusal::OverLimit { limit, seconds: 45 };
    let peer = Peer::new().await;
    let refuse = async || {
        let mut line = peer.accept().await;
        line.hear().await;
        let (id, refusal) = (None, too_many());
        line.say(ServerMessage::Refused { id, refusal }).await;
    };
    let mut client = peer.client();
    let mut links = Vec::new();
    let reading = Reading::default();
    let waiting = client.wait(&reading, None, None, |link| links.push(link));
    let answers = async {
        for _ in 0..2 {
            refuse().await;
            // Not before that.
            assert!(
                timeout(Duration::from_secs(45), peer.0.accept())
                    .await
                    .is_err()
            );
        }
        let mut line = peer.welcome().await;
        line.answer(at(40)).await;
        line.answer(pulled(40, &[52])).await;
    };
    let both = async { join!(waiting, answers) };
    let both = timeout(Duration::from_secs(600), both).await;
    let (result, ()) = both.expect("the wait has given up");
    assert_eq!(result, Ok(pull_of(40, &[52])));
    assert_eq!(links, [Link::Busy(limit), Link::Back]);

    let mut client = peer.client();
    let (result, ()) = join!(pull(&mut client), refuse());
    assert_eq!(result, Err(Error::Refused(too_many())));
}

#[tokio::test]
async fn an_unknown_certificate_ends_a_wait() {
    let server = Address::parse(&with_an_unknown_certificate()).unwrap();
    let mut client = Client::new(server, Credential::from_random([1; 32]));
    let result = wait(&mut client, Some(Duration::from_secs(5))).await;
    assert_eq!(result, Err(Error::Unreachable(Cause::Certificate)));
}

/// Lets a wait that collects see 52, and hears what it asks next.
async fn see_the_first(peer: &Peer) -> Line {
    let mut line = peer.welcome().await;
    line.answer(at(40)).await;
    let call = line.answer(pulled(40, &[52])).await;
    assert_eq!(call, pull_after(40, Wait::Unread));
    return line;
}

#[tokio::test(start_paused = true)]
async fn collecting_ends_at_once_for_a_direct_item() {
    let peer = Peer::new().await;
    let mut client = peer.client();
    let start = Instant::now();
    let minutes = Duration::from_secs(300);
    let (result, _line) = join!(collect(&mut client, None, minutes), async {
        let mut line = see_the_first(&peer).await;
        let call = line.answer(pulled(40, &[52, 55])).await;
        assert_eq!(call, pull_after(40, Wait::Direct));
        return line;
    });
    assert_eq!(result, Ok(pull_of(40, &[52, 55])));
    assert_eq!(start.elapsed().as_secs(), 0);
}

#[tokio::test(start_paused = true)]
async fn collecting_ends_with_its_time_or_with_the_limit() {
    for (limit, end) in [(None, 40), (Some(20), 20)] {
        let peer = Peer::new().await;
        let mut client = peer.client();
        let start = Instant::now();
        let limit = limit.map(Duration::from_secs);
        let time = Duration::from_secs(40);
        let (result, _line) = join!(collect(&mut client, limit, time), async {
            let mut line = see_the_first(&peer).await;
            line.hear_call().await;
            let call = peer.welcome().await.answer(pulled(40, &[52, 54])).await;
            assert_eq!(call, pull_after(40, Wait::No));
            return line;
        });
        assert_eq!(result, Ok(pull_of(40, &[52, 54])));
        assert_eq!(start.elapsed().as_secs(), end);
    }
}

#[tokio::test(start_paused = true)]
async fn a_drop_while_collecting_moves_neither_the_pins_nor_the_end() {
    let peer = Peer::new().await;
    let mut client = peer.client();
    let start = Instant::now();
    let time = Duration::from_secs(100);
    let (result, _line) = join!(collect(&mut client, None, time), async {
        let mut line = see_the_first(&peer).await;
        for _ in 0..2 {
            assert_eq!(line.hear_call().await.1, pull_after(40, Wait::Direct));
            sleep(Duration::from_secs(35)).await;
            drop(line);
            line = peer.welcome().await;
        }
        assert_eq!(line.hear_call().await.1, pull_after(40, Wait::Direct));
        let call = peer.welcome().await.answer(pulled(40, &[52, 54])).await;
        assert_eq!(call, pull_after(40, Wait::No));
        return line;
    });
    assert_eq!(result, Ok(pull_of(40, &[52, 54])));
    assert_eq!(start.elapsed().as_secs(), 100);
}

#[tokio::test(start_paused = true)]
async fn what_was_seen_before_collecting_is_never_lost() {
    let time = Duration::from_secs(40);
    let peer = Peer::new().await;
    let mut client = peer.client();
    let (result, ()) = join!(collect(&mut client, None, time), async {
        see_the_first(&peer).await.refuse(position_unknown()).await;
    });
    assert_eq!(result, Ok(pull_of(40, &[52])));

    // The last pull fails.
    let (result, _line) = join!(collect(&mut client, None, time), async {
        let mut line = see_the_first(&peer).await;
        line.hear_call().await;
        peer.welcome().await.refuse(position_unknown()).await;
        return line;
    });
    assert_eq!(result, Ok(pull_of(40, &[52])));
}

#[tokio::test(start_paused = true)]
async fn a_repeated_confirm_carries_the_parts_it_was_given() {
    let peer = Peer::new().await;
    let mut client = peer.client();
    let pulled = Pulled {
        parts: vec![part("inbox", 31, &[52]), part("payments", 40, &[52, 57])],
        ..pull_of(40, &[52, 57])
    };
    let (result, ()) = join!(client.confirm(&pulled), async {
        let expected = Call::Confirm {
            run: 7,
            parts: pulled.parts.clone(),
        };
        assert_eq!(peer.welcome().await.hear_call().await.1, expected);
        let mut line = peer.welcome().await;
        let (id, call) = line.hear_call().await;
        assert_eq!(call, expected);
        let (id, refusal) = (Some(id), position_unknown());
        line.say(ServerMessage::Refused { id, refusal }).await;
    });
    assert_eq!(result, Err(Error::Refused(position_unknown())));
}

/// How long a wait was away after each of seven losses, on connections that last this long.
async fn times_away(lasting: Duration) -> Vec<Duration> {
    let peer = Peer::new().await;
    let mut client = peer.client();
    let mut lost_at = Instant::now();
    let mut away = Vec::new();
    let link = |link| match link {
        Link::Lost(_) | Link::Busy(_) => lost_at = Instant::now(),
        Link::Back => away.push(lost_at.elapsed()),
    };
    let reading = Reading::default();
    let (result, ()) = join!(client.wait(&reading, None, None, link), async {
        let mut line = peer.welcome().await;
        line.answer(at(40)).await;
        for _ in 0..7 {
            line.hear_call().await;
            sleep(lasting).await;
            drop(line);
            line = peer.welcome().await;
        }
        line.answer(pulled(40, &[52])).await;
    });
    assert!(result.is_ok());
    return away;
}

#[tokio::test(start_paused = true)]
async fn a_wait_comes_back_fast_unless_it_is_dropped_at_once() {
    let away = times_away(Duration::from_secs(40)).await;
    assert_eq!(away.len(), 7);
    assert!(away[6] <= Duration::from_millis(1_001), "{away:?}");

    let away = times_away(Duration::ZERO).await;
    assert_eq!(away.len(), 7);
    assert!(away[6] >= Duration::from_secs(15), "{away:?}");
}

#[tokio::test(start_paused = true)]
async fn a_silent_line_is_lost_after_45_s_and_beats_keep_it() {
    let peer = Peer::new().await;
    let mut client = peer.client();
    let start = Instant::now();
    let mut lost_at = None;
    let link = |link| {
        if link != Link::Back {
            lost_at = Some((link, start.elapsed().as_secs()));
        }
    };
    let reading = Reading::default();
    let (result, _line) = join!(client.wait(&reading, None, None, link), async {
        let mut line = peer.welcome().await;
        line.answer(at(40)).await;
        line.hear_call().await;
        for _ in 0..180 {
            sleep(Duration::from_secs(20)).await;
            line.say(ServerMessage::Beat).await;
            assert_eq!(line.hear().await, r#"{"type":"beat"}"#);
        }
        peer.welcome().await.answer(pulled(40, &[52])).await;
        return line;
    });
    assert!(result.is_ok());
    assert_eq!(lost_at, Some((Link::Lost(Cause::Silent), 3_600 + 45)));
}

#[tokio::test(start_paused = true)]
async fn a_connection_idle_for_45_s_is_not_used() {
    let peer = Peer::new().await;
    let mut client = peer.client();
    let mut line = join!(pull(&mut client), async {
        let mut line = peer.welcome().await;
        line.answer(pulled(40, &[])).await;
        return line;
    })
    .1;
    sleep(Duration::from_secs(45)).await;
    let start = Instant::now();
    let (result, _) = join!(post(&mut client), async {
        peer.welcome()
            .await
            .answer(Answer::Posted(posted(12)))
            .await
    });
    assert_eq!(result, Ok(posted(12)));
    assert_eq!(start.elapsed().as_secs(), 0);
    assert!(line.0.next().await.is_none_or(|message| message.is_err()));
}

#[tokio::test(start_paused = true)]
async fn an_abandoned_wait_leaves_no_answer_behind() {
    let peer = Peer::new().await;
    let mut client = peer.client();
    let (abandoned, mut line) = join!(
        timeout(Duration::from_secs(5), wait(&mut client, None)),
        async {
            let mut line = peer.welcome().await;
            line.answer(at(40)).await;
            return line;
        }
    );
    assert!(abandoned.is_err());
    let (id, _) = line.hear_call().await;
    let late = answer_text(id, pulled(40, &[52]));
    // The connection is gone, so this may or may not fail.
    line.0.send(Message::text(late)).await.ok();
    let (results, ()) = join!(
        async {
            let posted = post(&mut client).await;
            let parts = pull(&mut client).await;
            return (posted, parts, client.confirm(&pull_of(40, &[53])).await);
        },
        async {
            let mut line = peer.welcome().await;
            line.answer(Answer::Posted(posted(53))).await;
            line.answer(pulled(40, &[])).await;
            line.answer(Answer::Confirmed).await;
        }
    );
    assert_eq!(results, (Ok(posted(53)), Ok(pull_of(40, &[])), Ok(())));
}

#[tokio::test(start_paused = true)]
async fn a_line_that_dies_before_the_limit_hides_nothing() {
    let peer = Peer::new().await;
    let mut client = peer.client();
    let limit = Some(Duration::from_secs(600));
    let (result, _line) = join!(wait(&mut client, limit), async {
        let mut line = peer.welcome().await;
        line.answer(at(40)).await;
        line.hear_call().await;
        for _ in 0..29 {
            sleep(Duration::from_secs(20)).await;
            line.say(ServerMessage::Beat).await;
            line.hear().await;
        }
        // From here on `line` is dead, and 52 is posted.
        let call = peer.welcome().await.answer(pulled(40, &[52])).await;
        assert_eq!(call, pull_after(40, Wait::No));
        return line;
    });
    assert_eq!(result, Ok(pull_of(40, &[52])));
}

#[tokio::test(start_paused = true)]
async fn a_limit_tells_quiet_from_unreachable() {
    let peer = Peer::new().await;
    let mut client = peer.client();
    let limit = Some(Duration::from_secs(30));
    let (result, _line) = join!(wait(&mut client, limit), async {
        let mut line = peer.welcome().await;
        line.answer(at(40)).await;
        line.hear_call().await;
        peer.welcome().await.answer(pulled(40, &[])).await;
        return line;
    });
    assert_eq!(result, Ok(pull_of(40, &[])));

    let result = wait(&mut client, limit).await;
    assert_eq!(result, Err(Error::Unreachable(Cause::Silent)));
}

#[tokio::test(start_paused = true)]
async fn a_broken_answer_ends_a_wait_and_leaves_a_post_open() {
    // Each makes something broken from the `id` and the answer that would be right.
    let broken: [fn(u32, Answer) -> Message; 7] = [
        |_, _| Message::text("hello"),
        |_, _| Message::text(r#"{"type":"later"}"#),
        |_, _| Message::binary("hello"),
        |id, answer| Message::text(answer_text(id + 1, answer)),
        |id, _| Message::text(answer_text(id, Answer::Confirmed)),
        |id, _| {
            let (id, refusal) = (Some(id + 1), Refusal::NotFound);
            let refused = ServerMessage::Refused { id, refusal };
            return Message::text(serde_json::to_string(&refused).unwrap());
        },
        |id, answer| {
            let padding = " ".repeat(SERVER_MESSAGE_MAX_BYTES);
            return Message::text(answer_text(id, answer) + &padding);
        },
    ];
    for make in broken {
        let peer = Peer::new().await;
        let mut client = peer.client();
        let limit = Some(Duration::from_secs(60));
        let (result, ()) = join!(wait(&mut client, limit), async {
            let mut line = peer.welcome().await;
            line.answer(at(40)).await;
            let (id, _) = line.hear_call().await;
            let message = make(id, pulled(40, &[52]));
            line.0.send(message).await.unwrap();
        });
        assert_eq!(result, Err(Error::Unexpected));
        let (result, ()) = join!(post(&mut client), async {
            let mut line = peer.welcome().await;
            let (id, _) = line.hear_call().await;
            let message = make(id, Answer::Posted(posted(12)));
            line.0.send(message).await.unwrap();
        });
        assert_eq!(result, Err(Error::Unconfirmed(None)));
    }
}

#[tokio::test(start_paused = true)]
async fn an_answer_to_another_kind_of_call_is_unexpected() {
    let peer = Peer::new().await;
    let mut client = peer.client();
    let (results, ()) = join!(every_call(&mut client), async {
        let mut line = peer.welcome().await;
        for _ in exchanges() {
            line.answer(Answer::Unwatched).await;
        }
    });
    assert_in_doubt(results, || Error::Unexpected);
}

#[tokio::test(start_paused = true)]
async fn a_silent_server_is_given_10_s_to_open() {
    let peer = Peer::new().await;
    let start = Instant::now();
    let result = post(&mut peer.client()).await;
    assert_eq!(result, Err(Error::Unreachable(Cause::Silent)));
    assert_eq!(start.elapsed().as_secs(), 10);
}

#[tokio::test(start_paused = true)]
async fn a_join_without_an_answer_is_unconfirmed_after_30_s() {
    let peer = Peer::new().await;
    let start = Instant::now();
    let (result, _) = join!(join(&peer), async { peer.accept().await.hear().await });
    assert_eq!(result, Err(Error::Unconfirmed(None)));
    assert_eq!(start.elapsed().as_secs(), 30);
}

#[test]
fn a_pause_is_random_and_at_most_30_s() {
    for (failures, longest) in [(0, 1), (1, 2), (4, 16), (5, 30), (1_000, 30)] {
        let longest = Duration::from_secs(longest);
        let pauses: Vec<Duration> = (0..100).map(|_| pause(failures)).collect();
        let bounds = longest / 2..=longest;
        assert!(pauses.iter().all(|pause| bounds.contains(pause)));
        assert!(pauses.iter().any(|pause| *pause != pauses[0]));
    }
}

#[test]
fn every_credential_is_new() {
    assert!(new_credential().0 != new_credential().0);
}

#[tokio::test(start_paused = true)]
async fn a_refusal_without_an_id_is_for_the_call_in_hand() {
    let peer = Peer::new().await;
    let mut client = peer.client();
    let (result, ()) = join!(client.read(12, None), async {
        let mut line = peer.welcome().await;
        line.hear_call().await;
        let refusal = Refusal::Malformed;
        line.say(ServerMessage::Refused { id: None, refusal }).await;
    });
    assert_eq!(result, Err(Error::Refused(Refusal::Malformed)));
}

/// As when the swarm gets a new key while this client is connected.
#[tokio::test(start_paused = true)]
async fn after_any_other_refusal_without_an_id_the_next_hello_decides() {
    let peer = Peer::new().await;
    let shut = |refusal| ServerMessage::Refused { id: None, refusal };
    let mut client = peer.client();
    let result = select! {
        result = post(&mut client) => result,
        () = async {
            let mut line = peer.welcome().await;
            line.hear_call().await;
            line.say(shut(Refusal::SwarmClosed)).await;
            let mut line = peer.accept().await;
            line.hear().await;
            line.say(shut(Refusal::KeyChanged)).await;
            pending().await
        } => unreachable!(),
    };
    assert_eq!(result, Err(Error::Unconfirmed(Some(Refusal::KeyChanged))));

    // Another shell has joined with the new key already.
    let result = select! {
        result = wait(&mut client, None) => result,
        () = async {
            let mut line = peer.welcome().await;
            line.answer(at(40)).await;
            line.hear_call().await;
            line.say(shut(Refusal::KeyChanged)).await;
            peer.welcome().await.answer(pulled(40, &[52])).await;
            pending().await
        } => unreachable!(),
    };
    assert_eq!(result, Ok(pull_of(40, &[52])));
}

#[tokio::test(start_paused = true)]
async fn a_post_or_a_join_outside_the_limits_never_leaves() {
    let peer = Peer::new().await;
    let mut client = peer.client();
    let body = "b".repeat(BODY_MAX_BYTES + 1);
    let result = client
        .post(
            "Long".into(),
            body,
            vec!["refunds".into()],
            Vec::new(),
            Vec::new(),
        )
        .await;
    let refusal = Refusal::Invalid {
        field: qualm_wire::Field::Body,
        problem: qualm_wire::Problem::TooLong,
    };
    assert_eq!(result, Err(Error::Refused(refusal)));

    let key = Key::from_random([2; 32]);
    let credential = Credential::from_random([1; 32]);
    let result = Client::join(&peer.address(), key, "Reviewer".into(), credential).await;
    let refusal = Refusal::Invalid {
        field: qualm_wire::Field::Name,
        problem: qualm_wire::Problem::Characters,
    };
    assert_eq!(result, Err(Error::Refused(refusal)));
    assert!(
        timeout(Duration::from_secs(60), peer.accept())
            .await
            .is_err()
    );
}
