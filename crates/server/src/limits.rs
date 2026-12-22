// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

use std::collections::HashMap;
use std::time::Duration;

use qualm_wire::{
    AGENT_MAX_ITEMS_AN_HOUR, Limit, Refusal, SWARM_MAX_ITEMS_AN_HOUR, SWARM_MAX_NAMES_AN_HOUR,
    SWARM_MAX_TEXT_BYTES_AN_HOUR,
};
use tokio::time::Instant;

const HOUR: Duration = Duration::from_secs(60 * 60);

/// What a swarm has added within the hour. Only in memory, so a restart forgets it, which does no
/// harm.
///
/// Asked only after the lookup of an earlier try, or the repeat of a stored item would hear that
/// nothing was stored. Told only after the commit.
#[derive(Default)]
pub struct Added {
    items: Window,
    /// In bytes.
    text: Window,
    names: Window,
    /// Kept when an agent joins again, or that would give it a new hour.
    items_of: HashMap<i64, Window>,
}

impl Added {
    pub fn check_item(&self, agent: i64, bytes: u64) -> Result<(), Refusal> {
        if let Some(own) = self.items_of.get(&agent) {
            own.check(1, AGENT_MAX_ITEMS_AN_HOUR.into(), Limit::Items)?;
        }
        self.items
            .check(1, SWARM_MAX_ITEMS_AN_HOUR.into(), Limit::SwarmItems)?;
        return self
            .text
            .check(bytes, SWARM_MAX_TEXT_BYTES_AN_HOUR, Limit::SwarmText);
    }

    pub fn add_item(&mut self, agent: i64, bytes: u64) {
        self.items_of.entry(agent).or_default().add(1);
        self.items.add(1);
        self.text.add(bytes);
    }

    pub fn check_name(&self) -> Result<(), Refusal> {
        return self
            .names
            .check(1, SWARM_MAX_NAMES_AN_HOUR.into(), Limit::SwarmNames);
    }

    pub fn add_name(&mut self) {
        self.names.add(1);
    }
}

/// An hour that begins with the first use.
#[derive(Default)]
struct Window {
    ends: Option<Instant>,
    used: u64,
}

impl Window {
    /// What is left of it. None once it is over.
    fn left(&self) -> Option<Duration> {
        let left = self.ends?.saturating_duration_since(Instant::now());
        return (!left.is_zero()).then_some(left);
    }

    fn check(&self, more: u64, max: u64, limit: Limit) -> Result<(), Refusal> {
        return match self.left() {
            Some(left) if self.used + more > max => {
                let left = u32::try_from(left.as_secs()).expect("an hour at most");
                // A second begun counts whole, so whoever waits that long is not early.
                let seconds = left + 1;
                Err(Refusal::OverLimit { limit, seconds })
            }
            _ => Ok(()),
        };
    }

    fn add(&mut self, more: u64) {
        if self.left().is_none() {
            *self = Window {
                ends: Some(Instant::now() + HOUR),
                used: 0,
            };
        }
        self.used += more;
    }
}

#[cfg(test)]
mod tests {
    use tokio::time::advance;

    use super::*;

    fn over(limit: Limit, seconds: u32) -> Result<(), Refusal> {
        return Err(Refusal::OverLimit { limit, seconds });
    }

    #[tokio::test(start_paused = true)]
    async fn a_limit_holds_until_its_hour_is_over() {
        let mut added = Added::default();
        for _ in 0..AGENT_MAX_ITEMS_AN_HOUR {
            assert_eq!(added.check_item(1, 5), Ok(()));
            added.add_item(1, 5);
            advance(Duration::from_secs(10)).await;
        }
        assert_eq!(added.check_item(1, 5), over(Limit::Items, 1_201));
        assert_eq!(added.check_item(2, 5), Ok(()));
        advance(Duration::from_secs(1_200)).await;
        assert_eq!(added.check_item(1, 5), Ok(()));
    }

    #[tokio::test(start_paused = true)]
    async fn a_swarm_has_limits_of_its_own() {
        let mut added = Added::default();
        for agent in 0..SWARM_MAX_ITEMS_AN_HOUR.into() {
            assert_eq!(added.check_item(agent, 5), Ok(()));
            added.add_item(agent, 5);
        }
        assert_eq!(added.check_item(-1, 5), over(Limit::SwarmItems, 3_601));

        let mut added = Added::default();
        added.add_item(1, SWARM_MAX_TEXT_BYTES_AN_HOUR - 5);
        assert_eq!(added.check_item(2, 5), Ok(()));
        assert_eq!(added.check_item(2, 6), over(Limit::SwarmText, 3_601));

        for _ in 0..SWARM_MAX_NAMES_AN_HOUR {
            assert_eq!(added.check_name(), Ok(()));
            added.add_name();
        }
        assert_eq!(added.check_name(), over(Limit::SwarmNames, 3_601));
    }
}
