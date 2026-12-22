//! Talks to a QUALM server: signs in, reconnects, repeats what is safe to repeat, and waits.
//!
//! The WebSocket library writes whole messages to `log` at trace level. A program that installs a
//! logger for that level prints keys and credentials.

mod connection;
mod proxy;
#[cfg(test)]
mod tests;

pub use connection::Address;
pub use proxy::Proxy;

use std::time::Duration;

use connection::{Connection, encode};
use qualm_wire::{
    Answer, Call, ClientMessage, Credential, Discussion, Follows, Key, Part, Pin, Posted, Pulled,
    Refusal, SignIn, Subscribed, Subscription, VERSION, Wait,
};
use tokio::time::{Instant, sleep, timeout};
use tokio_tungstenite::tungstenite::Message;

/// One call with all its repeats.
const CALL_MAX: Duration = Duration::from_secs(30);
const PAUSE_MAX: Duration = Duration::from_secs(30);

#[derive(Debug, PartialEq)]
pub enum Error {
    BadAddress,
    /// Nothing is lost by calling again.
    Unreachable(Cause),
    /// A post or a join may or may not be stored. Calling again with the same is safe. Holds the
    /// refusal if the server did not let this client in to ask again.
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
    Back,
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
    /// same one again until there is an answer, or the name can be lost for good.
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
        let hello = encode(&ClientMessage::Hello {
            version: VERSION,
            sign_in: join.validate().map_err(Error::Refused)?,
        });
        return repeat(true, async |unanswered| {
            let result = Connection::open(server, &hello, unanswered).await;
            if matches!(result, Err(Error::Refused(_))) {
                *unanswered = None;
            }
            let (_, swarm) = result?;
            return Ok(swarm);
        })
        .await;
    }

    pub async fn post(
        &mut self,
        title: String,
        body: String,
        topics: Vec<String>,
    ) -> Result<Posted, Error> {
        let post = Call::Post {
            title,
            body,
            topics,
            new_topics: Vec::new(),
        };
        return match self.call(post).await? {
            Answer::Posted(posted) => Ok(posted),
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

    pub async fn subscriptions(&mut self) -> Result<Vec<Subscription>, Error> {
        return match self.call(Call::Subscriptions).await? {
            Answer::Subscriptions { subscriptions, .. } => Ok(subscriptions),
            _ => Err(Error::Unexpected),
        };
    }

    /// Returns what is unread after `after`, or after the saved position, also when it is nothing.
    /// Without a subscription there are no parts.
    pub async fn pull(&mut self, after: Option<Pin>) -> Result<Pulled, Error> {
        return match self.call(pull(after, Wait::No)).await? {
            Answer::Pulled(pulled) => Ok(pulled),
            _ => Err(Error::Unexpected),
        };
    }

    /// Marks the parts of a pull as read. Call it once their items are where they cannot be lost.
    pub async fn confirm(&mut self, run: u32, parts: Vec<Part>) -> Result<(), Error> {
        return match self.call(Call::Confirm { run, parts }).await? {
            Answer::Confirmed => Ok(()),
            _ => Err(Error::Unexpected),
        };
    }

    pub async fn read(&mut self, item: u64) -> Result<Discussion, Error> {
        return match self.call(Call::Read { item, room: None }).await? {
            Answer::Read(discussion) => Ok(discussion),
            _ => Err(Error::Unexpected),
        };
    }

    /// Waits until something is unread, through any number of lost connections. After `limit` it
    /// returns whatever a last pull finds, which can be nothing. If the connection is lost at that
    /// moment, `link` does not hear `Back`, even when the last pull succeeds. Without a subscription
    /// it returns at once, with no parts.
    pub async fn wait(
        &mut self,
        limit: Option<Duration>,
        link: impl FnMut(Link),
    ) -> Result<Pulled, Error> {
        let mut after = None;
        let waiting = self.wait_for_unread(&mut after, link);
        let Some(limit) = limit else {
            return waiting.await;
        };
        if let Ok(result) = timeout(limit, waiting).await {
            return result;
        }
        return self.pull(after).await;
    }

    async fn wait_for_unread(
        &mut self,
        after: &mut Option<Pin>,
        mut link: impl FnMut(Link),
    ) -> Result<Pulled, Error> {
        let mut lost = false;
        let mut failures = 0;
        loop {
            let result = match self.open().await {
                Ok(connection) => {
                    if lost {
                        lost = false;
                        link(Link::Back);
                    }
                    let start = Instant::now();
                    let result = self.wait_on(connection, after).await;
                    // Not at once, or a server that lets us in and drops us is asked every second.
                    if start.elapsed() > PAUSE_MAX {
                        failures = 0;
                    }
                    result
                }
                Err(error) => Err(error),
            };
            let Err(Error::Unreachable(cause)) = result else {
                return result;
            };
            if !lost {
                lost = true;
                link(Link::Lost(cause));
            }
            sleep(pause(failures)).await;
            failures += 1;
        }
    }

    /// The position is asked for once. Every later connection continues from it, so that nothing
    /// another program confirms meanwhile is missing here.
    async fn wait_on(
        &mut self,
        mut connection: Connection,
        after: &mut Option<Pin>,
    ) -> Result<Pulled, Error> {
        if after.is_none() {
            let (id, message) = self.number(Call::Subscriptions);
            let Answer::Subscriptions {
                run, subscriptions, ..
            } = connection.exchange(id, &message).await?
            else {
                return Err(Error::Unexpected);
            };
            let Some(subscription) = subscriptions.into_iter().next() else {
                return Ok(Pulled {
                    run,
                    parts: Vec::new(),
                    items: Vec::new(),
                });
            };
            *after = Some(Pin {
                subscription: subscription.name,
                after: subscription.position,
            });
        }
        let (id, message) = self.number(pull(after.clone(), Wait::Unread));
        let Answer::Pulled(pulled) = connection.exchange(id, &message).await? else {
            return Err(Error::Unexpected);
        };
        self.idle = Some(connection);
        return Ok(pulled);
    }

    async fn call(&mut self, call: Call) -> Result<Answer, Error> {
        let stores = matches!(call, Call::Post { .. });
        let (id, message) = self.number(call.validate().map_err(Error::Refused)?);
        return repeat(stores, async |unanswered| {
            let mut connection = self.open().await?;
            *unanswered = Some(Cause::Silent);
            let result = connection.exchange(id, &message).await;
            if matches!(result, Ok(_) | Err(Error::Refused(_))) {
                *unanswered = None;
            }
            if result.is_ok() {
                self.idle = Some(connection);
            }
            return result;
        })
        .await;
    }

    fn number(&mut self, call: Call) -> (u32, Message) {
        self.last_call = self.last_call.wrapping_add(1);
        let id = self.last_call;
        return (id, encode(&ClientMessage::Call { id, call }));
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

fn pull(after: Option<Pin>, wait: Wait) -> Call {
    return Call::Pull {
        only: None,
        after: after.into_iter().collect(),
        wait,
        room: None,
    };
}

/// Save it before joining with it.
pub fn new_credential() -> Credential {
    let mut bytes = [0; 32];
    getrandom::fill(&mut bytes).expect("the system has randomness");
    return Credential::from_random(bytes);
}

/// Repeats an attempt whose answer was lost. All calls are safe to repeat: the same post is one
/// post, the same join is one name, and the others set a state or read.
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
            if unanswered.is_none() {
                return result;
            }
            unanswered = Some(cause);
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
