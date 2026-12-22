// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: Apache-2.0

use std::time::Duration;

use qualm_wire::{Answer, Call, Pin, Pulled, Refusal, Subscription, Wait};
use tokio::time::{Instant, sleep, timeout};

use crate::connection::Connection;
use crate::{Cause, Client, Error, Link, PAUSE_MAX, Reading, pause};

impl Client {
    /// Waits until something is unread, through any number of lost connections, and through
    /// `over_limit`: after a short drop of the network the dead ones still count for a while. Only
    /// another refusal by the server or a proxy, a broken protocol or a certificate that this
    /// machine does not accept or cannot check ends it with an error. After `limit` it returns
    /// whatever a last pull finds, which can be nothing. If the connection is lost at that moment,
    /// `link` does not hear `Back`, even when the last pull succeeds.
    ///
    /// With `collect` it goes on for that long once something is unread, and returns all of it
    /// together. Only what names the agent or answers an item of its own ends that early.
    pub async fn wait(
        &mut self,
        reading: &Reading,
        limit: Option<Duration>,
        collect: Option<Duration>,
        mut link: impl FnMut(Link),
    ) -> Result<Pulled, Error> {
        let start = Instant::now();
        let limit = limit.unwrap_or(Duration::MAX);
        let mut pins = None;
        let waiting = self.wait_for(Wait::Unread, reading, &mut pins, &mut link);
        let Ok(first) = timeout(limit, waiting).await else {
            return self.pull_after(reading, pins.unwrap_or_default()).await;
        };
        let first = first?;
        let Some(collect) = collect else {
            return Ok(first);
        };
        let rest = collect.min(limit.saturating_sub(start.elapsed()));
        let waiting = self.wait_for(Wait::Direct, reading, &mut pins, &mut link);
        let all = match timeout(rest, waiting).await {
            Ok(all) => all,
            Err(_) => self.pull_after(reading, pins.unwrap_or_default()).await,
        };
        // Known news goes before any error, which the next call meets again. It keeps its own
        // `run`: if the server has lost data since, confirming it is refused and skips nothing.
        return Ok(all.unwrap_or(first));
    }

    /// Goes on until there is an answer or an error that trying again does not mend.
    async fn wait_for(
        &mut self,
        wait: Wait,
        reading: &Reading,
        pins: &mut Option<Vec<Pin>>,
        link: &mut impl FnMut(Link),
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
                    let result = self.wait_on(connection, wait, reading, pins).await;
                    // Not at once, or a server that lets us in and drops us is asked every second.
                    if start.elapsed() > PAUSE_MAX {
                        failures = 0;
                    }
                    result
                }
                Err(error) => Err(error),
            };
            let (why, at_least) = match result {
                // Mostly only a person can mend this, and nobody tells one who sleeps.
                Err(Error::Unreachable(Cause::Certificate | Cause::NoCertificates)) => {
                    return result;
                }
                Err(Error::Unreachable(cause)) => (Link::Lost(cause), 0),
                Err(Error::Refused(Refusal::OverLimit { limit, seconds })) => {
                    (Link::Busy(limit), seconds)
                }
                _ => return result,
            };
            if !lost {
                lost = true;
                link(why);
            }
            // The random part comes on top, or all who heard the same number come back together.
            sleep(Duration::from_secs(at_least.into()) + pause(failures)).await;
            failures += 1;
        }
    }

    /// The positions are asked for once. Every later connection continues from them, so that
    /// nothing another program confirms meanwhile is missing here. A subscription made since then
    /// has no pin and begins at its saved position.
    async fn wait_on(
        &mut self,
        mut connection: Connection,
        wait: Wait,
        reading: &Reading,
        pins: &mut Option<Vec<Pin>>,
    ) -> Result<Pulled, Error> {
        let after = match pins {
            Some(pins) => pins.clone(),
            None => {
                let (id, message) = self.number(Call::Subscriptions)?;
                let Answer::Subscriptions(answer) = connection.exchange(id, &message).await? else {
                    return Err(Error::Unexpected);
                };
                let is_read = |one: &Subscription| {
                    return reading
                        .only
                        .as_ref()
                        .is_none_or(|only| only.contains(&one.name));
                };
                let pin = |one: Subscription| Pin {
                    subscription: one.name,
                    after: one.position,
                };
                let read = answer.subscriptions.into_iter().filter(is_read);
                pins.insert(read.map(pin).collect()).clone()
            }
        };
        let (id, message) = self.number(reading.pull(after, wait))?;
        let Answer::Pulled(pulled) = connection.exchange(id, &message).await? else {
            return Err(Error::Unexpected);
        };
        self.idle = Some(connection);
        return Ok(pulled);
    }
}
