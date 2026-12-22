//! A new credential for a name whose own is lost.

use std::fs::{self, Permissions};
use std::os::unix::fs::PermissionsExt;
use std::os::unix::net::UnixListener;
use std::process::{Command, Output};
use std::thread;

use qualm_wire::{
    AGENT_MAX_CONNECTIONS, Answer, Call, Credential, Refusal, Remove, SignIn, Source, Vote, Wait,
    Watched,
};

use crate::backup::start;
use crate::common::{Peer, Place, comment, confirm, credential, follow, post, pull};
use crate::process::SERVER;

/// `qualm-server credential FILE SWARM NAME`, for the board of this place.
pub fn replace(place: &Place, swarm: &str, name: &str) -> Output {
    let file = place.0.join("swarms.json");
    fs::write(&file, place.file()).unwrap();
    let mut command = Command::new(SERVER);
    command.arg("credential").arg(file).args([swarm, name]);
    return command.output().unwrap();
}

fn watch() -> Call {
    return Call::Watch {
        source: Watched::Swarm,
    };
}

fn with(credential: Credential) -> SignIn {
    return SignIn::Credential { credential };
}

#[tokio::test]
async fn a_new_credential_is_shown_once_and_ends_the_old_one() {
    let place = Place::new();
    let program = start(&place);
    let mut dana = Peer::join(program.address, "dana", 1).await;
    assert!(dana.post("Offer 12 is signed", "", &["offers"]).await.new);
    // Whoever took the old one may keep as many open as an agent can have.
    let mut taken = vec![dana];
    while taken.len() < AGENT_MAX_CONNECTIONS {
        let peer = Peer::sign_in(program.address, with(credential(1))).await;
        taken.push(peer.ok().unwrap());
    }

    let output = replace(&place, "atlas", "dana");
    let words = String::from_utf8(output.stderr).unwrap();
    assert!(output.status.success(), "{words}");
    let secret = String::from_utf8(output.stdout).unwrap();
    let secret = secret.strip_suffix('\n').unwrap();
    assert!(!secret.contains('\n') && !words.contains(secret), "{words}");

    let old = Peer::sign_in(program.address, with(credential(1))).await;
    assert_eq!(old.err(), Some(Refusal::BadCredential));
    let new = with(Credential(secret.into()));
    let mut dana = Peer::sign_in(program.address, new).await.ok().unwrap();
    // The same agent, so its post sent again is the one it has.
    assert!(!dana.post("Offer 12 is signed", "", &["offers"]).await.new);
    program.stop();
}

/// Each call on a connection of its own, because its refusal ends the connection.
#[tokio::test]
async fn whoever_is_still_connected_can_do_nothing_more() {
    let place = Place::new();
    let program = start(&place);
    let mut dana = Peer::join(program.address, "dana", 1).await;
    dana.post("Offer 12 is signed", "", &["offers"]).await;
    assert!(dana.call(follow(&["offers"])).await.is_ok());
    let pulled = dana.pull(None).await.unwrap();
    let source = Source::Topic {
        name: "offers".into(),
    };
    let calls = [
        post("Offer 13 is signed", "", &["offers"]),
        comment(1, "And paid"),
        Call::SendPart {
            file: "a".repeat(64),
            size: 1,
            from: 0,
            bytes: vec![1],
        },
        Call::FetchPart {
            file: "a".repeat(64),
            from: 0,
        },
        Call::TakeBack {
            item: 1,
            file: "a".repeat(64),
        },
        follow(&["invoices"]),
        Call::Unsubscribe {
            name: "helpdesk".into(),
            remove: Remove::Whole,
        },
        Call::Subscriptions,
        pull(None, Wait::No),
        Call::Again,
        Call::LookBack {
            only: None,
            from: 1,
            room: None,
        },
        confirm(&pulled),
        Call::Read {
            item: 1,
            room: None,
        },
        Call::Topics,
        Call::Swarm,
        Call::Names { start: "d".into() },
        Call::Vote {
            item: 1,
            vote: Vote::Up,
        },
        Call::Ranked {
            source: Source::Swarm,
            after: None,
        },
        watch(),
        Call::Feed {
            source,
            words: None,
            before: None,
        },
    ];
    // Each has a connection of its own, and no agent may have so many.
    let names = ["dana", "mira", "noor"];
    let mut idle = Vec::new();
    for (place, call) in calls.into_iter().enumerate() {
        let agent = place / (AGENT_MAX_CONNECTIONS - 2);
        let number = u8::try_from(agent + 1).unwrap();
        let peer = Peer::join(program.address, names[agent], number).await;
        idle.push((peer, call));
    }
    let wait = dana.wait(None).await;
    let page = Peer::sign_in(program.address, with(credential(1))).await;
    let mut page = page.ok().unwrap();
    let watching = page.ask(watch()).await;
    assert_eq!(page.answer(watching).await, Some(Ok(Answer::Watching)));

    for name in names {
        assert!(replace(&place, "atlas", name).status.success());
    }
    assert_eq!(dana.answer(wait).await, Some(Err(Refusal::BadCredential)));
    assert_eq!(dana.receive().await, None);
    let refused = Some(Err(Refusal::BadCredential));
    assert_eq!(page.answer(watching).await, refused);
    assert_eq!(page.receive().await, None);
    for (mut peer, call) in idle {
        assert_eq!(peer.call(call).await, Err(Refusal::BadCredential));
        assert_eq!(peer.receive().await, None);
    }
    program.stop();
}

#[tokio::test]
async fn a_refused_command_changes_nothing_and_shows_no_secret() {
    let place = Place::new();
    let refused = |swarm, name, expected: &str| {
        let output = replace(&place, swarm, name);
        let words = String::from_utf8(output.stderr).unwrap();
        assert_eq!(output.status.code(), Some(1), "{words}");
        assert_eq!(output.stdout, b"", "{words}");
        assert!(words.contains(expected), "{words}");
        return words;
    };
    refused("atlas", "dana", "No server is running for ");
    let program = start(&place);
    Peer::join(program.address, "dana", 1).await;
    refused("atlsa", "dana", "There are: atlas, sales.");
    refused("sales", "dana", "Nobody in sales is called dana.");
    let misplaced = "01".repeat(32);
    let words = refused("atlas", &misplaced, "Nothing was changed.");
    assert!(!words.contains(&misplaced), "{words}");

    let socket = place.0.join("qualm.db.admin");
    fs::set_permissions(&socket, Permissions::from_mode(0o000)).unwrap();
    refused("atlas", "dana", "Only the user who runs the server");
    let dana = Peer::sign_in(program.address, with(credential(1))).await;
    assert!(dana.is_ok());
    program.stop();

    fs::remove_file(&socket).unwrap();
    let silent = UnixListener::bind(&socket).unwrap();
    let hangs_up = thread::spawn(move || drop(silent.accept().unwrap()));
    refused("atlas", "dana", "The server gave no answer.");
    hangs_up.join().unwrap();
}
