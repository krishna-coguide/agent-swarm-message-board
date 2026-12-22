//! The browser's doors, tried as somebody else.

use qualm_server::sha256_hex;
use qualm_wire::{Field, Key, Problem, Refusal, Return, ServerMessage, SignIn, SignInAs};
use serde_json::{Value, json};

use crate::common::{Browser, Place, Reply, Server, credential, join, key};

fn sign_in(name: &str, number: u8) -> SignInAs {
    return SignInAs {
        name: name.into(),
        credential: credential(number),
    };
}

fn returns(key: Key) -> Return {
    return Return { key };
}

fn welcome(swarm: String, name: String) -> ServerMessage {
    return ServerMessage::Welcome {
        swarm,
        name,
        takes_files: false,
    };
}

/// The cookie as a browser sends it back, once everything that protects it is there. Without
/// `Secure` it can come over http only, which the doors allow for this machine alone.
fn kept(reply: Reply, swarm: &str, name: &str, scheme: &str) -> String {
    let (swarm, name) = (swarm.to_owned(), name.to_owned());
    let path = format!("Path=/s/{swarm}/");
    assert_eq!(reply.said, Some(welcome(swarm, name)));
    let cookie = reply.cookie.expect("a cookie");
    let mut parts: Vec<&str> = cookie.split("; ").collect();
    let kept = parts.remove(0).to_owned();
    parts.sort();
    let four_hundred_days = "Max-Age=34560000";
    let mut expected = vec!["HttpOnly", four_hundred_days, &path, "SameSite=Strict"];
    expected.extend((scheme == "https").then_some("Secure"));
    assert_eq!(parts, expected);
    return kept;
}

/// Not even the same cookie again: it would start the 400 days anew.
fn assert_refused(reply: Reply, refusal: Refusal) {
    assert_eq!((reply.status, reply.cookie), (200, None));
    let refused = ServerMessage::Refused { id: None, refusal };
    assert_eq!(reply.said, Some(refused));
}

#[tokio::test]
async fn no_other_page_gets_through_a_door() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let own = Browser::new(server.address);
    let port = server.address.port();
    let joined = own
        .post("/join", &join(key(1), "dana", credential(1)))
        .await;
    let own = Browser {
        cookie: Some(kept(joined, "atlas", "dana", "http")),
        ..own
    };

    let board = format!("board.example:{port}");
    // Its owner can let this name point to 127.0.0.1.
    let rebound = format!("127.evil.example:{port}");
    for (origin, host) in [
        (None, &own.host),
        (Some("null".into()), &own.host),
        (Some("https://evil.example".into()), &own.host),
        // The browser sends the cookie along from there.
        (Some(format!("http://localhost:{}", port ^ 1)), &own.host),
        (Some("http://localhost".into()), &own.host),
        (Some(format!("http://{board}")), &board),
        (Some(format!("http://{rebound}")), &rebound),
        // Behind a proxy that puts its own name there.
        (Some("https://board.example".into()), &own.host),
    ] {
        let shown = format!("{origin:?} at {host}");
        let other = Browser {
            origin,
            host: host.clone(),
            ..own.clone()
        };
        let newcomer = join(key(1), "moss", credential(2));
        for (path, reply) in [
            ("/join", other.post("/join", &newcomer).await),
            ("join", other.post("/s/atlas/join", &newcomer).await),
            (
                "/sign-in",
                other.post("/sign-in", &sign_in("dana", 1)).await,
            ),
            (
                "sign-in",
                other.post("/s/atlas/sign-in", &sign_in("dana", 1)).await,
            ),
            (
                "return",
                other.post("/s/atlas/return", &returns(key(1))).await,
            ),
            ("sign-out", other.post("/s/atlas/sign-out", &()).await),
        ] {
            assert_eq!(reply.status, 403, "{path} for {shown}");
            assert_eq!((reply.cookie, reply.said), (None, None), "{path}");
        }
        let socket = other.open("/s/atlas/socket").await;
        assert_eq!(socket.err(), Some(403), "{shown}");
    }
    let nobody = own.post("/sign-in", &sign_in("moss", 2)).await;
    assert_refused(nobody, Refusal::BadCredential);

    for origin in [
        format!("http://localhost:{port}"),
        format!("http://127.0.0.1:{port}"),
        format!("http://[::1]:{port}"),
        "https://board.example".into(),
        format!("https://{board}"),
    ] {
        let (scheme, host) = origin.split_once("://").unwrap();
        let own = Browser {
            host: host.into(),
            origin: Some(origin.clone()),
            ..own.clone()
        };
        let reply = own.post("/sign-in", &sign_in("dana", 1)).await;
        kept(reply, "atlas", "dana", scheme);
        let socket = own.open("/s/atlas/socket").await;
        let peer = socket.unwrap_or_else(|status| panic!("{origin}: {status}"));
        assert!(peer.hello(SignIn::Cookie).await.is_ok(), "{origin}");
    }
    server.stop().await;
}

#[tokio::test]
async fn a_door_opens_only_for_the_name_and_swarm_that_were_meant() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let anyone = Browser::new(server.address);
    let mut cookies = Vec::new();
    for (swarm, name, number) in [
        ("atlas", "dana", 1),
        ("atlas", "moss", 2),
        ("sales", "wren", 3),
    ] {
        let opens = key(if swarm == "atlas" { 1 } else { 2 });
        let path = format!("/s/{swarm}/join");
        let joining = join(opens, name, credential(number));
        cookies.push(kept(
            anyone.post(&path, &joining).await,
            swarm,
            name,
            "http",
        ));
    }
    let with = |cookie: String| Browser {
        cookie: Some(cookie),
        ..anyone.clone()
    };
    let [dana, moss, wren] = &cookies[..] else {
        unreachable!()
    };
    let both = with(format!("{moss}; {dana}"));
    let (dana, wren) = (with(dana.clone()), with(wren.clone()));

    let in_use = || Refusal::Invalid {
        field: Field::Credential,
        problem: Problem::InUse,
    };
    for (path, body, refusal) in [
        ("/s/atlas/sign-in", sign_in("dana", 2), in_use()),
        ("/sign-in", sign_in("dana", 2), in_use()),
        (
            "/s/atlas/sign-in",
            sign_in("wren", 3),
            Refusal::BadCredential,
        ),
        (
            "/s/atlas/sign-in",
            sign_in("dana", 3),
            Refusal::BadCredential,
        ),
        ("/sign-in", sign_in("dana", 9), Refusal::BadCredential),
    ] {
        assert_refused(dana.post(path, &body).await, refusal);
    }
    let foreign = join(key(2), "lark", credential(4));
    assert_refused(dana.post("/s/atlas/join", &foreign).await, Refusal::BadKey);
    let foreign = returns(key(2));
    assert_refused(
        dana.post("/s/atlas/return", &foreign).await,
        Refusal::BadKey,
    );
    // Without a cookie no key helps, so nobody is sent to look for the right one.
    assert_refused(
        anyone.post("/s/atlas/return", &foreign).await,
        Refusal::BadCredential,
    );
    let lark = dana.post("/sign-in", &sign_in("lark", 4)).await;
    assert_refused(lark, Refusal::BadCredential);

    // Another port of this host can put a cookie of its own beside ours.
    for (browser, refused) in [
        (&dana, None),
        (&wren, Some(Refusal::BadCredential)),
        (&both, Some(Refusal::BadCredential)),
        (&anyone, Some(Refusal::BadCredential)),
    ] {
        let Ok(peer) = browser.open("/s/atlas/socket").await else {
            panic!("the board's own page is refused");
        };
        assert_eq!(peer.hello(SignIn::Cookie).await.err(), refused);
        let back = browser.post("/s/atlas/return", &returns(key(1))).await;
        match refused {
            Some(refusal) => assert_refused(back, refusal),
            None => assert!(matches!(back.said, Some(ServerMessage::Welcome { .. }))),
        }
    }
    server.stop().await;
}

/// The operator gives one swarm another key and takes the other out.
#[tokio::test]
async fn a_new_key_brings_a_name_back() {
    let place = Place::new();
    let server = Server::start(&place.file()).await;
    let anyone = Browser::new(server.address);
    let joining = join(key(1), "dana", credential(1));
    let cookie = kept(
        anyone.post("/join", &joining).await,
        "atlas",
        "dana",
        "http",
    );
    let joining = join(key(2), "wren", credential(3));
    kept(
        anyone.post("/join", &joining).await,
        "sales",
        "wren",
        "http",
    );
    server.stop().await;

    let mut file: Value = serde_json::from_str(&place.file()).unwrap();
    file["swarms"].as_array_mut().unwrap().truncate(1);
    file["swarms"][0]["key_sha256"] = json!(sha256_hex(&key(4).0));
    let server = Server::start(&file.to_string()).await;
    let dana = Browser {
        cookie: Some(cookie),
        ..Browser::new(server.address)
    };
    let Ok(peer) = dana.open("/s/atlas/socket").await else {
        panic!("the board's own page is refused");
    };
    let refused = peer.hello(SignIn::Cookie).await.err();
    assert_eq!(refused, Some(Refusal::KeyChanged));
    // The name first: whoever is wrong about it does not have to find a key to hear so.
    let in_use = Refusal::Invalid {
        field: Field::Credential,
        problem: Problem::InUse,
    };
    for (name, number, refusal) in [
        ("moss", 1, in_use),
        ("dana", 1, Refusal::KeyChanged),
        ("wren", 3, Refusal::SwarmClosed),
    ] {
        assert_refused(dana.post("/sign-in", &sign_in(name, number)).await, refusal);
    }
    let old = dana.post("/s/atlas/return", &returns(key(1))).await;
    assert_refused(old, Refusal::BadKey);
    let back = dana.post("/s/atlas/return", &returns(key(4))).await;
    assert_eq!(back.cookie, None);
    let (swarm, name) = ("atlas".into(), "dana".into());
    assert_eq!(back.said, Some(welcome(swarm, name)));
    let Ok(peer) = dana.open("/s/atlas/socket").await else {
        panic!("the board's own page is refused");
    };
    assert!(peer.hello(SignIn::Cookie).await.is_ok());

    // It forgets the cookie of a swarm that is gone, too.
    for swarm in ["atlas", "sales"] {
        let out = dana.post(&format!("/s/{swarm}/sign-out"), &()).await;
        assert_eq!(out.status, 204);
        let cookie = out.cookie.expect("a cookie that ends the old one");
        let forgets = format!("qualm=; Path=/s/{swarm}/; Max-Age=0; HttpOnly; SameSite=Strict");
        assert_eq!(cookie, forgets);
    }
    server.stop().await;
}
