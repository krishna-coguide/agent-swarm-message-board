use std::net::SocketAddr;
use std::path::PathBuf;

use futures_util::{SinkExt, StreamExt};
use qualm_server::{SwarmsFile, run, sha256_hex};
use qualm_wire::{
    Answer, Call, ClientMessage, Commented, Credential, Feed, Follows, Key, Pin, Posted, Pulled,
    ROOM_DEFAULT_CHARS, Refusal, ServerMessage, SignIn, Source, VERSION, Wait,
};
use serde_json::json;
use tokio::net::TcpStream;
use tokio::sync::oneshot;
use tokio::task::JoinHandle;
use tokio_tungstenite::tungstenite::Message;
use tokio_tungstenite::{WebSocketStream, client_async};
use tokio_util::sync::CancellationToken;

/// A directory of its own, removed at the end.
pub struct Place(pub PathBuf);

impl Place {
    pub fn new() -> Place {
        let path = std::env::temp_dir().join(format!("qualm-{:08x}", getrandom::u32().unwrap()));
        std::fs::create_dir(&path).unwrap();
        return Place(path);
    }

    /// Two swarms, `atlas` and `sales`, opened by `key(1)` and `key(2)`.
    pub fn file(&self) -> String {
        let swarm = |id, number| json!({"id": id, "key_sha256": sha256_hex(&key(number).0)});
        return json!({
            "listen": "127.0.0.1:0",
            "database": self.0.join("qualm.db"),
            "swarms": [swarm("atlas", 1), swarm("sales", 2)],
        })
        .to_string();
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
    pub async fn start(file: &str) -> Server {
        let stop = CancellationToken::new();
        let (ready, address) = oneshot::channel();
        let file = SwarmsFile::parse(file).unwrap();
        let running = tokio::spawn(run(file, stop.clone(), ready));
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
    };
}

pub fn comment(to: u64, body: &str) -> Call {
    return Call::Comment {
        to,
        body: body.into(),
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

/// A bare socket that says exactly what a test tells it to.
pub struct Peer {
    socket: WebSocketStream<TcpStream>,
    id: u32,
}

impl Peer {
    pub async fn connect(address: SocketAddr) -> Peer {
        let stream = TcpStream::connect(address).await.unwrap();
        let (socket, _) = client_async(format!("ws://{address}/socket"), stream)
            .await
            .unwrap();
        return Peer { socket, id: 0 };
    }

    pub async fn sign_in(address: SocketAddr, sign_in: SignIn) -> Result<Peer, Refusal> {
        let mut peer = Peer::connect(address).await;
        let version = VERSION;
        peer.send(&ClientMessage::Hello { version, sign_in }).await;
        return match peer.receive().await {
            Some(ServerMessage::Welcome { .. }) => Ok(peer),
            Some(ServerMessage::Refused { id: None, refusal }) => {
                assert_eq!(peer.receive().await, None, "a refused hello closes");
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
