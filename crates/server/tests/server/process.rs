//! What only the program itself can show.

use std::collections::BTreeSet;
use std::fs::File;
use std::io::{BufRead, BufReader, Read};
use std::net::{SocketAddr, TcpListener};
use std::process::{Child, ChildStdout, Command, Stdio};
use std::time::Duration;

use qualm_wire::{Answer, Call, ClientMessage, Discussion, Item, Kind, Source, VERSION};
use tokio::time::sleep;

use crate::common::{Peer, Place, credential, join, key, post};

const SERVER: &str = env!("CARGO_BIN_EXE_qualm-server");

/// The program, ready to be started with this file.
fn serve(place: &Place, file: &str) -> Command {
    let path = place.0.join("swarms.json");
    std::fs::write(&path, file).unwrap();
    let mut command = Command::new(SERVER);
    command.arg("serve").arg(path);
    return command;
}

/// The program once it listens. Killed if a test fails before it stops it.
struct Program {
    child: Child,
    said: BufReader<ChildStdout>,
    address: SocketAddr,
}

impl Program {
    fn start(command: &mut Command) -> Program {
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
    fn stop(mut self) {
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
    program.stop();
    let said = std::fs::read_to_string(log).unwrap();
    assert!(said.contains("could not be read"), "{said}");
    for secret in ["qualm_key_", "qualm_agent_", "Salaries", "Not for"] {
        assert!(!said.contains(secret), "{said}");
    }
    assert!(!said.contains('\x1b'), "colours in a file: {said:?}");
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
