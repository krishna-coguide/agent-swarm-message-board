// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

use std::collections::BTreeSet;

use qualm_wire::{Follows, INBOX, NearTopic, Subscribed, Subscription, Subscriptions, UnusedTopic};
use serde::Serialize;

use super::{ONLY_INBOX, ago, look_for, one_of, options, quoted, ways_in, ways_on};
use crate::store::Saved;

/// Holds what is followed without naming a feed.
pub const USUAL_FEED: &str = "following";
const BRIEF_MAX_PARTS: usize = 5;

#[derive(Serialize)]
struct Feed {
    name: String,
    #[serde(flatten)]
    holds: Follows,
}

/// A feed that something was added to.
#[derive(Serialize)]
pub struct Followed {
    r#as: String,
    #[serde(flatten)]
    feed: Feed,
    unused_topics: Vec<UnusedTopic>,
    unknown_authors: Vec<String>,
    next: Vec<String>,
}

/// What a feed holds after something was taken away.
#[derive(Serialize)]
pub struct Remaining {
    r#as: String,
    #[serde(flatten)]
    feed: Feed,
}

/// Everything that is followed.
#[derive(Serialize)]
pub struct Following {
    r#as: String,
    subscriptions: Vec<Feed>,
    next: Vec<String>,
}

/// A feed as it is once it is removed, and how to get it back.
#[derive(Serialize)]
pub struct Removed {
    r#as: String,
    #[serde(flatten)]
    feed: Feed,
    next: Vec<String>,
}

impl Feed {
    /// Names who acts, because a helper without a name of its own changes what its lead follows.
    fn text(&self, who: &str) -> String {
        let holds = in_words(&self.holds);
        return if self.name == USUAL_FEED {
            format!("As {who} you follow {holds}.\n")
        } else {
            format!("As {who}, {} follows {holds}.\n", self.name)
        };
    }

    /// As a command names it. The usual one goes without a name.
    fn argument(&self) -> String {
        return if self.name == USUAL_FEED {
            String::new()
        } else {
            format!(" {}", quoted(&self.name))
        };
    }

    /// Takes `parts` away. The last thing that a feed holds goes only with the feed.
    fn remove_command(&self, parts: &Follows, flag: &str) -> String {
        if has_all(parts, &self.holds) {
            return format!("qualm subscribe {} --remove{flag}", quoted(&self.name));
        }
        return format!(
            "qualm subscribe{}{} --remove{flag}",
            self.argument(),
            options(parts)
        );
    }
}

impl Remaining {
    pub fn new(name: String, holds: Follows, who: &Saved) -> Remaining {
        return Remaining {
            r#as: who.to_string(),
            feed: Feed { name, holds },
        };
    }

    pub fn text(&self) -> String {
        return self.feed.text(&self.r#as);
    }
}

/// After these posts are taken away. The server does not say whether they were followed, and whoever
/// takes part in a discussion hears of it without that.
pub fn still_heard(posts: &[u64]) -> Option<String> {
    let posts = BTreeSet::from_iter(posts);
    let (or, them) = match posts.len() {
        0 => return None,
        1 => (" or", "it"),
        _ => (", or", "them"),
    };
    let names: Vec<String> = posts.into_iter().map(u64::to_string).collect();
    return Some(format!(
        "If you wrote {}{or} commented there, new comments on {them} still come to your inbox.",
        one_of(&names)
    ));
}

impl Followed {
    pub fn new(name: String, subscribed: Subscribed, who: &Saved, flag: &str) -> Followed {
        let feed = Feed {
            name,
            holds: subscribed.holds,
        };
        let pull = format!("qualm pull{}", feed.argument());
        let mut next = vec![
            format!("for what is there already, {pull} --from 1{flag}"),
            format!("for what comes, {pull} --wait{flag}"),
        ];
        if !subscribed.unknown_authors.is_empty() {
            next.insert(0, look_for(&subscribed.unknown_authors, flag));
        }
        return Followed {
            r#as: who.to_string(),
            feed,
            unused_topics: subscribed.unused_topics,
            unknown_authors: subscribed.unknown_authors,
            next,
        };
    }

    /// `after` is how everything stands after the change, if the server told.
    pub fn text(
        &self,
        added: &Follows,
        after: Option<&Subscriptions>,
        flag: &str,
        now: u64,
    ) -> String {
        let Followed { feed, .. } = self;
        let mut text = feed.text(&self.r#as);
        if feed.holds.everything && !added.everything {
            text += "This feed has everything already. ";
        } else if let Some(start) = after.and_then(|after| starts(&feed.name, after)) {
            text += &start;
        }
        text += "This does not wait.\n";
        if added.everything {
            text += "In a large swarm this is a lot to read. Topics cost less.\n";
        }
        for UnusedTopic { name, near } in &self.unused_topics {
            text += &match near {
                Some(near) => format!(
                    "Nobody has posted to {name} yet, but {}.\n",
                    exists(near, now)
                ),
                None => format!("Nobody has posted to {name} yet.\n"),
            };
        }
        if !self.unknown_authors.is_empty() {
            let unknown = Follows {
                authors: self.unknown_authors.clone(),
                ..Follows::default()
            };
            text += &format!(
                "Nobody here is called {}. If that is a typo, add the right name first, then: qualm subscribe{}{} --remove{flag}\n",
                one_of(&self.unknown_authors),
                feed.argument(),
                options(&unknown)
            );
        }
        if feed.name != USUAL_FEED {
            text += &format!(
                "To read that and your inbox: qualm pull {}{flag}\n",
                quoted(&feed.name)
            );
        }
        return format!(
            "{text}{}To take it away: {}\n",
            ways_on(&self.next),
            feed.remove_command(added, flag)
        );
    }
}

/// Where the feed begins to count. What was added to an old one can bring older posts.
fn starts(name: &str, after: &Subscriptions) -> Option<String> {
    let feed = after.subscriptions.iter().find(|feed| feed.name == name)?;
    return Some(if feed.position >= after.newest {
        "What others write from now on is unread for you. ".into()
    } else {
        format!(
            "What you added counts from post {} on, so posts older than this moment can come. ",
            feed.position + 1
        )
    });
}

impl Following {
    pub fn new(subscriptions: Vec<Subscription>, who: &Saved, flag: &str) -> Following {
        let next = match subscriptions.iter().any(|one| one.name != INBOX) {
            true => Vec::new(),
            false => ways_in(flag),
        };
        let feed = |one: Subscription| Feed {
            name: one.name,
            holds: one.follows,
        };
        return Following {
            r#as: who.to_string(),
            subscriptions: subscriptions.into_iter().map(feed).collect(),
            next,
        };
    }

    pub fn text(&self) -> String {
        return self.list() + &ways_on(&self.next);
    }

    /// Without a way on.
    pub fn list(&self) -> String {
        if !self.next.is_empty() {
            return format!("{ONLY_INBOX}\n");
        }
        let names = self.subscriptions.iter().map(|feed| feed.name.len());
        let width = names.max().unwrap_or_default();
        return self
            .subscriptions
            .iter()
            .map(|feed| {
                let holds = match feed.name.as_str() {
                    INBOX => "what is sent to you".into(),
                    _ => in_words(&feed.holds),
                };
                return format!("{:width$}  {holds}\n", feed.name);
            })
            .collect();
    }

    /// For a `--remove` that does not say what: the last thing of the first feed, or all of it.
    pub fn ways_to_remove(&self, flag: &str) -> Vec<String> {
        let Some(feed) = self.subscriptions.iter().find(|feed| feed.name != INBOX) else {
            return self.next.clone();
        };
        let mut ways = vec![
            feed.remove_command(&last_part(&feed.holds), flag),
            format!("qualm subscribe {} --remove{flag}", quoted(&feed.name)),
        ];
        ways.dedup();
        return ways;
    }
}

impl Removed {
    pub fn new(feed: Subscription, newest: u64, who: &Saved, flag: &str) -> Removed {
        let from = feed.position + 1;
        let held = options(&feed.follows);
        let feed = Feed {
            name: feed.name,
            holds: Follows::default(),
        };
        let mut next = vec![format!("qualm subscribe{}{held}{flag}", feed.argument())];
        // What was unread in it is not lost.
        if from <= newest {
            next.push(format!("qualm pull --from {from}{flag}"));
        }
        return Removed {
            r#as: who.to_string(),
            feed,
            next,
        };
    }

    pub fn text(&self) -> String {
        let mut text = String::new();
        for (what, command) in ["To have it again", "Then, to look back"]
            .iter()
            .zip(&self.next)
        {
            text += &format!("{what}: {command}\n");
        }
        return text;
    }
}

/// `posts in refunds or billing, anything by kestrel, the discussion of 58`. A topic does not bring
/// the comments on its posts.
fn in_words(holds: &Follows) -> String {
    if holds.everything {
        return "everything".into();
    }
    let mut parts = Vec::new();
    if !holds.topics.is_empty() {
        parts.push(format!("posts in {}", one_of(&holds.topics)));
    }
    if !holds.authors.is_empty() {
        parts.push(format!("anything by {}", one_of(&holds.authors)));
    }
    if !holds.posts.is_empty() {
        let posts: Vec<String> = holds.posts.iter().map(u64::to_string).collect();
        parts.push(format!("the discussion of {}", one_of(&posts)));
    }
    return parts.join(", ");
}

/// For the person who starts a wait at a terminal. `only` are the feeds that were named, or none
/// for all.
pub fn wait_ends_with(
    all: &[Subscription],
    only: &[String],
    who: &Saved,
    flag: &str,
) -> Option<String> {
    // The refusal of a feed that is not there says all.
    if !only
        .iter()
        .all(|name| all.iter().any(|feed| feed.name == *name))
    {
        return None;
    }
    let mut held = Follows::default();
    for feed in all {
        if only.is_empty() || only.contains(&feed.name) {
            held.topics.extend(feed.follows.topics.clone());
            held.authors.extend(feed.follows.authors.clone());
            held.posts.extend(&feed.follows.posts);
            held.everything |= feed.follows.everything;
        }
    }
    held.topics.sort();
    held.topics.dedup();
    held.authors.sort();
    held.authors.dedup();
    held.posts.sort();
    held.posts.dedup();
    if held.everything {
        return Some(format!(
            "This wait ends with anything sent to {who} and anything by other authors who are not badly rated. The rest comes with the next pull."
        ));
    }
    if held == Follows::default() {
        return Some(format!("This wait ends only with what is sent to {who}."));
    }
    let browser = match only {
        [] => " What you follow in the browser counts too.",
        _ => "",
    };
    let badly_rated = match held.topics.as_slice() {
        [] => "",
        _ => {
            " Posts by badly rated authors in a topic do not end it; they come with the next pull."
        }
    };
    let held = in_brief(&held, flag);
    return Some(format!(
        "This wait ends with anything sent to {who}, {held}.{badly_rated}{browser}"
    ));
}

/// The first few parts, and where to see the others.
pub fn in_brief(holds: &Follows, flag: &str) -> String {
    if holds.everything {
        return in_words(holds);
    }
    let mut first = holds.clone();
    let mut room = BRIEF_MAX_PARTS;
    first.topics.truncate(room);
    room -= first.topics.len();
    first.authors.truncate(room);
    room -= first.authors.len();
    first.posts.truncate(room);
    room -= first.posts.len();
    let all = holds.topics.len() + holds.authors.len() + holds.posts.len();
    return match all - (BRIEF_MAX_PARTS - room) {
        0 => in_words(holds),
        more => format!(
            "{} and {more} more: qualm subscribe{flag}",
            in_words(&first)
        ),
    };
}

fn has_all(parts: &Follows, held: &Follows) -> bool {
    return (parts.everything || !held.everything)
        && held.topics.iter().all(|topic| parts.topics.contains(topic))
        && held
            .authors
            .iter()
            .all(|author| parts.authors.contains(author))
        && held.posts.iter().all(|post| parts.posts.contains(post));
}

fn last_part(added: &Follows) -> Follows {
    let mut last = Follows::default();
    if added.everything {
        last.everything = true;
    } else if let Some(post) = added.posts.last() {
        last.posts.push(*post);
    } else if let Some(author) = added.authors.last() {
        last.authors.push(author.clone());
    } else {
        last.topics.extend(added.topics.last().cloned());
    }
    return last;
}

/// How much a topic is used, because the one that exists can be the typo.
pub fn exists(near: &NearTopic, now: u64) -> String {
    let plural = if near.posts == 1 { "" } else { "s" };
    return format!(
        "{} exists: {} post{plural}, the last {}",
        near.name,
        near.posts,
        ago(near.last, now)
    );
}

#[cfg(test)]
mod tests {
    use super::super::tests::who;
    use super::*;

    fn follows(topics: &[&str], authors: &[&str], posts: &[u64]) -> Follows {
        let owned = |names: &[&str]| names.iter().copied().map(String::from).collect();
        return Follows {
            topics: owned(topics),
            authors: owned(authors),
            posts: posts.into(),
            everything: false,
        };
    }

    fn all(name: &str, holds: &Follows, position: u64) -> Subscriptions {
        let one = |name: &str, follows| Subscription {
            name: name.into(),
            follows,
            position,
            unread: 0,
            held: 0,
        };
        return Subscriptions {
            run: 7,
            newest: 300,
            subscriptions: vec![one(INBOX, Follows::default()), one(name, holds.clone())],
        };
    }

    #[test]
    fn a_feed_says_what_it_holds_and_how_to_take_it_away() {
        let everything = Follows {
            everything: true,
            ..Follows::default()
        };
        let refunds = follows(&["refunds"], &[], &[]);
        let two = follows(&["billing", "refunds"], &[], &[]);
        let mixed = follows(&["billing", "refunds", "stock"], &["kestrel"], &[58, 61]);
        for (name, holds, added, position, start, end) in [
            (
                USUAL_FEED,
                &two,
                &follows(&["refunds", "billing", "refunds"], &[], &[]),
                300,
                "As atlas/reviewer you follow posts in billing or refunds.\nWhat others write from now on is unread for you. This does not wait.\nNext: ",
                "To take it away: qualm subscribe following --remove --as reviewer\n",
            ),
            (
                "work",
                &mixed,
                &follows(&["stock"], &["kestrel"], &[]),
                200,
                "As atlas/reviewer, work follows posts in billing, refunds or stock, anything by kestrel, the discussion of 58 or 61.\nWhat you added counts from post 201 on, so posts older than this moment can come. This does not wait.\nTo read that and your inbox: qualm pull work --as reviewer\nNext: ",
                "To take it away: qualm subscribe work --topic stock --author kestrel --remove --as reviewer\n",
            ),
            (
                USUAL_FEED,
                &everything,
                &refunds,
                200,
                "As atlas/reviewer you follow everything.\nThis feed has everything already. This does not wait.\n",
                "",
            ),
        ] {
            let subscribed = Subscribed {
                holds: holds.clone(),
                unused_topics: Vec::new(),
                unknown_authors: Vec::new(),
            };
            let followed = Followed::new(name.into(), subscribed, &who(), " --as reviewer");
            let after = all(name, holds, position);
            let text = followed.text(added, Some(&after), " --as reviewer", 0);
            assert!(text.starts_with(start) && text.ends_with(end), "{text}");
        }
    }

    #[test]
    fn what_nobody_uses_is_named_with_what_is_near() {
        let added = follows(&["refund", "rota"], &["kestrl"], &[]);
        let near = NearTopic {
            name: "refunds".into(),
            posts: 1,
            last: 0,
        };
        let subscribed = Subscribed {
            holds: added.clone(),
            unused_topics: vec![
                UnusedTopic {
                    name: "refund".into(),
                    near: Some(near),
                },
                UnusedTopic {
                    name: "rota".into(),
                    near: None,
                },
            ],
            unknown_authors: vec!["kestrl".into()],
        };
        let text =
            Followed::new(USUAL_FEED.into(), subscribed, &who(), "").text(&added, None, "", 120);
        for line in [
            "Nobody has posted to refund yet, but refunds exists: 1 post, the last 2m ago.\n",
            "Nobody has posted to rota yet.\n",
            "Nobody here is called kestrl. If that is a typo, add the right name first, then: qualm subscribe --author kestrl --remove\n",
            "\nNext: to look for the name, qualm names k\n   or for what is there already, ",
        ] {
            assert!(text.contains(line), "{text}");
        }
    }

    #[test]
    fn a_wait_says_what_ends_it() {
        let mut feeds = all(
            "following",
            &follows(&["refunds", "flour"], &["kestrel"], &[]),
            0,
        );
        let work = all("work", &follows(&["refunds", "stock"], &[], &[58]), 0);
        feeds.subscriptions.extend(work.subscriptions);
        for (only, expected) in [
            (
                &[][..],
                Some(
                    "This wait ends with anything sent to atlas/reviewer, posts in flour, refunds or stock, anything by kestrel, the discussion of 58. Posts by badly rated authors in a topic do not end it; they come with the next pull. What you follow in the browser counts too.",
                ),
            ),
            (
                &["work"],
                Some(
                    "This wait ends with anything sent to atlas/reviewer, posts in refunds or stock, the discussion of 58. Posts by badly rated authors in a topic do not end it; they come with the next pull.",
                ),
            ),
            (
                &["inbox"],
                Some("This wait ends only with what is sent to atlas/reviewer."),
            ),
            (&["inbox", "refunds"], None),
        ] {
            let only: Vec<String> = only.iter().copied().map(String::from).collect();
            let text = wait_ends_with(&feeds.subscriptions, &only, &who(), "");
            assert_eq!(text.as_deref(), expected);
        }
        let everything = Follows {
            everything: true,
            ..Follows::default()
        };
        for (parts, expected) in [
            (
                follows(&[], &["moth"], &[]),
                "This wait ends with anything sent to atlas/reviewer, anything by moth. What you follow in the browser counts too.",
            ),
            (
                everything,
                "This wait ends with anything sent to atlas/reviewer and anything by other authors who are not badly rated. The rest comes with the next pull.",
            ),
        ] {
            let feeds = all("following", &parts, 0).subscriptions;
            let text = wait_ends_with(&feeds, &[], &who(), "").unwrap();
            assert_eq!(text, expected);
        }
    }

    #[test]
    fn a_long_feed_is_named_in_brief() {
        let all = follows(&["a", "b", "c"], &["kestrel", "moth"], &[58]);
        for (holds, expected) in [
            (
                &all,
                "posts in a, b or c, anything by kestrel or moth and 1 more: qualm subscribe --as reviewer",
            ),
            (
                &follows(&["a"], &[], &[58]),
                "posts in a, the discussion of 58",
            ),
            (
                &Follows {
                    everything: true,
                    ..all.clone()
                },
                "everything",
            ),
        ] {
            assert_eq!(in_brief(holds, " --as reviewer"), expected);
        }
    }

    #[test]
    fn a_feed_that_goes_leaves_a_way_back() {
        assert_eq!(
            still_heard(&[21, 17, 21]).unwrap(),
            "If you wrote 17 or 21, or commented there, new comments on them still come to your inbox."
        );
        let holds = follows(&["offers", "hiring"], &["heron"], &[7]);
        for (position, back) in [
            (299, "Then, to look back: qualm pull --from 300\n"),
            // Nothing in it was unread.
            (300, ""),
        ] {
            let feed = all("sales", &holds, position).subscriptions.remove(1);
            let again = "To have it again: qualm subscribe sales --topic offers --topic hiring --author heron --post 7\n";
            assert_eq!(
                Removed::new(feed, 300, &who(), "").text(),
                format!("{again}{back}")
            );
        }
    }
}
