// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

use std::collections::{BTreeMap, HashMap};
use std::fs::File;
use std::pin::pin;
use std::sync::Arc;
use std::time::Duration;

use axum::Extension;
use axum::extract::State;
use axum::extract::ws::{Message, Utf8Bytes, WebSocket, WebSocketUpgrade};
use axum::response::Response;
use qualm_wire::{
    AGENT_MAX_CONNECTIONS, BEAT_EVERY, CLIENT_MESSAGE_MAX_BYTES, Call, ClientMessage, Credential,
    Field, Key, Limit, OPENING_MAX, Opening, Problem, Refusal, SERVER_MESSAGE_MAX_BYTES,
    SILENCE_MAX, SWARM_MAX_CONNECTIONS, ServerMessage, SignIn, VERSION, Wait, Watched,
};
use tokio::select;
use tokio::sync::broadcast::error::RecvError;
use tokio::sync::{mpsc, watch};
use tokio::task::{Id, JoinError, JoinSet};
use tokio::time::{Instant, Interval, interval_at, sleep_until, timeout};
use tokio_util::sync::CancellationToken;
use tracing::{error, info, warn};
use turso::Database;

use crate::accept::Place;
use crate::board::OnPage;
use crate::calls::{answer, row};
use crate::rooms::{Room, Rooms};
use crate::sha256_hex;
use crate::store::{Agent, Fault, agent, connect, one_moment};
use crate::writer::{News, Write, written};

/// Bytes. With axum's 128 KiB, 2,000 idle connections take 285 MiB instead of 34.
const SOCKET_BUFFER: usize = 4 * 1024;
/// How long connections may take to end once the server stops.
const STOPPING_MAX: Duration = Duration::from_secs(10);

/// All that a connection needs.
#[derive(Clone)]
pub struct Context {
    pub database: Database,
    /// The same file, to read it ahead of Turso. Never closed nor cloned, see `run`.
    pub database_file: Arc<File>,
    /// Picked at random at each start. Numbers handed out by an earlier one prove nothing.
    pub run: u32,
    pub rooms: watch::Receiver<Arc<Rooms>>,
    pub writes: mpsc::Sender<Write>,
}

/// Whoever is signed in. All rights come from here, never from a call.
#[derive(Clone)]
pub struct Member {
    pub agent: i64,
    pub swarm: String,
    pub name: String,
    /// Of the credential it signed in with. Once its name has another one, it has no rights left.
    pub credential_sha256: String,
    pub room: Arc<Room>,
}

/// What came with the request to open a socket at a swarm's own address.
pub struct Browser {
    /// The one in the address.
    pub swarm: String,
    pub cookie: Option<Credential>,
}

/// A new socket. Only one at a swarm's own address has a `Browser`.
pub type Opened = (WebSocket, Option<Browser>, Arc<Place>);

pub async fn upgrade(
    State(sockets): State<mpsc::Sender<Opened>>,
    Extension(place): Extension<Arc<Place>>,
    request: WebSocketUpgrade,
) -> Response {
    return hand_over(request, sockets, None, place);
}

/// Opens the socket and gives it to `dispatch`.
pub fn hand_over(
    request: WebSocketUpgrade,
    sockets: mpsc::Sender<Opened>,
    browser: Option<Browser>,
    place: Arc<Place>,
) -> Response {
    return request
        .read_buffer_size(SOCKET_BUFFER)
        .write_buffer_size(SOCKET_BUFFER)
        .max_write_buffer_size(SOCKET_BUFFER + SERVER_MESSAGE_MAX_BYTES)
        .max_message_size(CLIENT_MESSAGE_MAX_BYTES)
        .max_frame_size(CLIENT_MESSAGE_MAX_BYTES)
        .on_upgrade(async move |socket| {
            if sockets.send((socket, browser, place)).await.is_err() {
                info!("a connection came while the server was stopping");
            }
        });
}

/// Owns every connection. Once `stop` is cancelled it takes no new ones and joins the rest.
pub async fn dispatch(
    mut sockets: mpsc::Receiver<Opened>,
    context: Context,
    stop: CancellationToken,
) {
    // Those that say `hello`, and those that hear why they are sent away.
    let mut opening = JoinSet::new();
    let mut connections = JoinSet::new();
    // What each of `connections` signed in with. Not whose it is: those of a credential that was
    // replaced may stay open, and must not keep out whoever has the new one.
    let mut credentials: HashMap<Id, String> = HashMap::new();
    loop {
        select! {
            () = stop.cancelled() => break,
            Some((socket, browser, place)) = sockets.recv() => {
                let line = Line {
                    socket,
                    beat: interval_at(Instant::now() + BEAT_EVERY, BEAT_EVERY),
                    heard: Instant::now(),
                    stop: stop.clone(),
                };
                opening.spawn(let_in(line, browser, place, context.clone()));
            }
            Some(opened) = opening.join_next() => {
                let Some((mut line, member)) = opened.unwrap_or_else(report) else {
                    continue;
                };
                let credential = member.credential_sha256.clone();
                let same = credentials.values().filter(|other| **other == credential);
                if same.count() < AGENT_MAX_CONNECTIONS {
                    let talk = connections.spawn(serve(line, member, context.clone()));
                    credentials.insert(talk.id(), credential);
                } else {
                    opening.spawn(async move {
                        line.refuse(None, too_many(Limit::Connections)).await;
                        return None;
                    });
                }
            }
            Some(ended) = connections.join_next_with_id() => {
                let id = match ended {
                    Ok((id, _)) => id,
                    Err(error) => {
                        let id = error.id();
                        report::<()>(error);
                        id
                    }
                };
                credentials.remove(&id);
            }
        }
    }
    let all_ended = async {
        while let Some(ended) = opening.join_next().await {
            ended.unwrap_or_else(report);
        }
        while let Some(ended) = connections.join_next().await {
            ended.unwrap_or_else(report);
        }
    };
    if timeout(STOPPING_MAX, all_ended).await.is_err() {
        let left = opening.len() + connections.len();
        warn!(left, "some connections did not end in time and are cut off");
        opening.shutdown().await;
        connections.shutdown().await;
    }
}

fn report<T>(error: JoinError) -> Option<T> {
    error!(%error, "a connection ended badly");
    return None;
}

/// Dead ones count until nothing was heard from them for `SILENCE_MAX`.
fn too_many(limit: Limit) -> Refusal {
    let seconds = u32::try_from(SILENCE_MAX.as_secs()).expect("less than a minute");
    return Refusal::OverLimit { limit, seconds };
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
    async fn next_call(&mut self, room: &Room) -> Option<(u32, Call)> {
        loop {
            let text = select! {
                biased;
                () = room.closed.cancelled() => return None,
                text = self.receive() => text?,
            };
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

/// None if it was sent away or left.
async fn let_in(
    mut line: Line,
    browser: Option<Browser>,
    place: Arc<Place>,
    context: Context,
) -> Option<(Line, Member)> {
    let text = select! {
        () = place.lost() => return None,
        text = timeout(OPENING_MAX, line.receive()) => text.ok()??,
    };
    return match open(&context, browser, &text).await {
        Ok(member) => Some((line, member)),
        Err(Fault::Refused(refusal)) => {
            line.refuse(None, refusal).await;
            None
        }
        Err(Fault::Unanswered | Fault::Unknown) => None,
    };
}

async fn serve(mut line: Line, member: Member, context: Context) -> Option<()> {
    let ended = talk(&mut line, &context, &member).await;
    if !member.room.closed.is_cancelled() {
        return ended;
    }
    let refusal = match context.rooms.borrow().contains_key(&member.swarm) {
        true => Refusal::KeyChanged,
        false => Refusal::SwarmClosed,
    };
    // Without an `id`: it is no answer to a call.
    return line.refuse(None, refusal).await;
}

async fn talk(line: &mut Line, context: &Context, member: &Member) -> Option<()> {
    line.send(&ServerMessage::Welcome {
        swarm: member.swarm.clone(),
        name: member.name.clone(),
        takes_files: member.room.takes_files,
    })
    .await?;
    let (mut id, mut call) = line.next_call(&member.room).await?;
    // Read all the time from here on, or the first watch would begin with what others left behind.
    let mut news = member.room.news.subscribe();
    let mut watches = BTreeMap::new();
    'calls: loop {
        let waits = matches!(&call, Call::Pull { wait, .. } if *wait != Wait::No);
        if let Call::Unwatch { watch } = &call {
            watches.remove(watch);
        }
        let begins = match &call {
            Call::Watch { source } => Some((id, source.clone())),
            _ => None,
        };
        // Goes on while news are shown. Made anew, a wait would lose where it began.
        let mut running = pin!(answer(context, member, call));
        let result = loop {
            select! {
                result = &mut running => break result,
                // A write goes on alone. Whether it was stored, the next try finds out.
                () = member.room.closed.cancelled() => return None,
                // Whoever calls again has given up waiting. Any other call is finished first.
                next = line.next_call(&member.room), if waits => {
                    (id, call) = next?;
                    continue 'calls;
                }
                heard = news.recv(), if waits => {
                    if let Err(fault) = show(line, context, member, &watches, heard).await {
                        break Err(fault);
                    }
                }
            }
        };
        // Before the answer, because all that is stored after it has to arrive.
        if result.is_ok() {
            watches.extend(begins);
        }
        match result {
            Ok(answer) => line.send(&ServerMessage::Answer { id, answer }).await?,
            // Only a broken program sends the one, and nobody with the other has any rights left.
            Err(Fault::Refused(last @ (Refusal::Malformed | Refusal::BadCredential))) => {
                return line.refuse(Some(id), last).await;
            }
            Err(Fault::Refused(refusal)) => line.refuse(Some(id), refusal).await?,
            Err(Fault::Unanswered | Fault::Unknown) => return None,
        }
        (id, call) = loop {
            select! {
                next = line.next_call(&member.room) => break next?,
                heard = news.recv() => {
                    match show(line, context, member, &watches, heard).await {
                        Ok(()) => {}
                        Err(Fault::Refused(refusal)) => {
                            return line.refuse(watches.keys().next().copied(), refusal).await;
                        }
                        Err(Fault::Unanswered | Fault::Unknown) => return None,
                    }
                }
            }
        };
    }
}

/// Sends one piece of news to the watches that it concerns, by the `id` of their calls.
async fn show(
    line: &mut Line,
    context: &Context,
    member: &Member,
    watches: &BTreeMap<u32, Watched>,
    heard: Result<News, RecvError>,
) -> Result<(), Fault> {
    if matches!(heard, Err(RecvError::Closed)) {
        return Err(Fault::Unanswered);
    }
    let brings = |source: &Watched| match &heard {
        Ok(News::Stored(stored)) => match source {
            Watched::Swarm => true,
            Watched::Inbox => stored.addressed.contains_key(&member.agent),
            Watched::Post { item } => stored.post == Some(*item),
        },
        // Its credential may have ended.
        Ok(News::Followed { agent }) => *agent == member.agent,
        Err(_) => true,
    };
    let concerned = watches.iter().filter(|(_, source)| brings(source));
    let concerned: Vec<u32> = concerned.map(|(id, _)| *id).collect();
    if concerned.is_empty() {
        return Ok(());
    }
    let moment = one_moment(&context.database, member).await?;
    let row = match heard {
        Ok(News::Stored(stored)) => {
            let just_stored = OnPage {
                item: stored.number,
                comments: 0,
                last_item: 0,
                last: 0,
            };
            let standing = member.room.standing.borrow().clone();
            Some(row(&moment, member, &standing, just_stored).await?)
        }
        Ok(News::Followed { .. }) => return Ok(()),
        Err(_) => None,
    };
    // As long as somebody reads, the log of the database only grows, and this reader may be slow.
    drop(moment);
    for id in concerned {
        let message = match row.clone() {
            Some(row) => ServerMessage::New { id, row },
            None => ServerMessage::Missed { id },
        };
        line.send(&message).await.ok_or(Fault::Unanswered)?;
    }
    return Ok(());
}

async fn open(context: &Context, browser: Option<Browser>, text: &str) -> Result<Member, Fault> {
    let malformed = |_| Fault::Refused(Refusal::Malformed);
    let Opening { version } = serde_json::from_str(text).map_err(malformed)?;
    if version != VERSION {
        return Err(Fault::Refused(Refusal::Version { server: VERSION }));
    }
    let ClientMessage::Hello { sign_in: how, .. } =
        serde_json::from_str(text).map_err(malformed)?
    else {
        return Err(Fault::Refused(Refusal::Malformed));
    };
    let (at, cookie) = browser.map_or((None, None), |browser| {
        return (Some(browser.swarm), browser.cookie);
    });
    let at = at.as_deref();
    let credential = match how.validate().map_err(Fault::Refused)? {
        SignIn::Join {
            key,
            name,
            credential,
        } => {
            // Before the name is stored, because a refusal says that nothing was. The place is
            // held until the member has it.
            let (_, room) = opens(context, &key, at)?;
            has_place(&room)?;
            return join(context, &key, name, &credential, at).await;
        }
        SignIn::Credential { credential } => credential,
        SignIn::Cookie => cookie.ok_or(Fault::Refused(Refusal::BadCredential))?,
    };
    let member = sign_in(context, &credential, at, None).await?;
    has_place(&member.room)?;
    return Ok(member);
}

/// Whether the one who asks fits in. It holds the room already, so two that ask at the same moment
/// cannot both take the last place. The list of all rooms holds it too.
fn has_place(room: &Arc<Room>) -> Result<(), Fault> {
    if Arc::strong_count(room) - 1 > SWARM_MAX_CONNECTIONS {
        return Err(Fault::Refused(too_many(Limit::SwarmConnections)));
    }
    return Ok(());
}

/// Whose credential this is. `at` is the swarm in the address, and one of another swarm counts as
/// unknown there.
pub async fn known(
    context: &Context,
    credential: &Credential,
    at: Option<&str>,
) -> Result<Agent, Fault> {
    let connection = connect(&context.database)?;
    let known = agent(&connection, &sha256_hex(&credential.0)).await?;
    return known
        .filter(|known| at.is_none_or(|at| at == known.swarm))
        .ok_or(Fault::Refused(Refusal::BadCredential));
}

/// The swarm that a key opens. With `at` it has to be that one.
fn opens(context: &Context, key: &Key, at: Option<&str>) -> Result<(String, Arc<Room>), Fault> {
    let key_sha256 = sha256_hex(&key.0);
    let rooms = context.rooms.borrow();
    return rooms
        .iter()
        .find(|(id, room)| room.key_sha256 == key_sha256 && at.is_none_or(|at| at == *id))
        .map(|(id, room)| (id.clone(), room.clone()))
        .ok_or(Fault::Refused(Refusal::BadKey));
}

/// `name` is whom the person says they are. It is checked before the key, because whoever has to
/// join again with a new key does it under exactly this name.
pub async fn sign_in(
    context: &Context,
    credential: &Credential,
    at: Option<&str>,
    name: Option<&str>,
) -> Result<Member, Fault> {
    let known = known(context, credential, at).await?;
    if name.is_some_and(|name| name != known.name) {
        return Err(Fault::Refused(Refusal::Invalid {
            field: Field::Credential,
            problem: Problem::InUse,
        }));
    }
    let room = context.rooms.borrow().get(&known.swarm).cloned();
    let room = room.ok_or(Fault::Refused(Refusal::SwarmClosed))?;
    if room.key_sha256 != known.key_sha256 {
        return Err(Fault::Refused(Refusal::KeyChanged));
    }
    let credential_sha256 = sha256_hex(&credential.0);
    if known.is_next {
        let entered = enter(context, known.swarm, room, known.name, credential_sha256).await;
        return match entered {
            // It has been replaced since it was looked up.
            Err(Fault::Refused(Refusal::NameTaken)) => Err(Fault::Refused(Refusal::BadCredential)),
            entered => entered,
        };
    }
    return Ok(Member {
        agent: known.id,
        swarm: known.swarm,
        name: known.name,
        credential_sha256,
        room,
    });
}

/// With `at`, the swarm in the address, no other swarm's key will do: a name is for good, so nobody
/// may get one in a swarm that the page did not name.
pub async fn join(
    context: &Context,
    key: &Key,
    name: String,
    credential: &Credential,
    at: Option<&str>,
) -> Result<Member, Fault> {
    let (swarm, room) = opens(context, key, at)?;
    return enter(context, swarm, room, name, sha256_hex(&credential.0)).await;
}

/// Makes the name, or takes the credential for the one in use from here on.
async fn enter(
    context: &Context,
    swarm: String,
    room: Arc<Room>,
    name: String,
    credential_sha256: String,
) -> Result<Member, Fault> {
    let agent = written(&context.writes, |reply| Write::Join {
        swarm: swarm.clone(),
        room: room.clone(),
        name: name.clone(),
        credential_sha256: credential_sha256.clone(),
        reply,
    })
    .await?;
    return Ok(Member {
        agent,
        swarm,
        name,
        credential_sha256,
        room,
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::rooms::tests::room;

    #[test]
    fn a_swarm_has_a_last_place() {
        // The list's own, and one for each connection.
        let room = Arc::new(room("key"));
        let mut open = vec![room.clone(); SWARM_MAX_CONNECTIONS];
        assert!(has_place(&room).is_ok());
        open.push(room.clone());
        assert!(has_place(&room).is_err());
    }
}
