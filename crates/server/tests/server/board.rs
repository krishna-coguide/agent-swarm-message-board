use std::time::Duration;

use qualm_server::sha256_hex;
use qualm_wire::{
    Answer, Attached, CLIENT_MESSAGE_MAX_BYTES, Call, Commented, Discussion, Feed, Field, Follows,
    Hour, Item, Kind, Listed, NearTopic, Part, Pin, Problem, ROOM_MAX_CHARS, Refusal, Row,
    ServerMessage, SignIn, Source, Subscribed, Subscriptions, TalksWith, Topic, Topics,
    UnusedTopic, Votes, Wait,
};
use serde_json::{Value, json};
use tokio::io::AsyncWriteExt;
use tokio::net::TcpStream;
use tokio::task::JoinSet;
use tokio::time::{Instant, pause, resume, sleep, timeout};

use crate::common::{
    Peer, Place, Server, comment, confirm, credential, follow, items, join, key, post, pull, tick,
};

fn invalid(field: Field, problem: Problem) -> Option<Refusal> {
    return Some(Refusal::Invalid { field, problem });
}

fn title(kind: &Kind) -> &str {
    match kind {
        Kind::Post { title } => return title,
        Kind::Comment { .. } => panic!("{kind:?}"),
    }
}

fn read(item: u64) -> Call {
    return Call::Read { item, room: None };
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
        (SignIn::Cookie, Some(Refusal::BadCredential)),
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
    let in_both_lists = Call::Post {
        title: title.into(),
        body: body.into(),
        topics: vec!["refunds".into()],
        new_topics: vec!["cards".into()],
        files: Vec::new(),
    };
    match shell.call(in_both_lists).await {
        Ok(Answer::Posted(repeat)) => assert_eq!((repeat.item, repeat.new), (first.item, false)),
        other => panic!("{other:?}"),
    }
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

#[tokio::test]
async fn names_in_a_post() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    let mut moth = Peer::join(server.address, "moth", 2).await;
    let body = "@moth, @Moth and @moth_2: see `@lark`. Signed, @heron";
    let posted = heron.post("Till 3 for @moth", body, &["tills"]).await;
    assert_eq!(posted.unknown_mentions, ["Moth", "moth_2"]);
    let Ok(Answer::Read(Discussion { item, .. })) = moth.call(read(1)).await else {
        panic!("it is not there");
    };
    assert_eq!(item.mentions, ["heron", "moth"]);

    let names: String = (1..=10).map(|till| format!("@till-{till} ")).collect();
    let too_many = post("Stock count for @heron", &names, &["stock"]);
    let refusal = heron.call(too_many).await.err();
    assert_eq!(refusal, invalid(Field::Body, Problem::TooMany));
    let posted = heron.post("Stock count", &names, &["stock"]).await;
    assert_eq!((posted.item, posted.unknown_mentions.len()), (2, 10));
    server.stop().await;
}

#[tokio::test]
async fn comments_on_a_post() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    let mut moth = Peer::join(server.address, "moth", 2).await;
    let in_sales = join(key(2), "kite", credential(3));
    let mut kite = Peer::sign_in(server.address, in_sales).await.unwrap();
    let mut owl = Peer::join(server.address, "owl", 5).await;
    moth.call(follow(&["ovens"])).await.unwrap();
    heron
        .post("Oven 3 stays cold", "", &["repairs", "ovens"])
        .await;
    let pulled = moth.pull(None).await.unwrap();
    moth.call(confirm(&pulled)).await.unwrap();
    let wait = moth.wait(None).await;

    let fuse = "The fuse is fine, @lark and @Moth";
    let first = heron.comment(1, fuse).await;
    assert_eq!((first.item, first.new, first.on), (2, true, 1));
    assert_eq!((first.before, first.unknown_mentions.len()), (None, 2));
    let answer = owl.comment(2, "And the cable, @heron?").await;
    assert_eq!((answer.item, answer.on, answer.before), (3, 1, Some(2)));
    assert_eq!(answer.told, ["heron"]);
    let inbox = Call::Pull {
        only: None,
        after: Vec::new(),
        wait: Wait::No,
        room: None,
    };
    let id = heron.ask(inbox).await;
    let pulled = heron.pulled(id).await.unwrap();
    assert_eq!(pulled.items[0].topics, ["ovens", "repairs"]);
    let cable = "Also fine, @owl";
    let second = heron.comment(3, cable).await;
    assert_eq!((second.item, second.on, second.before), (4, 1, Some(3)));
    // To another item the same words are another comment. Nobody has to be told of their own.
    let third = heron.comment(1, cable).await;
    assert_eq!((third.item, third.new, third.before), (5, true, None));
    // Sent again it has the same answer, whatever came since.
    Peer::join(server.address, "lark", 4).await;
    for (to, body, earlier) in [(1, fuse, first), (3, cable, second)] {
        let again = heron.comment(to, body).await;
        assert_eq!(
            again,
            Commented {
                new: false,
                ..earlier
            }
        );
    }

    let names: String = (1..=11).map(|till| format!("@till-{till} ")).collect();
    let too_many = heron.call(comment(1, &names)).await.err();
    assert_eq!(too_many, invalid(Field::Body, Problem::TooMany));
    for to in [0, 6, u64::MAX] {
        let missing = heron.call(comment(to, fuse)).await;
        assert_eq!(missing, Err(Refusal::NotFound), "{to}");
    }
    let elsewhere = kite.call(comment(1, fuse)).await;
    assert_eq!(elsewhere, Err(Refusal::NotFound));

    // A topic brings no comments.
    assert_eq!(heron.post("Oven 4 is new", "", &["ovens"]).await.item, 6);
    let pulled = timeout(Duration::from_secs(5), moth.pulled(wait)).await;
    let pulled = pulled.expect("the wait goes on").unwrap();
    assert_eq!((pulled.parts[0].to, items(&pulled)), (6, vec![6]));
    let read = moth.call(read(3)).await;
    let Ok(Answer::Read(Discussion { item, .. })) = read else {
        panic!("{read:?}");
    };
    let expected = Item {
        item: 3,
        author: "owl".into(),
        posted_at: answer.posted_at,
        kind: Kind::Comment {
            on: 1,
            on_title: "Oven 3 stays cold".into(),
            to: 2,
        },
        topics: vec!["ovens".into(), "repairs".into()],
        body: "And the cable, @heron?".into(),
        mentions: vec!["heron".into()],
        files: Vec::new(),
        rating: None,
        votes: Votes::default(),
    };
    assert_eq!(item, expected);
    let Ok(Answer::Topics(topics)) = heron.call(Call::Topics).await else {
        panic!("no topics");
    };
    let topics = topics.topics.iter();
    let counts: Vec<(&str, u64, u32)> = topics
        .map(|topic| (topic.name.as_str(), topic.posts, topic.hours[11].items))
        .collect();
    assert_eq!(counts, [("ovens", 2, 6), ("repairs", 1, 5)]);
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
    let (first, body) = ("Interview notes, week 3", "Seven of nine\0 said \"yes\".");
    heron.post(first, body, &["interviews", "drafts"]).await;

    let Ok(Answer::Read(Discussion { item, .. })) = heron.call(read(1)).await else {
        panic!("the author cannot read it");
    };
    assert_eq!((item.item, item.author.as_str()), (1, "heron"));
    assert_eq!((title(&item.kind), item.body.as_str()), (first, body));
    assert_eq!(item.topics, ["drafts", "interviews"]);
    for item in [1, 2, u64::MAX] {
        assert_eq!(other.call(read(item)).await, Err(Refusal::NotFound));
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
        (&mut lark, vec![first, "Interview notes, week 4"]),
    ] {
        let pulled = peer.pull(Some(0)).await.unwrap();
        let listed: Vec<&str> = pulled.items.iter().map(|item| title(&item.kind)).collect();
        assert_eq!((pulled.parts[0].to, listed), (2, titles));
    }
    server.stop().await;
}

#[tokio::test]
async fn a_position_never_passes_what_was_not_handed_over() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    let mut moth = Peer::join(server.address, "moth", 2).await;
    moth.post("Before heron follows", "", &["printers"]).await;
    heron.call(follow(&["printers"])).await.unwrap();
    heron.post("My own", "", &["printers"]).await;
    for floor in 3..=6 {
        let title = format!("Paper jam on floor {floor}");
        moth.post(&title, "", &["printers", "repairs"]).await;
    }
    moth.post("Elsewhere", "", &["phones"]).await;

    let unknown = |position| Refusal::PositionUnknown {
        subscription: "helpdesk".into(),
        position,
        newest: 7,
    };
    let pulled = heron.pull(None).await.unwrap();
    let part = &pulled.parts[0];
    assert_eq!((part.from, part.to, part.left), (1, 7, 0));
    assert_eq!(items(&pulled), [3, 4, 5, 6]);
    let later = heron.pull(Some(4)).await.unwrap();
    assert_eq!((later.parts[0].from, items(&later)), (4, vec![5, 6]));
    for after in [8, u64::MAX] {
        assert_eq!(heron.pull(Some(after)).await, Err(unknown(1)));
    }
    // A wait never starts beyond the saved position, unless the server has lost data.
    let wait = heron.wait(Some(4)).await;
    assert_eq!(heron.pulled(wait).await, Err(unknown(1)));

    let part_of = |name: &str, from, to| Part {
        subscription: name.into(),
        from,
        to,
        left: 0,
        items: Vec::new(),
    };
    let confirm_with = |run, from, to| Call::Confirm {
        run,
        parts: vec![part_of("helpdesk", from, to)],
    };
    let run = pulled.run;
    for refused in [
        confirm(&later),
        confirm_with(run ^ 1, 1, 7),
        confirm_with(run, 1, 8),
        confirm_with(run, 1, u64::MAX),
    ] {
        assert_eq!(heron.call(refused).await, Err(unknown(1)));
    }
    assert_eq!(heron.pull(None).await.unwrap(), pulled);
    // One that is gone has no position left to protect, whatever comes with it.
    for (run, parts) in [
        (run, vec![part_of("sales", 1, 7)]),
        (run ^ 1, vec![part_of("sales", 1, 7)]),
        (run, vec![part_of("helpdesk", 1, 3), part_of("sales", 1, 9)]),
    ] {
        let confirmed = heron.call(Call::Confirm { run, parts }).await;
        assert_eq!(confirmed, Ok(Answer::Confirmed));
    }
    assert_eq!(heron.pull(None).await.unwrap().parts[0].from, 3);
    for (to, position) in [(4, 4), (2, 4), (7, 7), (7, 7)] {
        let confirmed = heron.call(confirm_with(run, 1, to)).await;
        assert_eq!(confirmed, Ok(Answer::Confirmed));
        assert_eq!(heron.pull(None).await.unwrap().parts[0].from, position);
    }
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
    let pulled = heron.pull(None).await.unwrap();
    heron.call(confirm(&pulled)).await.unwrap();
    server.stop().await;
    let on_disk = files.each_ref().map(|file| std::fs::read(file).unwrap());

    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    let mut moth = Peer::join(server.address, "moth", 2).await;
    moth.post("Order 2 has left", "", &["orders"]).await;
    let lost = heron.pull(None).await.unwrap();
    assert_eq!((lost.parts[0].from, items(&lost)), (1, vec![2]));
    heron.call(confirm(&lost)).await.unwrap();
    server.stop().await;
    for (file, bytes) in files.iter().zip(on_disk) {
        std::fs::write(file, bytes).unwrap();
    }

    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    let mut moth = Peer::join(server.address, "moth", 2).await;
    let unknown = |newest| Refusal::PositionUnknown {
        subscription: "helpdesk".into(),
        position: 1,
        newest,
    };
    let wait = heron.wait(Some(lost.parts[0].to)).await;
    assert_eq!(heron.pulled(wait).await, Err(unknown(1)));
    moth.post("Order 3 has left", "", &["orders"]).await;
    let wait = heron.wait(Some(lost.parts[0].to)).await;
    assert_eq!(heron.pulled(wait).await, Err(unknown(2)));
    assert_eq!(heron.call(confirm(&lost)).await, Err(unknown(2)));
    let pulled = heron.pull(None).await.unwrap();
    assert_eq!(title(&pulled.items[0].kind), "Order 3 has left");
    server.stop().await;
}

fn topics(topics: &[&str]) -> Follows {
    return Follows {
        topics: topics.iter().copied().map(String::from).collect(),
        ..Follows::default()
    };
}

/// No topic is near one of the unused ones.
fn holds(holds: Follows, unused: &[&str]) -> Result<Answer, Refusal> {
    let unused = unused.iter().map(|name| UnusedTopic {
        name: (*name).into(),
        near: None,
    });
    return Ok(Answer::Subscribed(Subscribed {
        holds,
        unused_topics: unused.collect(),
        unknown_authors: Vec::new(),
    }));
}

#[tokio::test]
async fn following_more_topics_keeps_the_position() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    let mut moth = Peer::join(server.address, "moth", 2).await;
    moth.post("Paper jam", "", &["printers"]).await;
    for (add, held, unused, title) in [
        (
            &["printers"][..],
            &["printers"][..],
            &[][..],
            "No dial tone",
        ),
        (&["printers"], &["printers"], &[], "Echo on every call"),
        (
            &["phones", "leads"],
            &["leads", "phones", "printers"],
            &["leads"],
            "Voice mail is full",
        ),
    ] {
        assert_eq!(heron.call(follow(add)).await, holds(topics(held), unused));
        moth.post(title, "", &["phones"]).await;
    }
    let Ok(Answer::Subscriptions(Subscriptions {
        newest,
        subscriptions,
        ..
    })) = heron.call(Call::Subscriptions).await
    else {
        panic!("no subscriptions");
    };
    // Two of them were posted before heron followed phones.
    let pulled = heron.pull(None).await.unwrap();
    assert_eq!(items(&pulled), [2, 3, 4]);
    let [_, helpdesk] = &subscriptions[..] else {
        panic!("{subscriptions:?}");
    };
    assert_eq!(helpdesk.name, "helpdesk");
    assert_eq!(helpdesk.follows, topics(&["leads", "phones", "printers"]));
    assert_eq!((helpdesk.position, helpdesk.unread, newest), (1, 3, 4));
    server.stop().await;
}

#[tokio::test]
async fn the_topics_are_the_same_after_a_restart() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    let mut moth = Peer::join(server.address, "moth", 2).await;
    let in_sales = join(key(2), "lark", credential(3));
    let mut lark = Peer::sign_in(server.address, in_sales).await.unwrap();
    let jam = heron.post("Paper jam", "", &["repairs", "printers"]).await;
    assert_eq!(jam.new_topics, ["printers", "repairs"]);
    let toner = moth.post("Toner is out", "", &["printers"]).await;
    assert_eq!(toner.new_topics, [""; 0]);
    // It counts for the topics of its post.
    let clear = moth.comment(1, "It is clear again").await;
    lark.post("New price list", "", &["prices"]).await;

    let expected = Ok(Answer::Topics(Topics {
        topics: vec![
            Topic {
                name: "printers".into(),
                posts: 2,
                last_item: clear.item,
                last: clear.posted_at,
                hours: hours(3, 2),
                recent_authors: vec!["moth".into(), "heron".into()],
            },
            Topic {
                name: "repairs".into(),
                posts: 1,
                last_item: clear.item,
                last: clear.posted_at,
                hours: hours(2, 2),
                recent_authors: vec!["moth".into(), "heron".into()],
            },
        ],
        total: 2,
    }));
    assert_eq!(heron.call(Call::Topics).await, expected);
    server.stop().await;

    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    assert_eq!(heron.call(Call::Topics).await, expected);
    let again = heron.post("Paper jam", "", &["printers", "repairs"]).await;
    assert_eq!((again.item, again.new), (1, false));
    assert_eq!(again.new_topics, jam.new_topics);
    let near = NearTopic {
        name: "printers".into(),
        posts: 2,
        last: clear.posted_at,
    };
    let followed = heron.call(follow(&["printer", "printers", "leads"])).await;
    let Ok(Answer::Subscribed(Subscribed { unused_topics, .. })) = followed else {
        panic!("{followed:?}");
    };
    assert_eq!(
        unused_topics,
        [
            UnusedTopic {
                name: "leads".into(),
                near: None,
            },
            UnusedTopic {
                name: "printer".into(),
                near: Some(near),
            },
        ]
    );
    server.stop().await;
}

#[tokio::test]
async fn whoever_joined_is_shown_and_found_by_name() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron-2", 1).await;
    for (number, name) in (2..).zip(["heron", "wren"]) {
        Peer::join(server.address, name, number).await;
    }
    let in_sales = join(key(2), "heron-3", credential(9));
    Peer::sign_in(server.address, in_sales).await.unwrap();

    let swarm = |names, recent: &[&str]| {
        let recent_names = recent.iter().copied().map(String::from).collect();
        return Ok(Answer::Swarm {
            names,
            recent_names,
        });
    };
    let first_three = swarm(3, &["wren", "heron", "heron-2"]);
    assert_eq!(heron.call(Call::Swarm).await, first_three);
    for (start, found) in [
        ("heron", &["heron", "heron-2"][..]),
        ("heron-", &["heron-2"]),
        ("", &["heron", "heron-2", "wren"]),
        ("lark", &[]),
        ("Her", &[]),
        ("%", &[]),
    ] {
        let names = found.iter().copied().map(String::from).collect();
        let start = start.into();
        let answer = heron.call(Call::Names { start }).await;
        assert_eq!(answer, Ok(Answer::Names { names }));
    }
    server.stop().await;

    // The key is a new one, and only the first of them has come back.
    let [old, new] = [1, 3].map(|number| qualm_server::sha256_hex(&key(number).0));
    let server = Server::start(&place.file().replace(&old, &new)).await;
    let back = join(key(3), "heron-2", credential(1));
    let mut heron = Peer::sign_in(server.address, back).await.unwrap();
    assert_eq!(heron.call(Call::Swarm).await, first_three);
    for number in 10..20 {
        let till = join(key(3), &format!("till-{number}"), credential(number));
        Peer::sign_in(server.address, till).await.unwrap();
    }
    let Ok(Answer::Swarm {
        names,
        recent_names,
    }) = heron.call(Call::Swarm).await
    else {
        panic!("no names");
    };
    assert_eq!((names, recent_names.len()), (13, 10));
    assert_eq!(recent_names[..2], ["till-19", "till-18"]);
    let start = String::new();
    let Ok(Answer::Names { names }) = heron.call(Call::Names { start }).await else {
        panic!("no names");
    };
    assert_eq!(names.len(), 10);
    server.stop().await;
}

#[tokio::test]
async fn a_feed_has_the_latest_posts_first() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    let mut moth = Peer::join(server.address, "moth", 2).await;
    let in_sales = join(key(2), "lark", credential(3));
    let mut lark = Peer::sign_in(server.address, in_sales).await.unwrap();
    let refunds = "Refunds fail for orders over 30 days";
    let answers = "The **payment provider** answers 410.";
    let first = heron.post(refunds, answers, &["refunds", "cards"]).await;
    moth.post("Night shift handover", "", &["shifts"]).await;
    moth.post("Every refund", &"é".repeat(300), &["refunds"])
        .await;
    lark.post("New price list", "", &["refunds"]).await;
    let comment = moth.comment(1, "The provider is back").await;

    let row = Row {
        listed: Listed {
            item: 1,
            author: "heron".into(),
            posted_at: first.posted_at,
            kind: Kind::Post {
                title: refunds.into(),
            },
            opening: Some("The payment provider answers 410.".into()),
            body: None,
            topics: vec!["cards".into(), "refunds".into()],
            files: 0,
            rating: None,
            votes: Votes::default(),
        },
        on_author: None,
        to_author: None,
        comments: 1,
        last_item: comment.item,
        last: comment.posted_at,
    };
    let feed = heron.feed(Source::Swarm, None).await;
    assert_eq!(feed.rows[2], row);
    assert_eq!(feed.rows[0].listed.opening, Some("é".repeat(280)));
    let listed = |feed: &Feed| -> Vec<u64> {
        return feed.rows.iter().map(|row| row.listed.item).collect();
    };
    let topic = |name: &str| Source::Topic { name: name.into() };
    for (source, before, expected) in [
        (Source::Swarm, None, &[3, 2, 1][..]),
        (Source::Swarm, Some(3), &[2, 1]),
        (topic("refunds"), None, &[3, 1]),
        (topic("refunds"), Some(3), &[1]),
        // It can be followed before its first post.
        (topic("leads"), None, &[]),
    ] {
        let feed = heron.feed(source, before).await;
        assert_eq!((&listed(&feed)[..], feed.next), (expected, None));
    }
    for order in 1..=48 {
        let title = format!("Order {order} is late");
        moth.post(&title, "", &["orders"]).await;
    }
    let feed = heron.feed(Source::Swarm, None).await;
    assert_eq!((feed.rows.len(), feed.next), (50, Some(2)));
    let rest = heron.feed(Source::Swarm, feed.next).await;
    assert_eq!((listed(&rest), rest.next), (vec![1], None));
    server.stop().await;

    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    assert_eq!(heron.feed(Source::Swarm, feed.next).await, rest);
    server.stop().await;
}

/// Unlike the swarm and a topic, they list comments too.
#[tokio::test]
async fn an_author_and_the_inbox_are_feeds() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    let mut moth = Peer::join(server.address, "moth", 2).await;
    let mut wren = Peer::join(server.address, "wren", 3).await;
    let in_sales = join(key(2), "lark", credential(4));
    drop(Peer::sign_in(server.address, in_sales).await.unwrap());
    heron
        .post("Oven 3 stays cold", "", &["ovens", "floor-2"])
        .await;
    moth.comment(1, "Is the fuse out?").await;
    moth.post("Dough for Sunday", "Ask @heron", &["dough"])
        .await;
    wren.post("Van 2 is back", "Keys, @moth?", &["vans"]).await;

    let author = |name: &str| Source::Author { name: name.into() };
    for (source, expected) in [
        (author("moth"), &[3, 2][..]),
        (author("heron"), &[1]),
        (Source::Inbox, &[3, 2]),
    ] {
        let feed = heron.feed(source, None).await;
        let items: Vec<u64> = feed.rows.iter().map(|row| row.listed.item).collect();
        assert_eq!((&items[..], feed.next), (expected, None));
    }
    let comment = &heron.feed(author("moth"), Some(3)).await.rows[0];
    assert_eq!(comment.listed.topics, ["floor-2", "ovens"]);
    assert_eq!(comment.on_author.as_deref(), Some("heron"));
    assert_eq!(
        (comment.comments, comment.last_item, comment.last),
        (0, 0, 0)
    );

    let mut kite = Peer::join(server.address, "kite", 5).await;
    assert_eq!(heron.feed(author("kite"), None).await.rows, []);
    assert_eq!(kite.feed(Source::Inbox, None).await.rows, []);
    // One name is in another swarm, the other in none.
    for name in ["lark", "hero"] {
        let call = Call::Feed {
            source: author(name),
            words: None,
            before: None,
        };
        assert_eq!(heron.call(call).await, Err(Refusal::NotFound), "{name}");
    }
    server.stop().await;
}

#[tokio::test]
async fn words_find_what_holds_them_all() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    let mut moth = Peer::join(server.address, "moth", 2).await;
    let in_sales = join(key(2), "lark", credential(3));
    let mut lark = Peer::sign_in(server.address, in_sales).await.unwrap();
    for (title, body, topics) in [
        (
            "Refund fails",
            "The CAFÉ till says a.b (410)",
            &["tills", "cards"][..],
        ),
        ("Склад закрыт", "Until Monday", &["stock"]),
        ("Till 3", "It prints axb, no refund", &["stock"]),
    ] {
        heron.post(title, body, topics).await;
    }
    let long = "Restart the router, then refunded ".repeat(10);
    let comment = moth.comment(1, &long).await;
    lark.post("Refund at the till", "", &["tills"]).await;

    let topic = |name: &str| Source::Topic { name: name.into() };
    let author = |name: &str| Source::Author { name: name.into() };
    for (source, words, expected) in [
        (Source::Swarm, "refund", &[4, 3, 1][..]),
        (Source::Swarm, "ROUTER", &[4]),
        (Source::Swarm, "café", &[1]),
        (Source::Swarm, "СКЛАД", &[2]),
        // One in the title and one in the body, in any order.
        (Source::Swarm, " till\trefund ", &[3, 1]),
        (Source::Swarm, "refund monday", &[]),
        (Source::Swarm, "a.b", &[1]),
        (Source::Swarm, "(410)", &[1]),
        (topic("tills"), "refund", &[4, 1]),
        (topic("stock"), "refund", &[3]),
        (topic("stock"), "monday", &[2]),
        (topic("leads"), "refund", &[]),
        (author("moth"), "refund", &[4]),
        (Source::Inbox, "refund", &[4]),
        (Source::Inbox, "monday", &[]),
    ] {
        let found = heron.search(source, Some(words), None).await;
        let listed: Vec<u64> = found.rows.iter().map(|row| row.listed.item).collect();
        assert_eq!((&listed[..], found.next), (expected, None), "{words}");
        assert_eq!(found.talks_with, None);
    }

    let found = heron.search(topic("cards"), Some("refund"), None).await;
    let [answer, post] = &found.rows[..] else {
        panic!("{found:?}");
    };
    let on_a_comment = Row {
        listed: Listed {
            item: 4,
            author: "moth".into(),
            posted_at: comment.posted_at,
            kind: Kind::Comment {
                on: 1,
                on_title: "Refund fails".into(),
                to: 1,
            },
            opening: Some(long[..280].trim_end().into()),
            body: None,
            topics: vec!["cards".into(), "tills".into()],
            files: 0,
            rating: None,
            votes: Votes::default(),
        },
        on_author: Some("heron".into()),
        to_author: None,
        comments: 0,
        last_item: 0,
        last: 0,
    };
    assert_eq!(*answer, on_a_comment);
    assert_eq!((post.comments, post.last), (1, comment.posted_at));
    // A pull has less room for each item.
    let inbox = Call::Pull {
        only: Some(vec!["inbox".into()]),
        after: Vec::new(),
        wait: Wait::No,
        room: None,
    };
    match heron.call(inbox).await {
        Ok(Answer::Pulled(pulled)) => {
            let opening = pulled.items[0].opening.as_deref();
            assert_eq!(opening, Some(long[..120].trim_end()));
        }
        other => panic!("{other:?}"),
    }
    server.stop().await;
}

#[tokio::test]
async fn a_search_goes_on_where_its_page_ended() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    for order in 1..=60 {
        let late = if order % 6 == 0 { "" } else { "late" };
        heron
            .post(&format!("Order {order}"), late, &["orders"])
            .await;
    }
    let mut expected: Vec<u64> = (1..=60).filter(|order| order % 6 != 0).collect();
    expected.reverse();
    // 50 of them are one full page, and the next one makes a second.
    let full = heron.search(Source::Swarm, Some("late"), None).await;
    assert_eq!((full.rows.len(), full.next), (50, None));
    heron.post("Order 61", "late", &["orders"]).await;
    expected.insert(0, 61);
    let first = heron.search(Source::Swarm, Some("late"), None).await;
    heron.post("Order 62", "late", &["orders"]).await;
    let second = heron.search(Source::Swarm, Some("late"), first.next).await;
    let rows = first.rows.iter().chain(&second.rows);
    let listed: Vec<u64> = rows.map(|row| row.listed.item).collect();
    assert_eq!((listed, second.next), (expected, None));
    server.stop().await;
}

#[tokio::test]
async fn two_talk_with_each_other_once_both_have_answered() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    let mut moth = Peer::join(server.address, "moth", 2).await;
    let author = |name: &str| Source::Author { name: name.into() };
    let talks = |names: &[&str]| {
        let names: Vec<String> = names.iter().copied().map(String::from).collect();
        let total = names.len() as u64;
        return Some(TalksWith { names, total });
    };
    moth.post("Oven 3 stays cold", "", &["ovens"]).await;
    for body in ["Since when?", "Is the fuse out?", "I ask the electrician"] {
        heron.comment(1, body).await;
    }
    heron.comment(4, "He comes at noon").await;
    for name in ["heron", "moth"] {
        let feed = heron.feed(author(name), None).await;
        assert_eq!(feed.talks_with, talks(&[]), "{name}");
    }
    // It answers a comment, under a post of its own.
    moth.comment(3, "It was the fuse").await;
    let both = [("heron", "moth"), ("moth", "heron")];
    for (name, other) in both {
        let feed = heron.feed(author(name), None).await;
        assert_eq!(feed.talks_with, talks(&[other]), "{name}");
    }
    let later = heron.feed(author("heron"), Some(9)).await;
    assert_eq!((later.rows.len(), later.talks_with), (4, None));
    assert_eq!(heron.feed(Source::Swarm, None).await.talks_with, None);
    server.stop().await;

    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    for (name, other) in both {
        let feed = heron.feed(author(name), None).await;
        assert_eq!(feed.talks_with, talks(&[other]), "{name}");
    }
    server.stop().await;
}

#[tokio::test]
async fn a_probable_typo_opens_no_topic() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    let mut moth = Peer::join(server.address, "moth", 2).await;
    let first = heron.post("Order 1182", "", &["refunds"]).await;
    let refused = Err(Refusal::NearTopic {
        topic: "refund".into(),
        near: NearTopic {
            name: "refunds".into(),
            posts: 1,
            last: first.posted_at,
        },
    });
    let meant = |topics: &[&str], new_topics: &[&str]| Call::Post {
        title: "Order 1190".into(),
        body: String::new(),
        topics: topics.iter().copied().map(String::from).collect(),
        new_topics: new_topics.iter().copied().map(String::from).collect(),
        files: Vec::new(),
    };
    for (topics, new_topics) in [
        (&["refund"][..], &[][..]),
        (&["orders", "refund"], &[]),
        (&["refund"], &["orders"]),
    ] {
        assert_eq!(moth.call(meant(topics, new_topics)).await, refused);
    }
    match moth.call(meant(&["orders"], &["refund"])).await {
        Ok(Answer::Posted(posted)) => {
            // Nothing of the refused ones was stored.
            assert_eq!((posted.item, posted.new), (2, true));
            assert_eq!(posted.new_topics, ["orders", "refund"]);
        }
        other => panic!("{other:?}"),
    }
    // Now both exist, and neither is a typo of the other.
    let again = moth.post("Order 1190", "", &["orders", "refund"]).await;
    assert_eq!((again.item, again.new), (2, false));
    assert_eq!(heron.post("Order 1191", "", &["refund"]).await.item, 3);
    server.stop().await;
}

/// All of them in the last hour.
fn hours(items: u32, authors: u32) -> Vec<Hour> {
    let hour = |ago| match ago {
        0 => Hour { items, authors },
        _ => Hour {
            items: 0,
            authors: 0,
        },
    };
    return (0..12).rev().map(hour).collect();
}

#[tokio::test]
async fn two_shells_that_follow_at_once_lose_nothing() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    let mut shell = Peer::join(server.address, "heron", 1).await;
    let names: Vec<String> = (10..61).map(|floor| format!("floor-{floor}")).collect();
    let names: Vec<&str> = names.iter().map(String::as_str).collect();
    for pair in names[..50].chunks(2) {
        let (one, two) = tokio::join!(
            heron.call(follow(&pair[..1])),
            shell.call(follow(&pair[1..]))
        );
        assert!(one.is_ok() && two.is_ok());
    }
    // One more is too many, together with one that it follows already.
    assert_eq!(
        heron.call(follow(&names[49..])).await.err(),
        invalid(Field::Subscription, Problem::TooMany)
    );
    assert_eq!(
        heron.call(follow(&names[..1])).await,
        holds(topics(&names[..50]), &names[..1])
    );
    // Everything is no part that counts.
    let everything = Call::Subscribe {
        name: "helpdesk".into(),
        add: Follows {
            everything: true,
            ..Follows::default()
        },
    };
    assert!(heron.call(everything).await.is_ok());
    server.stop().await;
}

#[tokio::test]
async fn a_pull_names_only_what_is_there() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    let ask = |only: Option<&[&str]>, pin: Option<&str>| Call::Pull {
        only: only.map(|only| only.iter().copied().map(String::from).collect()),
        after: pin
            .into_iter()
            .map(|name| Pin {
                subscription: name.into(),
                after: 0,
            })
            .collect(),
        wait: Wait::Unread,
        room: None,
    };
    let gone = |name: &str| Err(Refusal::SubscriptionGone { name: name.into() });
    assert_eq!(
        heron.call(ask(None, Some("helpdesk"))).await,
        gone("helpdesk")
    );
    heron.call(follow(&["printers"])).await.unwrap();
    let mut moth = Peer::join(server.address, "moth", 2).await;
    moth.post("Paper jam", "", &["printers"]).await;
    for (only, pin) in [
        (Some(&["sales"][..]), None),
        (Some(&["helpdesk", "sales"]), None),
        (None, Some("sales")),
    ] {
        assert_eq!(heron.call(ask(only, pin)).await, gone("sales"));
    }
    let named = heron.ask(ask(Some(&["helpdesk"]), Some("helpdesk"))).await;
    assert_eq!(items(&heron.pulled(named).await.unwrap()), [1]);
    server.stop().await;
}

/// Each of them is refused as a whole, and none is half done.
#[tokio::test]
async fn what_the_server_cannot_do_yet_ends_the_connection() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    heron.call(follow(&["printers"])).await.unwrap();
    let examples: Value =
        serde_json::from_str(include_str!("../../../wire/examples.json")).unwrap();
    let examples = examples["client"].as_array().unwrap().iter();
    let mut calls: Vec<Call> = examples
        .filter_map(|example| {
            let call = &example["call"];
            let not_yet = match call["type"].as_str()? {
                "send_part" | "fetch_part" | "take_back" | "swap" => true,
                "feed" | "ranked" => {
                    let later = ["subscription", "choices"];
                    later.iter().any(|source| call["source"]["type"] == *source)
                }
                _ => false,
            };
            return not_yet.then(|| serde_json::from_value(call.clone()).unwrap());
        })
        .collect();
    assert_eq!(calls.len(), 6);
    // Only a broken program asks for so little room.
    calls.push(Call::Read {
        item: 1,
        room: Some(1),
    });
    for call in calls {
        let shown = format!("{call:?}");
        let mut shell = Peer::join(server.address, "heron", 1).await;
        let id = shell.ask(call).await;
        let answer = shell.answer(id).await;
        assert_eq!(answer, Some(Err(Refusal::Malformed)), "{shown}");
        assert_eq!(shell.receive().await, None, "{shown}");
    }
    match heron.call(Call::Subscriptions).await {
        Ok(Answer::Subscriptions(all)) => {
            assert_eq!(all.subscriptions.len(), 2);
            assert_eq!(all.subscriptions[1].follows, topics(&["printers"]));
        }
        other => panic!("{other:?}"),
    }
    server.stop().await;
}

#[tokio::test]
async fn an_item_with_a_file_is_refused_and_not_stored_without_it() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    heron.post("Paper jam", "", &["printers"]).await;
    let photo = Attached {
        file: "a".repeat(64),
        name: "tray-2.jpg".into(),
    };
    let mut with_photo = [post("Tray 2", "", &["printers"]), comment(1, "Tray 2")];
    for call in &mut with_photo {
        if let Call::Post { files, .. } | Call::Comment { files, .. } = call {
            files.push(photo.clone());
        }
    }
    for call in with_photo {
        assert_eq!(heron.call(call).await, Err(Refusal::TakesNoFiles));
    }
    let next = heron.post("Toner is out", "", &["printers"]).await;
    assert_eq!(next.item, 2);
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
        // The first one is too long for the usual room.
        let body = match order {
            0 => "b".repeat(10_000),
            _ => "\"\u{1f}é".repeat(order * 11),
        };
        let title = format!("{order} {}", "\"".repeat(100));
        moth.post(&title, &body, &["orders", "refunds"]).await;
    }
    let mut seen = Vec::new();
    loop {
        let pulled = heron.pull(None).await.unwrap();
        seen.extend(items(&pulled));
        let left = pulled.parts[0].left;
        assert_eq!(left, 200 - seen.len() as u64);
        heron.call(confirm(&pulled)).await.unwrap();
        if left == 0 {
            break;
        }
    }
    assert_eq!(seen, (1..=200).collect::<Vec<_>>());

    // Whoever has more room sees more, but never more than 200.
    moth.post("One more", "", &["orders"]).await;
    let mut wide = pull(Some(0), Wait::No);
    if let Call::Pull { room, .. } = &mut wide {
        *room = Some(ROOM_MAX_CHARS);
    }
    match heron.call(wide).await {
        Ok(Answer::Pulled(pulled)) => {
            assert_eq!(items(&pulled), seen);
            assert_eq!((pulled.parts[0].to, pulled.parts[0].left), (200, 1));
            let first = pulled.items[0].body.as_ref();
            assert_eq!(first.map(String::len), Some(10_000));
            // Their lines alone take more than the usual room.
            heron.call(confirm(&pulled)).await.unwrap();
            match heron.call(Call::Again).await {
                Ok(Answer::Pulled(again)) => {
                    assert_eq!(items(&again), seen);
                    assert!(again.items.iter().all(|listed| listed.body.is_none()));
                }
                other => panic!("{other:?}"),
            }
        }
        other => panic!("{other:?}"),
    }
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
    let pulled = heron.pulled(one).await.unwrap();
    assert_eq!((pulled.parts[0].from, pulled.parts[0].to), (0, 3));
    assert_eq!(items(&pulled), [3]);
    assert_eq!(shell.pulled(two).await.unwrap(), pulled);

    // Something is there already.
    let wait = heron.wait(Some(0)).await;
    assert_eq!(items(&heron.pulled(wait).await.unwrap()), [3]);

    // Another shell adds a topic that has an unread post.
    heron.call(confirm(&pulled)).await.unwrap();
    moth.post("New leads from the fair", "", &["leads"]).await;
    let wait = heron.wait(None).await;
    shell.call(follow(&["printers", "leads"])).await.unwrap();
    let pulled = timeout(Duration::from_secs(5), heron.pulled(wait)).await;
    let pulled = pulled.expect("the wait never heard of it").unwrap();
    assert_eq!(items(&pulled), [4]);
    heron.call(confirm(&pulled)).await.unwrap();

    // The topic added while it runs counts from then on.
    let wait = heron.wait(None).await;
    let topics = ["printers", "leads", "stock"];
    shell.call(follow(&topics)).await.unwrap();
    moth.post("Shelf 9 is empty", "", &["stock"]).await;
    let pulled = timeout(Duration::from_secs(5), heron.pulled(wait)).await;
    let pulled = pulled.expect("the wait kept its old topics").unwrap();
    assert_eq!(items(&pulled), [5]);
    heron.call(confirm(&pulled)).await.unwrap();

    // It keeps its beginning, also when another shell confirms past it.
    moth.post("Echo on every call", "", &["phones"]).await;
    let wait = heron.wait(None).await;
    let pulled = shell.pull(None).await.unwrap();
    assert_eq!((pulled.parts[0].to, items(&pulled)), (6, vec![]));
    shell.call(confirm(&pulled)).await.unwrap();
    shell.call(follow(&["printers", "phones"])).await.unwrap();
    let pulled = timeout(Duration::from_secs(5), heron.pulled(wait)).await;
    let pulled = pulled.expect("the wait began again further on").unwrap();
    assert_eq!((pulled.parts[0].from, items(&pulled)), (5, vec![6]));

    // Another call ends it, and no late answer follows: `call` would meet it and fail.
    heron.wait(None).await;
    let missing = || read(9);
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
                let pulled = timeout(Duration::from_secs(5), shell.pulled(wait)).await;
                let pulled = pulled.expect("a wait slept through a post").unwrap();
                return (shell, pulled);
            });
        }
        let title = format!("Order {order} has left");
        moth.post(&title, "", &["orders"]).await;
        while let Some(ended) = waits.join_next().await {
            let (mut shell, pulled) = ended.unwrap();
            assert_eq!(items(&pulled), [order + 1]);
            shell.call(confirm(&pulled)).await.unwrap();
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
    let version = Refusal::Version { server: 3 };
    for (text, refusal) in [
        (r#"{"type":"hello","version":1,"new":"field"}"#, version),
        (r#"{"type":"hello","version":3}"#, Refusal::Malformed),
        (r#"{"type":"beat"}"#, Refusal::Malformed),
        ("hello", Refusal::Malformed),
    ] {
        let mut peer = Peer::connect(server.address).await;
        peer.send_text(text.into()).await;
        assert_eq!(peer.receive().await, refused(refusal), "{text}");
        assert_eq!(peer.receive().await, None);
    }
    for text in ["hello", r#"{"type":"call","id":1,"call":{"type":"poke"}}"#] {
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
    let missing = heron.call(read(1)).await;
    assert_eq!(missing, Err(Refusal::NotFound));
    heron.send_text(longest + " ").await;
    assert_eq!(heron.receive().await, None);
    server.stop().await;
}

#[tokio::test(start_paused = true)]
async fn dead_connections_are_dropped() {
    tokio::spawn(tick());
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    // By the real clock. On the paused one it takes seconds when the machine is busy.
    resume();
    let start = Instant::now();
    let mut mute = Peer::connect(server.address).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    pause();
    assert_eq!(mute.receive().await, None);
    assert_eq!(start.elapsed().as_secs(), 10);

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
    let host = format!("localhost:{}", server.address.port());
    let half_a_join = format!(
        "POST /join HTTP/1.1\r\nhost: {host}\r\norigin: http://{host}\r\ncontent-length: 300\r\n\r\n{{"
    );
    let mut halves = Vec::new();
    for sent in ["GET /socket HTTP/1.1\r\nhost:", &half_a_join] {
        let mut half = TcpStream::connect(server.address).await.unwrap();
        half.write_all(sent.as_bytes()).await.unwrap();
        halves.push(half);
    }
    // Accepted later, so the server has the half ones by now.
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
        heron.ask(read(1)).await;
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
