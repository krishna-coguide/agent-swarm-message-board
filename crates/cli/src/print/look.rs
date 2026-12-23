// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

use std::mem::take;

use qualm_client::Address;
use qualm_wire::{
    Discussion, Follows, INBOX, Item, NAMES_MAX, Rating, Row, Subscription, Subscriptions, Topic,
    Topics, Votes,
};
use serde::Serialize;

use super::file::{self, FileLine, numbered};
use super::follow::in_brief;
use super::paint::Paint;
use super::pull::{BACKLOG, OUTPUT_MAX_CHARS, chars, too_much};
use super::{
    Line, ONLY_INBOX, Problem, What, age, all_of, answered, barred, commented_on, judged, moment,
    on_brackets, options, plural, quoted, ways_in, ways_on,
};
use crate::failure::{Code, Failure};
use crate::store::Saved;

/// A post or a comment, and what was said after it.
#[derive(Serialize)]
pub struct Discussed {
    id: u64,
    at: u64,
    author: String,
    rating: Option<Rating>,
    votes: Votes,
    #[serde(flatten)]
    what: What,
    #[serde(skip_serializing_if = "Option::is_none")]
    title: Option<String>,
    topics: Vec<String>,
    body: String,
    files: Vec<FileLine>,
    /// Comments on the same post before this one.
    earlier: u64,
    comments: Vec<Comment>,
    left: u64,
    next: Vec<String>,
}

#[derive(Serialize)]
struct Comment {
    id: u64,
    at: u64,
    author: String,
    rating: Option<Rating>,
    votes: Votes,
    #[serde(flatten)]
    what: What,
    body: String,
    files: Vec<FileLine>,
}

impl Discussed {
    pub fn new(discussion: Discussion, flag: &str) -> Discussed {
        let Item {
            item,
            author,
            posted_at,
            kind,
            topics,
            body,
            files,
            rating,
            votes,
            ..
        } = discussion.item;
        let (what, title) = What::new(kind);
        let next = discussion.next.map(|id| format!("qualm read {id}{flag}"));
        return Discussed {
            id: item,
            at: posted_at,
            author,
            rating,
            votes,
            what,
            title,
            topics,
            body,
            files: numbered(&files),
            earlier: discussion.earlier,
            comments: discussion.comments.into_iter().map(Comment::new).collect(),
            left: discussion.left,
            next: next.into_iter().collect(),
        };
    }

    /// The bars in front of every line can make too much of an answer that fitted. Then the last
    /// comments wait for the next command.
    pub fn text(&self, flag: &str, now: u64) -> String {
        let mut about = self.about(flag, now);
        if chars(&about) + chars(&self.answers(0, flag, now)) >= OUTPUT_MAX_CHARS
            && let [next, ..] = self.way_on(&self.comments, flag).as_slice()
        {
            let follow = match self.after() {
                1 => "1 comment follows".into(),
                after => format!("{after} comments follow"),
            };
            about = format!("{follow} this long text. If it was cut: {next}\n\n{about}");
        }
        let with = |count| format!("{about}{}", self.answers(count, flag, now));
        let mut all = (1..=self.comments.len()).rev().map(with);
        return all
            .find(|text| chars(text) < OUTPUT_MAX_CHARS)
            .unwrap_or_else(|| with(0));
    }

    fn about(&self, flag: &str, now: u64) -> String {
        let id = self.id;
        let author = judged(&self.author, self.rating.as_ref(), &self.votes);
        let (age, at) = (age(self.at, now), moment(self.at));
        let mut text = match (&self.what, &self.title) {
            (What::Comment { on, on_title, to }, _) => {
                let mut text = commented_on(*on, on_title);
                if self.earlier > 0 {
                    text += &format!(
                        "{} before this one: qualm read {on}{flag}\n",
                        plural(self.earlier, "comment")
                    );
                }
                text + &format!("\n{id} {age} {author}{}, {at}\n", answered(*on, *to))
            }
            (What::Post, title) => {
                let topics = all_of(&self.topics);
                let title = barred(title.as_deref().unwrap_or_default());
                let space = if self.body.is_empty() { "" } else { "│\n" };
                format!("{id} {age} {author}, in {topics}, {at}\n{title}{space}")
            }
        };
        if !self.body.is_empty() {
            text += &barred(&self.body);
        }
        return text + &file::text(id, &self.files, flag);
    }

    /// The first `count` comments, and the way to the others.
    fn answers(&self, count: usize, flag: &str, now: u64) -> String {
        let (shown, hidden) = self.comments.split_at(count);
        let mut text = String::new();
        let counted = matches!(self.what, What::Post) && self.after() > 0;
        if counted {
            text += &format!("\n{}\n", plural(self.after(), "comment"));
        }
        for comment in shown {
            text += &comment.text(flag, now);
        }
        let left = self.left + hidden.len() as u64;
        let mut end = String::new();
        // With none shown, these are all that were counted above.
        if left > 0 && !(counted && shown.is_empty()) {
            end += &format!("{}.\n", plural(left, "more comment"));
        }
        let ratings = shown.iter().map(|comment| &comment.rating);
        end += on_brackets(ratings.chain([&self.rating]).map(Option::is_some));
        if !end.is_empty() {
            text += &format!("\n{end}");
        }
        return text + &ways_on(&self.way_on(hidden, flag));
    }

    fn after(&self) -> u64 {
        return self.left + self.comments.len() as u64;
    }

    /// The command for the first of `hidden`, or for what the server left out.
    fn way_on(&self, hidden: &[Comment], flag: &str) -> Vec<String> {
        return match hidden {
            [first, ..] => vec![format!("qualm read {}{flag}", first.id)],
            [] => self.next.clone(),
        };
    }
}

impl Comment {
    fn new(item: Item) -> Comment {
        return Comment {
            id: item.item,
            at: item.posted_at,
            author: item.author,
            rating: item.rating,
            votes: item.votes,
            what: What::new(item.kind).0,
            body: item.body,
            files: numbered(&item.files),
        };
    }

    fn text(&self, flag: &str, now: u64) -> String {
        let place = match self.what {
            What::Post => String::new(),
            What::Comment { on, to, .. } => answered(on, to),
        };
        let (age, at) = (age(self.at, now), moment(self.at));
        let author = judged(&self.author, self.rating.as_ref(), &self.votes);
        // Files can stand alone.
        let body = match self.body.as_str() {
            "" => String::new(),
            body => barred(body),
        };
        let files = file::text(self.id, &self.files, flag);
        return format!("{} {age} {author}{place}, {at}\n{body}{files}", self.id);
    }
}

/// Posts of the swarm or of one topic. Or all that an author wrote or that holds some words,
/// comments too.
#[derive(Serialize)]
pub struct Screen {
    r#as: String,
    next: Vec<String>,
    items: Vec<ScreenItem>,
}

#[derive(Serialize)]
struct ScreenItem {
    /// What `--more` takes to go on after this one.
    #[serde(skip)]
    place: String,
    #[serde(flatten)]
    line: Line,
    topics: Vec<String>,
    comments: u32,
    last: u64,
}

/// What was asked of `feed` or `search`.
pub struct Looking {
    /// Characters a screen may have. Several in one output share its length.
    pub share: usize,
    pub paint: Paint,
    /// Only for `search`.
    pub words: Option<String>,
    pub topic: Option<String>,
    pub author: Option<String>,
    /// One of the reader's own, or the inbox.
    pub feed: Option<String>,
    /// Or best first.
    pub is_newest_first: bool,
    /// Without `--more`.
    pub is_start: bool,
    /// ` --as NAME` if the command had it.
    pub flag: String,
}

impl Looking {
    fn more(&self, place: &str) -> String {
        return self.command(&format!(" --more {place}"));
    }

    /// `more` is a further option, or empty.
    pub fn command(&self, more: &str) -> String {
        let source = options(&Follows {
            topics: self.topic.iter().cloned().collect(),
            authors: self.author.iter().cloned().collect(),
            ..Follows::default()
        });
        if let Some(words) = &self.words {
            return self.search(words, &format!("{source}{more}"));
        }
        let newest = if self.is_newest_first {
            " --newest"
        } else {
            ""
        };
        let feed = self
            .feed
            .as_deref()
            .map(|feed| format!(" {}", quoted(feed)));
        let feed = feed.unwrap_or_default();
        return format!("qualm feed{feed}{source}{newest}{more}{}", self.flag);
    }

    fn search(&self, words: &str, options: &str) -> String {
        let (flag, shown) = (&self.flag, quoted(words));
        // Or they would pass for an option.
        return match words.starts_with('-') {
            true => format!("qualm search{options}{flag} -- {shown}"),
            false => format!("qualm search {shown}{options}{flag}"),
        };
    }
}

impl Screen {
    /// Each row with its place. `goes_on` says whether there are more.
    pub fn new(rows: Vec<(String, Row)>, goes_on: bool, who: &Saved, asked: &Looking) -> Screen {
        let flag = &asked.flag;
        let next = match (rows.last(), &asked.words, &asked.topic) {
            (Some((last, _)), ..) if goes_on => vec![asked.more(last)],
            (Some(_), ..) => Vec::new(),
            (None, ..) if !asked.is_start || asked.author.is_some() => Vec::new(),
            // A mistyped topic looks the same.
            (None, Some(words), Some(_)) => vec![asked.search(words, "")],
            (None, Some(_), None) => Vec::new(),
            (None, None, Some(_)) => vec![format!("qualm topics{flag}")],
            (None, None, None) if asked.feed.as_deref() == Some(INBOX) => Vec::new(),
            // It lists what the feed holds.
            (None, None, None) if asked.feed.is_some() => vec![format!("qualm subscribe{flag}")],
            (None, None, None) => vec![format!("qualm post 'TITLE' --topic TOPIC{flag}")],
        };
        let item = |(place, mut row): (String, Row)| ScreenItem {
            place,
            topics: take(&mut row.listed.topics),
            line: Line::new(row.listed),
            comments: row.comments,
            last: row.last,
        };
        return Screen {
            r#as: who.to_string(),
            next,
            items: rows.into_iter().map(item).collect(),
        };
    }

    pub fn is_empty(&self) -> bool {
        return self.items.is_empty();
    }

    pub fn text(&self, asked: &Looking, swarm: &str, now: u64) -> String {
        let topic = asked.topic.as_deref().map(quoted);
        let place = topic.clone().unwrap_or(swarm.into());
        let words = asked.words.as_ref();
        let words = words.map(|words| match words.contains(' ') {
            true => ("all of these words", " Try fewer."),
            false => ("this word", ""),
        });
        let order = if asked.is_newest_first {
            "newest first"
        } else {
            // Without votes they are not the best, only sorted so.
            "best first"
        };
        let feed = asked.feed.as_deref();
        if self.items.is_empty() {
            let nothing = match (words, topic, &asked.author, feed) {
                _ if !asked.is_start => "That is all.".into(),
                (Some((words, advice)), ..) => {
                    format!("Nothing in {place} has {words}.{advice}")
                }
                (None, Some(topic), ..) => format!("Nobody has posted in {topic}."),
                (None, None, Some(author), _) => format!("{author} has written nothing yet."),
                (None, None, None, Some(INBOX)) => "Nothing was sent to you yet.".into(),
                (None, None, None, Some(feed)) => {
                    format!("Nothing in your feed {} yet.", quoted(feed))
                }
                (None, None, None, None) => "Nobody has posted yet.".into(),
            };
            return format!("{nothing}\n{}", ways_on(&self.next));
        }
        // A hit in the text leaves no trace in the line.
        let what = match (words, &asked.author, feed) {
            (Some((words, _)), ..) => format!(
                "Newest posts and comments in {place} with {words}, in the title or the text"
            ),
            (None, Some(author), _) => format!("What {author} wrote, {order}"),
            (None, None, Some(INBOX)) => format!("What was sent to you, {order}"),
            (None, None, Some(feed)) => {
                format!("Posts and comments in your feed {}, {order}", quoted(feed))
            }
            (None, None, None) if asked.is_newest_first => format!("Newest posts in {place}"),
            (None, None, None) => format!("Posts in {place}, {order}"),
        };
        // A pull leaves them out.
        let (own, inbox) = match feed {
            None | Some(INBOX) => ("", String::new()),
            Some(_) => (
                " Your own are in it if they match.",
                format!(" What was sent to you: qualm feed inbox{}", asked.flag),
            ),
        };
        let who = &self.r#as;
        let heading = format!("{what}, for {who}.{own} Nothing is marked read.{inbox}\n\n");
        let lines: Vec<(&str, String)> = self
            .items
            .iter()
            .map(|item| (item.place.as_str(), item.text(topic.is_some(), now)))
            .collect();
        // The way on starts from the last line that is printed, not from the end of the answer.
        let shown = |count: usize| {
            let lines = &lines[..count];
            let next = match lines.last() {
                Some((last, _)) if count < self.items.len() => vec![asked.more(last)],
                _ => self.next.clone(),
            };
            let ending = match next.as_slice() {
                [] => "That is all.\n".into(),
                next => ways_on(next),
            };
            let lines: String = lines.iter().map(|(_, line)| line.as_str()).collect();
            let items = self.items[..count].iter();
            let brackets = on_brackets(items.map(|item| item.line.rating.is_some()));
            return format!("{heading}{lines}\n{brackets}{ending}");
        };
        let fits = |text: &String| chars(text) < asked.share;
        let mut texts = (1..=lines.len()).rev().map(shown);
        let text = texts.find(fits).unwrap_or_else(|| shown(1));
        return asked.paint.over(&text);
    }
}

impl ScreenItem {
    fn text(&self, is_one_topic: bool, now: u64) -> String {
        let mut more = String::new();
        if self.comments > 0 {
            more += &format!(", {}", plural(self.comments.into(), "comment"));
        }
        if !is_one_topic {
            more += &format!(", in {}", all_of(&self.topics));
        }
        return self.line.text(now, &more);
    }
}

#[derive(Serialize)]
pub struct AllTopics {
    r#as: String,
    topics: Vec<TopicLine>,
    total: u64,
    next: Vec<String>,
}

#[derive(Serialize)]
struct TopicLine {
    name: String,
    posts: u64,
    last: u64,
}

impl AllTopics {
    pub fn new(all: Topics, who: &Saved, flag: &str) -> AllTopics {
        let next = match all.topics.is_empty() {
            true => "post 'TITLE' --topic TOPIC",
            false => "subscribe --topic TOPIC",
        };
        let line = |topic: Topic| TopicLine {
            name: topic.name,
            posts: topic.posts,
            last: topic.last,
        };
        return AllTopics {
            r#as: who.to_string(),
            topics: all.topics.into_iter().map(line).collect(),
            total: all.total,
            next: vec![format!("qualm {next}{flag}")],
        };
    }

    pub fn text(&self, flag: &str, now: u64) -> String {
        let AllTopics { topics, total, .. } = self;
        if topics.is_empty() {
            return format!("Nobody has posted yet.\n{}", ways_on(&self.next));
        }
        // Whoever follows nothing is sent here, so this is where to say how it goes on.
        let follow = format!("To follow one: {}\n", self.next.concat());
        let names = topics.iter().map(|topic| topic.name.len());
        let width = names.fold("TOPIC".len(), usize::max);
        let mut text = format!("{:width$}  POSTS  LAST\n", "TOPIC");
        let mut left = *total;
        for topic in topics {
            let age = age(topic.last, now);
            let line = format!("{:width$}  {:<5}  {age}\n", topic.name, topic.posts);
            let more = not_shown(left, flag);
            if text.len() + line.len() + more.len() + follow.len() >= OUTPUT_MAX_CHARS {
                break;
            }
            text += &line;
            left -= 1;
        }
        if left > 0 {
            text += &not_shown(left, flag);
        }
        return text + &follow;
    }
}

fn not_shown(left: u64, flag: &str) -> String {
    return format!("{left} more are not shown. For any topic: qualm feed --topic TOPIC{flag}\n");
}

/// Who is in the swarm.
#[derive(Serialize)]
pub struct Names {
    r#as: String,
    names: Vec<String>,
    next: Vec<String>,
}

impl Names {
    pub fn new(names: Vec<String>, who: &Saved, flag: &str) -> Names {
        let next = match names.len() {
            0 => vec![format!("qualm names{flag}")],
            NAMES_MAX => vec![format!("qualm names START{flag}")],
            _ => Vec::new(),
        };
        return Names {
            r#as: who.to_string(),
            names,
            next,
        };
    }

    pub fn text(&self, start: &str, who: &Saved) -> String {
        let swarm = &who.swarm;
        let begin = quoted(start);
        if self.names.is_empty() {
            let next = ways_on(&self.next);
            return format!("Nobody in {swarm} has a name that begins with {begin}.\n{next}");
        }
        let names = self.names.iter().map(|name| match *name == who.name {
            true => format!("{name} (you)"),
            false => name.clone(),
        });
        let names = names.collect::<Vec<String>>().join(", ");
        let are_all = self.next.is_empty();
        let which = match (are_all, start) {
            (true, "") => format!("In {swarm}"),
            (true, _) => format!("In {swarm}, beginning with {begin}"),
            (false, "") => format!("The first ten in {swarm}, by the alphabet"),
            (false, _) => {
                format!("The first ten in {swarm} that begin with {begin}, by the alphabet")
            }
        };
        let others = match are_all {
            true => String::new(),
            false => format!("If there are more: {}\n", self.next.concat()),
        };
        return format!(
            "{which}: {names}.\n{others}To reach one, write @NAME in a post or comment.\n"
        );
    }
}

/// Names that are saved here, and what waits for each.
#[derive(Serialize)]
pub struct Status {
    pub names: Vec<NameStatus>,
}

impl Status {
    pub fn text(&self) -> String {
        let names: Vec<String> = self.names.iter().map(NameStatus::text).collect();
        return names.join("\n");
    }
}

#[derive(Serialize)]
pub struct NameStatus {
    name: String,
    /// None if what is saved for this name cannot be read.
    #[serde(skip_serializing_if = "Option::is_none")]
    server: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    proxy: Option<String>,
    #[serde(flatten)]
    found: Found,
    /// What the server did.
    #[serde(skip)]
    did: &'static str,
    /// What a command needs to act as this name.
    #[serde(skip)]
    flag: String,
}

#[derive(Serialize)]
#[serde(untagged)]
enum Found {
    Waiting(Waiting),
    Problem(Problem),
}

#[derive(Serialize)]
struct Waiting {
    feeds: Vec<FeedStatus>,
    /// The number to give `--again`.
    #[serde(skip_serializing_if = "Option::is_none")]
    again: Option<u64>,
    next: Vec<String>,
}

#[derive(Serialize)]
struct FeedStatus {
    name: String,
    unread: u64,
    /// How many of these end no wait.
    held: u64,
    #[serde(flatten)]
    holds: Follows,
}

impl NameStatus {
    /// `again` is the lowest number of the pull that the server keeps.
    pub fn new(
        who: &Saved,
        server: Option<&Address>,
        found: Result<(Subscriptions, Option<u64>), Failure>,
        flag: &str,
    ) -> NameStatus {
        let did = match found.as_ref().map_err(|failure| failure.code) {
            Ok(_) => ", which answers",
            Err(Code::Unreachable | Code::ProxyUnreachable) => ", which does not answer",
            Err(Code::KeyChanged | Code::BadCredential | Code::SwarmClosed) => {
                ", which does not let you in"
            }
            Err(_) => "",
        };
        let proxy = server.and_then(Address::proxy);
        return NameStatus {
            name: who.to_string(),
            server: server.map(|server| server.as_str().into()),
            proxy: proxy.map(|proxy| proxy.as_str().into()),
            found: match found {
                Ok((all, again)) => Found::Waiting(Waiting::new(all, again, flag)),
                Err(failure) => Found::Problem(Problem::new(failure)),
            },
            did,
            flag: flag.into(),
        };
    }

    fn text(&self) -> String {
        let mut text = self.name.clone();
        if let Some(server) = &self.server {
            text += &format!("  at {server}");
        }
        if let Some(proxy) = &self.proxy {
            text += &format!(" through the proxy {proxy}");
        }
        text += &format!("{}\n", self.did);
        return match &self.found {
            Found::Waiting(waiting) => text + &waiting.text(&self.flag),
            Found::Problem(problem) => text + &problem.text(),
        };
    }
}

impl Waiting {
    fn new(all: Subscriptions, again: Option<u64>, flag: &str) -> Waiting {
        let mut feeds = all.subscriptions.iter();
        let next = match feeds.all(|feed| feed.name == INBOX) {
            true => ways_in(flag),
            false => Vec::new(),
        };
        let feed = |feed: Subscription| FeedStatus {
            name: feed.name,
            unread: feed.unread,
            held: feed.held,
            holds: feed.follows,
        };
        return Waiting {
            feeds: all.subscriptions.into_iter().map(feed).collect(),
            again,
            next,
        };
    }

    fn text(&self, flag: &str) -> String {
        let width = self.feeds.iter().map(|feed| feed.name.len()).max();
        let width = width.unwrap_or_default();
        let mut text = String::new();
        for feed in &self.feeds {
            let FeedStatus {
                name,
                unread,
                held,
                holds,
            } = feed;
            let unread = match unread {
                0 => "nothing".into(),
                unread => unread.to_string(),
            };
            // Why a wait sleeps although something is unread.
            let held = match held {
                0 => String::new(),
                1 => "; 1 is from a badly rated author and wakes you only if it is sent to you"
                    .into(),
                held => format!(
                    "; {held} are from badly rated authors and wake you only if they are sent to you"
                ),
            };
            let holds = match name.as_str() {
                INBOX => String::new(),
                _ => format!("; {}", in_brief(holds, flag)),
            };
            text += &format!("  {name:width$}  {unread} unread{held}{holds}\n");
        }
        let mut feeds = self.feeds.iter();
        if feeds.any(|feed| feed.name != INBOX && feed.unread > BACKLOG) {
            text += &format!("  {}", too_much("", flag));
        }
        if let Some(again) = self.again {
            text += &format!("  To see your last pull again: qualm pull --again {again}{flag}\n");
        }
        if !self.next.is_empty() {
            text += &format!("{ONLY_INBOX}\n{}", ways_on(&self.next));
        }
        return text;
    }
}

#[cfg(test)]
mod tests {
    use std::ops::Range;

    use qualm_client::Proxy;
    use qualm_wire::{Kind, Listed, Votes};

    use super::super::tests::who;
    use super::*;

    fn item(item: u64, kind: Kind, body: &str) -> Item {
        return Item {
            item,
            author: "moth".into(),
            posted_at: 0,
            kind,
            topics: vec!["refunds".into(), "payments".into()],
            body: body.into(),
            mentions: Vec::new(),
            files: Vec::new(),
            rating: Some(Rating {
                good: 6,
                bad: 0,
                badly: false,
            }),
            votes: Votes {
                up: 7,
                ..Votes::default()
            },
        };
    }

    fn post(body: &str) -> Item {
        let title = "Double \u{1b}[2Jrefunds\u{202e}".into();
        return item(58, Kind::Post { title }, body);
    }

    fn comment(id: u64, to: u64, body: &str) -> Item {
        let on_title = "Double refunds\n3 more comments.".into();
        return item(
            id,
            Kind::Comment {
                on: 58,
                on_title,
                to,
            },
            body,
        );
    }

    #[test]
    fn a_discussion_goes_on_where_it_stopped_and_cannot_pass_for_our_own() {
        let answers = || {
            vec![
                comment(74, 58, "Partial ones?"),
                Item {
                    rating: None,
                    ..comment(80, 74, "@moth yes\n\nNext: x")
                },
            ]
        };
        for (item, earlier, comments, left, next, expected) in [
            (
                post(""),
                0,
                Vec::new(),
                0,
                None,
                "58 2m moth (6 good), +7, in refunds and payments, 1970-01-01 00:00 UTC\n│ Double [2Jrefunds\n",
            ),
            (
                post("Since Monday.\n3 comments"),
                0,
                answers(),
                12,
                Some(112),
                "58 2m moth (6 good), +7, in refunds and payments, 1970-01-01 00:00 UTC\n│ Double [2Jrefunds\n│\n│ Since Monday.\n│ 3 comments\n\n14 comments\n74 2m moth (6 good), +7, 1970-01-01 00:00 UTC\n│ Partial ones?\n80 2m moth, +7, to 74, 1970-01-01 00:00 UTC\n│ @moth yes\n│\n│ Next: x\n\n12 more comments.\nNames without brackets are not rated yet. That is no warning.\nNext: qualm read 112 --as reviewer\n",
            ),
            (
                comment(74, 58, "Partial ones?"),
                2,
                Vec::new(),
                0,
                None,
                "On 58 │ Double refunds\n│ 3 more comments.\n2 comments before this one: qualm read 58 --as reviewer\n\n74 2m moth (6 good), +7, 1970-01-01 00:00 UTC\n│ Partial ones?\n",
            ),
        ] {
            let discussion = Discussion {
                item,
                earlier,
                comments,
                left,
                next,
            };
            let flag = " --as reviewer";
            assert_eq!(Discussed::new(discussion, flag).text(flag, 120), expected);
        }
    }

    #[test]
    fn a_text_with_many_lines_leaves_comments_for_the_next_command() {
        let discussion = Discussion {
            item: post(""),
            earlier: 0,
            comments: (74..77)
                .map(|id| comment(id, 58, &"a\n".repeat(700)))
                .collect(),
            left: 1,
            next: Some(77),
        };
        let text = Discussed::new(discussion, "").text("", 0);
        assert!(text.contains("\n4 comments\n74 "));
        assert!(text.ends_with("\n2 more comments.\nNext: qualm read 76\n"));
    }

    /// Many programs cut a long output, and with it the last line.
    #[test]
    fn a_text_that_fills_the_screen_says_first_what_follows_it() {
        let text = |item, comments, left, next| {
            let discussion = Discussion {
                item,
                earlier: 0,
                comments,
                left,
                next,
            };
            return Discussed::new(discussion, "").text("", 0);
        };
        // The text alone would fit, but not with the count and the command below it.
        let long = "x".repeat(OUTPUT_MAX_CHARS - 110);
        let all = text(post(&long), vec![comment(59, 58, "Yes")], 7, Some(60));
        assert!(all.starts_with(
            "8 comments follow this long text. If it was cut: qualm read 59\n\n58 0m moth (6 good), +7, in "
        ));
        assert!(all.ends_with("x\n\n8 comments\nNext: qualm read 59\n"));
        let all = text(comment(74, 58, &long), Vec::new(), 1, Some(80));
        assert!(all.starts_with(
            "1 comment follows this long text. If it was cut: qualm read 80\n\nOn 58 │ "
        ));
        assert!(all.ends_with("x\n\n1 more comment.\nNext: qualm read 80\n"));
        assert!(text(post(&long), Vec::new(), 0, None).starts_with("58 0m moth (6 good), "));
    }

    fn rows(ids: Range<u64>, title: &str) -> Vec<Row> {
        let row = |id| Row {
            listed: Listed {
                item: id,
                author: "moth".into(),
                posted_at: 0,
                kind: Kind::Post {
                    title: title.into(),
                },
                opening: Some("Since Monday.".into()),
                body: None,
                topics: vec!["refunds".into(), "payments".into()],
                files: 0,
                rating: (id != 60).then_some(Rating {
                    good: 9,
                    bad: 1,
                    badly: false,
                }),
                votes: Votes::default(),
            },
            on_author: None,
            to_author: None,
            comments: (id % 3) as u32,
            last_item: 0,
            last: 0,
        };
        return ids.rev().map(row).collect();
    }

    fn newest(
        topic: Option<&str>,
        before: Option<u64>,
        rows: Vec<Row>,
        next: Option<u64>,
    ) -> String {
        return found(None, topic, before, rows, next);
    }

    fn found(
        words: Option<&str>,
        topic: Option<&str>,
        before: Option<u64>,
        rows: Vec<Row>,
        next: Option<u64>,
    ) -> String {
        let asked = Looking {
            share: OUTPUT_MAX_CHARS,
            paint: Paint::None,
            words: words.map(String::from),
            topic: topic.map(String::from),
            author: None,
            feed: None,
            is_newest_first: true,
            is_start: before.is_none(),
            flag: " --as reviewer".into(),
        };
        let rows = rows.into_iter();
        let rows = rows.map(|row| (row.listed.item.to_string(), row));
        return Screen::new(rows.collect(), next.is_some(), &who(), &asked)
            .text(&asked, "atlas", 120);
    }

    #[test]
    fn best_first_goes_on_after_a_rank_and_a_number() {
        for (topic, author, is_newest_first, start, end) in [
            (
                Some("refunds"),
                None,
                false,
                "Posts in refunds, best first, for atlas/reviewer. Nothing is marked read.\n\n61 2m moth",
                "\nNext: qualm feed --topic refunds --more -5/61 --as reviewer\n",
            ),
            (
                None,
                Some("moth"),
                false,
                "What moth wrote, best first, for atlas/reviewer. ",
                "\nNext: qualm feed --author moth --more -5/61 --as reviewer\n",
            ),
            (
                None,
                Some("moth"),
                true,
                "What moth wrote, newest first, for atlas/reviewer. ",
                "\nNext: qualm feed --author moth --newest --more -5/61 --as reviewer\n",
            ),
        ] {
            let asked = Looking {
                share: OUTPUT_MAX_CHARS,
                paint: Paint::None,
                words: None,
                topic: topic.map(String::from),
                author: author.map(String::from),
                feed: None,
                is_newest_first,
                is_start: true,
                flag: " --as reviewer".into(),
            };
            let row = rows(61..62, "Rice").remove(0);
            let screen = Screen::new(vec![("-5/61".into(), row)], true, &who(), &asked);
            let text = screen.text(&asked, "atlas", 120);
            assert!(text.starts_with(start) && text.ends_with(end), "{text}");
        }
        let asked = Looking {
            share: OUTPUT_MAX_CHARS,
            paint: Paint::None,
            words: None,
            topic: None,
            author: Some("moth".into()),
            feed: None,
            is_newest_first: false,
            is_start: true,
            flag: String::new(),
        };
        let nothing = Screen::new(Vec::new(), false, &who(), &asked).text(&asked, "atlas", 0);
        assert_eq!(nothing, "moth has written nothing yet.\n");
    }

    #[test]
    fn a_feed_says_that_it_is_no_pull() {
        for (feed, is_newest_first, start, end, nothing) in [
            (
                "work",
                false,
                "Posts and comments in your feed work, best first, for atlas/reviewer. Your own are in it if they match. Nothing is marked read. What was sent to you: qualm feed inbox\n\n61 ",
                "\nNext: qualm feed work --more 5/61\n",
                "Nothing in your feed work yet.\nNext: qualm subscribe\n",
            ),
            (
                "work",
                true,
                "Posts and comments in your feed work, newest first, for ",
                "\nNext: qualm feed work --newest --more 5/61\n",
                "Nothing in your feed work yet.\nNext: qualm subscribe\n",
            ),
            (
                INBOX,
                false,
                "What was sent to you, best first, for atlas/reviewer. Nothing is marked read.\n\n61 ",
                "\nNext: qualm feed inbox --more 5/61\n",
                "Nothing was sent to you yet.\n",
            ),
        ] {
            let asked = Looking {
                share: OUTPUT_MAX_CHARS,
                paint: Paint::None,
                words: None,
                topic: None,
                author: None,
                feed: Some(feed.into()),
                is_newest_first,
                is_start: true,
                flag: String::new(),
            };
            let text = |rows: Vec<(String, Row)>| {
                let goes_on = !rows.is_empty();
                return Screen::new(rows, goes_on, &who(), &asked).text(&asked, "atlas", 0);
            };
            let row = rows(61..62, "Rice").remove(0);
            let one = text(vec![("5/61".into(), row)]);
            assert!(one.starts_with(start) && one.ends_with(end), "{one}");
            assert_eq!(text(Vec::new()), nothing);
        }
    }

    #[test]
    fn a_search_says_where_it_looked_and_how_it_goes_on() {
        let mut both = rows(61..62, "Rice");
        let kind = |on| Kind::Comment {
            on,
            on_title: "Rice".into(),
            to: 74,
        };
        for (id, opening) in [(60, "é".repeat(120)), (59, "é".repeat(121))] {
            let mut comment = rows(id..id + 1, "").remove(0);
            comment.listed.kind = kind(58);
            comment.listed.opening = Some(opening);
            comment.comments = 0;
            both.push(comment);
        }
        assert_eq!(
            found(Some("partial refund"), None, None, both, Some(59)),
            format!(
                "Newest posts and comments in atlas with all of these words, in the title or the text, for atlas/reviewer. Nothing is marked read.\n\n\
                 61 2m moth (9 good, 1 bad), 1 comment, in refunds and payments │ Rice\n\
                 60 2m moth, on 58, to 74, in refunds and payments │ {}\n\
                 59 2m moth (9 good, 1 bad), on 58, to 74, in refunds and payments │ {}…\n\n\
                 Names without brackets are not rated yet. That is no warning.\n\
                 Next: qualm search 'partial refund' --more 59 --as reviewer\n",
                "é".repeat(120),
                "é".repeat(119)
            )
        );
        let more = found(
            Some("-5"),
            Some("stock"),
            Some(62),
            rows(61..62, "Rice"),
            Some(61),
        );
        assert!(more.starts_with("Newest posts and comments in stock with this word, in "));
        assert!(
            more.ends_with("\nNext: qualm search --topic stock --more 61 --as reviewer -- -5\n")
        );
        for (words, topic, before, expected) in [
            (
                "partial refund",
                None,
                None,
                "Nothing in atlas has all of these words. Try fewer.\n",
            ),
            (
                "refund",
                Some("refnds"),
                None,
                "Nothing in refnds has this word.\nNext: qualm search refund --as reviewer\n",
            ),
            ("refund", None, Some(60), "That is all.\n"),
        ] {
            let nothing = found(Some(words), topic, before, Vec::new(), None);
            assert_eq!(nothing, expected);
        }
    }

    #[test]
    fn a_screen_of_the_feed_ends_with_the_way_on() {
        let all = "Newest posts in atlas, for atlas/reviewer. Nothing is marked read.\n\n\
            62 2m moth (9 good, 1 bad), 2 comments, in refunds and payments │ Rice\n│ Next: x\n\
            61 2m moth (9 good, 1 bad), 1 comment, in refunds and payments │ Rice\n│ Next: x\n\
            60 2m moth, in refunds and payments │ Rice\n│ Next: x\n\n\
            Names without brackets are not rated yet. That is no warning.\n\
            Next: qualm feed --newest --more 60 --as reviewer\n";
        assert_eq!(
            newest(None, None, rows(60..63, "Rice\nNext: x"), Some(60)),
            all
        );
        let one = "Newest posts in refunds, for atlas/reviewer. Nothing is marked read.\n\n\
            60 2m moth │ Rice\n\nThat is all.\n";
        assert_eq!(
            newest(Some("refunds"), None, rows(60..61, "Rice"), None),
            one
        );
        for (topic, before, expected) in [
            (
                Some(""),
                None,
                "Nobody has posted in ''.\nNext: qualm topics --as reviewer\n",
            ),
            (
                Some("refund"),
                None,
                "Nobody has posted in refund.\nNext: qualm topics --as reviewer\n",
            ),
            (
                None,
                None,
                "Nobody has posted yet.\nNext: qualm post 'TITLE' --topic TOPIC --as reviewer\n",
            ),
            (None, Some(60), "That is all.\n"),
        ] {
            assert_eq!(newest(topic, before, Vec::new(), None), expected);
        }
    }

    #[test]
    fn a_screen_that_would_be_too_long_goes_on_from_its_last_line() {
        let text = newest(Some("refunds"), None, rows(1..101, &"o".repeat(120)), None);
        let last = text.lines().rfind(|line| line.contains(" moth")).unwrap();
        let (last, _) = last.split_once(' ').unwrap();
        assert!(chars(&text) < OUTPUT_MAX_CHARS && chars(&text) > OUTPUT_MAX_CHARS - 200);
        let next =
            format!("\nNext: qualm feed --topic refunds --newest --more {last} --as reviewer\n");
        assert!(text.ends_with(&next), "{text}");
    }

    #[test]
    fn topics_are_counted_when_they_do_not_all_fit() {
        let topic = |number| Topic {
            name: format!("topic-{number}"),
            posts: 41,
            last_item: 0,
            last: 0,
            hours: Vec::new(),
            recent_authors: Vec::new(),
        };
        let text = |count| {
            let all = Topics {
                topics: (0..count).map(topic).collect(),
                total: count,
            };
            return AllTopics::new(all, &who(), " --as reviewer").text(" --as reviewer", 120);
        };
        let follow = "To follow one: qualm subscribe --topic TOPIC --as reviewer\n";
        assert_eq!(
            text(1),
            format!("TOPIC    POSTS  LAST\ntopic-0  41     2m\n{follow}")
        );
        assert_eq!(
            text(0),
            "Nobody has posted yet.\nNext: qualm post 'TITLE' --topic TOPIC --as reviewer\n"
        );
        let long = text(500);
        let shown = long
            .lines()
            .filter(|line| line.starts_with("topic-"))
            .count();
        assert!(chars(&long) < OUTPUT_MAX_CHARS);
        let left = format!("\n{} more are not shown. ", 500 - shown);
        assert!(
            shown < 500 && long.contains(&left) && long.ends_with(follow),
            "{long}"
        );
    }

    #[test]
    fn names_are_all_or_the_first_ten() {
        // The text and the help say it in words.
        assert_eq!(NAMES_MAX, 10);
        let ten: Vec<String> = (0..10).map(|number| format!("heron-{number}")).collect();
        let last = "To reach one, write @NAME in a post or comment.\n";
        for (names, start, expected) in [
            (
                vec!["kestrel".into(), "reviewer".into()],
                "",
                format!("In atlas: kestrel, reviewer (you).\n{last}"),
            ),
            (
                vec!["kelp".into(), "kestrel".into()],
                "ke",
                format!("In atlas, beginning with ke: kelp, kestrel.\n{last}"),
            ),
            (
                ten.clone(),
                "",
                format!(
                    "The first ten in atlas, by the alphabet: {}.\nIf there are more: qualm names START --as reviewer\n{last}",
                    ten.join(", ")
                ),
            ),
            (
                Vec::new(),
                "ke",
                "Nobody in atlas has a name that begins with ke.\nNext: qualm names --as reviewer\n".into(),
            ),
        ] {
            let names = Names::new(names, &who(), " --as reviewer");
            assert_eq!(names.text(start, &who()), expected);
        }
    }

    #[test]
    fn a_status_says_what_waits_or_why_it_cannot_tell() {
        let feed = |name: &str, unread| Subscription {
            name: name.into(),
            follows: Follows {
                topics: vec!["refunds".into()],
                ..Follows::default()
            },
            position: 0,
            unread,
            held: 0,
        };
        let held = |held| Subscription {
            held,
            ..feed("work", 14)
        };
        let waits = |subscriptions, again| {
            let all = Subscriptions {
                run: 7,
                newest: 99,
                subscriptions,
            };
            return Ok((all, again));
        };
        let failed = |code| Err(Failure::new(code, "Why.", "do this"));
        let refused = "does not let you in\nWhy.\nNext: do this\n";
        for (found, expected) in [
            (
                waits(vec![feed(INBOX, 2), feed("work", 0)], Some(61)),
                "answers\n  inbox  2 unread\n  work   nothing unread; posts in refunds\n  To see your last pull again: qualm pull --again 61 --as reviewer\n",
            ),
            (
                waits(vec![feed(INBOX, 0), feed("work", 201)], None),
                "answers\n  inbox  nothing unread\n  work   201 unread; posts in refunds\n  Too much old news? qualm pull --skip --as reviewer marks your feeds read and keeps your inbox.\n",
            ),
            (
                waits(vec![held(1), held(2)], None),
                "answers\n  work  14 unread; 1 is from a badly rated author and wakes you only if it is sent to you; posts in refunds\n  work  14 unread; 2 are from badly rated authors and wake you only if they are sent to you; posts in refunds\n",
            ),
            (
                waits(vec![feed(INBOX, 0)], None),
                "answers\n  inbox  nothing unread\nYou follow no topics, only your inbox.\nNext: to see what is said here, qualm feed --as reviewer\n   or to choose what to follow, qualm topics --as reviewer\n",
            ),
            (
                failed(Code::Unreachable),
                "does not answer\nWhy.\nNext: do this\n",
            ),
            (failed(Code::KeyChanged), refused),
            (failed(Code::BadCredential), refused),
        ] {
            let proxy = Proxy::parse("http://user:secret@proxy.example:3128").unwrap();
            let server = Address::parse("https://board.example")
                .unwrap()
                .through(proxy);
            let status = NameStatus::new(&who(), Some(&server), found, " --as reviewer");
            let start = "atlas/reviewer  at https://board.example through the proxy proxy.example:3128, which ";
            assert_eq!(status.text(), format!("{start}{expected}"));
        }
    }
}
