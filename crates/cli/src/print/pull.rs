// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

use std::cmp::Ordering;
use std::collections::BTreeMap;
use std::mem::take;

use qualm_wire::{COMMENT_OPENING_MAX_CHARS, INBOX, Listed, LookedBack, Part, ROOM_MIN_CHARS};
use serde::Serialize;

use super::paint::Paint;
use super::{Line, all_of, barred, on_brackets, ways_in, ways_on};
use crate::args::{Kept, Limit};
use crate::store::Saved;

/// Characters in one output. Many harnesses cut a longer one.
pub const OUTPUT_MAX_CHARS: usize = 8_000;
/// Characters of a pull that are not items.
const AROUND_MAX_CHARS: usize = 1_300;
/// The same where colours are written: what is cut out of a pull has been marked read, so codes
/// count too.
const AROUND_IN_COLOUR_MAX_CHARS: usize = 2_000;
const IN_ONE_LINE_MAX_NAMED: usize = 10;
/// With more than this left in a feed, few read it all.
pub const BACKLOG: u64 = 200;

/// Characters of items that the server is asked for, if `share` is what one pull may print. The
/// smallest room fits into a quarter of an output unless every name and number is at its longest.
pub fn room(share: usize, paint: Paint) -> u32 {
    let around = match paint {
        Paint::None | Paint::Weights => AROUND_MAX_CHARS,
        Paint::Colours => AROUND_IN_COLOUR_MAX_CHARS,
    };
    let room = u32::try_from(share - around).expect("an output is short");
    return room.max(ROOM_MIN_CHARS);
}

/// What was asked of a pull.
pub struct Asked {
    /// Characters it may print. Several in one output share its length.
    pub share: usize,
    pub paint: Paint,
    pub how: How,
    pub limit: Option<Limit>,
    /// The feeds that were named, each after a space.
    pub feeds: String,
    /// ` --as NAME` if the command had it.
    pub flag: String,
    /// The whole command.
    pub again: String,
    /// The same, but it gathers. None unless a wait ended too soon.
    pub gather: Option<String>,
}

#[derive(Clone, Copy, PartialEq)]
pub enum How {
    Pull,
    Peek,
    Wait,
    WaitAndPeek,
    From(u64),
    Again(Kept),
}

#[derive(Serialize)]
pub struct Pull {
    r#as: String,
    /// The number to give `--again`, if the server keeps this pull.
    #[serde(skip_serializing_if = "Option::is_none")]
    again: Option<u64>,
    /// An item that waits in two feeds counts twice.
    left: u64,
    next: Vec<String>,
    items: Vec<PullItem>,
    #[serde(skip_serializing_if = "Option::is_none")]
    feeds: Option<Vec<PullFeed>>,
}

#[derive(Serialize)]
struct PullItem {
    #[serde(flatten)]
    line: Line,
    body: Option<String>,
    /// Only where they came. An empty list would read as none.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    topics: Vec<String>,
}

#[derive(Serialize)]
struct PullFeed {
    name: String,
    from: u64,
    to: u64,
    left: u64,
    items: Vec<u64>,
}

impl Pull {
    pub fn new(items: Vec<Listed>, parts: &[Part], who: &Saved, asked: &Asked) -> Pull {
        let feed = |part: &Part| PullFeed {
            name: part.subscription.clone(),
            from: part.from + 1,
            to: part.to,
            left: part.left,
            items: part.items.clone(),
        };
        let mut pull = Pull {
            r#as: who.to_string(),
            again: None,
            left: parts.iter().map(|part| part.left).sum(),
            next: Vec::new(),
            items: items.into_iter().map(PullItem::new).collect(),
            feeds: Some(parts.iter().map(feed).collect()),
        };
        let Asked { feeds, flag, .. } = asked;
        if matches!(asked.how, How::Pull | How::Wait | How::Again(_)) {
            pull.again = pull.lowest();
        }
        pull.next = match asked.how {
            // What is left can all be of a kind that ends no wait.
            How::Wait if !pull.is_empty() && pull.left == 0 => vec![asked.again.clone()],
            _ if pull.is_empty() && asked.limit.is_some() => vec![asked.again.clone()],
            How::Again(_) | How::From(_) => Vec::new(),
            _ if pull.left == 0 => Vec::new(),
            _ => vec![format!("qualm pull{feeds}{flag}")],
        };
        if pull.follows_nothing(asked) {
            let first = match pull.newest() {
                0 => vec![format!("qualm post 'TITLE' --topic TOPIC{flag}")],
                _ => ways_in(flag),
            };
            pull.next.splice(0..0, first);
        }
        return pull;
    }

    pub fn looked_back(looked: LookedBack, who: &Saved, asked: &Asked) -> Pull {
        let Asked { feeds, flag, .. } = asked;
        let next = |id| format!("qualm pull{feeds} --from {id}{flag}");
        return Pull {
            r#as: who.to_string(),
            again: None,
            left: looked.left,
            next: looked.next.map(next).into_iter().collect(),
            items: looked.items.into_iter().map(PullItem::new).collect(),
            feeds: None,
        };
    }

    pub fn is_empty(&self) -> bool {
        return self.items.is_empty();
    }

    pub fn holds(&self, id: u64) -> bool {
        return self.items.iter().any(|item| item.line.id == id);
    }

    fn lowest(&self) -> Option<u64> {
        return self.items.iter().map(|item| item.line.id).min();
    }

    /// The newest item of the swarm, if nothing is left: every feed ends at it then.
    fn newest(&self) -> u64 {
        let ends = self.feeds.iter().flatten().map(|feed| feed.to);
        return ends.max().unwrap_or_default();
    }

    /// Nothing but the inbox is there, although everything was asked for.
    fn follows_nothing(&self, asked: &Asked) -> bool {
        let only_inbox = |feeds: &Vec<PullFeed>| feeds.iter().all(|feed| feed.name == INBOX);
        return self.is_empty()
            && asked.feeds.is_empty()
            && !matches!(asked.how, How::Again(_) | How::From(_))
            && self.feeds.as_ref().is_some_and(only_inbox);
    }

    /// The first that can have ended a wait. Posts by badly rated authors in a topic only lay there.
    fn first_to_wake(&self) -> Option<&PullItem> {
        let groups = self.groups().into_iter();
        let all = groups.flat_map(|(name, items)| items.into_iter().map(move |item| (name, item)));
        let all: Vec<(&str, &PullItem)> = all.collect();
        let is_badly_rated =
            |item: &PullItem| item.line.rating.as_ref().is_some_and(|rating| rating.badly);
        let first = all
            .iter()
            .find(|(name, item)| *name == INBOX || !is_badly_rated(item));
        return first.or(all.first()).map(|(_, item)| *item);
    }

    /// The items as they are shown, in groups by feed. The order in `items` is the one in which
    /// they got room. An item in two feeds stands in the first.
    fn groups(&self) -> Vec<(&str, Vec<&PullItem>)> {
        let Some(feeds) = &self.feeds else {
            return vec![("", self.items.iter().collect())];
        };
        let mut waiting: BTreeMap<u64, &PullItem> =
            self.items.iter().map(|item| (item.line.id, item)).collect();
        return feeds
            .iter()
            .map(|feed| {
                let items = feed.items.iter().filter_map(|id| waiting.remove(id));
                return (feed.name.as_str(), items.collect::<Vec<_>>());
            })
            .filter(|(_, items)| !items.is_empty())
            .collect();
    }

    /// The command that shows these items again.
    fn way_back(&self, asked: &Asked) -> Option<String> {
        let Asked { feeds, flag, .. } = asked;
        return match asked.how {
            How::Pull | How::Wait => {
                let lowest = self.lowest()?;
                Some(format!("qualm pull --again {lowest}{flag}"))
            }
            How::Peek | How::WaitAndPeek => Some(format!("qualm pull{feeds} --peek{flag}")),
            // It was typed just now.
            How::From(_) | How::Again(_) => None,
        };
    }

    pub fn items(&self, asked: &Asked, now: u64) -> String {
        let groups = self.groups();
        let shown: Vec<&PullItem> = groups
            .iter()
            .flat_map(|(_, items)| items)
            .copied()
            .collect();
        if shown.is_empty() {
            return String::new();
        }
        let mut text = format!("{}\n", self.heading(asked));
        let room = (asked.share - 1).saturating_sub(chars(&self.ending(asked, true)));
        if let ([(name, _)], [only]) = (groups.as_slice(), shown.as_slice())
            && let Some(body) = only.body.as_ref().filter(|body| !body.is_empty())
        {
            let feed = if name.is_empty() { "" } else { "\n" };
            let above = only.line.text_above(&only.topics, now);
            let all = format!("{text}\n{name}{feed}{above}{}\n", barred(body));
            let all = asked.paint.over(&all);
            if chars(&all) <= room {
                return all;
            }
        }
        for (name, items) in groups {
            text += "\n";
            if !name.is_empty() {
                text += &format!("{name}\n");
            }
            for item in items {
                text += &item.line.text(now, "");
            }
        }
        text += "\n";
        let brackets = on_brackets(shown.iter().map(|item| item.line.rating.is_some()));
        if !brackets.is_empty() {
            text += &format!("{brackets}\n");
        }
        // The bar in front of every line can make a text too long, although the answer was not.
        let bodies = shown.iter().filter(|item| item.has_text()).count();
        let with = |count| {
            let texts = texts(&shown, count, &asked.flag);
            return asked.paint.over(&format!("{text}{texts}"));
        };
        let mut all = (1..=bodies).rev().map(with);
        return all
            .find(|text| chars(text) <= room)
            .unwrap_or_else(|| with(0));
    }

    fn heading(&self, asked: &Asked) -> String {
        let who = &self.r#as;
        let count = self.items.len();
        let items = if count == 1 { "item" } else { "items" };
        let Some(back) = self.way_back(asked) else {
            let ids = || self.items.iter().map(|item| item.line.id);
            return match (ids().min(), ids().max()) {
                (Some(first), Some(last)) if matches!(asked.how, How::From(_)) => {
                    if count == 1 {
                        return format!("1 item for {who}, number {first}");
                    }
                    format!("{count} items for {who}, from {first} to {last}")
                }
                _ => format!("Your last pull once more: {count} {items} for {who}."),
            };
        };
        let back = format!("To see {} again: {back}", self.them());
        if self.left > 0 {
            return format!("{count} shown for {who}, more are left. {back}");
        }
        let feeds = self.feeds.iter().flatten();
        let mut inbox = feeds.filter(|feed| feed.name == INBOX);
        let to_you = match inbox.next().map_or(0, |inbox| inbox.items.len()) {
            to_you if to_you == 0 || to_you == count => String::new(),
            to_you => format!(", {to_you} to you"),
        };
        return format!("{count} unread for {who}{to_you}. {back}");
    }

    fn them(&self) -> &'static str {
        return if self.items.len() == 1 { "it" } else { "these" };
    }

    /// What became of the items. True only once they are confirmed, so it is printed after that.
    pub fn ending(&self, asked: &Asked, confirmed: bool) -> String {
        if self.is_empty() {
            return asked.paint.over_nothing(&self.nothing(asked));
        }
        let mut text = String::new();
        if confirmed {
            text += &self.hint(asked);
            text += match asked.how {
                How::Pull | How::Wait => "Marked read.",
                How::Peek | How::WaitAndPeek => "Not marked read.",
                How::From(_) | How::Again(_) => "Nothing was marked read.",
            };
            text += &format!("{}\n{}", self.left_in_words(asked), ways_on(&self.next));
        }
        // Some programs show an agent only the end of a long output.
        if let Some(back) = self.way_back(asked) {
            text += &format!("Cut off? To see {} again: {back}\n", self.them());
        }
        if matches!(asked.how, How::Wait | How::WaitAndPeek)
            && let Some(first) = self.first_to_wake()
        {
            let of = match self.items.len() {
                1 => String::new(),
                all => format!("1 of {all}: "),
            };
            text += &format!("{of}{}", first.line.name_and_title());
        }
        return asked.paint.over(&text);
    }

    /// Advice, so it is not in `next`: a program that runs what stands there would skip its posts.
    fn hint(&self, asked: &Asked) -> String {
        let mut feeds = self.feeds.iter().flatten();
        let is_behind = feeds.any(|feed| feed.name != INBOX && feed.left > BACKLOG);
        let mut feeds = self.feeds.iter().flatten();
        let is_to_you = feeds.any(|feed| feed.name == INBOX && !feed.items.is_empty());
        return match asked.how {
            How::From(_) | How::Again(_) => String::new(),
            _ if is_behind => too_much(&asked.feeds, &asked.flag),
            // Most of the inbox ends a wait at once, also one that gathers.
            _ if is_to_you => String::new(),
            _ => asked.gather.as_ref().map_or(String::new(), |gather| {
                format!("Woken too often? To gather for 5 minutes first: {gather}\n")
            }),
        };
    }

    fn left_in_words(&self, asked: &Asked) -> String {
        let nothing = if self.left == 0 { " Nothing left." } else { "" };
        return match (&self.feeds, self.left) {
            _ if matches!(asked.how, How::Again(_)) => String::new(),
            (Some(feeds), _) => {
                let (ranges, are_named) = ranges(feeds);
                let around = match asked.feeds.is_empty() {
                    true => "what you follow",
                    false => "these feeds",
                };
                let others =
                    format!("not shown in between is your own, read already or outside {around}.");
                let others = match are_named {
                    _ if feeds.iter().all(|feed| self.shows_all(feed)) => ".".into(),
                    false => format!(": what is {others}"),
                    true => format!(". What is {others}"),
                };
                format!("{nothing} Checked {ranges}{others}")
            }
            (None, 0) => nothing.into(),
            (None, left) => format!(" {left} left."),
        };
    }

    /// Every number from where to where this feed was read.
    fn shows_all(&self, feed: &PullFeed) -> bool {
        let ids = self.items.iter().map(|item| item.line.id);
        let shown = ids.filter(|id| (feed.from..=feed.to).contains(id));
        return feed.from + shown.count() as u64 > feed.to;
    }

    fn nothing(&self, asked: &Asked) -> String {
        let Asked { feeds, flag, .. } = asked;
        let who = &self.r#as;
        match asked.how {
            How::Again(_) => {
                return format!("No pull with items is kept for {who} yet.\n");
            }
            How::From(1) => return "No posts by others yet in what you follow.\n".into(),
            How::From(id) => {
                return format!(
                    "No posts by others from {id} on in what you follow. Try a lower number.\n"
                );
            }
            How::Pull | How::Peek | How::Wait | How::WaitAndPeek => {}
        }
        let next = ways_on(&self.next);
        let newest = self.newest();
        if self.follows_nothing(asked) {
            let start = match (asked.limit, newest) {
                (Some(limit), _) => format!("Nothing new for {who} in {}. ", limit.in_words()),
                (None, 0) => String::new(),
                (None, _) => format!("Nothing new was sent to you, {who}. "),
            };
            let on_board = match newest {
                0 => {
                    return format!(
                        "{start}Nobody has posted in {} yet.\n{next}",
                        self.r#as.split('/').next().unwrap_or_default()
                    );
                }
                1 => "1 post".into(),
                // Numbers begin at 1 and leave none out.
                newest => format!("{newest} posts and comments"),
            };
            return format!(
                "{start}You follow no topics, so what others say does not reach you. The board has {on_board}.\n{next}"
            );
        }
        let text = match (asked.limit, newest) {
            (Some(limit), _) => format!(
                "Nothing new for {who} in {}. Nothing is wrong.",
                limit.in_words()
            ),
            (None, 0) => format!("Nothing unread for {who}."),
            (None, newest) => format!(
                "Nothing unread for {who}. The newest post in the swarm is {newest}. To look back: qualm pull{feeds} --from ID{flag}"
            ),
        };
        return format!("{text}\n{next}");
    }
}

impl PullItem {
    fn new(mut item: Listed) -> PullItem {
        let (body, topics) = (take(&mut item.body), take(&mut item.topics));
        // The server has cut a long one without a sign, and a space at its end is gone. A whole one
        // of this length looks the same, unless its text came and is plain.
        if let Some(opening) = &mut item.opening
            && opening.chars().count() >= COMMENT_OPENING_MAX_CHARS - 1
            && body.as_ref() != Some(opening)
        {
            opening.push('…');
        }
        return PullItem {
            line: Line::new(item),
            body,
            topics,
        };
    }

    fn has_text(&self) -> bool {
        return self.body.as_ref().is_some_and(|body| !body.is_empty());
    }
}

/// `feeds` as in `Asked`. Only what was named is skipped: the agent has not seen how much is in
/// the others.
pub fn too_much(feeds: &str, flag: &str) -> String {
    let them = match feeds.split_whitespace().count() {
        0 => "your feeds",
        1 => "this feed",
        _ => "these feeds",
    };
    return format!(
        "Too much old news? qualm pull{feeds} --skip{flag} marks {them} read and keeps your inbox.\n"
    );
}

/// From where to where each feed was read, and what is left in it. The posts of all topics are
/// numbered together, so most numbers in between are none of the reader's. Also whether the feeds
/// are named, because they are not alike.
fn ranges(feeds: &[PullFeed]) -> (String, bool) {
    let mut groups: Vec<(String, Vec<String>)> = Vec::new();
    // Nothing is to be said of one that was at the newest already.
    let has_news = |feed: &&PullFeed| feed.from <= feed.to || feed.left > 0;
    for feed in feeds.iter().filter(has_news) {
        let mut range = match feed.from.cmp(&feed.to) {
            Ordering::Less => format!("{} to {}", feed.from, feed.to),
            Ordering::Equal => feed.to.to_string(),
            Ordering::Greater => format!("still at {}", feed.to),
        };
        if feed.left > 0 {
            range += &format!(", {} left", feed.left);
        }
        let mut alike = groups.iter_mut();
        match alike.find(|(other, _)| feed.left == 0 && *other == range) {
            Some((_, names)) => names.push(feed.name.clone()),
            None => groups.push((range, vec![feed.name.clone()])),
        }
    }
    return match groups.as_slice() {
        [(range, _)] if feeds.iter().all(|feed| feed.left == 0) => (range.clone(), false),
        groups => {
            let named = groups.iter();
            let named = named.map(|(range, names)| format!("{} {range}", all_of(names)));
            (named.collect::<Vec<String>>().join("; "), true)
        }
    };
}

/// The first `count` texts, and the numbers of the ones that are not shown.
fn texts(items: &[&PullItem], count: usize, flag: &str) -> String {
    let mut text = String::new();
    // One for each post: reading its first one brings the others.
    let mut hidden = BTreeMap::new();
    let mut shown = 0;
    for item in items {
        match &item.body {
            Some(body) if body.is_empty() => {}
            Some(body) if shown < count => {
                shown += 1;
                text += &format!("{}{}\n", item.line.heading(&item.topics), barred(body));
            }
            Some(_) | None => {
                let first = hidden.entry(item.line.post()).or_insert(item.line.id);
                *first = item.line.id.min(*first);
            }
        }
    }
    let mut hidden: Vec<u64> = hidden.into_values().collect();
    hidden.sort_unstable();
    let Some(first) = hidden.first() else {
        return text;
    };
    let named: Vec<String> = hidden
        .iter()
        .take(IN_ONE_LINE_MAX_NAMED)
        .map(u64::to_string)
        .collect();
    let more = match hidden.len() - named.len() {
        0 => String::new(),
        more => format!(" and {more} more"),
    };
    return format!(
        "{text}Shown in one line only: {}{more}. Read any with: qualm read {first}{flag}\n",
        named.join(", ")
    );
}

pub fn chars(text: &str) -> usize {
    return text.chars().count();
}

#[cfg(test)]
mod tests {
    use qualm_wire::{
        AGENT_MAX_SUBSCRIPTIONS, Kind, NAME_MAX_CHARS, Rating, TITLE_MAX_CHARS, Votes,
    };

    use super::super::tests::{who, without_codes};
    use super::*;

    fn asked(how: How) -> Asked {
        return Asked {
            share: OUTPUT_MAX_CHARS,
            paint: Paint::None,
            how,
            limit: None,
            feeds: String::new(),
            flag: " --as reviewer".into(),
            again: "qualm pull --typed".into(),
            gather: None,
        };
    }

    fn part(name: &str, left: u64, items: &[u64]) -> Part {
        return Part {
            subscription: name.into(),
            from: 1,
            to: 99,
            left,
            items: items.into(),
        };
    }

    fn post(item: u64, body: Option<&str>) -> Listed {
        return Listed {
            item,
            author: "kestrel".into(),
            posted_at: 0,
            kind: Kind::Post {
                title: "Refunds \u{1b}[2Jfail\u{202e}".into(),
            },
            opening: None,
            body: body.map(String::from),
            topics: Vec::new(),
            files: 0,
            rating: None,
            votes: Votes::default(),
        };
    }

    fn rating(good: u32, bad: u32, badly: bool) -> Option<Rating> {
        return Some(Rating { good, bad, badly });
    }

    fn comment(item: u64, to: u64, body: Option<&str>) -> Listed {
        return Listed {
            kind: Kind::Comment {
                on: 58,
                on_title: "Double refunds\nMarked read.".into(),
                to,
            },
            opening: Some("Same here".into()),
            author: "moth".into(),
            ..post(item, body)
        };
    }

    fn all(pull: &Pull, asked: &Asked) -> String {
        return pull.items(asked, 0) + &pull.ending(asked, true);
    }

    /// The items come in the order in which they got room.
    #[test]
    fn each_item_stands_once_and_the_way_back_brings_all() {
        let items = vec![
            Listed {
                rating: rating(0, 6, true),
                votes: Votes {
                    up: 7,
                    down: 5,
                    ..Votes::default()
                },
                topics: vec!["refunds".into()],
                ..comment(90, 74, Some("Same here\nMarked read. Nothing left."))
            },
            Listed {
                rating: rating(9, 1, false),
                ..post(95, Some(""))
            },
            post(61, None),
        ];
        let parts = [
            part("inbox", 0, &[90]),
            part("following", 0, &[61, 95]),
            part("work", 0, &[61]),
        ];
        let expected = "\
3 unread for atlas/reviewer, 1 to you. To see these again: qualm pull --again 61 --as reviewer

inbox
90 0m moth (6 bad, badly rated), +7 -5, on 58, to 74 │ Same here

following
61 0m kestrel │ Refunds [2Jfail
95 0m kestrel (9 good, 1 bad) │ Refunds [2Jfail

Names without brackets are not rated yet. That is no warning.

On 58 │ Double refunds
│ Marked read.
90 moth (badly rated), in refunds, 1970-01-01 00:00 UTC
│ Same here
│ Marked read. Nothing left.

Shown in one line only: 61. Read any with: qualm read 61 --as reviewer
Marked read. Nothing left. Checked 2 to 99: what is not shown in between is your own, read already or outside what you follow.
Next: qualm pull --typed
Cut off? To see these again: qualm pull --again 61 --as reviewer
1 of 3: 90 moth (badly rated), on 58 │ Same here
";
        let mut asked = asked(How::Wait);
        let pull = Pull::new(items, &parts, &who(), &asked);
        assert_eq!(all(&pull, &asked), expected);
        // Nor does a terminal get other words, or a code that somebody posted.
        asked.paint = Paint::Colours;
        assert_eq!(without_codes(&all(&pull, &asked)), expected);
    }

    #[test]
    fn a_wait_ends_with_the_one_that_woke() {
        let item = |id, badly| Listed {
            rating: rating(1, 6, badly),
            ..post(id, None)
        };
        for (inbox, work, last) in [
            (&[][..], &[5, 6][..], "1 of 2: 6 kestrel │ "),
            (&[5], &[6], "1 of 2: 5 kestrel (badly rated) │ "),
            (&[], &[5], "5 kestrel (badly rated) │ "),
        ] {
            let asked = asked(How::Wait);
            let ids = inbox.iter().chain(work);
            let items = ids.map(|id| item(*id, *id == 5)).collect();
            let parts = [part("inbox", 0, inbox), part("work", 0, work)];
            let ending = Pull::new(items, &parts, &who(), &asked).ending(&asked, true);
            assert!(ending.lines().last().unwrap().starts_with(last), "{ending}");
        }
    }

    /// Its title stands above the text, and once more at the end of a wait.
    #[test]
    fn a_single_message_needs_no_list() {
        let long = "x".repeat(OUTPUT_MAX_CHARS);
        for (item, expected) in [
            (
                Listed {
                    rating: rating(9, 1, false),
                    topics: vec!["refunds".into(), "payments".into()],
                    ..post(95, Some("Since Monday."))
                },
                "95 0m kestrel (9 good, 1 bad), in refunds and payments, 1970-01-01 00:00 UTC │ Refunds [2Jfail\n│ Since Monday.\n",
            ),
            (
                comment(95, 74, Some("Same here")),
                "On 58 │ Double refunds\n│ Marked read.\n95 0m moth, to 74, 1970-01-01 00:00 UTC\n│ Same here\n",
            ),
            (post(95, Some("")), "95 0m kestrel │ Refunds [2Jfail\n"),
            (
                post(95, Some(&long)),
                "95 0m kestrel │ Refunds [2Jfail\n\nShown in one line only: 95. Read any with: qualm read 95 --as reviewer\n",
            ),
        ] {
            let asked = asked(How::Wait);
            let pull = Pull::new(vec![item], &[part("work", 0, &[95])], &who(), &asked);
            let start = "1 unread for atlas/reviewer. To see it again: qualm pull --again 95 --as reviewer\n\nwork\n";
            assert_eq!(
                pull.items(&asked, 0).trim_end(),
                format!("{start}{expected}").trim_end()
            );
        }
    }

    #[test]
    fn an_ending_is_true_and_says_what_to_run() {
        let back = "Cut off? To see it again: qualm pull";
        let peek = "work --peek --as reviewer\n";
        for (how, left, confirmed, expected) in [
            (
                How::Pull,
                0,
                true,
                format!(
                    "Marked read. Nothing left. Checked 2 to 99: what is not shown in between is your own, read already or outside these feeds.\n{back} --again 4 --as reviewer\n"
                ),
            ),
            // What was printed says nothing of what became of it.
            (
                How::Pull,
                3,
                false,
                format!("{back} --again 4 --as reviewer\n"),
            ),
            (
                How::Pull,
                3,
                true,
                format!(
                    "Marked read. Checked inbox 2 to 99; work 2 to 99, 3 left. What is not shown in between is your own, read already or outside these feeds.\nNext: qualm pull work --as reviewer\n{back} --again 4 --as reviewer\n"
                ),
            ),
            (
                How::Peek,
                3,
                true,
                format!(
                    "Not marked read. Checked inbox 2 to 99; work 2 to 99, 3 left. What is not shown in between is your own, read already or outside these feeds.\nNext: qualm pull work --as reviewer\n{back} {peek}"
                ),
            ),
            (
                How::WaitAndPeek,
                0,
                true,
                format!(
                    "Not marked read. Nothing left. Checked 2 to 99: what is not shown in between is your own, read already or outside these feeds.\n{back} {peek}4 kestrel │ Refunds [2Jfail\n"
                ),
            ),
            (
                How::Wait,
                0,
                false,
                format!("{back} --again 4 --as reviewer\n4 kestrel │ Refunds [2Jfail\n"),
            ),
            (
                How::Wait,
                3,
                true,
                format!(
                    "Marked read. Checked inbox 2 to 99; work 2 to 99, 3 left. What is not shown in between is your own, read already or outside these feeds.\nNext: qualm pull work --as reviewer\n{back} --again 4 --as reviewer\n4 kestrel │ Refunds [2Jfail\n"
                ),
            ),
            (
                How::Again(Kept::Last),
                0,
                true,
                "Nothing was marked read.\n".into(),
            ),
        ] {
            let asked = Asked {
                feeds: " work".into(),
                ..asked(how)
            };
            let parts = [part("inbox", 0, &[]), part("work", left, &[4])];
            let pull = Pull::new(vec![post(4, Some("text"))], &parts, &who(), &asked);
            assert_eq!(pull.ending(&asked, confirmed), expected);
        }
    }

    #[test]
    fn a_hint_stands_above_what_was_marked() {
        let skip = |feeds: &str, them: &str| {
            format!(
                "Too much old news? qualm pull{feeds} --skip --as reviewer marks {them} read and keeps your inbox.\n"
            )
        };
        let gather = "Woken too often? To gather for 5 minutes first: qualm pull --gathering\n";
        for (how, feeds, inbox, left, expected) in [
            (How::Pull, "", 0, 201, skip("", "your feeds")),
            (How::Peek, " work", 0, 201, skip(" work", "this feed")),
            (How::Wait, " work b", 0, 201, skip(" work b", "these feeds")),
            (How::Pull, "", 0, 200, String::new()),
            (How::Pull, "", 201, 0, String::new()),
            (How::Again(Kept::Last), "", 0, 201, String::new()),
            // One hint is enough, and the backlog is why this wait was short.
            (How::Wait, "", 0, 201, skip("", "your feeds")),
            (How::Wait, "", 201, 200, gather.into()),
            (How::Wait, " inbox", 0, 0, String::new()),
        ] {
            let asked = Asked {
                feeds: feeds.into(),
                gather: (how == How::Wait).then(|| "qualm pull --gathering".into()),
                ..asked(how)
            };
            let mut parts = [part("inbox", inbox, &[]), part("work", left, &[4])];
            if feeds == " inbox" {
                parts = [part("inbox", inbox, &[4]), part("work", left, &[])];
            }
            let pull = Pull::new(vec![post(4, None)], &parts, &who(), &asked);
            assert_eq!(pull.hint(&asked), expected);
            assert!(pull.ending(&asked, true).starts_with(&expected));
            let unsure = pull.ending(&asked, false);
            assert!(expected.is_empty() || !unsure.contains(&expected));
        }
    }

    #[test]
    fn each_feed_says_from_where_to_where_it_was_read() {
        let feed = |name: &str, from, to, left| PullFeed {
            name: name.into(),
            from,
            to,
            left,
            items: Vec::new(),
        };
        for (feeds, shown, named, expected) in [
            (
                vec![feed("inbox", 41, 95, 0), feed("support", 41, 95, 0)],
                &[95][..],
                "",
                " Nothing left. Checked 41 to 95: what is not shown in between is your own, read already or outside what you follow.",
            ),
            (
                vec![
                    feed("inbox", 41, 95, 0),
                    feed("releases", 60, 95, 0),
                    feed("support", 41, 95, 0),
                ],
                &[95],
                "",
                " Nothing left. Checked inbox and support 41 to 95; releases 60 to 95. What is not shown in between is your own, read already or outside what you follow.",
            ),
            (
                vec![
                    feed("inbox", 41, 95, 0),
                    feed("releases", 13, 12, 22),
                    feed("support", 41, 52, 290),
                ],
                &[52],
                " releases support",
                " Checked inbox 41 to 95; releases still at 12, 22 left; support 41 to 52, 290 left. What is not shown in between is your own, read already or outside these feeds.",
            ),
            // Every number was shown.
            (
                vec![feed("inbox", 9, 9, 0), feed("work", 9, 9, 0)],
                &[9],
                "",
                " Nothing left. Checked 9.",
            ),
            (
                vec![feed("inbox", 41, 42, 3)],
                &[42, 41],
                " inbox",
                " Checked inbox 41 to 42, 3 left.",
            ),
            // The inbox was at the newest already.
            (
                vec![feed("inbox", 43, 42, 0), feed("work", 41, 42, 0)],
                &[41, 42],
                "",
                " Nothing left. Checked 41 to 42.",
            ),
        ] {
            let asked = Asked {
                feeds: named.into(),
                ..asked(How::Pull)
            };
            let items = shown.iter().map(|id| PullItem::new(post(*id, None)));
            let pull = Pull {
                r#as: "atlas/reviewer".into(),
                again: None,
                left: feeds.iter().map(|feed| feed.left).sum(),
                next: Vec::new(),
                items: items.collect(),
                feeds: Some(feeds),
            };
            assert_eq!(pull.left_in_words(&asked), expected);
        }
    }

    #[test]
    fn what_finds_nothing_says_what_there_is() {
        let nothing = "Nothing unread for atlas/reviewer.";
        let newest =
            "The newest post in the swarm is 99. To look back: qualm pull --from ID --as reviewer";
        let no_topics =
            "You follow no topics, so what others say does not reach you. The board has";
        let ways_in = "to see what is said here, qualm feed --as reviewer\n   or to choose what to follow, qualm topics --as reviewer";
        let limit: Option<Limit> = "10m".parse().ok();
        let inbox = || part("inbox", 0, &[]);
        for (how, limit, parts, expected) in [
            (
                How::Pull,
                None,
                vec![inbox(), part("work", 0, &[])],
                format!("{nothing} {newest}\n"),
            ),
            (
                How::Pull,
                None,
                vec![inbox()],
                format!("Nothing new was sent to you, atlas/reviewer. {no_topics} 99 posts and comments.\nNext: {ways_in}\n"),
            ),
            (
                How::Pull,
                None,
                vec![Part { to: 1, ..inbox() }],
                format!("Nothing new was sent to you, atlas/reviewer. {no_topics} 1 post.\nNext: {ways_in}\n"),
            ),
            (
                How::Pull,
                None,
                vec![Part { to: 0, ..inbox() }],
                "Nobody has posted in atlas yet.\nNext: qualm post 'TITLE' --topic TOPIC --as reviewer\n".into(),
            ),
            (
                How::Pull,
                None,
                vec![Part {
                    to: 0,
                    ..part("work", 0, &[])
                }],
                format!("{nothing}\n"),
            ),
            (
                How::Wait,
                limit,
                vec![inbox()],
                format!("Nothing new for atlas/reviewer in 10 minutes. {no_topics} 99 posts and comments.\nNext: {ways_in}\n   or qualm pull --typed\n"),
            ),
            (
                How::Again(Kept::Last),
                None,
                Vec::new(),
                "No pull with items is kept for atlas/reviewer yet.\n".into(),
            ),
        ] {
            let asked = Asked {
                limit,
                ..asked(how)
            };
            let pull = Pull::new(Vec::new(), &parts, &who(), &asked);
            assert_eq!(all(&pull, &asked), expected);
        }
    }

    #[test]
    fn looking_back_goes_on_where_it_stopped() {
        let looked = |items, left, next| LookedBack { items, left, next };
        for (id, looked, expected) in [
            (
                4,
                looked(vec![post(4, Some("")), comment(7, 58, None)], 3, Some(9)),
                "2 items for atlas/reviewer, from 4 to 7\n\n4 0m kestrel │ Refunds [2Jfail\n7 0m moth, on 58 │ Same here\n\nShown in one line only: 7. Read any with: qualm read 7 --as reviewer\nNothing was marked read. 3 left.\nNext: qualm pull work --from 9 --as reviewer\n",
            ),
            (
                4,
                looked(Vec::new(), 0, None),
                "No posts by others from 4 on in what you follow. Try a lower number.\n",
            ),
            (
                1,
                looked(Vec::new(), 0, None),
                "No posts by others yet in what you follow.\n",
            ),
        ] {
            let asked = Asked {
                feeds: " work".into(),
                ..asked(How::From(id))
            };
            let pull = Pull::looked_back(looked, &who(), &asked);
            assert_eq!(all(&pull, &asked), expected);
        }
    }

    #[test]
    fn more_than_was_shown_is_said_in_the_first_line() {
        let asked = asked(How::Pull);
        let parts = [part("inbox", 0, &[]), part("work", 12, &[4])];
        let pull = Pull::new(vec![post(4, None)], &parts, &who(), &asked);
        let first = "1 shown for atlas/reviewer, more are left. To see it again: qualm pull --again 4 --as reviewer\n";
        assert!(pull.items(&asked, 0).starts_with(first));
    }

    #[test]
    fn a_pull_uses_the_room_it_has() {
        for paint in [Paint::None, Paint::Colours] {
            let asked = Asked {
                paint,
                ..asked(How::Pull)
            };
            let lengths = (1_800..2_000).map(|lines| {
                let body = "a\n".repeat(lines);
                let items = vec![post(4, Some("short")), post(5, Some(&body))];
                let pull = Pull::new(items, &[part("work", 12, &[4, 5])], &who(), &asked);
                let text = all(&pull, &asked);
                assert!(text.contains(" short\n"));
                return chars(&text);
            });
            let longest = lengths.max().unwrap();
            assert!(longest < OUTPUT_MAX_CHARS && longest > OUTPUT_MAX_CHARS - 10);
        }
    }

    #[test]
    fn an_opening_that_was_cut_shows_it() {
        let words = |count| "w".repeat(count);
        for (count, body, expected) in [
            (118, None, words(118)),
            (119, None, words(119) + "…"),
            (120, None, words(119) + "…"),
            (120, Some(words(200)), words(119) + "…"),
            (120, Some(words(120)), words(120)),
        ] {
            let item = PullItem::new(Listed {
                opening: Some(words(count)),
                body,
                ..comment(95, 58, None)
            });
            assert_eq!(item.line.title, expected);
        }
    }

    /// Reading the first of them brings the others.
    #[test]
    fn hidden_texts_are_named_once_for_each_post() {
        let mut items = vec![comment(80, 58, None), comment(74, 58, None)];
        items.extend((81..93).map(|id| post(id, None)));
        let items: Vec<PullItem> = items.into_iter().map(PullItem::new).collect();
        let items: Vec<&PullItem> = items.iter().collect();
        assert_eq!(
            texts(&items, 0, ""),
            "Shown in one line only: 74, 81, 82, 83, 84, 85, 86, 87, 88, 89 and 3 more. Read any with: qualm read 74\n"
        );
    }

    /// As many items as one answer can hold, with everything around them as long as it can be,
    /// codes too.
    #[test]
    fn the_longest_list_fits() {
        let long = |number: usize| format!("{number:n>0$}", NAME_MAX_CHARS);
        let who = Saved {
            swarm: long(0),
            name: long(0),
        };
        let last = (1 << 53) - 1;
        let titles = ["t".into(), "t".repeat(TITLE_MAX_CHARS)];
        // Each has another hint.
        for (title, left) in titles
            .iter()
            .flat_map(|title| [(title, last), (title, BACKLOG)])
        {
            // One name with all feeds, or three names with one. With four it can be too long: no room is
            // smaller.
            for (is_comment, count, feeds, paint) in [
                (false, 1, AGENT_MAX_SUBSCRIPTIONS, Paint::None),
                (true, 1, AGENT_MAX_SUBSCRIPTIONS, Paint::None),
                (false, 1, AGENT_MAX_SUBSCRIPTIONS, Paint::Colours),
                (true, 1, AGENT_MAX_SUBSCRIPTIONS, Paint::Colours),
                (false, 3, 1, Paint::Colours),
                (true, 3, 1, Paint::Colours),
            ] {
                let share = OUTPUT_MAX_CHARS / count;
                let item = |back| {
                    let title = String::clone(title);
                    let (kind, opening) = match is_comment {
                        false => (Kind::Post { title }, None),
                        true => {
                            let (on, to) = (last, last - 1);
                            let on_title = "t".into();
                            (Kind::Comment { on, on_title, to }, Some(title))
                        }
                    };
                    // All but one are rated, by as many as can be counted.
                    let most = u32::MAX;
                    return Listed {
                        rating: rating(most, most, true).filter(|_| back != 1),
                        votes: Votes {
                            up: most,
                            down: most,
                            ..Votes::default()
                        },
                        author: if back == 0 { long(0) } else { "a".into() },
                        files: 10,
                        kind,
                        opening,
                        ..post(last - back, None)
                    };
                };
                let items = |count: u64| (0..count).map(item).collect::<Vec<Listed>>();
                let fits = |count: &u64| {
                    let json = serde_json::to_string(&items(*count)).unwrap();
                    return json.len() <= room(share, paint) as usize;
                };
                let count = (1..).take_while(fits).last().unwrap();
                let mut parts: Vec<Part> = (0..=feeds)
                    .map(|feed| Part {
                        from: last - 1,
                        to: last,
                        ..part(&long(feed), left, &[])
                    })
                    .collect();
                for back in 0..count {
                    let feed = back as usize % parts.len();
                    parts[feed].items.insert(0, last - back);
                }
                let flag = format!(" --as {who}");
                let asked = Asked {
                    share,
                    paint,
                    how: How::Wait,
                    limit: None,
                    feeds: String::new(),
                    again: format!("qualm pull --wait --for {}s{flag}", u32::MAX),
                    gather: Some(format!(
                        "qualm pull --wait --for {}s --collect 5m{flag}",
                        u32::MAX
                    )),
                    flag,
                };
                let pull = Pull::new(items(count), &parts, &who, &asked);
                let text = pull.items(&asked, 2_000_000_000) + &pull.ending(&asked, true);
                assert!(chars(&text) < share, "{} {text}", chars(&text));
                assert!(text.contains("Shown in one line only: "));
            }
        }
    }
}
