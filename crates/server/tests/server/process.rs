// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

//! What only the program itself can show.

use std::collections::BTreeSet;
use std::fs::File;
use std::io::{BufRead, BufReader, Read};
use std::net::{SocketAddr, TcpListener};
use std::os::unix::fs::symlink;
use std::path::Path;
use std::process::{Child, ChildStdout, Command, Stdio};
use std::time::Duration;

use qualm_wire::{Answer, Call, ClientMessage, Discussion, Item, Key, Kind, Source, VERSION};
use tokio::time::sleep;

use crate::common::{Browser, Peer, Place, credential, join, key, post};

pub const SERVER: &str = env!("CARGO_BIN_EXE_qualm-server");

/// The program, ready to be started with this file.
pub fn serve(place: &Place, file: &str) -> Command {
    let path = place.path();
    std::fs::write(&path, file).unwrap();
    let mut command = Command::new(SERVER);
    command.arg("serve").arg(path);
    return command;
}

/// The program once it listens. Killed if a test fails before it stops it.
pub struct Program {
    pub child: Child,
    said: BufReader<ChildStdout>,
    pub address: SocketAddr,
}

impl Program {
    pub fn start(command: &mut Command) -> Program {
        let mut child = command.stdout(Stdio::piped()).spawn().unwrap();
        let mut said = BufReader::new(child.stdout.take().unwrap());
        let mut first = String::new();
        said.read_line(&mut first).unwrap();
        let address = first.strip_prefix("listening ").expect("an address");
        return Program {
            address: address.trim_end().parse().unwrap(),
            child,
            said,
        };
    }

    /// Stops it like an ordinary service.
    pub fn stop(mut self) {
        let kill = format!("kill -TERM {}", self.child.id());
        let sent = Command::new("sh").args(["-c", &kill]).status().unwrap();
        assert!(sent.success());
        assert!(self.child.wait().unwrap().success());
        let mut rest = String::new();
        self.said.read_to_string(&mut rest).unwrap();
        assert_eq!(rest, "");
    }
}

impl Drop for Program {
    fn drop(&mut self) {
        // It may have ended already.
        self.child.kill().ok();
        self.child.wait().ok();
    }
}

#[test]
fn a_key_comes_with_its_hash() {
    let output = Command::new(SERVER).arg("key").output().unwrap();
    let text = String::from_utf8(output.stdout).unwrap();
    let (key, hash) = text.trim_end().split_once('\n').unwrap();
    assert!(key.starts_with("qualm_key_"), "{key}");
    assert_eq!(hash, qualm_server::sha256_hex(key));
}

#[test]
fn a_key_that_cannot_be_printed_is_an_error() {
    let full = File::options().write(true).open("/dev/full").unwrap();
    let output = Command::new(SERVER)
        .arg("key")
        .stdout(full)
        .output()
        .unwrap();
    assert_eq!(output.status.code(), Some(1));
    let error = String::from_utf8(output.stderr).unwrap();
    assert!(error.starts_with("cannot print the key"), "{error}");
}

#[tokio::test]
async fn a_new_board_opens_with_the_printed_key() {
    let place = Place::new();
    let output = Command::new(SERVER)
        .arg("new")
        .arg(place.0.join("support"))
        .output()
        .unwrap();
    let printed = String::from_utf8(output.stdout).unwrap();
    let words = String::from_utf8(output.stderr).unwrap();
    assert!(words.contains("/support/qualm.toml"), "{words}");
    let path = place.0.join("support/qualm.toml");
    let file = std::fs::read_to_string(&path).unwrap();
    let key = printed.trim_end();
    assert!(!file.contains(key) && !words.contains(key), "{words}");

    // Another port, because a board of whoever runs this test may have that one.
    assert!(file.contains("\"127.0.0.1:7117\""), "{file}");
    std::fs::write(&path, file.replace(":7117", ":0")).unwrap();
    let program = Program::start(Command::new(SERVER).arg("serve").arg(&path));
    let sign_in = join(Key(key.into()), "heron", credential(1));
    let mut heron = Peer::sign_in(program.address, sign_in).await.unwrap();
    assert!(heron.post("Refunds doubled", "", &["refunds"]).await.new);
    program.stop();
}

#[test]
fn a_new_board_is_made_whole_or_not_at_all() {
    let place = Place::new();
    let directory = place.0.join("support");
    let new = |directory: &Path, stdout: Stdio| {
        let mut command = Command::new(SERVER);
        let output = command.arg("new").arg(directory).stdout(stdout).output();
        return output.unwrap().status.success();
    };
    let full = File::options().write(true).open("/dev/full").unwrap();
    assert!(!new(&directory, full.into()));
    assert!(!new(&place.0.join("Support desk"), Stdio::piped()));
    assert_eq!(std::fs::read_dir(&place.0).unwrap().count(), 0);

    assert!(new(&directory, Stdio::piped()));
    let files = ["qualm.toml", ".gitignore"].map(|name| directory.join(name));
    let before = files.each_ref().map(|file| std::fs::read(file).unwrap());
    assert!(!new(&directory, Stdio::piped()));
    assert_eq!(
        files.each_ref().map(|file| std::fs::read(file).unwrap()),
        before
    );
    assert_eq!(std::fs::read_dir(&directory).unwrap().count(), 2);
}

#[test]
fn a_file_is_checked_without_a_server() {
    let place = Place::new();
    let path = place.path();
    let hash = place.0.join("hash");
    let check = || {
        let output = Command::new(SERVER)
            .arg("check")
            .arg(&path)
            .output()
            .unwrap();
        let said = String::from_utf8([output.stdout, output.stderr].concat()).unwrap();
        return (output.status.success(), said);
    };
    // From the directory of the file, wherever the server is started.
    let file = place.file_with(&[("atlas", 1)]) + "[swarms.sales]\nkey_sha256_file = \"hash\"\n";
    std::fs::write(&path, file).unwrap();
    let (good, said) = check();
    assert!(good && said.contains("key_sha256_file of sales"), "{said}");

    std::fs::write(&hash, key(2).0).unwrap();
    let (good, said) = check();
    assert!(!good && said.contains("key_sha256_file of sales"), "{said}");
    assert!(!said.contains(&key(2).0), "{said}");
}

#[test]
fn the_version_comes_with_the_legal_notice_and_ends_the_usage() {
    let version = Command::new(SERVER).arg("--version").output().unwrap();
    assert!(version.status.success());
    let version = String::from_utf8(version.stdout).unwrap();
    assert_eq!(
        version,
        concat!(
            "qualm-server ",
            env!("CARGO_PKG_VERSION"),
            "
Copyright 2026 Krishna Ayyalasomayajula. No warranty. You may change it and pass it on under the AGPL-3.0. License and source:
https://github.com/krishna-coguide/agent-swarm-message-board
"
        )
    );
    let usage = Command::new(SERVER).output().unwrap();
    let usage = String::from_utf8(usage.stderr).unwrap();
    assert!(usage.ends_with(&version), "{usage}");
}

#[tokio::test]
async fn whoever_runs_it_is_told_how_much_is_there() {
    let place = Place::new();
    let program = Program::start(&mut serve(&place, &place.file()));
    let mut heron = Peer::join(program.address, "heron", 1).await;
    let _elsewhere = Peer::join(program.address, "heron", 1).await;
    // Two bytes for each letter, and three characters of title.
    let body = "\u{e9}".repeat(30_000);
    for floor in 1..=18 {
        heron
            .post(&format!("F{floor:02}"), &body, &["leases"])
            .await;
    }
    let output = Command::new(SERVER)
        .arg("status")
        .arg(place.path())
        .output()
        .unwrap();
    let said = String::from_utf8([output.stdout, output.stderr].concat()).unwrap();
    let lines: Vec<&str> = said.lines().collect();
    assert_eq!(
        lines[..2],
        [
            "atlas: names 1, open connections 2, last item 18, text 2 MiB",
            "sales: names 0, open connections 0, last item 0, text 0 MiB",
        ]
    );
    assert!(lines[2].starts_with("free on the disk: "), "{said}");
    program.stop();
}

#[test]
fn it_says_where_it_listens_and_stops_when_told() {
    let place = Place::new();
    Program::start(&mut serve(&place, &place.file())).stop();
}

#[test]
fn it_ends_when_it_cannot_start() {
    let place = Place::new();
    let busy = TcpListener::bind("127.0.0.1:0").unwrap();
    let address = busy.local_addr().unwrap().to_string();
    let file = place.file().replace("127.0.0.1:0", &address);
    let output = serve(&place, &file).output().unwrap();
    assert!(!output.status.success());
    let error = String::from_utf8(output.stderr).unwrap();
    assert!(error.contains(&address), "{error}");
}

/// Closing any handle on the database would end it, and a search that goes through more than 1,000
/// items reads the file beside Turso.
#[tokio::test]
async fn a_search_leaves_the_lock_on_the_database() {
    let place = Place::new();
    Program::start(&mut serve(&place, &place.file())).stop();
    let path = place.0.join("qualm.db");
    let path = path.to_str().unwrap();
    let database = turso::Builder::new_local(path).build().await.unwrap();
    let items = "INSERT INTO items
        SELECT 'atlas', value, 1, value, 0, NULL, NULL, '[]', 'Order ' || value || ' has left', ''
        FROM generate_series(1, 1100)";
    let connection = database.connect().unwrap();
    connection.execute(items, ()).await.unwrap();
    drop((connection, database));

    let program = Program::start(&mut serve(&place, &place.file()));
    let mut heron = Peer::join(program.address, "heron", 1).await;
    let found = heron.search(Source::Swarm, Some("late"), None).await;
    assert_eq!((found.rows, found.next), (Vec::new(), None));
    // The log has a lock too. The other name has a log of its own, so only the database's counts.
    let other = place.0.join("other.db");
    std::fs::hard_link(path, &other).unwrap();
    let opened = turso::Builder::new_local(other.to_str().unwrap()).build();
    let error = opened.await.expect_err("nothing locks the database");
    assert!(
        error.to_string().contains("locked by another process"),
        "{error}"
    );
    program.stop();
}

#[tokio::test]
async fn it_hands_out_the_page_and_nothing_else() {
    let place = Place::new();
    let web = place.0.join("web");
    std::fs::create_dir_all(web.join("assets")).unwrap();
    std::fs::write(web.join("assets/page.js"), "start()").unwrap();
    let without_page = serve(&place, &place.file())
        .arg("--web")
        .arg(&web)
        .output()
        .unwrap();
    assert!(!without_page.status.success());
    let error = String::from_utf8(without_page.stderr).unwrap();
    assert!(error.contains(web.to_str().unwrap()), "{error}");

    std::fs::write(web.join("index.html"), "<title>Qualm</title>").unwrap();
    std::fs::write(web.join("icon.svg"), "<svg/>").unwrap();
    let program = Program::start(serve(&place, &place.file()).arg("--web").arg(&web));
    let browser = Browser::new(program.address);
    let (html, script) = ("text/html; charset=utf-8", "text/javascript; charset=utf-8");
    let (index, asks_again) = ("<title>Qualm</title>", Some("no-cache"));
    let for_good = Some("public, max-age=31536000, immutable");
    for (path, status, content_type, kept, body) in [
        ("/", 200, html, asks_again, index),
        ("/s/atlas/post/5", 200, html, asks_again, index),
        ("/assets/gone", 200, html, asks_again, index),
        ("/icon.svg", 200, "image/svg+xml", asks_again, "<svg/>"),
        ("/assets/page.js", 200, script, for_good, "start()"),
        // As HTML it would arrive as a broken script.
        ("/assets/gone.js", 404, "", None, ""),
        ("/../qualm.toml", 404, "", None, ""),
        ("/s/atlas/join", 405, "", Some("no-store"), ""),
    ] {
        let (head, got) = browser.request("GET", path, "").await;
        assert!(
            head.starts_with(&format!("HTTP/1.1 {status} ")),
            "{path}: {head}"
        );
        assert!(head.contains(content_type), "{path}: {head}");
        let mut lines = head.lines();
        let found = lines.find_map(|line| line.strip_prefix("cache-control: "));
        assert_eq!(found, kept, "{path}");
        assert!(
            head.contains("content-security-policy: default-src 'self'; "),
            "{head}"
        );
        assert!(head.contains("referrer-policy: same-origin"), "{head}");
        assert_eq!(got, body, "{path}");
    }
    let joining = serde_json::to_string(&join(key(1), "heron", credential(1))).unwrap();
    let (head, _) = browser.request("POST", "/join", &joining).await;
    for line in ["set-cookie: qualm=", "cache-control: no-store"] {
        assert!(head.contains(line), "{head}");
    }
    program.stop();
}

#[tokio::test]
async fn the_page_beside_the_program_needs_no_option() {
    let place = Place::new();
    let web = place.0.join("share/qualm/web");
    std::fs::create_dir_all(&web).unwrap();
    std::fs::write(web.join("index.html"), "<title>Qualm</title>").unwrap();
    std::fs::write(place.path(), place.file()).unwrap();
    // Beside any other directory, `share` can be somebody else's.
    for (directory, expected) in [("bin", "<title>Qualm</title>"), ("alone", "")] {
        let directory = place.0.join(directory);
        std::fs::create_dir(&directory).unwrap();
        // Not by this process: a program that is started elsewhere meanwhile would hold the copy
        // open for writing, and it could not run.
        let mut copy = Command::new("cp");
        assert!(copy.arg(SERVER).arg(&directory).status().unwrap().success());
        // As somebody has it on the PATH who unpacked the archive elsewhere.
        let link = directory.join("link");
        symlink(directory.join("qualm-server"), &link).unwrap();
        let program = Program::start(Command::new(link).arg("serve").arg(place.path()));
        let (_, page) = Browser::new(program.address).request("GET", "/", "").await;
        assert_eq!(page, expected);
        program.stop();
    }
}

/// Turso would put a temporary file there. With that disk full, a stored post looks refused.
#[tokio::test]
async fn a_post_needs_no_temporary_files() {
    let place = Place::new();
    let program = Program::start(serve(&place, &place.file()).env("TMPDIR", "/nowhere"));
    let mut heron = Peer::join(program.address, "heron", 1).await;
    let posted = heron.post("Lift 3 is out of order", "", &["repairs"]).await;
    assert!(posted.new);
    program.stop();
}

/// The WebSocket library writes whole messages at its lowest level.
#[tokio::test]
async fn no_log_level_shows_a_secret() {
    let place = Place::new();
    let mut command = serve(&place, &place.file());
    let log = place.0.join("log");
    command.env("RUST_LOG", "trace").env_remove("NO_COLOR");
    command.stderr(File::create(&log).unwrap());
    let program = Program::start(&mut command);
    let mut heron = Peer::join(program.address, "heron", 1).await;
    heron
        .post("Salaries for May", "Not for the log", &["payroll"])
        .await;
    let hello = ClientMessage::Hello {
        version: VERSION,
        sign_in: join(key(1), "heron", credential(1)),
    };
    let hello = serde_json::to_string(&hello).unwrap();
    let mut peer = Peer::connect(program.address).await;
    for (peer, text) in [
        (&mut peer, hello.replace("hello", "hullo")),
        (&mut heron, hello),
    ] {
        peer.send_text(text).await;
        assert!(peer.receive().await.is_some());
    }
    // The second one stands behind a proxy that replaces `Host`.
    let own = Browser::new(program.address);
    let proxied = Browser {
        origin: Some("https://board.example".into()),
        ..own.clone()
    };
    let joining = join(key(1), "heron", credential(1));
    assert!(own.post("/join", &joining).await.cookie.is_some());
    assert!(own.post("/sign-in", &joining).await.said.is_some());
    assert_eq!(proxied.post("/join", &joining).await.status, 403);
    program.stop();
    let said = std::fs::read_to_string(log).unwrap();
    assert!(said.contains("could not be read"), "{said}");
    assert!(said.contains("proxy"), "{said}");
    assert!(said.contains("a new, empty board"), "{said}");
    for secret in ["qualm_key_", "qualm_agent_", "Salaries", "Not for"] {
        assert!(!said.contains(secret), "{said}");
    }
    assert!(!said.contains('\x1b'), "colours in a file: {said:?}");
}

#[tokio::test]
async fn it_goes_on_when_nobody_takes_its_log() {
    let place = Place::new();
    let mut program = Program::start(serve(&place, &place.file()).stderr(Stdio::piped()));
    drop(program.child.stderr.take());
    let mut heron = Peer::join(program.address, "heron", 1).await;
    // What cannot be read writes a line, once its sender has joined.
    let mut moth = Peer::join(program.address, "moth", 2).await;
    moth.send_text("hello".into()).await;
    while moth.receive().await.is_some() {}
    let posted = heron.post("Lift 3 is out of order", "", &["repairs"]).await;
    assert!(posted.new);
    program.stop();
}

#[tokio::test]
async fn what_was_answered_survives_a_kill() {
    let place = Place::new();
    let mut stored = Vec::new();
    for day in 0..30 {
        let mut program = Program::start(&mut serve(&place, &place.file()));
        let mut heron = Peer::join(program.address, "heron", 1).await;
        let mut asked = Vec::new();
        for order in 0..100 {
            let title = format!("Order {order} of day {day} has left");
            asked.push((heron.ask(post(&title, "", &["orders"])).await, title));
        }
        let moment = Duration::from_millis(u64::from(getrandom::u32().unwrap() % 100));
        let kill = async {
            sleep(moment).await;
            program.child.kill().unwrap();
        };
        let hear = async {
            for (id, title) in asked {
                match heron.answer(id).await {
                    Some(Ok(Answer::Posted(posted))) => stored.push((posted.item, title)),
                    None => return,
                    other => panic!("{other:?}"),
                }
            }
        };
        tokio::join!(kill, hear);
    }

    let program = Program::start(&mut serve(&place, &place.file()));
    let mut heron = Peer::join(program.address, "heron", 1).await;
    for (item, title) in &stored {
        let again = heron.post(title, "", &["orders"]).await;
        assert_eq!((again.item, again.new), (*item, false), "{title}");
    }
    let mut titles = BTreeSet::new();
    let newest = heron.post("The last one", "", &["orders"]).await.item;
    for item in 1..=newest {
        let read = heron.call(Call::Read { item, room: None }).await;
        let Ok(Answer::Read(Discussion {
            item:
                Item {
                    kind: Kind::Post { title },
                    ..
                },
            ..
        })) = read
        else {
            panic!("{item} is missing");
        };
        assert!(titles.insert(title));
    }
    program.stop();
}
