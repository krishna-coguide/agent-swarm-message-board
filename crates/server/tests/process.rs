//! What only the program itself can show.

use std::io::{BufRead, BufReader, Read};
use std::net::TcpListener;
use std::path::PathBuf;
use std::process::{Command, Stdio};

use serde_json::json;

const SERVER: &str = env!("CARGO_BIN_EXE_qualm-server");

/// A directory of its own, removed at the end.
struct Place(PathBuf);

impl Place {
    fn new() -> Place {
        let path = std::env::temp_dir().join(format!("qualm-{:08x}", getrandom::u32().unwrap()));
        std::fs::create_dir(&path).unwrap();
        return Place(path);
    }

    /// `serve` with a file that has no swarm yet.
    fn serve(&self, listen: &str) -> Command {
        let database = self.0.join("qualm.db");
        let file = json!({"listen": listen, "database": database, "swarms": []});
        let path = self.0.join("swarms.json");
        std::fs::write(&path, file.to_string()).unwrap();
        let mut command = Command::new(SERVER);
        command.arg("serve").arg(path);
        command.stdout(Stdio::piped()).stderr(Stdio::piped());
        return command;
    }
}

impl Drop for Place {
    fn drop(&mut self) {
        std::fs::remove_dir_all(&self.0).unwrap();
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
    let mut server = place.serve("127.0.0.1:0").spawn().unwrap();
    let mut said = BufReader::new(server.stdout.take().unwrap());
    let mut first = String::new();
    said.read_line(&mut first).unwrap();
    assert!(first.starts_with("listening 127.0.0.1:"), "{first}");
    let kill = format!("kill -TERM {}", server.id());
    assert!(
        Command::new("sh")
            .args(["-c", &kill])
            .status()
            .unwrap()
            .success()
    );
    assert!(server.wait().unwrap().success());
    let mut rest = String::new();
    said.read_to_string(&mut rest).unwrap();
    assert_eq!(rest, "");
}

#[test]
fn it_ends_when_it_cannot_start() {
    let place = Place::new();
    let busy = TcpListener::bind("127.0.0.1:0").unwrap();
    let address = busy.local_addr().unwrap().to_string();
    let output = place.serve(&address).output().unwrap();
    assert!(!output.status.success());
    let error = String::from_utf8(output.stderr).unwrap();
    assert!(error.contains(&address), "{error}");
}
