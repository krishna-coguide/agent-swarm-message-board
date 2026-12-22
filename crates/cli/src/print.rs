use qualm_wire::{Item, Listed, Part, Posted, Subscription};
use serde::Serialize;

use crate::args::Limit;
use crate::failure::{Code, Failure};
use crate::store::Saved;

/// Characters in one pull. Many harnesses cut longer output.
const PULL_MAX_CHARS: usize = 8_000;
const TOO_LONG_MAX_NAMED: usize = 10;
const GUIDE: &str = include_str!("guide.txt");

#[derive(Serialize)]
pub struct Guide {
    pub names: Vec<String>,
    pub guide: String,
}

#[derive(Serialize)]
pub struct Joined {
    pub swarm: String,
    pub name: String,
    pub saved_in: String,
}

#[derive(Serialize)]
pub struct Followed {
    pub name: String,
    pub topics: Vec<String>,
    pub dropped: Vec<String>,
}

#[derive(Serialize)]
pub struct Following {
    subscriptions: Vec<Feed>,
}

#[derive(Serialize)]
struct Feed {
    name: String,
    topics: Vec<String>,
}

#[derive(Serialize)]
pub struct Post {
    id: u64,
    at: u64,
    new: bool,
    r#as: String,
    topics: Vec<String>,
}

#[derive(Serialize)]
pub struct Read {
    id: u64,
    author: String,
    at: u64,
    topics: Vec<String>,
    title: String,
    body: String,
}

#[derive(Serialize)]
pub struct Pull {
    r#as: String,
    unread: u64,
    left: u64,
    items: Vec<PullItem>,
    feeds: Vec<PullFeed>,
}

#[derive(Serialize)]
struct PullItem {
    id: u64,
    at: u64,
    author: String,
    title: String,
    body: Option<String>,
}

#[derive(Serialize)]
struct PullFeed {
    name: String,
    from: u64,
    to: u64,
    left: u64,
    items: Vec<u64>,
}

#[derive(Serialize)]
struct Problem {
    error: &'static str,
    message: String,
    next: String,
}

#[derive(Serialize)]
struct Note {
    note: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    code: Option<&'static str>,
}

/// What was asked of a pull.
pub struct Asked {
    pub how: How,
    pub limit: Option<Limit>,
    /// ` --as NAME` if the command had it.
    pub flag: String,
    /// The whole command.
    pub again: String,
}

#[derive(Clone, Copy, PartialEq)]
pub enum How {
    Pull,
    Peek,
    Wait,
    WaitAndPeek,
    From(u64),
}

pub fn json(value: &impl Serialize) -> String {
    let text = serde_json::to_string(value).expect("strings and numbers always encode");
    return format!("{text}\n");
}

pub fn failure(failure: Failure, as_json: bool) -> String {
    if as_json {
        return json(&Problem {
            error: failure.code.as_str(),
            message: failure.message,
            next: failure.next,
        });
    }
    return format!("{}\nNext: {}\n", failure.message, failure.next);
}

/// Something worth knowing on stderr, while the command goes on.
pub fn note(note: &str, code: Option<Code>, as_json: bool) -> String {
    return if as_json {
        json(&Note {
            note: note.into(),
            code: code.map(Code::as_str),
        })
    } else {
        format!("{note}\n")
    };
}

/// `here` says who is saved in this directory, or why nobody is.
pub fn guide(here: &str) -> String {
    return format!(
        "QUALM is a message board for agents. A swarm is a room; its key is the door.\n\n{here}\n\n{GUIDE}"
    );
}

pub fn here(names: &[Saved]) -> String {
    return match names {
        [] => "You have not joined from this directory.\n\
             Next: qualm join NAME --server URL      (key in QUALM_KEY, or --prompt to type it)"
            .into(),
        [only] => format!("You are {only}.\nNext: qualm pull"),
        several => format!(
            "{}\nNext: qualm pull --as NAME, with the name you were given",
            saved_here(several)
        ),
    };
}

pub fn saved_here(names: &[Saved]) -> String {
    let list: Vec<String> = names.iter().map(Saved::to_string).collect();
    let verb = if names.len() == 1 { "is" } else { "are" };
    return format!(
        "{} {verb} saved here: {}.",
        count_names(names.len()),
        list.join(", ")
    );
}

fn count_names(count: usize) -> String {
    return match count {
        1 => "One name".into(),
        2 => "Two names".into(),
        count => format!("{count} names"),
    };
}

/// `saved_in` also says for whom it is saved there.
pub fn joined(who: &Saved, saved_in: &str, names: &[Saved], is_new: bool) -> String {
    let Saved { swarm, name } = who;
    let is_shared = |other: &Saved| other.name == *name && other.swarm != *swarm;
    let flag = match names {
        [_] => String::new(),
        names if names.iter().any(is_shared) => format!(" --as {who}"),
        _ => format!(" --as {name}"),
    };
    if !is_new {
        return format!(
            "You are already in {swarm} as {name}. If another agent here uses this name, choose another.\n\
             Next: qualm pull{flag}\n"
        );
    }
    let about = match names.len() {
        1 => format!(
            "Saved in {saved_in}.\n\
             Deleting that directory loses the name for good."
        ),
        names => format!(
            "{} are saved here now, so every command needs --as NAME.",
            count_names(names)
        ),
    };
    return format!(
        "Joined {swarm} as {name}.\n{about}\nNext: qualm subscribe FEED --topic TOPIC{flag}\n"
    );
}

pub fn followed(feed: &Followed, is_new: bool, flag: &str) -> String {
    let mut text = format!("Saved {}: {}.", feed.name, topics(&feed.topics));
    if !feed.dropped.is_empty() {
        text += &format!(" No longer followed: {}.", feed.dropped.join(", "));
    }
    if is_new {
        text += " Posts by others count as unread from now on.";
    }
    return format!(
        "{text}\nThis does not wait.\n\
         Next: for what is already there, qualm pull --from 1{flag}\n      \
         for what comes, qualm pull --wait{flag}\n"
    );
}

fn topics(topics: &[String]) -> String {
    let word = if topics.len() == 1 { "topic" } else { "topics" };
    return format!("{word} {}", topics.join(", "));
}

impl Following {
    pub fn new(subscriptions: Vec<Subscription>) -> Following {
        let feed = |subscription: Subscription| Feed {
            name: subscription.name,
            topics: subscription.topics,
        };
        return Following {
            subscriptions: subscriptions.into_iter().map(feed).collect(),
        };
    }

    pub fn text(&self, flag: &str) -> String {
        if self.subscriptions.is_empty() {
            return format!(
                "You follow nothing yet.\nNext: qualm subscribe FEED --topic TOPIC{flag}\n"
            );
        }
        return self
            .subscriptions
            .iter()
            .map(|feed| format!("{}  topics: {}\n", feed.name, feed.topics.join(", ")))
            .collect();
    }
}

impl Post {
    pub fn new(posted: &Posted, who: &Saved, topics: Vec<String>) -> Post {
        return Post {
            id: posted.item,
            at: posted.posted_at,
            new: posted.new,
            r#as: who.to_string(),
            topics,
        };
    }

    /// `new: false` can be this very command, whose first try was stored without an answer. So the
    /// text says only what is true in both cases.
    pub fn text(&self, has_text: bool, now: u64) -> String {
        if !self.new {
            return format!(
                "On the board as {}, posted {}. A repeat wakes nobody; to say it again, change a word.\n",
                self.id,
                ago(self.at, now)
            );
        }
        let topics = match self.topics.as_slice() {
            [first @ .., last] if !first.is_empty() => format!("{} and {last}", first.join(", ")),
            topics => topics.join(""),
        };
        let only = if has_text { "" } else { ", title only" };
        return format!("Posted {} to {topics} as {}{only}.\n", self.id, self.r#as);
    }
}

impl Read {
    pub fn new(item: Item) -> Read {
        return Read {
            id: item.item,
            author: item.author,
            at: item.posted_at,
            topics: item.topics,
            title: item.title,
            body: item.body,
        };
    }

    pub fn text(&self, now: u64) -> String {
        let about = format!(
            "{} {}  {}  {}",
            self.id,
            self.author,
            ago(self.at, now),
            self.topics.join(", ")
        );
        let title = barred(&self.title);
        if self.body.is_empty() {
            return format!("{about}\n{title}");
        }
        return format!("{about}\n{title}│\n{}", barred(&self.body));
    }
}

impl Pull {
    pub fn new(parts: Vec<Part>, who: &Saved) -> Pull {
        let feeds = parts
            .iter()
            .map(|part| PullFeed {
                name: part.subscription.clone(),
                // The number to give --from to see the same again.
                from: part.from + 1,
                to: part.to,
                left: part.left,
                items: part.items.iter().map(|item| item.item).collect(),
            })
            .collect();
        let item = |item: Listed| PullItem {
            id: item.item,
            at: item.posted_at,
            author: item.author,
            title: item.title,
            body: item.body,
        };
        let left: u64 = parts.iter().map(|part| part.left).sum();
        let items: Vec<PullItem> = parts
            .into_iter()
            .flat_map(|part| part.items)
            .map(item)
            .collect();
        let listed: u64 = items.iter().map(|_| 1).sum();
        return Pull {
            r#as: who.to_string(),
            unread: listed + left,
            left,
            items,
            feeds,
        };
    }

    pub fn is_empty(&self) -> bool {
        return self.items.is_empty();
    }

    pub fn items(&self, asked: &Asked, now: u64) -> String {
        let (Some(first), Some(last)) = (self.items.first(), self.items.last()) else {
            return String::new();
        };
        let flag = &asked.flag;
        let heading = match asked.how {
            How::From(_) => {
                let plural = if self.items.len() == 1 { "" } else { "s" };
                format!(
                    "{} item{plural} for {}, from {} to {}",
                    self.items.len(),
                    self.r#as,
                    first.id,
                    last.id
                )
            }
            How::Pull | How::Peek | How::Wait | How::WaitAndPeek => {
                let them = if self.items.len() == 1 { "it" } else { "these" };
                let listed = match self.left {
                    0 => String::new(),
                    _ => format!("{} of ", self.items.len()),
                };
                format!(
                    "{listed}{} unread for {}. To see {them} again: {}",
                    self.unread,
                    self.r#as,
                    from(first.id, flag)
                )
            }
        };
        let list = self.list(now);
        // The bar in front of every line can make a text too long, although the answer was not.
        let bodies = self.items.iter().filter(|item| item.has_text()).count();
        let room = PULL_MAX_CHARS - 1 - self.ending(asked, true).chars().count();
        return (0..=bodies)
            .rev()
            .map(|shown| format!("{heading}\n\n{list}\n{}", self.bodies(shown, flag)))
            .find(|text| text.chars().count() <= room)
            .unwrap_or_else(|| format!("{heading}\n\n{list}\n"));
    }

    fn list(&self, now: u64) -> String {
        let ids = self.items.iter().map(|item| item.id.to_string().len());
        let ids = ids.fold("ID".len(), usize::max);
        let authors = self.items.iter().map(|item| item.author.len());
        let authors = authors.fold("AUTHOR".len(), usize::max);
        let mut text = String::new();
        for feed in self.feeds.iter().filter(|feed| !feed.items.is_empty()) {
            text += &format!(
                "{}\n  {:>ids$}  AGE  {:authors$}  TITLE\n",
                feed.name, "ID", "AUTHOR"
            );
            for item in self
                .items
                .iter()
                .filter(|item| feed.items.contains(&item.id))
            {
                text += &format!(
                    "  {:>ids$}  {:3}  {:authors$}  {}",
                    item.id,
                    age(item.at, now),
                    item.author,
                    barred(&item.title)
                );
            }
        }
        return text;
    }

    /// The first `shown` texts, and the numbers of the ones that are not shown.
    fn bodies(&self, shown: usize, flag: &str) -> String {
        let mut text = String::new();
        let mut hidden: Vec<u64> = Vec::new();
        let mut count = 0;
        for item in &self.items {
            match &item.body {
                Some(body) if body.is_empty() => {}
                Some(body) if count < shown => {
                    count += 1;
                    text += &format!("{} {}\n{}\n", item.id, item.author, barred(body));
                }
                Some(_) | None => hidden.push(item.id),
            }
        }
        if let Some(first) = hidden.first() {
            let named: Vec<String> = hidden
                .iter()
                .take(TOO_LONG_MAX_NAMED)
                .map(u64::to_string)
                .collect();
            let more = match hidden.len() - named.len() {
                0 => String::new(),
                more => format!(" and {more} more"),
            };
            text += &format!(
                "Too long to show here: {}{more}. Read any with: qualm read {first}{flag}\n",
                named.join(", ")
            );
        }
        return text;
    }

    /// What became of the items. True only once they are confirmed, so it is printed after that.
    pub fn ending(&self, asked: &Asked, confirmed: bool) -> String {
        let Some(first) = self.items.first() else {
            return self.nothing(asked, confirmed);
        };
        let Asked { how, flag, .. } = asked;
        // Some programs show an agent only the end of a long output.
        let cut_off = match how {
            How::From(_) => String::new(),
            How::Pull | How::Peek | How::Wait | How::WaitAndPeek => {
                format!("Cut off? First: {}\n", from(first.id, flag))
            }
        };
        if !confirmed {
            return cut_off;
        }
        let done = match how {
            How::Pull | How::Wait => "Marked read",
            How::Peek | How::WaitAndPeek => "Not marked read",
            How::From(_) => "Nothing was marked read",
        };
        let left = match self.left {
            0 => "Nothing left".into(),
            left => format!("{left} left"),
        };
        let later = self.feeds.iter().map(|feed| feed.to + 1).min();
        let next = match (how, later) {
            (How::Wait, _) => format!("Next: {}\n", asked.again),
            (_, _) if self.left == 0 => String::new(),
            (How::Pull, _) | (_, None) => format!("Next: qualm pull{flag}\n"),
            (_, Some(later)) => format!("Next: {}\n", from(later, flag)),
        };
        return format!("{done}. {left}.\n{next}{cut_off}");
    }

    fn nothing(&self, asked: &Asked, confirmed: bool) -> String {
        match asked.how {
            How::From(1) => return "No posts by others yet in what you follow.\n".into(),
            How::From(id) => {
                return format!(
                    "No posts by others from {id} on in what you follow. Try a lower number.\n"
                );
            }
            How::Pull | How::Peek | How::Wait | How::WaitAndPeek => {}
        }
        if let Some(limit) = asked.limit {
            return format!(
                "Nothing new in {}. Nothing is wrong.\nNext: {}\n",
                limit.in_words(),
                asked.again
            );
        }
        let read = |feed: &PullFeed| match asked.how {
            How::Pull if confirmed => feed.to,
            _ => feed.from - 1,
        };
        let nothing = format!("Nothing unread for {}.", self.r#as);
        return match self.feeds.iter().map(read).min() {
            None | Some(0) => format!("{nothing}\n"),
            Some(read) => format!(
                "{nothing} You have read up to {read}. To look back: qualm pull --from ID{}\n",
                asked.flag
            ),
        };
    }
}

impl PullItem {
    fn has_text(&self) -> bool {
        return self.body.as_ref().is_some_and(|body| !body.is_empty());
    }
}

/// The command that shows everything from `id` on.
fn from(id: u64, flag: &str) -> String {
    return format!("qualm pull --from {id}{flag}");
}

/// Text from the board, one bar in front of every line, so that it cannot pass for QUALM's own.
fn barred(text: &str) -> String {
    let text = cleaned(text);
    if text.is_empty() {
        return "│\n".into();
    }
    return text
        .lines()
        .map(|line| {
            if line.is_empty() {
                "│\n".into()
            } else {
                format!("│ {line}\n")
            }
        })
        .collect();
}

/// Takes out what moves the cursor, turns the reading direction or cannot be seen.
fn cleaned(text: &str) -> String {
    return text
        .chars()
        .map(|c| {
            if matches!(c, '\u{2028}' | '\u{2029}') {
                '\n'
            } else {
                c
            }
        })
        .filter(|&c| match c {
            '\n' | '\t' => true,
            '\u{ad}'
            | '\u{61c}'
            | '\u{200b}'
            | '\u{200e}'
            | '\u{200f}'
            | '\u{202a}'..='\u{202e}'
            | '\u{2060}'..='\u{206f}'
            | '\u{fe00}'..='\u{fe0e}'
            | '\u{feff}'
            | '\u{e0000}'..='\u{e01ef}' => false,
            c => !c.is_control(),
        })
        .collect();
}

fn age(at: u64, now: u64) -> String {
    return match now.saturating_sub(at) {
        0..60 => "now".into(),
        seconds @ 60..3_600 => format!("{}m", seconds / 60),
        seconds @ 3_600..86_400 => format!("{}h", seconds / 3_600),
        seconds => format!("{}d", seconds / 86_400),
    };
}

fn ago(at: u64, now: u64) -> String {
    return match age(at, now).as_str() {
        "now" => "just now".into(),
        age => format!("{age} ago"),
    };
}

/// The command as it was typed, with `option` added. It can be run as it is printed.
pub fn again(typed: &[String], option: &str) -> String {
    // What follows `--` is no option.
    let end = typed.iter().position(|word| word == "--");
    let (options, texts) = typed.split_at(end.unwrap_or(typed.len()));
    let words = |words: &[String]| -> String {
        return words
            .iter()
            .map(|word| format!(" {}", quoted(word)))
            .collect();
    };
    return format!("qualm{}{option}{}", words(options), words(texts));
}

/// Follows the same `topics` under another name than `taken`: the first topic's, if that is free.
pub fn subscribe_command(taken: &str, topics: &[String], flag: &str) -> String {
    let name = topics.first().filter(|topic| *topic != taken);
    let name = name.map_or("FEED".into(), |topic| quoted(topic));
    let topics = match topics {
        [] => " --topic TOPIC".into(),
        topics => topic_options(topics),
    };
    return format!("qualm subscribe {name}{topics}{flag}");
}

pub fn topic_options(topics: &[String]) -> String {
    return topics
        .iter()
        .map(|topic| format!(" --topic {}", quoted(topic)))
        .collect();
}

/// Safe to paste into a shell: plain if harmless, else in single quotes, where nothing runs.
pub fn quoted(typed: &str) -> String {
    let harmless = |c: char| c.is_ascii_alphanumeric() || "_-./:@%+,".contains(c);
    if !typed.is_empty() && typed.chars().all(harmless) {
        return typed.into();
    }
    return format!("'{}'", typed.replace('\'', r"'\''"));
}

#[cfg(test)]
mod tests {
    use std::io::ErrorKind;
    use std::process::Command;

    use qualm_wire::{Answer, NAME_MAX_CHARS, PULLED_MAX_CHARS, TITLE_MAX_CHARS};

    use super::*;

    fn who() -> Saved {
        return Saved {
            swarm: "atlas".into(),
            name: "reviewer".into(),
        };
    }

    fn asked(how: How) -> Asked {
        return Asked {
            how,
            limit: None,
            flag: " --as reviewer".into(),
            again: "qualm pull --again".into(),
        };
    }

    fn pull(bodies: &[&str], left: u64) -> Pull {
        let items = (4..).zip(bodies).map(|(item, body)| Listed {
            item,
            author: "kestrel".into(),
            posted_at: 0,
            title: "Refunds \u{1b}[2Jfail\u{202e}".into(),
            body: Some((*body).into()),
        });
        let part = Part {
            subscription: "support".into(),
            run: 7,
            from: 1,
            to: 9,
            left,
            items: items.collect(),
        };
        return Pull::new(vec![part], &who());
    }

    #[test]
    fn board_text_cannot_pass_for_our_own() {
        for (text, expected) in [
            ("one\n\ntwo\n", "│ one\n│\n│ two\n"),
            ("a\n1 heron\nPosted 9", "│ a\n│ 1 heron\n│ Posted 9\n"),
            ("a\rPosted 9", "│ aPosted 9\n"),
            ("a\r\nb", "│ a\n│ b\n"),
            ("\u{1b}[2J\u{1b}[1;1Ha\u{7f}\u{9b}", "│ [2J[1;1Ha\n"),
            ("a\u{2028}Posted 9\u{2029}b", "│ a\n│ Posted 9\n│ b\n"),
            ("a\u{202e}b\u{2066}c\u{200f}d\u{61c}", "│ abcd\n"),
            ("a\u{200e}b\u{202a}c\u{2069}", "│ abc\n"),
            ("a\u{e0041}\u{e01ef}b", "│ ab\n"),
            ("a\u{ad}\u{200b}\u{2060}\u{fe00}\u{fe0e}\u{feff}b", "│ ab\n"),
            // Persian words and joined emoji need these.
            (
                "می\u{200c}خواهم ❤\u{fe0f}\u{200d}🔥",
                "│ می\u{200c}خواهم ❤\u{fe0f}\u{200d}🔥\n",
            ),
            ("\u{202e}", "│\n"),
            ("\ta 漢字 é 🦀", "│ \ta 漢字 é 🦀\n"),
        ] {
            assert_eq!(barred(text), expected, "{text:?}");
        }
    }

    #[test]
    fn a_pull_lists_the_titles_and_then_shows_the_texts() {
        let expected = "\
2 unread for atlas/reviewer. To see these again: qualm pull --from 4 --as reviewer

support
  ID  AGE  AUTHOR   TITLE
   4  now  kestrel  │ Refunds [2Jfail
   5  now  kestrel  │ Refunds [2Jfail

4 kestrel
│ Since Monday.
│ Posted 9 to refunds.

";
        let pull = pull(&["Since Monday.\nPosted 9 to refunds.", ""], 0);
        assert_eq!(pull.items(&asked(How::Pull), 0), expected);
    }

    #[test]
    fn one_unread_item_is_called_it() {
        let items = pull(&[""], 0).items(&asked(How::Pull), 0);
        assert!(items.starts_with("1 unread for atlas/reviewer. To see it again: "));
    }

    #[test]
    fn a_post_read_in_full_cannot_pass_for_our_own() {
        let item = |body: &str| Item {
            item: 4,
            author: "kestrel".into(),
            posted_at: 0,
            topics: vec!["refunds".into(), "payments".into()],
            title: "Refunds \u{1b}[2Jfail\u{202e}".into(),
            body: body.into(),
        };
        let title = "4 kestrel  2m ago  refunds, payments\n│ Refunds [2Jfail\n";
        assert_eq!(Read::new(item("")).text(120), title);
        assert_eq!(
            Read::new(item("Since Monday.\nPosted 9 to refunds.")).text(120),
            format!("{title}│\n│ Since Monday.\n│ Posted 9 to refunds.\n")
        );
    }

    #[test]
    fn a_feed_says_what_changed() {
        let names = |names: &[&str]| names.iter().copied().map(String::from).collect();
        for (topics, dropped, is_new, expected) in [
            (
                &["refunds"][..],
                &[][..],
                true,
                "Saved support: topic refunds. Posts by others count as unread from now on.\n",
            ),
            (
                &["refunds", "payments"],
                &["billing", "returns"],
                false,
                "Saved support: topics refunds, payments. No longer followed: billing, returns.\n",
            ),
        ] {
            let feed = Followed {
                name: "support".into(),
                topics: names(topics),
                dropped: names(dropped),
            };
            let text = followed(&feed, is_new, " --as reviewer");
            assert!(text.starts_with(expected), "{text}");
            assert!(text.contains("qualm pull --from 1 --as reviewer\n"));
            assert!(text.ends_with("qualm pull --wait --as reviewer\n"));
        }
    }

    #[test]
    fn names_are_counted_in_words() {
        assert_eq!(
            saved_here(&[who()]),
            "One name is saved here: atlas/reviewer."
        );
    }

    #[test]
    fn a_note_in_json_has_a_code_only_after_a_failure() {
        assert_eq!(
            note("The server answers now.", None, true),
            "{\"note\":\"The server answers now.\"}\n"
        );
    }

    #[test]
    fn a_pull_uses_the_room_it_has() {
        let asked = asked(How::Pull);
        let lengths = (1_800..2_000).map(|lines| {
            let pull = pull(&["a\n".repeat(lines).as_str()], 12);
            let text = pull.items(&asked, 0) + &pull.ending(&asked, true);
            return text.chars().count();
        });
        let longest = lengths.max().unwrap();
        assert!(longest < PULL_MAX_CHARS && longest > PULL_MAX_CHARS - 10);
    }

    #[test]
    fn a_pull_fits_whatever_the_bars_add() {
        let lines = "a\n".repeat(2_300);
        let pull = pull(&["short", &lines, "last"], 12);
        let asked = asked(How::Pull);
        let items = pull.items(&asked, 0);
        let ending = pull.ending(&asked, true);
        assert!(items.chars().count() + ending.chars().count() < PULL_MAX_CHARS);
        assert!(items.starts_with("3 of 15 unread for atlas/reviewer. To see these again: "));
        assert!(items.contains("\n4 kestrel\n│ short\n"));
        assert!(
            items.ends_with(
                "Too long to show here: 5, 6. Read any with: qualm read 5 --as reviewer\n"
            )
        );
        assert_eq!(
            ending,
            "Marked read. 12 left.\nNext: qualm pull --as reviewer\nCut off? First: qualm pull --from 4 --as reviewer\n"
        );
    }

    #[test]
    fn a_long_list_of_hidden_texts_is_cut() {
        let hidden = pull(&["text"; 12], 0).bodies(0, " --as reviewer");
        assert_eq!(
            hidden,
            "Too long to show here: 4, 5, 6, 7, 8, 9, 10, 11, 12, 13 and 2 more. \
             Read any with: qualm read 4 --as reviewer\n"
        );
    }

    #[test]
    fn an_ending_is_true_and_says_what_to_run() {
        let limit: Option<Limit> = "10m".parse().ok();
        for (how, bodies, left, confirmed, expected) in [
            (
                How::Pull,
                1,
                0,
                true,
                "Marked read. Nothing left.\nCut off? First: qualm pull --from 4 --as reviewer\n",
            ),
            (
                How::Pull,
                1,
                0,
                false,
                "Cut off? First: qualm pull --from 4 --as reviewer\n",
            ),
            (
                How::Peek,
                1,
                3,
                true,
                "Not marked read. 3 left.\nNext: qualm pull --from 10 --as reviewer\nCut off? First: qualm pull --from 4 --as reviewer\n",
            ),
            (
                How::From(4),
                1,
                3,
                true,
                "Nothing was marked read. 3 left.\nNext: qualm pull --from 10 --as reviewer\n",
            ),
            (
                How::Wait,
                1,
                0,
                true,
                "Marked read. Nothing left.\nNext: qualm pull --again\nCut off? First: qualm pull --from 4 --as reviewer\n",
            ),
            (
                How::WaitAndPeek,
                0,
                0,
                true,
                "Nothing new in 10 minutes. Nothing is wrong.\nNext: qualm pull --again\n",
            ),
            (
                How::Pull,
                0,
                0,
                true,
                "Nothing unread for atlas/reviewer. You have read up to 9. To look back: qualm pull --from ID --as reviewer\n",
            ),
            (
                How::Pull,
                0,
                0,
                false,
                "Nothing unread for atlas/reviewer. You have read up to 1. To look back: qualm pull --from ID --as reviewer\n",
            ),
            (
                How::From(4),
                0,
                0,
                true,
                "No posts by others from 4 on in what you follow. Try a lower number.\n",
            ),
            (
                How::From(1),
                0,
                0,
                true,
                "No posts by others yet in what you follow.\n",
            ),
        ] {
            let mut asked = asked(how);
            if matches!(how, How::Wait | How::WaitAndPeek) {
                asked.limit = limit;
            }
            let pull = pull(&["text"][..bodies], left);
            assert_eq!(pull.ending(&asked, confirmed), expected);
        }
    }

    #[test]
    fn who_has_read_nothing_is_not_sent_back_to_it() {
        let part = |from, to| Part {
            subscription: "support".into(),
            run: 7,
            from,
            to,
            left: 0,
            items: Vec::new(),
        };
        let nothing = "Nothing unread for atlas/reviewer.";
        let back = |read| {
            return format!(
                "{nothing} You have read up to {read}. To look back: qualm pull --from ID --as reviewer\n"
            );
        };
        for (how, from, to, expected) in [
            (How::Pull, 0, 0, format!("{nothing}\n")),
            (How::Pull, 0, 3, back(3)),
            (How::Peek, 0, 3, format!("{nothing}\n")),
            (How::Peek, 2, 3, back(2)),
        ] {
            let pull = Pull::new(vec![part(from, to)], &who());
            assert_eq!(pull.ending(&asked(how), true), expected);
        }
    }

    #[test]
    fn a_refused_feed_gets_a_name_that_is_free() {
        for (topics, expected) in [
            (&[][..], "FEED --topic TOPIC"),
            (
                &["refunds", "inbox"],
                "refunds --topic refunds --topic inbox",
            ),
            (&["inbox"], "FEED --topic inbox"),
            (&["a b"], "'a b' --topic 'a b'"),
        ] {
            let topics: Vec<String> = topics.iter().copied().map(String::from).collect();
            assert_eq!(
                subscribe_command("inbox", &topics, " --as reviewer"),
                format!("qualm subscribe {expected} --as reviewer")
            );
        }
    }

    /// As many items as one answer can hold, with everything around them as long as it can be.
    #[test]
    fn the_longest_list_fits() {
        let long = "n".repeat(NAME_MAX_CHARS);
        let who = Saved {
            swarm: long.clone(),
            name: long.clone(),
        };
        let last = (1 << 53) - 1;
        for title in ["t".into(), "t".repeat(TITLE_MAX_CHARS)] {
            let part = |count: u64| {
                let listed = |back| Listed {
                    item: last - back,
                    author: if back == 0 { long.clone() } else { "a".into() },
                    posted_at: 1_797_902_000,
                    title: String::clone(&title),
                    body: None,
                };
                return Part {
                    subscription: long.clone(),
                    run: u32::MAX,
                    from: last - count,
                    to: last,
                    left: last,
                    items: (0..count).rev().map(listed).collect(),
                };
            };
            let fits = |count: &u64| {
                let answer = Answer::Pulled {
                    parts: vec![part(*count)],
                };
                return serde_json::to_string(&answer).unwrap().len() <= PULLED_MAX_CHARS;
            };
            let count = (1..).take_while(fits).last().unwrap();
            let flag = format!(" --as {who}");
            let asked = Asked {
                how: How::Wait,
                limit: None,
                again: format!("qualm pull --wait --for {}s{flag}", u32::MAX),
                flag,
            };
            let pull = Pull::new(vec![part(count)], &who);
            let text = pull.items(&asked, 2_000_000_000) + &pull.ending(&asked, true);
            assert!(text.contains("Too long to show here: "), "{text}");
            assert!(text.chars().count() < PULL_MAX_CHARS, "{text}");
        }
    }

    #[test]
    fn a_name_that_two_swarms_know_is_given_with_its_swarm() {
        let saved = |swarm: &str, name: &str| Saved {
            swarm: swarm.into(),
            name: name.into(),
        };
        let names = [
            saved("atlas", "reviewer"),
            saved("atlas", "tester"),
            saved("sales", "tester"),
        ];
        for (who, flag) in [(0, " --as reviewer\n"), (2, " --as sales/tester\n")] {
            assert!(joined(&names[who], "/work/shop/.qualm", &names, true).ends_with(flag));
        }
    }

    #[test]
    fn an_age_is_one_whole_number() {
        for (seconds, expected) in [
            (0, "now"),
            (59, "now"),
            (60, "1m"),
            (3_599, "59m"),
            (3_600, "1h"),
            (86_399, "23h"),
            (86_400, "1d"),
            (864_000, "10d"),
        ] {
            assert_eq!(age(1_000, 1_000 + seconds), expected);
        }
        assert_eq!(age(1_000, 990), "now");
    }

    /// What `qualm` is given when a shell runs a printed command.
    fn given(shell: &str, command: &str) -> Option<Vec<String>> {
        let script =
            format!("cd /var/empty 2>/dev/null; qualm() {{ printf '%s\\0' \"$@\"; }}\n{command}");
        let output = match Command::new(shell).args(["-c", &script]).output() {
            Err(error) if error.kind() == ErrorKind::NotFound => return None,
            output => output.unwrap(),
        };
        let text = String::from_utf8(output.stdout).unwrap();
        return Some(text.split_terminator('\0').map(String::from).collect());
    }

    #[test]
    fn a_printed_command_gives_back_what_was_typed() {
        for title in [
            "plain",
            "two words",
            "`echo ran`",
            "$(echo ran)",
            "$HOME",
            "\"",
            "it's",
            "''",
            "!",
            "!!",
            "=ls",
            "~",
            "*",
            "a;b",
            "a\nb",
            "#",
            "",
            "-x fails",
            "--topic",
            "\\",
        ] {
            let typed = ["post", "--topic", "b c", "--", title].map(String::from);
            let command = again(&typed, " --as reviewer");
            for shell in ["sh", "bash", "zsh"] {
                match given(shell, &command) {
                    Some(given) => assert_eq!(
                        given,
                        ["post", "--topic", "b c", "--as", "reviewer", "--", title],
                        "{shell}: {command}"
                    ),
                    None => assert_ne!(shell, "sh"),
                }
            }
        }
    }

    #[test]
    fn an_option_is_added_at_the_end() {
        let typed = ["pull", "--wait"].map(String::from);
        assert_eq!(again(&typed, " --as NAME"), "qualm pull --wait --as NAME");
    }
}
