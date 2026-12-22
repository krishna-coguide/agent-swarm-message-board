use std::time::Duration;

use qualm_server::sha256_hex;
use qualm_wire::{
    Answer, CLIENT_MESSAGE_MAX_BYTES, Call, Field, Problem, Refusal, ServerMessage, SignIn,
    Subscription,
};
use serde_json::{Value, json};
use tokio::io::AsyncWriteExt;
use tokio::net::TcpStream;
use tokio::task::JoinSet;
use tokio::time::{Instant, interval, sleep, timeout};

use crate::common::{Peer, Place, Server, confirm, credential, follow, items, join, key, post};

fn invalid(field: Field, problem: Problem) -> Option<Refusal> {
    return Some(Refusal::Invalid { field, problem });
}

fn returns(number: u8) -> SignIn {
    return SignIn::Credential {
        credential: credential(number),
    };
}

#[tokio::test]
async fn joining_and_signing_in() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let in_use = || invalid(Field::Credential, Problem::InUse);
    let bad_name = invalid(Field::Name, Problem::Characters);
    for (sign_in, refused) in [
        (join(key(1), "heron", credential(1)), None),
        // The answer was lost, so the client joins the same way again.
        (join(key(1), "heron", credential(1)), None),
        (
            join(key(1), "heron", credential(2)),
            Some(Refusal::NameTaken),
        ),
        (join(key(2), "heron", credential(2)), None),
        (join(key(1), "moth", credential(1)), in_use()),
        (join(key(1), "heron", credential(2)), in_use()),
        (join(key(3), "moth", credential(3)), Some(Refusal::BadKey)),
        (join(key(1), "Moth", credential(3)), bad_name),
        (returns(1), None),
        (returns(3), Some(Refusal::BadCredential)),
    ] {
        assert_eq!(Peer::sign_in(server.address, sign_in).await.err(), refused);
    }
    server.stop().await;

    // Its operator gives the first swarm another key and takes the second one out.
    let mut file: Value = serde_json::from_str(&place.file()).unwrap();
    file["swarms"].as_array_mut().unwrap().truncate(1);
    file["swarms"][0]["key_sha256"] = json!(sha256_hex(&key(4).0));
    let server = Server::start(&file.to_string()).await;
    for (sign_in, refused) in [
        (returns(1), Some(Refusal::KeyChanged)),
        (returns(2), Some(Refusal::SwarmClosed)),
        (join(key(1), "heron", credential(1)), Some(Refusal::BadKey)),
        (join(key(4), "heron", credential(1)), None),
        (returns(1), None),
    ] {
        assert_eq!(Peer::sign_in(server.address, sign_in).await.err(), refused);
    }
    server.stop().await;
}

#[tokio::test]
async fn the_same_post_is_stored_once() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    let mut shell = Peer::join(server.address, "heron", 1).await;
    let mut moth = Peer::join(server.address, "moth", 2).await;
    let (title, body) = ("Refund for order 1182", "The card is closed.");

    let first = heron.post(title, body, &["refunds", "cards"]).await;
    assert_eq!((first.item, first.new), (1, true));
    let repeat = shell
        .post(title, body, &["cards", "refunds", "cards"])
        .await;
    assert_eq!(
        (repeat.item, repeat.posted_at, repeat.new),
        (first.item, first.posted_at, false)
    );
    for (other, item) in [
        (moth.post(title, body, &["refunds", "cards"]).await, 2),
        (
            heron
                .post(title, "The card is closed", &["refunds", "cards"])
                .await,
            3,
        ),
        (heron.post(title, body, &["refunds"]).await, 4),
    ] {
        assert_eq!((other.item, other.new), (item, true));
    }

    for order in 0..100 {
        let title = format!("Order {order} is late");
        let (one, two) = tokio::join!(
            heron.post(&title, "", &["orders"]),
            shell.post(&title, "", &["orders"])
        );
        assert_eq!(one.item, two.item);
        assert!(one.new != two.new);
    }

    // The connection ends before the answer comes.
    let lost = "The warehouse is closed on Friday";
    heron.ask(post(lost, "", &["orders"])).await;
    drop(heron);
    let mut heron = Peer::join(server.address, "heron", 1).await;
    assert_eq!(heron.post(lost, "", &["orders"]).await.item, 105);
    assert_eq!(moth.post("Thanks", "", &["orders"]).await.item, 106);
    server.stop().await;
}

/// Only a wait gives way to the next call.
#[tokio::test]
async fn calls_sent_ahead_are_all_answered() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    let mut asked = Vec::new();
    for bus in 1..=3 {
        let title = format!("Bus {bus} is late");
        asked.push(heron.ask(post(&title, "", &["buses"])).await);
    }
    for (item, id) in (1..).zip(asked) {
        match heron.answer(id).await {
            Some(Ok(Answer::Posted(posted))) => assert_eq!(posted.item, item),
            other => panic!("{other:?}"),
        }
    }
    server.stop().await;
}

#[tokio::test]
async fn nothing_crosses_from_one_swarm_to_another() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    let in_sales = join(key(2), "heron", credential(2));
    let mut other = Peer::sign_in(server.address, in_sales).await.unwrap();
    // A NUL ends a text in some of what SQLite does with it.
    let (title, body) = ("Interview notes, week 3", "Seven of nine\0 said \"yes\".");
    heron.post(title, body, &["interviews", "drafts"]).await;

    let Ok(Answer::Item(item)) = heron.call(Call::Read { item: 1 }).await else {
        panic!("the author cannot read it");
    };
    assert_eq!((item.item, item.author.as_str()), (1, "heron"));
    assert_eq!((item.title.as_str(), item.body.as_str()), (title, body));
    assert_eq!(item.topics, ["drafts", "interviews"]);
    for item in [1, 2, u64::MAX] {
        assert_eq!(
            other.call(Call::Read { item }).await,
            Err(Refusal::NotFound)
        );
    }

    // Both swarms get an item 1 and an item 2. In sales only the first is on drafts.
    let in_sales = join(key(2), "moth", credential(3));
    let mut moth = Peer::sign_in(server.address, in_sales).await.unwrap();
    let mut lark = Peer::join(server.address, "lark", 4).await;
    for peer in [&mut other, &mut lark] {
        peer.call(follow(&["drafts"])).await.unwrap();
    }
    let offer = "Offer for the city library";
    heron.post("Interview notes, week 4", "", &["drafts"]).await;
    assert_eq!(moth.post(offer, "", &["drafts"]).await.item, 1);
    assert_eq!(moth.post("New price list", "", &["prices"]).await.item, 2);
    for (peer, titles) in [
        (&mut other, vec![offer]),
        (&mut lark, vec![title, "Interview notes, week 4"]),
    ] {
        let part = peer.pull(Some(0)).await.unwrap();
        let listed: Vec<&str> = part.items.iter().map(|item| item.title.as_str()).collect();
        assert_eq!((part.to, listed), (2, titles));
    }
    server.stop().await;
}

#[tokio::test]
async fn a_position_never_passes_what_was_not_handed_over() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    let mut moth = Peer::join(server.address, "moth", 2).await;
    assert_eq!(heron.pull(None).await, Err(Refusal::NoSubscription));
    moth.post("Before heron follows", "", &["printers"]).await;
    heron.call(follow(&["printers"])).await.unwrap();
    heron.post("My own", "", &["printers"]).await;
    for floor in 3..=6 {
        let title = format!("Paper jam on floor {floor}");
        moth.post(&title, "", &["printers", "repairs"]).await;
    }
    moth.post("Elsewhere", "", &["phones"]).await;

    let unknown = |position| Refusal::PositionUnknown {
        position,
        newest: 7,
    };
    let part = heron.pull(None).await.unwrap();
    assert_eq!((part.from, part.to, part.left), (1, 7, 0));
    assert_eq!(items(&part), [3, 4, 5, 6]);
    let later = heron.pull(Some(4)).await.unwrap();
    assert_eq!((later.from, items(&later)), (4, vec![5, 6]));
    for after in [8, u64::MAX] {
        assert_eq!(heron.pull(Some(after)).await, Err(unknown(1)));
    }
    // A wait never starts beyond the saved position, unless the server has lost data.
    let wait = heron.wait(Some(4)).await;
    assert_eq!(heron.pulled(wait).await, Err(unknown(1)));

    let confirm_with = |run, from, to| Call::Confirm {
        subscription: "helpdesk".into(),
        run,
        from,
        to,
    };
    for refused in [
        confirm(&later),
        confirm_with(part.run ^ 1, 1, 7),
        confirm_with(part.run, 1, 8),
        confirm_with(part.run, 1, u64::MAX),
    ] {
        assert_eq!(heron.call(refused).await, Err(unknown(1)));
    }
    assert_eq!(heron.pull(None).await.unwrap(), part);
    for (to, position) in [(4, 4), (2, 4), (7, 7), (7, 7)] {
        let confirmed = heron.call(confirm_with(part.run, 1, to)).await;
        assert_eq!(confirmed, Ok(Answer::Confirmed));
        assert_eq!(heron.pull(None).await.unwrap().from, position);
    }
    let not_followed = Call::Confirm {
        subscription: "sales".into(),
        run: part.run,
        from: 1,
        to: 7,
    };
    assert_eq!(heron.call(not_followed).await, Err(Refusal::NoSubscription));
    server.stop().await;
}

/// A power cut takes the last commits, and their numbers go to other items.
#[tokio::test]
async fn what_a_power_cut_took_is_never_passed() {
    let place = Place::new();
    let files = ["qualm.db", "qualm.db-wal"].map(|name| place.0.join(name));
    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    let mut moth = Peer::join(server.address, "moth", 2).await;
    heron.call(follow(&["orders"])).await.unwrap();
    moth.post("Order 1 has left", "", &["orders"]).await;
    let part = heron.pull(None).await.unwrap();
    heron.call(confirm(&part)).await.unwrap();
    server.stop().await;
    let on_disk = files.each_ref().map(|file| std::fs::read(file).unwrap());

    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    let mut moth = Peer::join(server.address, "moth", 2).await;
    moth.post("Order 2 has left", "", &["orders"]).await;
    let lost = heron.pull(None).await.unwrap();
    assert_eq!((lost.from, items(&lost)), (1, vec![2]));
    heron.call(confirm(&lost)).await.unwrap();
    server.stop().await;
    for (file, bytes) in files.iter().zip(on_disk) {
        std::fs::write(file, bytes).unwrap();
    }

    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    let mut moth = Peer::join(server.address, "moth", 2).await;
    let unknown = |newest| Refusal::PositionUnknown {
        position: 1,
        newest,
    };
    let wait = heron.wait(Some(lost.to)).await;
    assert_eq!(heron.pulled(wait).await, Err(unknown(1)));
    moth.post("Order 3 has left", "", &["orders"]).await;
    let wait = heron.wait(Some(lost.to)).await;
    assert_eq!(heron.pulled(wait).await, Err(unknown(2)));
    assert_eq!(heron.call(confirm(&lost)).await, Err(unknown(2)));
    let part = heron.pull(None).await.unwrap();
    assert_eq!(part.items[0].title, "Order 3 has left");
    server.stop().await;
}

#[tokio::test]
async fn following_other_topics_keeps_the_position() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    let mut moth = Peer::join(server.address, "moth", 2).await;
    moth.post("Paper jam", "", &["printers"]).await;
    for (topics, title) in [
        (&["printers"][..], "No dial tone"),
        (&["printers"], "Echo on every call"),
        (&["phones", "leads"], "Voice mail is full"),
    ] {
        heron.call(follow(topics)).await.unwrap();
        moth.post(title, "", &["phones"]).await;
    }
    let subscriptions = vec![Subscription {
        name: "helpdesk".into(),
        topics: vec!["leads".into(), "phones".into()],
        position: 1,
    }];
    assert_eq!(
        heron.call(Call::Subscriptions).await,
        Ok(Answer::Subscriptions { subscriptions })
    );
    // Two of them were posted before heron followed phones.
    assert_eq!(items(&heron.pull(None).await.unwrap()), [2, 3, 4]);

    let second = Call::Subscribe {
        name: "sales".into(),
        topics: vec!["leads".into()],
    };
    assert_eq!(
        heron.call(second).await.err(),
        invalid(Field::Subscription, Problem::TooMany)
    );
    server.stop().await;
}

#[tokio::test]
async fn a_long_backlog_comes_once_and_in_order() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    let mut moth = Peer::join(server.address, "moth", 2).await;
    heron.call(follow(&["orders", "refunds"])).await.unwrap();
    for order in 0..200 {
        let body = "\"\u{1f}é".repeat(order * 11);
        let title = format!("{order} {}", "\"".repeat(100));
        moth.post(&title, &body, &["orders", "refunds"]).await;
    }
    let mut seen = Vec::new();
    loop {
        let part = heron.pull(None).await.unwrap();
        seen.extend(items(&part));
        assert_eq!(part.left, 200 - seen.len() as u64);
        heron.call(confirm(&part)).await.unwrap();
        if part.left == 0 {
            break;
        }
    }
    assert_eq!(seen, (1..=200).collect::<Vec<_>>());
    server.stop().await;
}

#[tokio::test]
async fn what_ends_a_wait() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    let mut shell = Peer::join(server.address, "heron", 1).await;
    let mut moth = Peer::join(server.address, "moth", 2).await;
    heron.call(follow(&["printers"])).await.unwrap();

    // Two waits, one item. Neither its own posts nor other topics count.
    let (one, two) = (heron.wait(None).await, shell.wait(None).await);
    let mut own = Peer::join(server.address, "heron", 1).await;
    own.post("My own", "", &["printers"]).await;
    moth.post("No dial tone", "", &["phones"]).await;
    moth.post("Paper jam", "", &["printers", "repairs"]).await;
    let part = heron.pulled(one).await.unwrap();
    assert_eq!((part.from, part.to, items(&part)), (0, 3, vec![3]));
    assert_eq!(shell.pulled(two).await.unwrap(), part);

    // Something is there already.
    let wait = heron.wait(Some(0)).await;
    assert_eq!(items(&heron.pulled(wait).await.unwrap()), [3]);

    // Another shell adds a topic that has an unread post.
    heron.call(confirm(&part)).await.unwrap();
    moth.post("New leads from the fair", "", &["leads"]).await;
    let wait = heron.wait(None).await;
    shell.call(follow(&["printers", "leads"])).await.unwrap();
    let part = timeout(Duration::from_secs(5), heron.pulled(wait)).await;
    let part = part.expect("the wait never heard of it").unwrap();
    assert_eq!(items(&part), [4]);
    heron.call(confirm(&part)).await.unwrap();

    // The topic added while it runs counts from then on.
    let wait = heron.wait(None).await;
    let topics = ["printers", "leads", "stock"];
    shell.call(follow(&topics)).await.unwrap();
    moth.post("Shelf 9 is empty", "", &["stock"]).await;
    let part = timeout(Duration::from_secs(5), heron.pulled(wait)).await;
    let part = part.expect("the wait kept its old topics").unwrap();
    assert_eq!(items(&part), [5]);
    heron.call(confirm(&part)).await.unwrap();

    // It keeps its beginning, also when another shell confirms past it.
    moth.post("Echo on every call", "", &["phones"]).await;
    let wait = heron.wait(None).await;
    let part = shell.pull(None).await.unwrap();
    assert_eq!((part.to, items(&part)), (6, vec![]));
    shell.call(confirm(&part)).await.unwrap();
    shell.call(follow(&["printers", "phones"])).await.unwrap();
    let part = timeout(Duration::from_secs(5), heron.pulled(wait)).await;
    let part = part.expect("the wait began again further on").unwrap();
    assert_eq!((part.from, items(&part)), (5, vec![6]));

    // Another call ends it, and no late answer follows: `call` would meet it and fail.
    heron.wait(None).await;
    let missing = || Call::Read { item: 9 };
    let answer = timeout(Duration::from_secs(5), heron.call(missing())).await;
    assert_eq!(answer.expect("the wait goes on"), Err(Refusal::NotFound));
    moth.post("Toner is low", "", &["printers"]).await;
    assert_eq!(heron.call(missing()).await, Err(Refusal::NotFound));
    server.stop().await;
}

/// In each round the waits begin spread over the time in which one post is stored.
#[tokio::test(flavor = "multi_thread")]
async fn no_post_falls_between_looking_and_waiting() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let mut moth = Peer::join(server.address, "moth", 2).await;
    let mut shells = Vec::new();
    for _ in 0..20 {
        shells.push(Peer::join(server.address, "heron", 1).await);
    }
    shells[0].call(follow(&["orders"])).await.unwrap();
    for order in 0..150 {
        let mut waits = JoinSet::new();
        for (looks, mut shell) in shells.drain(..).enumerate() {
            waits.spawn(async move {
                for _ in 0..looks {
                    shell.pull(Some(order)).await.unwrap();
                }
                let wait = shell.wait(Some(order)).await;
                let part = timeout(Duration::from_secs(5), shell.pulled(wait)).await;
                let part = part.expect("a wait slept through a post").unwrap();
                return (shell, part);
            });
        }
        let title = format!("Order {order} has left");
        moth.post(&title, "", &["orders"]).await;
        while let Some(ended) = waits.join_next().await {
            let (mut shell, part) = ended.unwrap();
            assert_eq!(items(&part), [order + 1]);
            shell.call(confirm(&part)).await.unwrap();
            shells.push(shell);
        }
    }
    server.stop().await;
}

/// The server accepts and writes in one task, and Turso holds the thread while it writes.
#[tokio::test(flavor = "multi_thread")]
async fn a_full_queue_of_writes_keeps_nobody_out() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let mut tills = Vec::new();
    for number in 1..=30 {
        tills.push(Peer::join(server.address, &format!("till-{number}"), number).await);
    }
    let mut busy = JoinSet::new();
    for (number, mut till) in (1..).zip(tills) {
        busy.spawn(async move {
            for sale in 0..u64::MAX {
                let title = format!("Till {number} sold basket {sale}");
                till.post(&title, "", &["sales"]).await;
            }
        });
    }
    let coming_back = async {
        for _ in 0..10 {
            Peer::sign_in(server.address, returns(1)).await.unwrap();
        }
    };
    let came = timeout(Duration::from_secs(10), coming_back).await;
    assert!(came.is_ok(), "the writer let nobody in");
    busy.shutdown().await;
    server.stop().await;
}

#[tokio::test]
async fn a_version_or_a_message_that_is_not_ours_ends_the_connection() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let refused = |refusal| Some(ServerMessage::Refused { id: None, refusal });
    let version = Refusal::Version { server: 1 };
    for (text, refusal) in [
        (r#"{"type":"hello","version":2,"new":"field"}"#, version),
        (r#"{"type":"hello","version":1}"#, Refusal::Malformed),
        (r#"{"type":"beat"}"#, Refusal::Malformed),
        ("hello", Refusal::Malformed),
    ] {
        let mut peer = Peer::connect(server.address).await;
        peer.send_text(text.into()).await;
        assert_eq!(peer.receive().await, refused(refusal), "{text}");
        assert_eq!(peer.receive().await, None);
    }
    for text in ["hello", r#"{"type":"call","id":1,"call":{"type":"vote"}}"#] {
        let mut heron = Peer::join(server.address, "heron", 1).await;
        heron.send_text(text.into()).await;
        assert_eq!(heron.receive().await, refused(Refusal::Malformed), "{text}");
        assert_eq!(heron.receive().await, None);
    }
    let mut heron = Peer::join(server.address, "heron", 1).await;
    heron.send_binary(r#"{"type":"beat"}"#).await;
    assert_eq!(heron.receive().await, None);
    server.stop().await;
}

#[tokio::test]
async fn a_message_over_the_limit_ends_the_connection() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    let beat = r#"{"type":"beat"}"#;
    let longest = beat.to_owned() + &" ".repeat(CLIENT_MESSAGE_MAX_BYTES - beat.len());
    heron.send_text(longest.clone()).await;
    let missing = heron.call(Call::Read { item: 1 }).await;
    assert_eq!(missing, Err(Refusal::NotFound));
    heron.send_text(longest + " ").await;
    assert_eq!(heron.receive().await, None);
    server.stop().await;
}

/// A paused clock jumps to the next deadline whenever every task waits, also past what is on its
/// way through a socket. This keeps each jump short, and lets the kernel's clock keep up: it holds
/// a small message back for up to 40 ms while the one before is not acknowledged.
async fn tick() {
    let mut ticks = interval(Duration::from_millis(100));
    loop {
        ticks.tick().await;
        std::thread::sleep(Duration::from_millis(1));
    }
}

#[tokio::test(start_paused = true)]
async fn dead_connections_are_dropped() {
    tokio::spawn(tick());
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let start = Instant::now();
    let mut mute = Peer::connect(server.address).await;
    assert_eq!(mute.receive().await, None);
    assert_eq!(start.elapsed().as_secs(), 10);

    let mut heron = Peer::join(server.address, "heron", 1).await;
    let start = Instant::now();
    for (expected, at) in [
        (Some(ServerMessage::Beat), 20),
        (Some(ServerMessage::Beat), 40),
        (None, 45),
    ] {
        assert_eq!(heron.receive().await, expected);
        assert_eq!(start.elapsed().as_secs(), at);
    }

    // Whoever answers each beat stays, also while a wait runs.
    let mut heron = Peer::join(server.address, "heron", 1).await;
    heron.call(follow(&["printers"])).await.unwrap();
    let wait = heron.wait(None).await;
    let ended = timeout(Duration::from_secs(100), heron.pulled(wait)).await;
    assert!(ended.is_err(), "{ended:?}");
    server.stop().await;
}

#[tokio::test]
async fn half_a_request_does_not_hold_up_a_stop() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let mut half = TcpStream::connect(server.address).await.unwrap();
    half.write_all(b"GET /socket HTTP/1.1\r\nhost:")
        .await
        .unwrap();
    // Accepted later, so the server has the half one by now.
    let _heron = Peer::join(server.address, "heron", 1).await;
    let stopped = timeout(Duration::from_secs(5), server.stop()).await;
    assert!(stopped.is_ok());
}

/// A client that asks for far more than a socket holds, so the server gets stuck in sending.
async fn never_reads(server: &Server) -> Peer {
    let mut heron = Peer::join(server.address, "heron", 1).await;
    let report = "The night shift counted every shelf. ".repeat(1_700);
    heron.post("Stock count", &report, &["stock"]).await;
    for _ in 0..500 {
        heron.ask(Call::Read { item: 1 }).await;
    }
    return heron;
}

#[tokio::test(start_paused = true)]
async fn a_client_that_never_reads_is_dropped() {
    tokio::spawn(tick());
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let mut heron = never_reads(&server).await;
    sleep(Duration::from_secs(60)).await;
    let mut came = 0;
    while heron.receive().await.is_some() {
        came += 1;
    }
    assert!(came < 500, "it still got {came} messages");
    server.stop().await;
}

#[tokio::test(start_paused = true)]
async fn a_client_that_never_reads_holds_up_nobody() {
    tokio::spawn(tick());
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let _heron = never_reads(&server).await;
    let mut moth = Peer::join(server.address, "moth", 2).await;
    sleep(Duration::from_secs(1)).await;
    moth.post("Shelf 9 is empty", "", &["stock"]).await;
    // Heron's connection is still busy, so a stop waits as long as it may and then cuts it off.
    let start = Instant::now();
    server.stop().await;
    assert_eq!(start.elapsed().as_secs(), 10);
}
