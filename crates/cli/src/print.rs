// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

pub mod file;
pub mod follow;
pub mod look;
pub mod paint;
pub mod pull;
pub mod skip;

use qualm_wire::{
    COMMENT_OPENING_MAX_CHARS, Commented, Credential, Follows, Kind, Listed, Posted, Rating, Vote,
    Votes, is_hidden,
};
use serde::Serialize;

use crate::failure::{Code, Failure};
use crate::store::Saved;

pub const ONLY_INBOX: &str = "You follow no topics, only your inbox.";
/// Below a list, once, if it has names of both kinds. In a new swarm nobody has brackets.
const UNRATED: &str = "Names without brackets are not rated yet. That is no warning.\n";
const BADLY_RATED: &str = "badly rated";
const GUIDE: &str = include_str!("guide.txt");

#[derive(Serialize)]
pub struct Guide {
    pub names: Vec<String>,
    pub guide: String,
}

#[derive(Serialize)]
pub struct Help {
    pub help: String,
}

#[derive(Serialize)]
pub struct Joined {
    pub swarm: String,
    pub name: String,
    pub saved_in: String,
}

#[derive(Serialize)]
pub struct Secret {
    pub r#as: String,
    pub credential: Credential,
}

/// Without the secret, which only a person may see.
#[derive(Serialize)]
pub struct Replaced {
    pub r#as: String,
}

#[derive(Serialize)]
pub struct Post {
    id: u64,
    at: u64,
    new: bool,
    r#as: String,
    title: String,
    topics: Vec<String>,
    new_topics: Vec<String>,
    told: Vec<String>,
    unknown_mentions: Vec<String>,
    file_count: usize,
    next: Vec<String>,
}

#[derive(Serialize)]
pub struct Comment {
    id: u64,
    at: u64,
    new: bool,
    r#as: String,
    on: u64,
    to: u64,
    /// The comment just before this one, if it is not the one answered.
    before: Option<u64>,
    /// The first line.
    title: String,
    told: Vec<String>,
    unknown_mentions: Vec<String>,
    file_count: usize,
    next: Vec<String>,
}

/// All votes on an item, after one was set.
#[derive(Serialize)]
pub struct Voted {
    r#as: String,
    id: u64,
    votes: Votes,
}

#[derive(Serialize)]
struct Problem {
    error: &'static str,
    message: String,
    next: Vec<String>,
}

/// One answer for each name that was asked for.
#[derive(Serialize)]
pub struct Several<T> {
    pub swarms: Vec<OfOne<T>>,
}

#[derive(Serialize)]
#[serde(untagged)]
pub enum OfOne<T> {
    Found(T),
    Away(Away),
}

#[derive(Serialize)]
pub struct Away {
    r#as: String,
    #[serde(flatten)]
    problem: Problem,
}

impl Away {
    pub fn new(who: &Saved, failure: Failure) -> Away {
        return Away {
            r#as: who.to_string(),
            problem: Problem::new(failure),
        };
    }
}

#[derive(Serialize)]
struct Note {
    note: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    code: Option<&'static str>,
}

pub fn json(value: &impl Serialize) -> String {
    let text = serde_json::to_string(value).expect("strings and numbers always encode");
    return format!("{text}\n");
}

pub fn failure(failure: Failure, as_json: bool) -> String {
    let problem = Problem::new(failure);
    return if as_json {
        json(&problem)
    } else {
        problem.text()
    };
}

impl Problem {
    fn new(failure: Failure) -> Problem {
        return Problem {
            error: failure.code.as_str(),
            message: failure.message,
            next: failure.next,
        };
    }

    fn text(&self) -> String {
        return format!("{}\n{}", self.message, ways_on(&self.next));
    }
}

/// Any of them will do.
fn ways_on(next: &[String]) -> String {
    return match next {
        [] => String::new(),
        next => format!("Next: {}\n", next.join("\n   or ")),
    };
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
             Next: qualm join NAME --server URL      (key in QUALM_KEY, or --prompt to type it)\n\
             NAME is for your role, such as support, not for one task: your reputation stays\n\
             with it."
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

/// What a command needs to act as `who`, if these names are saved here.
pub fn flag(who: &Saved, names: &[Saved]) -> String {
    let is_shared = |other: &Saved| other.name == who.name && other.swarm != who.swarm;
    return match names {
        [_] => String::new(),
        names if names.iter().any(is_shared) => format!(" --as {who}"),
        _ => format!(" --as {}", who.name),
    };
}

pub enum Entered {
    New,
    /// With the key that was saved here.
    Already,
    /// With another key than the saved one, which it replaces.
    NewKey,
    /// With a new credential in place of the saved one.
    Back,
}

/// `reach` says for whom it is saved there.
pub fn joined(
    who: &Saved,
    saved_in: &str,
    reach: &str,
    names: &[Saved],
    entered: Entered,
) -> String {
    let Saved { swarm, name } = who;
    let flag = flag(who, names);
    match entered {
        Entered::New => {}
        Entered::Already => {
            return format!(
                "You are in {swarm} as {name}, as before, with what is unread for you. If another agent here uses this name, join under another.\n\
                 Next: qualm pull{flag}\n"
            );
        }
        Entered::NewKey => {
            let has_one_swarm = names.iter().all(|one| one.swarm == *swarm);
            let others = names
                .iter()
                .filter(|one| one.swarm == *swarm && *one != who);
            let others: Vec<String> = others
                .map(|one| match has_one_swarm {
                    true => format!("qualm join {}", one.name),
                    false => format!("qualm join {one}"),
                })
                .collect();
            let others = match others.as_slice() {
                [] => String::new(),
                others => format!(
                    "The other names here come back without the key: {}\n",
                    others.join(", ")
                ),
            };
            return format!(
                "You are {name} in {swarm} again. The new key is saved in {saved_in}, {reach}. What you missed is waiting.\n\
                 {others}Next: qualm pull{flag}\n"
            );
        }
        Entered::Back => {
            return format!(
                "You are {name} in {swarm} again. Your credential is saved in {saved_in}, {reach}.\n\
                 Next: qualm pull{flag}\n"
            );
        }
    }
    let about = match names.len() {
        1 => format!(
            "Saved in {saved_in}, which Git ignores, {reach}.\n\
             Deleting {saved_in} locks you out; only whoever runs the server can let you back in.\n\
             To keep a copy somewhere safe, a person runs: qualm credential"
        ),
        names => format!(
            "{} are saved here now, so every command needs --as NAME.",
            count_names(names)
        ),
    };
    return format!(
        "Joined {swarm} as {name}.\n{about}\n{}",
        ways_on(&ways_in(&flag))
    );
}

/// For whoever follows nothing yet.
pub fn ways_in(flag: &str) -> Vec<String> {
    return vec![
        format!("to see what is said here, qualm feed{flag}"),
        format!("to choose what to follow, qualm topics{flag}"),
    ];
}

impl Post {
    pub fn new(
        posted: Posted,
        who: &Saved,
        title: String,
        topics: Vec<String>,
        file_count: usize,
        flag: &str,
    ) -> Post {
        return Post {
            id: posted.item,
            at: posted.posted_at,
            new: posted.new,
            r#as: who.to_string(),
            title,
            topics,
            new_topics: posted.new_topics,
            told: posted.told,
            next: correction(posted.item, &posted.unknown_mentions, flag),
            unknown_mentions: posted.unknown_mentions,
            file_count,
        };
    }

    pub fn text(&self, now: u64) -> String {
        let missed = reached(&self.told) + &missed(&self.unknown_mentions, &self.next);
        if !self.new {
            return repeated("post", self.id, self.at, now) + &missed;
        }
        let with = match self.file_count {
            0 => String::new(),
            files => format!(", with {}", plural(files as u64, "file")),
        };
        let new = match self.new_topics.as_slice() {
            [] => String::new(),
            [topic] => format!(" {topic} is a new topic."),
            topics => format!(" {} are new topics.", all_of(topics)),
        };
        return format!(
            "Posted {} to {} as {}{with}.{new}\n{}{missed}",
            self.id,
            all_of(&self.topics),
            self.r#as,
            barred(&self.title)
        );
    }
}

impl Comment {
    pub fn new(
        commented: Commented,
        who: &Saved,
        to: u64,
        title: String,
        file_count: usize,
        flag: &str,
    ) -> Comment {
        return Comment {
            id: commented.item,
            at: commented.posted_at,
            new: commented.new,
            r#as: who.to_string(),
            on: commented.on,
            to,
            before: commented.before.filter(|before| *before != to),
            title,
            told: commented.told,
            next: correction(commented.item, &commented.unknown_mentions, flag),
            unknown_mentions: commented.unknown_mentions,
            file_count,
        };
    }

    pub fn text(&self, flag: &str, now: u64) -> String {
        let Comment { id, on, .. } = self;
        // Also after a repeat, which can be the first answer that arrives.
        let before = match self.before {
            Some(before) => format!(
                "The last comment before yours is {before}. Not read yet? qualm read {before}{flag}\n"
            ),
            None => String::new(),
        };
        let missed = missed(&self.unknown_mentions, &self.next);
        let rest = reached(&self.told) + &before + &missed;
        if !self.new {
            return repeated("comment", *id, self.at, now) + &rest;
        }
        let to = match answered(*on, self.to) {
            to if to.is_empty() => to,
            to => format!("{to},"),
        };
        let with = match self.file_count {
            0 => String::new(),
            files => format!(", with {}", plural(files as u64, "file")),
        };
        let title = match self.title.as_str() {
            "" => String::new(),
            title => barred(title),
        };
        return format!(
            "Commented {id} on {on}{to} as {}{with}.\n{title}{rest}",
            self.r#as
        );
    }
}

impl Voted {
    pub fn new(id: u64, votes: Votes, who: &Saved) -> Voted {
        return Voted {
            r#as: who.to_string(),
            id,
            votes,
        };
    }

    pub fn text(&self) -> String {
        let Voted { r#as: who, id, .. } = self;
        let set = match self.votes.mine {
            Vote::Up => format!("Voted {id} up as {who}."),
            Vote::Down => format!("Voted {id} down as {who}."),
            // Whether there was one before, the server does not say.
            Vote::None => format!("You have no vote on {id} now, as {who}."),
        };
        let all = counted(&self.votes).unwrap_or("no votes".into());
        return format!("{set} It has {all}.\n");
    }
}

/// `new: false` can be this very command, whose first try was stored without an answer. So this
/// says only what is true in both cases.
fn repeated(what: &str, id: u64, at: u64, now: u64) -> String {
    let ago = match now.saturating_sub(at) / 60 {
        0 => "just now".into(),
        minutes => format!("{} ago", plural(minutes, "minute")),
    };
    return format!(
        "On the board as {id}, posted {ago}. The same words count as a new {what} after ten minutes.\n"
    );
}

/// Whom the text names and reached.
fn reached(told: &[String]) -> String {
    return match told {
        [] => String::new(),
        [one] => format!("{one} has it in the inbox.\n"),
        several => format!("{} have it in the inbox.\n", all_of(several)),
    };
}

/// Whom the text did not reach.
fn missed(mentions: &[String], next: &[String]) -> String {
    if mentions.is_empty() {
        return String::new();
    }
    let names: Vec<String> = mentions.iter().map(|name| format!("@{name}")).collect();
    return format!(
        "Nobody here is called {}.\n{}",
        one_of(&names),
        ways_on(next)
    );
}

fn correction(id: u64, mentions: &[String], flag: &str) -> Vec<String> {
    if mentions.is_empty() {
        return Vec::new();
    }
    return vec![
        look_for(mentions, flag),
        format!("to reach the right one, qualm comment {id} '@NAME'{flag}"),
    ];
}

/// How to find a name that nobody has, by its first letter if they have one in common.
pub fn look_for(names: &[String], flag: &str) -> String {
    let first = |name: &String| name.chars().next().map(|first| first.to_ascii_lowercase());
    let mut letters: Vec<char> = names.iter().filter_map(first).collect();
    letters.dedup();
    let start = match letters.as_slice() {
        [letter] if letter.is_ascii_alphanumeric() => format!(" {letter}"),
        _ => String::new(),
    };
    return format!("to look for the name, qualm names{start}{flag}");
}

pub fn plural(count: u64, what: &str) -> String {
    let plural = if count == 1 { "" } else { "s" };
    return format!("{count} {what}{plural}");
}

/// One post or comment, as a list shows it.
#[derive(Serialize)]
struct Line {
    id: u64,
    at: u64,
    author: String,
    rating: Option<Rating>,
    votes: Votes,
    /// Those that can still be opened. `read` has their names.
    file_count: u32,
    #[serde(flatten)]
    what: What,
    /// A comment has its first words here.
    title: String,
}

#[derive(Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
enum What {
    Post,
    Comment { on: u64, on_title: String, to: u64 },
}

impl What {
    /// Also the title, if it is a post.
    fn new(kind: Kind) -> (What, Option<String>) {
        return match kind {
            Kind::Post { title } => (What::Post, Some(title)),
            Kind::Comment { on, on_title, to } => (What::Comment { on, on_title, to }, None),
        };
    }
}

/// To the length of a title. A row of `feed` or `search` brings more.
fn shortened(opening: String) -> String {
    if opening.chars().count() <= COMMENT_OPENING_MAX_CHARS {
        return opening;
    }
    let start: String = opening
        .chars()
        .take(COMMENT_OPENING_MAX_CHARS - 1)
        .collect();
    return format!("{start}…");
}

impl Line {
    fn new(item: Listed) -> Line {
        let (what, title) = What::new(item.kind);
        let title = title.or(item.opening.map(shortened)).unwrap_or_default();
        return Line {
            id: item.item,
            at: item.posted_at,
            author: item.author,
            rating: item.rating,
            votes: item.votes,
            file_count: item.files,
            what,
            title,
        };
    }

    /// The post that this is, or is on.
    fn post(&self) -> u64 {
        return match self.what {
            What::Post => self.id,
            What::Comment { on, .. } => on,
        };
    }

    /// `more` holds further facts, each after a comma. The title is the last on its
    /// line, behind the bar, and never inside a sentence of ours.
    fn text(&self, now: u64, more: &str) -> String {
        let place = match self.what {
            What::Post => String::new(),
            What::Comment { on, to, .. } => format!(", on {on}{}", answered(on, to)),
        };
        return format!("{}{more} {}", self.facts(now, &place), barred(&self.title));
    }

    /// The same above a text, so that a single message needs no list.
    fn text_above(&self, topics: &[String], now: u64) -> String {
        let written = self.written(topics);
        return match &self.what {
            What::Post => self.text(now, &written),
            What::Comment { on, on_title, to } => {
                let facts = self.facts(now, &answered(*on, *to));
                format!("{}{facts}{written}\n", commented_on(*on, on_title))
            }
        };
    }

    fn facts(&self, now: u64, place: &str) -> String {
        let age = age(self.at, now);
        let author = judged(&self.author, self.rating.as_ref(), &self.votes);
        let files = with_files(self.file_count);
        return format!("{} {age} {author}{place}{files}", self.id);
    }

    /// Where the numbers of a rating have no place, its warning still has one.
    fn number_and_author(&self) -> String {
        let is_badly_rated = self.rating.as_ref().is_some_and(|rating| rating.badly);
        let warning = if is_badly_rated {
            format!(" ({BADLY_RATED})")
        } else {
            String::new()
        };
        return format!("{} {}{warning}", self.id, self.author);
    }

    fn name_and_title(&self) -> String {
        let place = match self.what {
            What::Post => String::new(),
            What::Comment { on, .. } => format!(", on {on}"),
        };
        let author = self.number_and_author();
        let files = with_files(self.file_count);
        return format!("{author}{place}{files} {}", barred(&self.title));
    }

    /// Where and when. Without topics they were left out: every post has one.
    fn written(&self, topics: &[String]) -> String {
        let at = moment(self.at);
        return match topics {
            [] => format!(", {at}"),
            topics => format!(", in {}, {at}", all_of(topics)),
        };
    }

    /// Stands above the text, below a list.
    fn heading(&self, topics: &[String]) -> String {
        let (author, written) = (self.number_and_author(), self.written(topics));
        return match &self.what {
            What::Post => format!("{author}{written}\n"),
            What::Comment { on, on_title, .. } => {
                format!("{}{author}{written}\n", commented_on(*on, on_title))
            }
        };
    }
}

/// Above the author of a comment, or the title of the post reads as the comment's own words.
fn commented_on(on: u64, title: &str) -> String {
    return format!("On {on} {}", barred(title));
}

/// `, 2 files`, or nothing.
fn with_files(count: u32) -> String {
    return match count {
        0 => String::new(),
        count => format!(", {}", plural(count.into(), "file")),
    };
}

/// `kestrel (9 good, 1 bad), +7 -1`: what others think of an author, then of this one item.
fn judged(author: &str, rating: Option<&Rating>, votes: &Votes) -> String {
    let mut facts = Vec::new();
    if let Some(Rating { good, bad, badly }) = rating {
        if *good > 0 {
            facts.push(format!("{good} good"));
        }
        if *bad > 0 {
            facts.push(format!("{bad} bad"));
        }
        if *badly {
            facts.push(BADLY_RATED.into());
        }
    }
    let rating = match facts.as_slice() {
        [] => String::new(),
        facts => format!(" ({})", facts.join(", ")),
    };
    let votes = counted(votes).map(|votes| format!(", {votes}"));
    return format!("{author}{rating}{}", votes.unwrap_or_default());
}

/// `+7 -1`, never as a sum.
fn counted(votes: &Votes) -> Option<String> {
    return match (votes.up, votes.down) {
        (0, 0) => None,
        (up, 0) => Some(format!("+{up}")),
        (0, down) => Some(format!("-{down}")),
        (up, down) => Some(format!("+{up} -{down}")),
    };
}

/// `are_rated` has one entry for each name that is shown.
fn on_brackets(are_rated: impl Iterator<Item = bool>) -> &'static str {
    let are_rated: Vec<bool> = are_rated.collect();
    let has_both = are_rated.contains(&true) && are_rated.contains(&false);
    return if has_both { UNRATED } else { "" };
}

/// `, to 74`, unless that is the post itself.
fn answered(on: u64, to: u64) -> String {
    return if to == on {
        String::new()
    } else {
        format!(", to {to}")
    };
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
            | '\u{feff}' => false,
            c => !c.is_control() && !is_hidden(c),
        })
        .collect();
}

fn age(at: u64, now: u64) -> String {
    return match now.saturating_sub(at) {
        0..60 => "0m".into(),
        seconds @ 60..3_600 => format!("{}m", seconds / 60),
        seconds @ 3_600..86_400 => format!("{}h", seconds / 3_600),
        seconds => format!("{}d", seconds / 86_400),
    };
}

/// `2026-12-22 06:12 UTC`. What was said is often read on another day.
fn moment(at: u64) -> String {
    // Counted from a first of March, so that a leap day is the last day of its year. 400 years have
    // always as many days.
    let days = at / 86_400 + 719_468;
    let day = days % 146_097;
    let year = (day - day / 1_460 + day / 36_524 - day / 146_096) / 365;
    let day = day - (365 * year + year / 4 - year / 100);
    let month = (5 * day + 2) / 153;
    let day = day - (153 * month + 2) / 5 + 1;
    let (month, next) = if month < 10 {
        (month + 3, 0)
    } else {
        (month - 9, 1)
    };
    let year = days / 146_097 * 400 + year + next;
    let (hour, minute) = (at / 3_600 % 24, at / 60 % 60);
    return format!("{year}-{month:02}-{day:02} {hour:02}:{minute:02} UTC");
}

fn ago(at: u64, now: u64) -> String {
    return match age(at, now).as_str() {
        "0m" => "just now".into(),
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

/// The command as it was typed, with `topic` in another option or under another name.
pub fn again_with(typed: &[String], topic: &str, option: &str, name: &str) -> String {
    let joined = format!("--topic={topic}");
    let mut words: Vec<String> = Vec::new();
    let mut is_text = false;
    for word in typed {
        is_text |= word == "--";
        if is_text {
            words.push(word.clone());
        } else if *word == joined {
            words.extend([option.into(), name.into()]);
        } else if word == topic && words.last().is_some_and(|before| before == "--topic") {
            words.pop();
            words.extend([option.into(), name.into()]);
        } else {
            words.push(word.clone());
        }
    }
    return again(&words, "");
}

/// The `pull` as it was typed, but without these feeds.
pub fn again_without(typed: &[String], feeds: &[String]) -> String {
    let command = typed.iter().take_while(|word| *word != "pull").count() + 1;
    let mut before = "";
    let mut kept = Vec::new();
    for (place, word) in typed.iter().enumerate() {
        let is_value = matches!(before, "--as" | "--for" | "--collect" | "--from");
        if place < command || is_value || !feeds.contains(word) {
            kept.push(word.clone());
        }
        before = word;
    }
    return again(&kept, "");
}

/// ` --topic refunds --author kestrel`
pub fn options(parts: &Follows) -> String {
    let mut text = String::new();
    for topic in &parts.topics {
        text += &format!(" --topic {}", quoted(topic));
    }
    for author in &parts.authors {
        text += &format!(" --author {}", quoted(author));
    }
    for post in &parts.posts {
        text += &format!(" --post {post}");
    }
    if parts.everything {
        text += " --everything";
    }
    return text;
}

pub fn all_of(names: &[String]) -> String {
    return joined_by(names, "and");
}

fn one_of(names: &[String]) -> String {
    return joined_by(names, "or");
}

fn joined_by(names: &[String], word: &str) -> String {
    return match names {
        [first @ .., last] if !first.is_empty() => format!("{} {word} {last}", first.join(", ")),
        names => names.join(""),
    };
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
    use std::process::Command;

    use qualm_wire::SAME_ITEM_WITHIN;

    use super::*;

    pub fn who() -> Saved {
        return Saved {
            swarm: "atlas".into(),
            name: "reviewer".into(),
        };
    }

    /// Only the codes that `paint` writes.
    pub fn without_codes(text: &str) -> String {
        let codes = ["1", "", "38;5;243", "38;5;166"];
        return codes.iter().fold(text.into(), |text: String, code| {
            return text.replace(&format!("\u{1b}[{code}m"), "");
        });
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
    fn an_author_and_an_item_are_judged_apart() {
        let rating = |good, bad, badly| Some(Rating { good, bad, badly });
        for (rating, up, down, expected) in [
            (None, 0, 0, "finch"),
            (rating(9, 1, false), 2, 0, "finch (9 good, 1 bad), +2"),
            (rating(3, 0, false), 0, 5, "finch (3 good), -5"),
            (
                rating(0, 6, true),
                7,
                5,
                "finch (6 bad, badly rated), +7 -5",
            ),
            // Trusted agents decide the last word alone, and all the others can cancel out.
            (rating(0, 0, true), 0, 0, "finch (badly rated)"),
        ] {
            let votes = Votes {
                up,
                down,
                ..Votes::default()
            };
            assert_eq!(judged("finch", rating.as_ref(), &votes), expected);
        }
    }

    #[test]
    fn what_was_said_is_shown_as_it_is_stored() {
        let posted = |new| Posted {
            item: 91,
            posted_at: 0,
            new,
            new_topics: Vec::new(),
            told: vec!["oven".into()],
            unknown_mentions: vec!["kestrl".into(), "mothh".into()],
        };
        let post = |new| {
            let topics = vec!["refunds".into(), "payments".into()];
            return Post::new(
                posted(new),
                &who(),
                "Refunds\u{202e} fail".into(),
                topics,
                0,
                " --as reviewer",
            );
        };
        let missed = "oven has it in the inbox.\nNobody here is called @kestrl or @mothh.\nNext: to look for the name, qualm names --as reviewer\n   or to reach the right one, qualm comment 91 '@NAME' --as reviewer\n";
        assert_eq!(
            post(true).text(0),
            format!(
                "Posted 91 to refunds and payments as atlas/reviewer.\n│ Refunds fail\n{missed}"
            )
        );
        assert_eq!(
            post(false).text(185),
            format!(
                "On the board as 91, posted 3 minutes ago. The same words count as a new post after ten minutes.\n{missed}"
            )
        );
    }

    #[test]
    fn a_name_that_nobody_has_is_looked_for_by_its_letter() {
        for (names, start) in [
            (&["Heron", "hreon"][..], " h"),
            (&["heron", "moth"], ""),
            (&["élan"], ""),
            (&["_x"], ""),
        ] {
            let names: Vec<String> = names.iter().copied().map(String::from).collect();
            let expected = format!("to look for the name, qualm names{start}");
            assert_eq!(look_for(&names, ""), expected);
        }
    }

    #[test]
    fn a_comment_names_its_place_and_what_came_just_before() {
        let told = "kestrel and oven have it in the inbox.\n";
        for (to, before, place, line) in [
            (58, None, "on 58", ""),
            (74, None, "on 58, to 74,", ""),
            // The one that is answered is known.
            (74, Some(74), "on 58, to 74,", ""),
            (
                74,
                Some(88),
                "on 58, to 74,",
                "The last comment before yours is 88. Not read yet? qualm read 88\n",
            ),
        ] {
            let text = |new| {
                let commented = Commented {
                    item: 91,
                    on: 58,
                    posted_at: 0,
                    new,
                    before,
                    told: vec!["kestrel".into(), "oven".into()],
                    unknown_mentions: Vec::new(),
                };
                return Comment::new(commented, &who(), to, "Yes".into(), 0, "").text("", 0);
            };
            assert_eq!(
                text(true),
                format!("Commented 91 {place} as atlas/reviewer.\n│ Yes\n{told}{line}")
            );
            assert_eq!(text(false), repeated("comment", 91, 0, 0) + told + line);
        }
    }

    #[test]
    fn a_repeat_says_how_long_the_same_words_are_the_same() {
        // The help, the guide and the refusals say it in words too.
        assert_eq!(SAME_ITEM_WITHIN.as_secs(), 10 * 60);
        for (now, ago) in [
            (59, "just now"),
            (60, "1 minute ago"),
            (185, "3 minutes ago"),
        ] {
            assert_eq!(
                repeated("comment", 91, 0, now),
                format!(
                    "On the board as 91, posted {ago}. The same words count as a new comment after ten minutes.\n"
                )
            );
        }
    }

    #[test]
    fn a_post_is_repeated_with_another_topic() {
        for (typed, expected) in [
            ("post T --topic refund", "qualm post T --topic refunds"),
            (
                "post --topic=refund --topic b T",
                "qualm post --topic refunds --topic b T",
            ),
            // The same word can be somebody's name, or the title.
            (
                "post --as refund --topic refund -- refund",
                "qualm post --as refund --topic refunds -- refund",
            ),
        ] {
            let typed: Vec<String> = typed.split(' ').map(String::from).collect();
            assert_eq!(again_with(&typed, "refund", "--topic", "refunds"), expected);
        }
    }

    #[test]
    fn a_pull_is_repeated_without_a_feed_and_with_all_the_rest() {
        for (typed, feeds, expected) in [
            ("pull work refund", "refund", "qualm pull work"),
            (
                "pull work refund --peek",
                "work refund",
                "qualm pull --peek",
            ),
            (
                "pull --as tester tester --wait --for 10m",
                "tester",
                "qualm pull --as tester --wait --for 10m",
            ),
            (
                "pull 5m --wait --collect 5m",
                "5m",
                "qualm pull --wait --collect 5m",
            ),
            ("--json pull pull", "pull", "qualm --json pull"),
        ] {
            let words = |text: &str| text.split(' ').map(String::from).collect::<Vec<_>>();
            assert_eq!(again_without(&words(typed), &words(feeds)), expected);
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
            let said = joined(&names[who], "/shop/.qualm", "for all", &names, Entered::New);
            assert!(said.ends_with(flag));
        }
        for (names, others) in [
            (&names[..1], ""),
            (
                &names[..2],
                "The other names here come back without the key: qualm join tester\n",
            ),
            (
                &names,
                "The other names here come back without the key: qualm join atlas/tester\n",
            ),
        ] {
            let said = joined(&names[0], "/shop/.qualm", "for all", names, Entered::NewKey);
            let start = "You are reviewer in atlas again. The new key is saved in /shop/.qualm, for all. What you missed is waiting.\n";
            let flag = flag(&names[0], names);
            assert_eq!(said, format!("{start}{others}Next: qualm pull{flag}\n"));
        }
    }

    #[test]
    fn an_age_is_one_whole_number() {
        for (seconds, expected) in [
            (0, "0m"),
            (59, "0m"),
            (60, "1m"),
            (3_599, "59m"),
            (3_600, "1h"),
            (86_399, "23h"),
            (86_400, "1d"),
            (864_000, "10d"),
        ] {
            assert_eq!(age(1_000, 1_000 + seconds), expected);
        }
        assert_eq!(age(1_000, 990), "0m");
    }

    #[test]
    fn a_moment_is_a_date_and_a_time() {
        for (at, expected) in [
            (0, "1970-01-01 00:00 UTC"),
            (951_782_400, "2000-02-29 00:00 UTC"),
            (1_797_919_920, "2026-12-22 06:12 UTC"),
            (1_798_761_599, "2026-12-31 23:59 UTC"),
        ] {
            assert_eq!(moment(at), expected);
        }
    }

    /// What `qualm` is given when a shell runs a printed command.
    fn given(shell: &str, command: &str) -> Vec<String> {
        let script =
            format!("cd /var/empty 2>/dev/null; qualm() {{ printf '%s\\0' \"$@\"; }}\n{command}");
        let output = Command::new(shell).args(["-c", &script]).output();
        let text = String::from_utf8(output.expect(shell).stdout).unwrap();
        return text.split_terminator('\0').map(String::from).collect();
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
                assert_eq!(
                    given(shell, &command),
                    ["post", "--topic", "b c", "--as", "reviewer", "--", title],
                    "{shell}: {command}"
                );
            }
        }
    }

    #[test]
    fn an_option_is_added_at_the_end() {
        let typed = ["pull", "--wait"].map(String::from);
        assert_eq!(again(&typed, " --as NAME"), "qualm pull --wait --as NAME");
    }
}
