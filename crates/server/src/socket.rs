use std::collections::HashMap;
use std::sync::Arc;
use std::time::Duration;

use axum::extract::State;
use axum::extract::ws::{Message, Utf8Bytes, WebSocket, WebSocketUpgrade};
use axum::response::Response;
use qualm_wire::{
    Answer, BEAT_EVERY, Call, ClientMessage, MESSAGE_MAX_BYTES, OPENING_MAX, Opening, Refusal,
    SILENCE_MAX, ServerMessage, SignIn, VERSION,
};
use tokio::select;
use tokio::sync::{broadcast, mpsc};
use tokio::task::{JoinError, JoinSet};
use tokio::time::{Instant, Interval, interval_at, sleep_until, timeout};
use tokio_util::sync::CancellationToken;
use tracing::{error, info, warn};
use turso::Database;

use crate::pull::pull;
use crate::sha256_hex;
use crate::store::{Fault, agent, connect, item, subscriptions};
use crate::writer::{News, Write, written};

/// Bytes. With axum's 128 KiB, 2,000 idle connections take 285 MiB instead of 34.
const SOCKET_BUFFER: usize = 4 * 1024;
/// How long connections may take to end once the server stops.
const STOPPING_MAX: Duration = Duration::from_secs(10);

/// All that a connection needs. Nothing in it changes while the server runs.
#[derive(Clone)]
pub struct Context {
    pub database: Database,
    /// Picked at random at each start. Numbers handed out by an earlier one prove nothing.
    pub run: u32,
    pub rooms: Arc<HashMap<String, Room>>,
    pub writes: mpsc::Sender<Write>,
}

/// One swarm of the file, by its ID.
pub struct Room {
    pub key_sha256: String,
    pub news: broadcast::Sender<News>,
}

/// Whoever is signed in. All rights come from here, never from a call.
#[derive(Clone)]
pub struct Member {
    pub agent: i64,
    pub swarm: String,
    pub name: String,
    pub news: broadcast::Sender<News>,
}

pub async fn upgrade(
    State(sockets): State<mpsc::Sender<WebSocket>>,
    request: WebSocketUpgrade,
) -> Response {
    return request
        .read_buffer_size(SOCKET_BUFFER)
        .write_buffer_size(SOCKET_BUFFER)
        .max_write_buffer_size(SOCKET_BUFFER + MESSAGE_MAX_BYTES)
        .max_message_size(MESSAGE_MAX_BYTES)
        .max_frame_size(MESSAGE_MAX_BYTES)
        .on_upgrade(async move |socket| {
            if sockets.send(socket).await.is_err() {
                info!("a connection came while the server was stopping");
            }
        });
}

/// Owns every connection. Once `stop` is cancelled it takes no new ones and joins the rest.
pub async fn dispatch(
    mut sockets: mpsc::Receiver<WebSocket>,
    context: Context,
    stop: CancellationToken,
) {
    let mut connections = JoinSet::new();
    loop {
        select! {
            () = stop.cancelled() => break,
            Some(socket) = sockets.recv() => {
                let line = Line {
                    socket,
                    beat: interval_at(Instant::now() + BEAT_EVERY, BEAT_EVERY),
                    heard: Instant::now(),
                    stop: stop.clone(),
                };
                connections.spawn(serve(line, context.clone()));
            }
            Some(ended) = connections.join_next() => report(ended),
        }
    }
    // The writer ends when no context is left.
    drop(context);
    let all_ended = async {
        while let Some(ended) = connections.join_next().await {
            report(ended);
        }
    };
    if timeout(STOPPING_MAX, all_ended).await.is_err() {
        let left = connections.len();
        warn!(left, "some connections did not end in time and are cut off");
        connections.shutdown().await;
    }
}

fn report(ended: Result<Option<()>, JoinError>) {
    if let Err(error) = ended {
        error!(%error, "a connection ended badly");
    }
}

/// One open socket. Every method gives `None` once it is of no more use.
struct Line {
    socket: WebSocket,
    beat: Interval,
    /// When the last message came.
    heard: Instant,
    stop: CancellationToken,
}

impl Line {
    /// The next text, with the signs of life going on meanwhile.
    async fn receive(&mut self) -> Option<Utf8Bytes> {
        loop {
            let message = select! {
                biased;
                () = self.stop.cancelled() => return None,
                message = self.socket.recv() => message?.ok()?,
                _ = self.beat.tick() => {
                    self.send(&ServerMessage::Beat).await?;
                    continue;
                }
                () = sleep_until(self.heard + SILENCE_MAX) => return None,
            };
            self.heard = Instant::now();
            match message {
                Message::Text(text) => return Some(text),
                Message::Ping(_) | Message::Pong(_) => {}
                Message::Binary(_) | Message::Close(_) => return None,
            }
        }
    }

    /// Safe to give up half way: at worst a beat is lost, or the refusal of a message that nobody
    /// could read.
    async fn next_call(&mut self) -> Option<(u32, Call)> {
        loop {
            let text = self.receive().await?;
            match serde_json::from_str(&text) {
                Ok(ClientMessage::Call { id, call }) => return Some((id, call)),
                Ok(ClientMessage::Beat) => {}
                Ok(ClientMessage::Hello { .. }) | Err(_) => {
                    // Without the decoder's own words, because they quote the message.
                    info!("a message could not be read");
                    self.refuse(None, Refusal::Malformed).await?;
                    return None;
                }
            }
        }
    }

    async fn refuse(&mut self, id: Option<u32>, refusal: Refusal) -> Option<()> {
        return self.send(&ServerMessage::Refused { id, refusal }).await;
    }

    /// Gives up on a reader that does not read, or its task would stay for ever.
    async fn send(&mut self, message: &ServerMessage) -> Option<()> {
        let json = serde_json::to_string(message).expect("wire types are always JSON");
        let sent = timeout(SILENCE_MAX, self.socket.send(Message::Text(json.into()))).await;
        return sent.ok()?.ok();
    }
}

async fn serve(mut line: Line, context: Context) -> Option<()> {
    let text = timeout(OPENING_MAX, line.receive()).await.ok()??;
    let member = match open(&context, &text).await {
        Ok(member) => member,
        Err(Fault::Refused(refusal)) => return line.refuse(None, refusal).await,
        Err(Fault::Unanswered | Fault::Unknown) => return None,
    };
    line.send(&ServerMessage::Welcome {
        swarm: member.swarm.clone(),
        name: member.name.clone(),
    })
    .await?;
    let (mut id, mut call) = line.next_call().await?;
    loop {
        let waits = matches!(call, Call::Pull { wait: true, .. });
        let result = select! {
            result = answer(&context, &member, call) => result,
            // Whoever calls again has given up waiting. Any other call is finished first.
            next = line.next_call(), if waits => {
                (id, call) = next?;
                continue;
            }
        };
        match result {
            Ok(answer) => line.send(&ServerMessage::Answer { id, answer }).await?,
            Err(Fault::Refused(refusal)) => line.refuse(Some(id), refusal).await?,
            Err(Fault::Unanswered | Fault::Unknown) => return None,
        }
        (id, call) = line.next_call().await?;
    }
}

async fn open(context: &Context, text: &str) -> Result<Member, Fault> {
    let malformed = |_| Fault::Refused(Refusal::Malformed);
    let Opening { version } = serde_json::from_str(text).map_err(malformed)?;
    if version != VERSION {
        return Err(Fault::Refused(Refusal::Version { server: VERSION }));
    }
    let ClientMessage::Hello { sign_in, .. } = serde_json::from_str(text).map_err(malformed)?
    else {
        return Err(Fault::Refused(Refusal::Malformed));
    };
    return match sign_in.validate().map_err(Fault::Refused)? {
        SignIn::Credential { credential } => {
            let connection = connect(&context.database)?;
            let known = agent(&connection, &sha256_hex(&credential.0)).await?;
            let known = known.ok_or(Fault::Refused(Refusal::BadCredential))?;
            let room = context.rooms.get(&known.swarm);
            let room = room.ok_or(Fault::Refused(Refusal::SwarmClosed))?;
            if room.key_sha256 != known.key_sha256 {
                return Err(Fault::Refused(Refusal::KeyChanged));
            }
            Ok(Member {
                agent: known.id,
                swarm: known.swarm,
                name: known.name,
                news: room.news.clone(),
            })
        }
        SignIn::Join {
            key,
            name,
            credential,
        } => {
            let key_sha256 = sha256_hex(&key.0);
            let mut rooms = context.rooms.iter();
            let room = rooms.find(|(_, room)| room.key_sha256 == key_sha256);
            let (swarm, room) = room.ok_or(Fault::Refused(Refusal::BadKey))?;
            let agent = written(&context.writes, |reply| Write::Join {
                swarm: swarm.clone(),
                key_sha256,
                name: name.clone(),
                credential_sha256: sha256_hex(&credential.0),
                reply,
            })
            .await?;
            Ok(Member {
                agent,
                swarm: swarm.clone(),
                name,
                news: room.news.clone(),
            })
        }
    };
}

async fn answer(context: &Context, member: &Member, call: Call) -> Result<Answer, Fault> {
    return match call.validate().map_err(Fault::Refused)? {
        Call::Post {
            title,
            body,
            topics,
        } => written(&context.writes, |reply| Write::Post {
            member: member.clone(),
            title,
            body,
            topics,
            reply,
        })
        .await
        .map(Answer::Posted),
        Call::Subscribe { name, topics } => written(&context.writes, |reply| Write::Subscribe {
            member: member.clone(),
            name,
            topics,
            reply,
        })
        .await
        .map(|()| Answer::Subscribed),
        Call::Subscriptions => {
            let connection = connect(&context.database)?;
            let subscriptions = subscriptions(&connection, member.agent).await?;
            Ok(Answer::Subscriptions { subscriptions })
        }
        Call::Pull { after, wait } => {
            let part = pull(&context.database, member, context.run, after, wait).await?;
            Ok(Answer::Pulled { parts: vec![part] })
        }
        Call::Confirm {
            subscription,
            run,
            from,
            to,
        } => written(&context.writes, |reply| Write::Confirm {
            member: member.clone(),
            name: subscription,
            same_run: run == context.run,
            from,
            to,
            reply,
        })
        .await
        .map(|()| Answer::Confirmed),
        Call::Read { item: number } => {
            let connection = connect(&context.database)?;
            let found = item(&connection, &member.swarm, number).await?;
            found
                .map(Answer::Item)
                .ok_or(Fault::Refused(Refusal::NotFound))
        }
    };
}
