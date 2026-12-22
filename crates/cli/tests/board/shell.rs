// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

//! A real server in this process, and the built `qualm` in directories of its own.

use std::fs;
use std::io::Write;
use std::net::SocketAddr;
use std::path::PathBuf;
use std::process::{Command, Output, Stdio};
use std::thread::panicking;

use qualm_client::{Address, Client};
use qualm_server::{replace_credential, run, sha256_hex};
use qualm_wire::{Credential, Key};
use serde_json::Value;
use tokio::runtime::Runtime;
use tokio::sync::oneshot;
use tokio::task::JoinHandle;
use tokio_util::sync::CancellationToken;

/// Opens `atlas` on every board, until a test gives it another one.
pub fn key() -> String {
    return Key::from_random([1; 32]).0;
}

/// Opens `sales`, another swarm on every board.
pub fn sales_key() -> String {
    return Key::from_random([3; 32]).0;
}

pub struct Board {
    pub address: SocketAddr,
    dir: PathBuf,
    files_gib: Option<u32>,
    runtime: Runtime,
    running: Option<(CancellationToken, JoinHandle<Result<(), String>>)>,
}

impl Board {
    pub fn new(test: &str) -> Board {
        return Board::with_room(test, None);
    }

    /// One that also takes files.
    pub fn with_files(test: &str) -> Board {
        return Board::with_room(test, Some(1));
    }

    fn with_room(test: &str, files_gib: Option<u32>) -> Board {
        let dir = std::env::temp_dir().join(format!("qualm-{test}-{}", std::process::id()));
        fs::create_dir(&dir).unwrap();
        let mut board = Board {
            address: SocketAddr::from(([127, 0, 0, 1], 0)),
            dir,
            files_gib,
            runtime: Runtime::new().unwrap(),
            running: None,
        };
        board.start(&key());
        return board;
    }

    /// Also after `stop`, and then at the same address.
    pub fn start(&mut self, key: &str) {
        let mut file = String::new();
        if let Some(room) = self.files_gib {
            file += &format!("files_gib = {room}\n");
        }
        file += &format!("listen = \"{}\"\ndatabase = \"board.db\"\n", self.address);
        for (id, key) in [("atlas", key), ("sales", &sales_key())] {
            let hash = sha256_hex(key);
            file += &format!("[swarms.{id}]\nkey_sha256 = \"{hash}\"\n");
        }
        let path = self.dir.join("qualm.toml");
        fs::write(&path, file).unwrap();
        let stop = CancellationToken::new();
        let (ready, address) = oneshot::channel();
        let running = self.runtime.spawn(run(path, None, stop.clone(), ready));
        self.address = self.runtime.block_on(address).unwrap();
        self.running = Some((stop, running));
    }

    pub fn stop(&mut self) {
        if let Some((stop, running)) = self.running.take() {
            stop.cancel();
            self.runtime.block_on(running).unwrap().unwrap();
        }
    }

    /// Gives a name a new credential, as whoever runs the server does.
    pub fn replace_credential(&self, name: &str, number: u8) -> String {
        let credential = Credential::from_random([number; 32]).0;
        let file = self.dir.join("qualm.toml");
        replace_credential(&file, "atlas", name, sha256_hex(&credential)).unwrap();
        return credential;
    }

    /// Asks for a new credential as `qualm` does, and with `is_used` also signs in with it.
    pub fn swap(&self, old: &str, new: &str, is_used: bool) {
        let server = Address::parse(&self.url()).unwrap();
        let mut client = Client::new(server.clone(), Credential(old.into()));
        let new = Credential(new.into());
        self.runtime.block_on(async {
            client.swap(&new).await.unwrap();
            if is_used {
                Client::who(&server, new).await.unwrap();
            }
        });
    }

    pub fn url(&self) -> String {
        return format!("http://{}", self.address);
    }

    /// The project directory `name`, made at its first use.
    pub fn shell(&self, name: &str) -> Shell {
        let dir = self.dir.join(name);
        fs::create_dir_all(&dir).unwrap();
        return Shell { dir };
    }

    /// A project in which `name` has joined.
    pub fn joined(&self, name: &str) -> Shell {
        let shell = self.shell(name);
        shell.succeed(&["join", name, "--server", &self.url()]);
        return shell;
    }
}

impl Drop for Board {
    fn drop(&mut self) {
        self.stop();
        let removed = fs::remove_dir_all(&self.dir);
        // A test that failed can have left a directory that nothing may be removed from. A second
        // panic would end all other tests as well.
        assert!(removed.is_ok() || panicking(), "{removed:?}");
    }
}

pub struct Shell {
    pub dir: PathBuf,
}

pub struct Said {
    pub code: Option<i32>,
    pub out: String,
    pub err: String,
}

impl Shell {
    /// `program` with an environment in which only what a test says is set.
    pub fn command(&self, program: &str) -> Command {
        let mut command = Command::new(program);
        for proxy in ["https_proxy", "HTTPS_PROXY", "no_proxy", "NO_PROXY"] {
            command.env_remove(proxy);
        }
        command
            .current_dir(&self.dir)
            .env_remove("QUALM_AS")
            .env_remove("QUALM_DIR")
            .env("QUALM_KEY", key())
            .env("RUST_LOG", "trace")
            .stdin(Stdio::null());
        return command;
    }

    pub fn qualm(&self, args: &[&str]) -> Command {
        let mut command = self.command(env!("CARGO_BIN_EXE_qualm"));
        command.args(args);
        return command;
    }

    pub fn run(&self, args: &[&str]) -> Said {
        return Said::new(self.qualm(args).output().unwrap());
    }

    pub fn with_key(&self, key: &str, args: &[&str]) -> Said {
        let mut command = self.qualm(args);
        return Said::new(command.env("QUALM_KEY", key).output().unwrap());
    }

    pub fn run_with_stdin(&self, args: &[&str], text: &str) -> Said {
        let mut command = self.qualm(args);
        command
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        let mut child = command.spawn().unwrap();
        // A command that refuses may be gone before it is given anything.
        child.stdin.take().unwrap().write_all(text.as_bytes()).ok();
        return Said::new(child.wait_with_output().unwrap());
    }

    /// What a command that must succeed prints. It has nothing to say on stderr, at any log level.
    pub fn succeed(&self, args: &[&str]) -> String {
        let said = self.run(args);
        let said_well = (said.code, said.err.as_str()) == (Some(0), "");
        assert!(said_well, "{args:?}: {}{}", said.out, said.err);
        return said.out;
    }

    pub fn run_json(&self, args: &[&str]) -> Said {
        return self.run(&[args, &["--json"]].concat());
    }

    pub fn succeed_json(&self, args: &[&str]) -> Value {
        return one_line(&self.succeed(&[args, &["--json"]].concat()));
    }

    pub fn write(&self, file: &str, text: &str) {
        fs::write(self.dir.join(file), text).unwrap();
    }
}

impl Said {
    /// No output of any test may hold a secret, although every command runs at the highest log
    /// level.
    pub fn new(output: Output) -> Said {
        let out = String::from_utf8(output.stdout).unwrap();
        let err = String::from_utf8(output.stderr).unwrap();
        for prefix in ["qualm_key_", "qualm_agent_"] {
            // The words may say how a secret begins.
            let is_secret = |rest: &str| rest.starts_with(|c: char| c.is_ascii_hexdigit());
            let mut shown = [&out, &err].into_iter();
            let has_secret = shown.any(|text| text.split(prefix).skip(1).any(is_secret));
            assert!(!has_secret, "{out}{err}");
        }
        assert!(!err.contains("panicked"), "{err}");
        return Said {
            code: output.status.code(),
            out,
            err,
        };
    }
}

pub fn one_line(text: &str) -> Value {
    assert!(text.ends_with('\n') && text.lines().count() == 1, "{text}");
    return serde_json::from_str(text).unwrap();
}
