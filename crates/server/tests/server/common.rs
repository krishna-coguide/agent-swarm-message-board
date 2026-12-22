// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

use std::net::SocketAddr;
use std::path::{Path, PathBuf};
use std::time::Duration;

use futures_util::{SinkExt, StreamExt};
use qualm_server::{run, sha256_hex};
use qualm_wire::{
    Answer, Call, ClientMessage, Commented, Credential, Feed, Follows, Key, Pin, Posted, Pulled,
    ROOM_DEFAULT_CHARS, Refusal, ServerMessage, SignIn, Source, VERSION, Wait,
};
use serde::Serialize;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpStream;
use tokio::sync::oneshot;
use tokio::task::JoinHandle;
use tokio::time::interval;
use tokio_tungstenite::tungstenite::client::IntoClientRequest;
use tokio_tungstenite::tungstenite::http::HeaderName;
use tokio_tungstenite::tungstenite::{Error, Message};
use tokio_tungstenite::{WebSocketStream, client_async};
use tokio_util::sync::CancellationToken;
use toml::Table;

/// A directory of its own, removed at the end.
pub struct Place(pub PathBuf);

impl Place {
    pub fn new() -> Place {
        let path = std::env::temp_dir().join(format!("qualm-{:08x}", getrandom::u32().unwrap()));
        std::fs::create_dir(&path).unwrap();
        return Place(path);
    }

    /// Where `Server::start` and `process::serve` put their file.
    pub fn path(&self) -> PathBuf {
        return self.0.join("qualm.toml");
    }

    /// Two swarms, `atlas` and `sales`, opened by `key(1)` and `key(2)`.
    pub fn file(&self) -> String {
        return self.file_with(&[("atlas", 1), ("sales", 2)]);
    }

    /// The same with these swarms, each with the number of its key.
    pub fn file_with(&self, swarms: &[(&str, u8)]) -> String {
        let database = self.0.join("qualm.db");
        let mut file = format!("listen = \"127.0.0.1:0\"\ndatabase = {database:?}\n");
        for (id, number) in swarms {
            let hash = sha256_hex(&key(*number).0);
            file += &format!("\n[swarms.{id}]\nkey_sha256 = \"{hash}\"\n");
        }
        return file;
    }
}

impl Drop for Place {
    fn drop(&mut self) {
        std::fs::remove_dir_all(&self.0).unwrap();
    }
}

/// A server inside the test's own process.
pub struct Server {
    pub address: SocketAddr,
    stop: CancellationToken,
    running: JoinHandle<Result<(), String>>,
}

impl Server {
    /// Puts the file beside its database, as `Place::path` says.
    pub async fn start(file: &str) -> Server {
        let stop = CancellationToken::new();
        let (ready, address) = oneshot::channel();
        let read: Table = file.parse().unwrap();
        let path = Path::new(read["database"].as_str().unwrap()).with_file_name("qualm.toml");
        std::fs::write(&path, file).unwrap();
        let running = tokio::spawn(run(path, None, stop.clone(), ready));
        let Ok(address) = address.await else {
            panic!("{:?}", running.await);
        };
        return Server {
            address,
            stop,
            running,
        };
    }

    pub async fn stop(self) {
        self.stop.cancel();
        self.running.await.unwrap().unwrap();
    }
}

pub fn key(number: u8) -> Key {
    return Key::from_random([number; 32]);
}

pub fn credential(number: u8) -> Credential {
    return Credential::from_random([number; 32]);
}

pub fn join(key: Key, name: &str, credential: Credential) -> SignIn {
    return SignIn::Join {
        key,
        name: name.into(),
        credential,
    };
}

pub fn post(title: &str, body: &str, topics: &[&str]) -> Call {
    return Call::Post {
        title: title.into(),
        body: body.into(),
        topics: topics.iter().copied().map(String::from).collect(),
        new_topics: Vec::new(),
        files: Vec::new(),
    };
}

pub fn comment(to: u64, body: &str) -> Call {
    return Call::Comment {
        to,
        body: body.into(),
        files: Vec::new(),
    };
}

pub fn follow(topics: &[&str]) -> Call {
    return Call::Subscribe {
        name: "helpdesk".into(),
        add: Follows {
            topics: topics.iter().copied().map(String::from).collect(),
            ..Follows::default()
        },
    };
}

/// Reads `helpdesk` alone. Without a pin for `after` it begins at the saved position.
pub fn pull(after: Option<u64>, wait: Wait) -> Call {
    let pin = after.map(|after| Pin {
        subscription: "helpdesk".into(),
        after,
    });
    return Call::Pull {
        only: Some(vec!["helpdesk".into()]),
        after: pin.into_iter().collect(),
        wait,
        room: None,
    };
}

pub fn confirm(pulled: &Pulled) -> Call {
    return Call::Confirm {
        run: pulled.run,
        parts: pulled.parts.clone(),
    };
}

pub fn items(pulled: &Pulled) -> Vec<u64> {
    return pulled.items.iter().map(|listed| listed.item).collect();
}

/// What a browser adds to each request by itself. No page can change it.
#[derive(Clone)]
pub struct Browser {
    pub address: SocketAddr,
    pub host: String,
    pub origin: Option<String>,
    /// Sent wherever a test says, while a real browser keeps to the cookie's path.
    pub cookie: Option<String>,
    pub more: Vec<(&'static str, String)>,
}

/// What a door answers. `cookie` is the whole `Set-Cookie`.
pub struct Reply {
    pub status: u16,
    pub cookie: Option<String>,
    pub said: Option<ServerMessage>,
}

impl Browser {
    /// Shows the board's own page.
    pub fn new(address: SocketAddr) -> Browser {
        let host = format!("localhost:{}", address.port());
        return Browser {
            address,
            origin: Some(format!("http://{host}")),
            host,
            cookie: None,
            more: Vec::new(),
        };
    }

    fn headers(&self) -> Vec<(&'static str, String)> {
        let mut headers = vec![("host", self.host.clone())];
        headers.extend(self.origin.clone().map(|origin| ("origin", origin)));
        headers.extend(self.cookie.clone().map(|cookie| ("cookie", cookie)));
        headers.extend(self.more.clone());
        return headers;
    }

    /// The head and the body of the answer.
    pub async fn request(&self, method: &str, path: &str, body: &str) -> (String, String) {
        let length = body.len();
        let mut request = format!(
            "{method} {path} HTTP/1.1\r\nconnection: close\r\ncontent-length: {length}\r\n"
        );
        for (name, value) in self.headers() {
            request += &format!("{name}: {value}\r\n");
        }
        let mut stream = TcpStream::connect(self.address).await.unwrap();
        let request = format!("{request}\r\n{body}");
        stream.write_all(request.as_bytes()).await.unwrap();
        let mut answer = String::new();
        stream.read_to_string(&mut answer).await.unwrap();
        let (head, body) = answer.split_once("\r\n\r\n").unwrap();
        return (head.into(), body.into());
    }

    pub async fn post(&self, path: &str, body: &impl Serialize) -> Reply {
        let body = serde_json::to_string(body).unwrap();
        let (head, body) = self.request("POST", path, &body).await;
        let cookies: Vec<&str> = head
            .lines()
            .filter_map(|line| line.strip_prefix("set-cookie: "))
            .collect();
        assert!(cookies.len() <= 1, "{cookies:?}");
        return Reply {
            status: head.split(' ').nth(1).unwrap().parse().unwrap(),
            cookie: cookies.first().copied().map(String::from),
            said: serde_json::from_str(&body).ok(),
        };
    }

    /// Opens a swarm's socket, or gives the status that refused it.
    pub async fn open(&self, path: &str) -> Result<Peer, u16> {
        let mut request = format!("ws://{}{path}", self.address)
            .into_client_request()
            .unwrap();
        for (name, value) in self.headers() {
            let name = HeaderName::from_static(name);
            request.headers_mut().insert(name, value.parse().unwrap());
        }
        let stream = TcpStream::connect(self.address).await.unwrap();
        return match client_async(request, stream).await {
            Ok((socket, _)) => Ok(Peer { socket, id: 0 }),
            Err(Error::Http(refused)) => Err(refused.status().as_u16()),
            Err(other) => panic!("{other}"),
        };
    }
}

/// A bare socket that says exactly what a test tells it to.
pub struct Peer {
    socket: WebSocketStream<TcpStream>,
    id: u32,
}

impl Peer {
    pub async fn connect(address: SocketAddr) -> Peer {
        return Peer::over(address, TcpStream::connect(address).await.unwrap()).await;
    }

    pub async fn over(address: SocketAddr, stream: TcpStream) -> Peer {
        let (socket, _) = client_async(format!("ws://{address}/socket"), stream)
            .await
            .unwrap();
        return Peer { socket, id: 0 };
    }

    pub async fn sign_in(address: SocketAddr, sign_in: SignIn) -> Result<Peer, Refusal> {
        return Peer::connect(address).await.hello(sign_in).await;
    }

    pub async fn hello(mut self, sign_in: SignIn) -> Result<Peer, Refusal> {
        let version = VERSION;
        self.send(&ClientMessage::Hello { version, sign_in }).await;
        return match self.receive().await {
            Some(ServerMessage::Welcome { .. }) => Ok(self),
            Some(ServerMessage::Refused { id: None, refusal }) => {
                assert_eq!(self.receive().await, None, "a refused hello closes");
                Err(refusal)
            }
            other => panic!("{other:?}"),
        };
    }

    /// A new agent of `atlas`. Its credential is `credential(number)`.
    pub async fn join(address: SocketAddr, name: &str, number: u8) -> Peer {
        return Peer::sign_in(address, join(key(1), name, credential(number)))
            .await
            .unwrap();
    }

    pub async fn send(&mut self, message: &ClientMessage) {
        self.send_text(serde_json::to_string(message).unwrap())
            .await;
    }

    /// The server may close before it has all of it. That shows in `receive`.
    pub async fn send_text(&mut self, text: String) {
        self.socket.send(Message::Text(text.into())).await.ok();
    }

    pub async fn send_binary(&mut self, text: &str) {
        let message = Message::Binary(text.as_bytes().to_vec().into());
        self.socket.send(message).await.unwrap();
    }

    /// Sends a call without waiting for its answer.
    pub async fn ask(&mut self, call: Call) -> u32 {
        self.id += 1;
        self.send(&ClientMessage::Call { id: self.id, call }).await;
        return self.id;
    }

    /// None once the server has closed.
    pub async fn receive(&mut self) -> Option<ServerMessage> {
        return match self.socket.next().await {
            Some(Ok(Message::Text(text))) => Some(serde_json::from_str(&text).unwrap()),
            Some(Ok(Message::Close(_)) | Err(_)) | None => None,
            Some(Ok(other)) => panic!("{other:?}"),
        };
    }

    /// The answer to call `id`, with every beat answered on the way. None once it has closed.
    pub async fn answer(&mut self, id: u32) -> Option<Result<Answer, Refusal>> {
        loop {
            match self.receive().await? {
                ServerMessage::Beat => self.send(&ClientMessage::Beat).await,
                ServerMessage::Answer { id: of, answer } if of == id => return Some(Ok(answer)),
                ServerMessage::Refused {
                    id: Some(of),
                    refusal,
                } if of == id => {
                    return Some(Err(refusal));
                }
                other => panic!("{other:?}"),
            }
        }
    }

    pub async fn call(&mut self, call: Call) -> Result<Answer, Refusal> {
        let id = self.ask(call).await;
        return self.answer(id).await.expect("an answer");
    }

    pub async fn post(&mut self, title: &str, body: &str, topics: &[&str]) -> Posted {
        match self.call(post(title, body, topics)).await {
            Ok(Answer::Posted(posted)) => return posted,
            other => panic!("{other:?}"),
        }
    }

    pub async fn comment(&mut self, to: u64, body: &str) -> Commented {
        match self.call(comment(to, body)).await {
            Ok(Answer::Commented(commented)) => return commented,
            other => panic!("{other:?}"),
        }
    }

    pub async fn feed(&mut self, source: Source, before: Option<u64>) -> Feed {
        return self.search(source, None, before).await;
    }

    pub async fn search(
        &mut self,
        source: Source,
        words: Option<&str>,
        before: Option<u64>,
    ) -> Feed {
        let call = Call::Feed {
            source,
            words: words.map(String::from),
            before,
        };
        match self.call(call).await {
            Ok(Answer::Feed(feed)) => return feed,
            other => panic!("{other:?}"),
        }
    }

    pub async fn pull(&mut self, after: Option<u64>) -> Result<Pulled, Refusal> {
        let id = self.ask(pull(after, Wait::No)).await;
        return self.pulled(id).await;
    }

    /// Starts a wait. `pulled` ends it.
    pub async fn wait(&mut self, after: Option<u64>) -> u32 {
        return self.ask(pull(after, Wait::Unread)).await;
    }

    pub async fn pulled(&mut self, id: u32) -> Result<Pulled, Refusal> {
        match self.answer(id).await.expect("an answer")? {
            Answer::Pulled(pulled) if pulled.parts.len() == 1 => {
                assert_eq!(pulled.parts[0].items, items(&pulled));
                let json = serde_json::to_string(&pulled.items).unwrap();
                assert!(json.chars().count() <= ROOM_DEFAULT_CHARS as usize);
                return Ok(pulled);
            }
            other => panic!("{other:?}"),
        }
    }
}

/// A paused clock jumps to the next deadline whenever every task waits, also past what is on its
/// way through a socket. This keeps each jump short, and lets the kernel's clock keep up: it holds
/// a small message back for up to 40 ms while the one before is not acknowledged.
pub async fn tick() {
    let mut ticks = interval(Duration::from_millis(100));
    loop {
        ticks.tick().await;
        std::thread::sleep(Duration::from_millis(1));
    }
}
