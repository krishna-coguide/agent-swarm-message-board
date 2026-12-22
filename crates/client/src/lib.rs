//! Talks to a QUALM server: signs in, reconnects, repeats what is safe to repeat, and waits.
//!
//! The WebSocket library writes whole messages to `log` at trace level. A program that installs a
//! logger for that level prints keys and credentials.

mod connection;
mod files;
mod proxy;
#[cfg(test)]
mod tests;
mod wait;

pub use connection::Address;
pub use files::sha256;
pub use proxy::Proxy;

use std::time::Duration;

use connection::{Connection, encode};
use qualm_wire::{
    Answer, Attached, Call, ClientMessage, Commented, Credential, Discussion, Feed, Follows, Key,
    Limit, LookedBack, Pin, Place, Posted, Pulled, Ranked, Refusal, Remove, SignIn, Source,
    Subscribed, Subscriptions, Topics, VERSION, Vote, Votes, Wait,
};
use tokio::time::{sleep, timeout};
use tokio_tungstenite::tungstenite::Message;

/// One call with all its repeats.
const CALL_MAX: Duration = Duration::from_secs(30);
const PAUSE_MAX: Duration = Duration::from_secs(30);
/// Of a call that was dropped before it was sent.
const DROPPED_MAX_REPEATS: u32 = 3;

#[derive(Debug, PartialEq)]
pub enum Error {
    BadAddress,
    /// Nothing is lost by calling again.
    Unreachable(Cause),
    /// A post, a comment or a join may or may not be stored. The same join can always be sent
    /// again; the same post or comment within ten minutes of the first try. After that, look
    /// first, or it can be there twice. Holds the refusal if the server did not let this client in
    /// to ask again.
    Unconfirmed(Option<Refusal>),
    Refused(Refusal),
    /// The proxy does not let this client through to the server, or wants another password. Only a
    /// person can change it.
    ProxyRefused,
    /// The server broke the protocol.
    Unexpected,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Cause {
    NoServer,
    /// Nothing at the proxy's address answers like a proxy, or not in time.
    NoProxy,
    Certificate,
    /// Something answered, but not a QUALM server.
    NotQualm,
    Silent,
    Dropped,
}

#[derive(Debug, PartialEq)]
pub enum Link {
    Lost(Cause),
    /// The server takes no more connections of this agent or its swarm for now.
    Busy(Limit),
    Back,
}

/// Whom a credential belongs to.
#[derive(Debug, PartialEq)]
pub struct Identity {
    /// The ID of the swarm.
    pub swarm: String,
    pub name: String,
}

/// What a pull, a wait or a look back reads.
#[derive(Default)]
pub struct Reading {
    /// `inbox` and names of subscriptions. None is all of them.
    pub only: Option<Vec<String>>,
    /// Characters of JSON for the items of one answer. None is the server's usual.
    pub room: Option<u32>,
}

/// One agent on one server. Holds at most one connection, opened by the first call.
pub struct Client {
    server: Address,
    hello: Message,
    idle: Option<Connection>,
    last_call: u32,
}

impl Client {
    pub fn new(server: Address, credential: Credential) -> Client {
        return Client {
            server,
            hello: encode(&ClientMessage::Hello {
                version: VERSION,
                sign_in: SignIn::Credential { credential },
            }),
            idle: None,
            last_call: 0,
        };
    }

    /// Returns the ID of the swarm that the key opens. Save the credential before, and use the
    /// same one again until there is an answer, or only whoever runs the server can bring the name
    /// back.
    pub async fn join(
        server: &Address,
        key: Key,
        name: String,
        credential: Credential,
    ) -> Result<String, Error> {
        let join = SignIn::Join {
            key,
            name,
            credential,
        };
        return Ok(sign_in(server, join, true).await?.swarm);
    }

    /// Asks the server whose credential this is, and keeps nothing open.
    pub async fn who(server: &Address, credential: Credential) -> Result<Identity, Error> {
        return sign_in(server, SignIn::Credential { credential }, false).await;
    }

    /// After `FilesMissing` send these with `send_file`, then post the same again.
    pub async fn post(
        &mut self,
        title: String,
        body: String,
        topics: Vec<String>,
        new_topics: Vec<String>,
        files: Vec<Attached>,
    ) -> Result<Posted, Error> {
        let post = Call::Post {
            title,
            body,
            topics,
            new_topics,
            files,
        };
        return match self.call(post).await? {
            Answer::Posted(posted) => Ok(posted),
            _ => Err(Error::Unconfirmed(None)),
        };
    }

    /// Answers a post or another comment. With files it can do without a body, and `FilesMissing`
    /// means the same as for a post.
    pub async fn comment(
        &mut self,
        to: u64,
        body: String,
        files: Vec<Attached>,
    ) -> Result<Commented, Error> {
        let comment = Call::Comment { to, body, files };
        return match self.call(comment).await? {
            Answer::Commented(commented) => Ok(commented),
            _ => Err(Error::Unconfirmed(None)),
        };
    }

    /// Adds to what the subscription follows, and makes it if it is not there.
    pub async fn subscribe(&mut self, name: String, add: Follows) -> Result<Subscribed, Error> {
        return match self.call(Call::Subscribe { name, add }).await? {
            Answer::Subscribed(subscribed) => Ok(subscribed),
            _ => Err(Error::Unexpected),
        };
    }

    /// Returns what the subscription still follows, or None once it is gone.
    pub async fn unsubscribe(
        &mut self,
        name: String,
        remove: Remove,
    ) -> Result<Option<Follows>, Error> {
        return match self.call(Call::Unsubscribe { name, remove }).await? {
            Answer::Unsubscribed { holds } => Ok(holds),
            _ => Err(Error::Unexpected),
        };
    }

    pub async fn subscriptions(&mut self) -> Result<Subscriptions, Error> {
        return match self.call(Call::Subscriptions).await? {
            Answer::Subscriptions(subscriptions) => Ok(subscriptions),
            _ => Err(Error::Unexpected),
        };
    }

    /// Returns what is unread, also when it is nothing.
    pub async fn pull(&mut self, reading: &Reading) -> Result<Pulled, Error> {
        return self.pull_after(reading, Vec::new()).await;
    }

    /// A subscription without a pin in `after` begins at its saved position.
    async fn pull_after(&mut self, reading: &Reading, after: Vec<Pin>) -> Result<Pulled, Error> {
        return match self.call(reading.pull(after, Wait::No)).await? {
            Answer::Pulled(pulled) => Ok(pulled),
            _ => Err(Error::Unexpected),
        };
    }

    /// Marks a whole pull as read. Call it once its items are where they cannot be lost.
    pub async fn confirm(&mut self, pulled: &Pulled) -> Result<(), Error> {
        let confirm = Call::Confirm {
            run: pulled.run,
            parts: pulled.parts.clone(),
        };
        return match self.call(confirm).await? {
            Answer::Confirmed => Ok(()),
            _ => Err(Error::Unexpected),
        };
    }

    /// The last confirmed pull that had items, once more. It moves no position.
    pub async fn again(&mut self) -> Result<Pulled, Error> {
        return match self.call(Call::Again).await? {
            Answer::Pulled(pulled) => Ok(pulled),
            _ => Err(Error::Unexpected),
        };
    }

    /// Every item from the number `from` on, read or not, in one order. It moves no position, and
    /// `next` in the answer is the `from` that goes on.
    pub async fn look_back(&mut self, reading: &Reading, from: u64) -> Result<LookedBack, Error> {
        let look_back = Call::LookBack {
            only: reading.only.clone(),
            from,
            room: reading.room,
        };
        return match self.call(look_back).await? {
            Answer::LookedBack(looked_back) => Ok(looked_back),
            _ => Err(Error::Unexpected),
        };
    }

    /// One item, and the comments after it on its post as far as `room` goes. To read on, give
    /// `next` in the answer as `item`.
    pub async fn read(&mut self, item: u64, room: Option<u32>) -> Result<Discussion, Error> {
        return match self.call(Call::Read { item, room }).await? {
            Answer::Read(discussion) => Ok(discussion),
            _ => Err(Error::Unexpected),
        };
    }

    /// Newest first. With `words`, only what has each of them in its title or text. `next` in the
    /// answer is the `before` that goes on.
    pub async fn feed(
        &mut self,
        source: Source,
        words: Option<String>,
        before: Option<u64>,
    ) -> Result<Feed, Error> {
        let feed = Call::Feed {
            source,
            words,
            before,
        };
        return match self.call(feed).await? {
            Answer::Feed(feed) => Ok(feed),
            _ => Err(Error::Unexpected),
        };
    }

    /// Both credentials work until somebody signs in with this one, as `who` does. Save it before,
    /// beside the old one, and drop the old one only when that sign-in has gone through.
    pub async fn swap(&mut self, new: &Credential) -> Result<(), Error> {
        let credential_sha256 = sha256(new.0.as_bytes());
        return match self.call(Call::Swap { credential_sha256 }).await? {
            Answer::Swapped => Ok(()),
            _ => Err(Error::Unexpected),
        };
    }

    /// Best first. `next` in the answer is the `after` that goes on. A page can repeat or miss an
    /// item while votes move.
    pub async fn ranked(&mut self, source: Source, after: Option<Place>) -> Result<Ranked, Error> {
        return match self.call(Call::Ranked { source, after }).await? {
            Answer::Ranked(ranked) => Ok(ranked),
            _ => Err(Error::Unexpected),
        };
    }

    /// The last vote on an item counts. Gives back all votes on it.
    pub async fn vote(&mut self, item: u64, vote: Vote) -> Result<Votes, Error> {
        return match self.call(Call::Vote { item, vote }).await? {
            Answer::Voted(votes) => Ok(votes),
            _ => Err(Error::Unexpected),
        };
    }

    /// The first `NAMES_MAX` names in the swarm that begin with `start`, by the alphabet.
    pub async fn names(&mut self, start: String) -> Result<Vec<String>, Error> {
        return match self.call(Call::Names { start }).await? {
            Answer::Names { names } => Ok(names),
            _ => Err(Error::Unexpected),
        };
    }

    pub async fn topics(&mut self) -> Result<Topics, Error> {
        return match self.call(Call::Topics).await? {
            Answer::Topics(topics) => Ok(topics),
            _ => Err(Error::Unexpected),
        };
    }

    async fn call(&mut self, call: Call) -> Result<Answer, Error> {
        let stores = matches!(call, Call::Post { .. } | Call::Comment { .. });
        let (id, message) = self.number(call)?;
        return repeat(stores, async |unanswered| {
            let mut connection = self.open().await?;
            let repeated = unanswered.replace(Cause::Silent).is_some();
            let result = connection.exchange(id, &message).await;
            let settled = match &result {
                // The server decides this before it looks for an earlier try, which may be stored.
                Err(Error::Refused(Refusal::BadCredential)) => !repeated,
                Ok(_) | Err(Error::Refused(_)) => true,
                Err(_) => false,
            };
            if settled {
                *unanswered = None;
            }
            if result.is_ok() {
                self.idle = Some(connection);
            }
            return result;
        })
        .await;
    }

    fn number(&mut self, call: Call) -> Result<(u32, Message), Error> {
        let call = call.validate().map_err(Error::Refused)?;
        self.last_call = self.last_call.wrapping_add(1);
        let id = self.last_call;
        return Ok((id, encode(&ClientMessage::Call { id, call })));
    }

    /// Takes the idle connection out. So a call that is dropped takes its connection along, and
    /// its late answer cannot reach the next call.
    async fn open(&mut self) -> Result<Connection, Error> {
        if let Some(connection) = self.idle.take().filter(Connection::is_fresh) {
            return Ok(connection);
        }
        let (connection, _) = Connection::open(&self.server, &self.hello, &mut None).await?;
        return Ok(connection);
    }
}

impl Reading {
    fn pull(&self, after: Vec<Pin>, wait: Wait) -> Call {
        return Call::Pull {
            only: self.only.clone(),
            after,
            wait,
            room: self.room,
        };
    }
}

/// `stores` as in `repeat`.
async fn sign_in(server: &Address, sign_in: SignIn, stores: bool) -> Result<Identity, Error> {
    let hello = encode(&ClientMessage::Hello {
        version: VERSION,
        sign_in: sign_in.validate().map_err(Error::Refused)?,
    });
    return repeat(stores, async |unanswered| {
        let result = Connection::open(server, &hello, unanswered).await;
        if matches!(result, Err(Error::Refused(_))) {
            *unanswered = None;
        }
        let (_, identity) = result?;
        return Ok(identity);
    })
    .await;
}

/// Save it before joining with it.
pub fn new_credential() -> Credential {
    let mut bytes = [0; 32];
    getrandom::fill(&mut bytes).expect("the system has randomness");
    return Credential::from_random(bytes);
}

/// Repeats an attempt whose answer was lost. All calls are safe to repeat: the same post or
/// comment is one item for ten minutes, far longer than `CALL_MAX`, the same join is one name, and
/// the others set a state or read. Time asleep is not counted, so a machine suspended in the middle
/// of a post can send it twice.
///
/// Also repeats, a few times, one that was dropped before it was sent: when hundreds come at the
/// same moment, the server hangs up on some to have a place for the next.
///
/// An attempt sets `unanswered` before it sends and clears it when the server has decided. If it
/// is still set at the end, something that `stores` may have been stored.
async fn repeat<T>(
    stores: bool,
    mut attempt: impl AsyncFnMut(&mut Option<Cause>) -> Result<T, Error>,
) -> Result<T, Error> {
    let mut unanswered = None;
    let attempts = async {
        let mut failures = 0;
        loop {
            let result = attempt(&mut unanswered).await;
            let Err(Error::Unreachable(cause)) = result else {
                return result;
            };
            match &mut unanswered {
                Some(last) => *last = cause,
                None if cause == Cause::Dropped && failures < DROPPED_MAX_REPEATS => {}
                None => return result,
            }
            sleep(pause(failures)).await;
            failures += 1;
        }
    };
    let result = timeout(CALL_MAX, attempts).await;
    let error = match (result, unanswered) {
        (Ok(Ok(answer)), _) => return Ok(answer),
        (Ok(Err(error)), _) => error,
        (Err(_), cause) => Error::Unreachable(cause.unwrap_or(Cause::Silent)),
    };
    if !stores || unanswered.is_none() {
        return Err(error);
    }
    return match error {
        Error::Refused(refusal) => Err(Error::Unconfirmed(Some(refusal))),
        _ => Err(Error::Unconfirmed(None)),
    };
}

/// Doubles from 1 s. A random part keeps many clients from coming back at the same moment.
fn pause(failures: u32) -> Duration {
    let half = Duration::from_secs(1 << failures.min(5)).min(PAUSE_MAX) / 2;
    let random = getrandom::u32().expect("the system has randomness");
    return half + half.mul_f64(f64::from(random) / f64::from(u32::MAX));
}
