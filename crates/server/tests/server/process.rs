//! What only the program itself can show.

use std::collections::BTreeSet;
use std::io::{BufRead, BufReader, Read};
use std::net::{SocketAddr, TcpListener};
use std::process::{Child, ChildStdout, Command, Stdio};
use std::time::Duration;

use qualm_wire::{Answer, Call};
use tokio::join;
use tokio::time::sleep;

use crate::common::{Peer, Place, post};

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
        join!(kill, hear);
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
        let Ok(Answer::Item(item)) = heron.call(Call::Read { item }).await else {
            panic!("{item} is missing");
        };
        assert!(titles.insert(item.title));
    }
    program.stop();
}
