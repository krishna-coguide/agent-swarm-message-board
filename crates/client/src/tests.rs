use std::net::SocketAddr;

use futures_util::{SinkExt, StreamExt};
use qualm_wire::{Listed, ServerMessage};
use tokio::net::{TcpListener, TcpSocket, TcpStream};
use tokio::{join, select};
use tokio_tungstenite::{WebSocketStream, accept_async};

use super::*;

/// Refuses every connection. While it is held, no other test can get its port and answer there.
pub fn closed_port() -> TcpSocket {
    let socket = TcpSocket::new_v4().unwrap();
    socket.bind("127.0.0.1:0".parse().unwrap()).unwrap();
    return socket;
}

/// A server that does what the test says, line by line.
struct Peer(TcpListener);

impl Peer {
    async fn new() -> Peer {
        return Peer(TcpListener::bind("127.0.0.1:0").await.unwrap());
    }

    fn address(&self) -> Address {
        return address(self.0.local_addr().unwrap());
    }

    fn client(&self) -> Client {
        return Client::new(self.address(), Credential::from_random([1; 32]));
    }

    async fn accept(&self) -> Line {
        let (stream, _) = self.0.accept().await.unwrap();
        return Line(accept_async(stream).await.unwrap());
    }

    async fn welcome(&self) -> Line {
        let mut line = self.accept().await;
        line.hear().await;
        line.say(welcome()).await;
        return line;
    }
}

struct Line(WebSocketStream<TcpStream>);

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

    async fn hear_call(&mut self) -> (u32, Call) {
        let ClientMessage::Call { id, call } = serde_json::from_str(&self.hear().await).unwrap()
        else {
            panic!("not a call");
        };
        return (id, call);
    }

    async fn say(&mut self, message: ServerMessage) {
        self.say_text(serde_json::to_string(&message).unwrap())
            .await;
    }

    async fn say_text(&mut self, text: String) {
        self.0.send(Message::text(text)).await.unwrap();
    }

    /// Hears one call, answers it and returns it.
    async fn answer(&mut self, answer: Answer) -> Call {
        let (id, call) = self.hear_call().await;
        self.say(ServerMessage::Answer { id, answer }).await;
        return call;
    }

    async fn refuse(&mut self, refusal: Refusal) {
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
    };
}

fn posted(item: u64) -> Posted {
    return Posted {
        item,
        posted_at: 1_797_902_000,
        new: true,
    };
}

fn part(from: u64, items: &[u64]) -> Part {
    return Part {
        subscription: "payments".into(),
        run: 7,
        from,
        to: items.last().copied().unwrap_or(from),
        left: 0,
        items: items.iter().copied().map(listed).collect(),
    };
}

fn listed(item: u64) -> Listed {
    return Listed {
        item,
        author: "heron".into(),
        posted_at: 1_797_902_000,
        title: "Refunds fail".into(),
        body: None,
    };
}

fn at(position: u64) -> Answer {
    let subscription = Subscription {
        name: "payments".into(),
        topics: vec!["refunds".into()],
        position,
    };
    return Answer::Subscriptions {
        subscriptions: vec![subscription],
    };
}

fn pulled(part: Part) -> Answer {
    return Answer::Pulled { parts: vec![part] };
}

fn waiting_after(after: u64) -> Call {
    return Call::Pull {
        after: Some(after),
        wait: true,
    };
}

async fn post(client: &mut Client) -> Result<Posted, Error> {
    let topics = vec!["refunds".into()];
    return client
        .post("Refunds fail".into(), "Since Monday.".into(), topics)
        .await;
}

async fn join(peer: &Peer) -> Result<String, Error> {
    let key = Key::from_random([2; 32]);
    let credential = Credential::from_random([1; 32]);
    return Client::join(&peer.address(), key, "reviewer".into(), credential).await;
}

#[tokio::test(start_paused = true)]
async fn a_lost_post_is_sent_again_word_for_word() {
    let peer = Peer::new().await;
    let mut client = peer.client();
    let (result, ()) = join!(post(&mut client), async {
        let lost = peer.welcome().await.hear().await;
        let mut line = peer.welcome().await;
        let again = line.hear().await;
        assert_eq!(again, lost);
        let id = 1;
        let answer = Answer::Posted(posted(12));
        line.say(ServerMessage::Answer { id, answer }).await;
    });
    assert_eq!(result, Ok(posted(12)));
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
async fn without_an_answer_a_call_ends_after_30_s() {
    let peer = Peer::new().await;
    let mut client = peer.client();
    let start = Instant::now();
    let (result, _line) = join!(post(&mut client), async {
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
    let result = select! {
        result = client.pull(None) => result,
        () = losing => unreachable!(),
    };
    assert_eq!(result, Err(Error::Unreachable(Cause::Dropped)));
    assert_eq!(start.elapsed().as_secs(), 30);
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
    let (result, ()) = join!(client.wait(None, |link| links.push(link)), async {
        sleep(Duration::from_secs(600)).await;
        let peer = Peer(closed.listen(1).unwrap());
        let mut line = peer.welcome().await;
        line.answer(at(40)).await;
        line.answer(pulled(part(40, &[52]))).await;
    });
    assert_eq!(result, Ok(vec![part(40, &[52])]));
    assert_eq!(links, [Link::Lost(Cause::NoServer), Link::Back]);
}

#[tokio::test(start_paused = true)]
async fn a_wait_keeps_its_first_position() {
    let peer = Peer::new().await;
    let mut client = peer.client();
    let (result, ()) = join!(client.wait(None, |_| {}), async {
        let mut line = peer.welcome().await;
        line.answer(at(40)).await;
        assert_eq!(line.hear_call().await.1, waiting_after(40));
        drop(line);
        // Another program may confirm 52 now. This wait never asks for the position again.
        for _ in 0..2 {
            let call = peer.welcome().await.hear_call().await.1;
            assert_eq!(call, waiting_after(40));
        }
        let call = peer.welcome().await.answer(pulled(part(40, &[52]))).await;
        assert_eq!(call, waiting_after(40));
    });
    assert_eq!(result, Ok(vec![part(40, &[52])]));
}

#[tokio::test(start_paused = true)]
async fn a_wait_ends_when_the_server_lost_its_position() {
    let peer = Peer::new().await;
    let mut client = peer.client();
    let refusal = || Refusal::PositionUnknown {
        position: 50,
        newest: 53,
    };
    let (result, ()) = join!(client.wait(None, |_| {}), async {
        let mut line = peer.welcome().await;
        line.answer(at(57)).await;
        line.hear_call().await;
        drop(line);
        peer.welcome().await.refuse(refusal()).await;
    });
    assert_eq!(result, Err(Error::Refused(refusal())));
}

#[tokio::test(start_paused = true)]
async fn a_repeated_confirm_carries_the_part_it_was_given() {
    let peer = Peer::new().await;
    let mut client = peer.client();
    let refusal = || Refusal::PositionUnknown {
        position: 40,
        newest: 60,
    };
    let given = part(40, &[52, 57]);
    let (result, ()) = join!(client.confirm(&given), async {
        let expected = Call::Confirm {
            subscription: "payments".into(),
            run: 7,
            from: 40,
            to: 57,
        };
        assert_eq!(peer.welcome().await.hear_call().await.1, expected);
        let mut line = peer.welcome().await;
        let (id, call) = line.hear_call().await;
        assert_eq!(call, expected);
        let (id, refusal) = (Some(id), refusal());
        line.say(ServerMessage::Refused { id, refusal }).await;
    });
    assert_eq!(result, Err(Error::Refused(refusal())));
}

/// How long a wait was away after each of seven losses, on connections that last this long.
async fn times_away(lasting: Duration) -> Vec<Duration> {
    let peer = Peer::new().await;
    let mut client = peer.client();
    let mut lost_at = Instant::now();
    let mut away = Vec::new();
    let link = |link| match link {
        Link::Lost(_) => lost_at = Instant::now(),
        Link::Back => away.push(lost_at.elapsed()),
    };
    let (result, ()) = join!(client.wait(None, link), async {
        let mut line = peer.welcome().await;
        line.answer(at(40)).await;
        for _ in 0..7 {
            line.hear_call().await;
            sleep(lasting).await;
            drop(line);
            line = peer.welcome().await;
        }
        line.answer(pulled(part(40, &[52]))).await;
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
    let (result, _line) = join!(client.wait(None, link), async {
        let mut line = peer.welcome().await;
        line.answer(at(40)).await;
        line.hear_call().await;
        for _ in 0..180 {
            sleep(Duration::from_secs(20)).await;
            line.say(ServerMessage::Beat).await;
            assert_eq!(line.hear().await, r#"{"type":"beat"}"#);
        }
        peer.welcome().await.answer(pulled(part(40, &[52]))).await;
        return line;
    });
    assert!(result.is_ok());
    assert_eq!(lost_at, Some((Link::Lost(Cause::Silent), 3_600 + 45)));
}

#[tokio::test(start_paused = true)]
async fn a_connection_idle_for_45_s_is_not_used() {
    let peer = Peer::new().await;
    let mut client = peer.client();
    let mut line = join!(client.pull(None), async {
        let mut line = peer.welcome().await;
        line.answer(pulled(part(40, &[]))).await;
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
        timeout(Duration::from_secs(5), client.wait(None, |_| {})),
        async {
            let mut line = peer.welcome().await;
            line.answer(at(40)).await;
            return line;
        }
    );
    assert!(abandoned.is_err());
    let (id, _) = line.hear_call().await;
    let answer = pulled(part(40, &[52]));
    let late = serde_json::to_string(&ServerMessage::Answer { id, answer }).unwrap();
    // The connection is gone, so this may or may not fail.
    line.0.send(Message::text(late)).await.ok();
    let (results, ()) = join!(
        async {
            let posted = post(&mut client).await;
            let parts = client.pull(None).await;
            return (posted, parts, client.confirm(&part(40, &[53])).await);
        },
        async {
            let mut line = peer.welcome().await;
            line.answer(Answer::Posted(posted(53))).await;
            line.answer(pulled(part(40, &[]))).await;
            line.answer(Answer::Confirmed).await;
        }
    );
    assert_eq!(results, (Ok(posted(53)), Ok(vec![part(40, &[])]), Ok(())));
}

#[tokio::test(start_paused = true)]
async fn a_line_that_dies_before_the_limit_hides_nothing() {
    let peer = Peer::new().await;
    let mut client = peer.client();
    let limit = Some(Duration::from_secs(600));
    let (result, _line) = join!(client.wait(limit, |_| {}), async {
        let mut line = peer.welcome().await;
        line.answer(at(40)).await;
        line.hear_call().await;
        for _ in 0..29 {
            sleep(Duration::from_secs(20)).await;
            line.say(ServerMessage::Beat).await;
            line.hear().await;
        }
        // From here on `line` is dead, and 52 is posted.
        let call = peer.welcome().await.answer(pulled(part(40, &[52]))).await;
        let after = Some(40);
        assert_eq!(call, Call::Pull { after, wait: false });
        return line;
    });
    assert_eq!(result, Ok(vec![part(40, &[52])]));
}

#[tokio::test(start_paused = true)]
async fn a_limit_tells_quiet_from_unreachable() {
    let peer = Peer::new().await;
    let mut client = peer.client();
    let limit = Some(Duration::from_secs(30));
    let (result, _line) = join!(client.wait(limit, |_| {}), async {
        let mut line = peer.welcome().await;
        line.answer(at(40)).await;
        line.hear_call().await;
        peer.welcome().await.answer(pulled(part(40, &[]))).await;
        return line;
    });
    assert_eq!(result, Ok(vec![part(40, &[])]));

    let result = client.wait(limit, |_| {}).await;
    assert_eq!(result, Err(Error::Unreachable(Cause::Silent)));
}

#[tokio::test(start_paused = true)]
async fn an_unreadable_answer_ends_a_wait_and_leaves_a_post_open() {
    let too_long = format!(
        r#"{{"type":"{}"}}"#,
        "x".repeat(qualm_wire::MESSAGE_MAX_BYTES)
    );
    for unreadable in ["hello".into(), r#"{"type":"later"}"#.into(), too_long] {
        let peer = Peer::new().await;
        let mut client = peer.client();
        let (result, ()) = join!(client.wait(None, |_| {}), async {
            let mut line = peer.welcome().await;
            line.answer(at(40)).await;
            line.hear_call().await;
            line.say_text(unreadable.clone()).await;
        });
        assert_eq!(result, Err(Error::Unexpected));
        let (result, ()) = join!(post(&mut client), async {
            let mut line = peer.welcome().await;
            line.hear_call().await;
            line.say_text(unreadable).await;
        });
        assert_eq!(result, Err(Error::Unconfirmed(None)));
    }
}

#[tokio::test(start_paused = true)]
async fn a_refusal_without_an_id_is_for_the_call_in_hand() {
    let peer = Peer::new().await;
    let mut client = peer.client();
    let (result, ()) = join!(client.read(12), async {
        let mut line = peer.welcome().await;
        line.hear_call().await;
        let refusal = Refusal::Malformed;
        line.say(ServerMessage::Refused { id: None, refusal }).await;
    });
    assert_eq!(result, Err(Error::Refused(Refusal::Malformed)));
}

#[tokio::test(start_paused = true)]
async fn a_post_over_the_limit_never_leaves() {
    let peer = Peer::new().await;
    let mut client = peer.client();
    let body = "b".repeat(qualm_wire::BODY_MAX_BYTES + 1);
    let result = client
        .post("Long".into(), body, vec!["refunds".into()])
        .await;
    let refusal = Refusal::Invalid {
        field: qualm_wire::Field::Body,
        problem: qualm_wire::Problem::TooLong,
    };
    assert_eq!(result, Err(Error::Refused(refusal)));
    assert!(
        timeout(Duration::from_secs(60), peer.accept())
            .await
            .is_err()
    );
}
