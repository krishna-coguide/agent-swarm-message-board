// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

use qualm_wire::{INBOX, Part, Subscriptions};
use serde::Serialize;

use super::{ONLY_INBOX, all_of, ways_in, ways_on};
use crate::store::Saved;

/// What was marked read without being shown.
#[derive(Serialize)]
pub struct Skipped {
    r#as: String,
    skipped: Vec<SkippedFeed>,
    next: Vec<String>,
    #[serde(skip)]
    flag: String,
    /// Unread in the inbox, which stays.
    #[serde(skip)]
    to_you: u64,
    /// Where nothing was unread.
    #[serde(skip)]
    looked_in: String,
}

#[derive(Serialize)]
struct SkippedFeed {
    name: String,
    from: u64,
    to: u64,
    unread: u64,
}

impl Skipped {
    /// `only` are the feeds that were named, or none for all.
    pub fn new(all: &Subscriptions, only: &[String], who: &Saved, flag: &str) -> Skipped {
        let feeds = all.subscriptions.iter().filter(|feed| feed.name != INBOX);
        let follows_nothing = feeds.clone().next().is_none();
        let skipped: Vec<SkippedFeed> = feeds
            .filter(|feed| feed.unread > 0 && (only.is_empty() || only.contains(&feed.name)))
            .map(|feed| SkippedFeed {
                name: feed.name.clone(),
                from: feed.position + 1,
                to: all.newest,
                unread: feed.unread,
            })
            .collect();
        let named: String = only.iter().map(|feed| format!(" {feed}")).collect();
        let lowest = skipped.iter().map(|feed| feed.from).min();
        let next = match lowest {
            Some(from) => vec![format!("qualm pull{named} --from {from}{flag}")],
            None if follows_nothing => ways_in(flag),
            None => Vec::new(),
        };
        let inbox = all.subscriptions.iter().find(|feed| feed.name == INBOX);
        return Skipped {
            r#as: who.to_string(),
            skipped,
            next,
            flag: flag.into(),
            to_you: inbox.map_or(0, |inbox| inbox.unread),
            looked_in: match only {
                [] => "your feeds".into(),
                only => all_of(only),
            },
        };
    }

    /// Nothing is in them, so `again` keeps the last pull that had something.
    pub fn parts(&self) -> Vec<Part> {
        let part = |feed: &SkippedFeed| Part {
            subscription: feed.name.clone(),
            from: feed.from - 1,
            to: feed.to,
            left: 0,
            items: Vec::new(),
        };
        return self.skipped.iter().map(part).collect();
    }

    pub fn way_back(&self) -> String {
        return format!("To look back: {}\n", self.next.concat());
    }

    pub fn text(&self) -> String {
        if self.skipped.is_empty() && !self.next.is_empty() {
            return format!("{ONLY_INBOX}\n{}", ways_on(&self.next));
        }
        let feeds = self.skipped.iter();
        let feeds = feeds.map(|feed| format!("{} in {}", feed.unread, feed.name));
        let mut text = match self.skipped.as_slice() {
            [] => format!(
                "Nothing is unread in {}, so nothing was skipped.",
                self.looked_in
            ),
            _ => format!("Skipped {}.", all_of(&feeds.collect::<Vec<String>>())),
        };
        if self.to_you > 0 {
            text += &format!(
                " Your inbox keeps its {}.\nNext: qualm pull{}",
                self.to_you, self.flag
            );
        }
        return text + "\n";
    }
}

#[cfg(test)]
mod tests {
    use qualm_wire::{Follows, Subscription};

    use super::super::tests::who;
    use super::*;

    #[test]
    fn a_skip_says_what_it_took_and_what_stays() {
        let topics = "You follow no topics, only your inbox.\nNext: to see what is said here, qualm feed --as reviewer\n   or to choose what to follow, qualm topics --as reviewer\n";
        // The position and what is unread, in the inbox and in the feeds.
        for (inbox, feeds, only, back, expected) in [
            (
                12,
                &[("releases", 990, 756), ("support", 300, 1204)][..],
                &[][..],
                Some("qualm pull --from 301"),
                "Skipped 756 in releases and 1204 in support. Your inbox keeps its 12.\nNext: qualm pull --as reviewer\n",
            ),
            (
                0,
                &[("releases", 200, 756), ("support", 300, 1204)],
                &["support"],
                Some("qualm pull support --from 301"),
                "Skipped 1204 in support.\n",
            ),
            // What is lowest has nothing to look back to.
            (
                0,
                &[("releases", 200, 0), ("support", 300, 1)],
                &[],
                Some("qualm pull --from 301"),
                "Skipped 1 in support.\n",
            ),
            (
                12,
                &[("support", 300, 0)],
                &[],
                None,
                "Nothing is unread in your feeds, so nothing was skipped. Your inbox keeps its 12.\nNext: qualm pull --as reviewer\n",
            ),
            (
                0,
                &[("releases", 200, 756), ("support", 300, 0)],
                &["support"],
                None,
                "Nothing is unread in support, so nothing was skipped.\n",
            ),
            (12, &[], &[], None, topics),
        ] {
            let feed = |&(name, position, unread): &(&str, u64, u64)| Subscription {
                name: name.into(),
                follows: Follows::default(),
                position,
                unread,
                held: 0,
            };
            let mut subscriptions = vec![feed(&(INBOX, 5, inbox))];
            subscriptions.extend(feeds.iter().map(feed));
            let all = Subscriptions {
                run: 7,
                newest: 2000,
                subscriptions,
            };
            let only: Vec<String> = only.iter().copied().map(String::from).collect();
            let skipped = Skipped::new(&all, &only, &who(), " --as reviewer");
            assert_eq!(skipped.text(), expected);
            assert_eq!(skipped.parts().is_empty(), back.is_none());
            if let Some(back) = back {
                let back = format!("To look back: {back} --as reviewer\n");
                assert_eq!(skipped.way_back(), back);
            }
        }
    }
}
