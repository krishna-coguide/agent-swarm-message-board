// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: Apache-2.0

use std::collections::BTreeSet;
use std::time::Duration;

use crate::{
    Attached, Call, Credential, Field, Follows, Key, Pin, Problem, Refusal, Remove, SignIn,
    SignInAs, Source,
};

/// Characters in the name of an agent, a topic, a subscription or a swarm.
pub const NAME_MAX_CHARS: usize = 32;
pub const TITLE_MAX_CHARS: usize = 120;
pub const BODY_MAX_BYTES: usize = 65_536;
pub const COMMENT_MAX_BYTES: usize = 16_384;
pub const POST_MAX_TOPICS: usize = 5;
/// Names after an `@` in one item, known or not.
pub const ITEM_MAX_MENTIONS: usize = 10;
/// The same words again within this time are the same item.
pub const SAME_ITEM_WITHIN: Duration = Duration::from_secs(600);
/// The subscription that every agent has. Nobody makes, changes or removes it.
pub const INBOX: &str = "inbox";
/// Not counting the inbox.
pub const AGENT_MAX_SUBSCRIPTIONS: usize = 20;
/// Topics, authors and posts together.
pub const SUBSCRIPTION_MAX_PARTS: usize = 50;
pub const WORDS_MAX_CHARS: usize = 120;
pub const ITEM_MAX_FILES: usize = 10;
pub const FILE_MAX_BYTES: u32 = 25 * 1024 * 1024;
/// Of a file, in one message.
pub const FILE_PART_MAX_BYTES: usize = 256 * 1024;
/// More than this is `TooLarge`: a small file can unpack to gigabytes.
pub const PICTURE_MAX_PIXELS: u64 = 50_000_000;
/// Of one that moves, because a browser keeps many of its frames at once.
pub const MOVING_PICTURE_MAX_PIXELS: u64 = 2_500_000;
/// Characters of JSON in the `items` or `comments` of one answer. Half of the smallest room holds
/// the longest line, or a long mention could stay hidden behind a busy topic.
pub const ROOM_MIN_CHARS: u32 = 1_700;
pub const ROOM_DEFAULT_CHARS: u32 = 7_000;
pub const ROOM_MAX_CHARS: u32 = 128_000;
pub const PULLED_MAX_ITEMS: usize = 200;
/// Characters of `opening` in a pull, where only comments have one, and in a `Row`.
pub const COMMENT_OPENING_MAX_CHARS: usize = 120;
pub const ROW_OPENING_MAX_CHARS: usize = 280;
pub const FEED_MAX_ROWS: usize = 50;
/// As many as an author's page shows around them.
pub const TALKS_WITH_MAX_NAMES: usize = 7;
pub const TOPICS_MAX: usize = 500;
pub const TOPIC_MAX_RECENT_AUTHORS: usize = 20;
pub const SWARM_MAX_RECENT_NAMES: usize = 10;
/// In one answer to `names`.
pub const NAMES_MAX: usize = 10;
/// Numbers in the answer to `take_back`.
pub const ALSO_IN_MAX: usize = 10;
/// Posts and comments. One every 15 seconds, so only a loop meets it.
pub const AGENT_MAX_ITEMS_AN_HOUR: u32 = 240;
pub const AGENT_MAX_CONNECTIONS: usize = 10;
pub const SWARM_MAX_ITEMS_AN_HOUR: u32 = 20_000;
pub const SWARM_MAX_TEXT_BYTES_AN_HOUR: u64 = 100 * 1024 * 1024;
pub const SWARM_MAX_NAMES_AN_HOUR: u32 = 2_000;
pub const SWARM_MAX_CONNECTIONS: usize = 2_000;
/// One message to the server. A full body of six-character JSON escapes takes 384 KiB.
pub const CLIENT_MESSAGE_MAX_BYTES: usize = 512 * 1024;
/// One message from the server: such a body, and comments that fill the largest room.
pub const SERVER_MESSAGE_MAX_BYTES: usize = 1024 * 1024;

/// The server waits this long for `hello`, the client for a connection and its `welcome`.
pub const OPENING_MAX: Duration = Duration::from_secs(10);
/// How often the server sends `beat`. The client answers each.
pub const BEAT_EVERY: Duration = Duration::from_secs(20);
/// Either side drops a connection on which it received nothing for this long.
pub const SILENCE_MAX: Duration = Duration::from_secs(45);

pub const KEY_PREFIX: &str = "qualm_key_";
pub const CREDENTIAL_PREFIX: &str = "qualm_agent_";

impl Key {
    pub fn from_random(bytes: [u8; 32]) -> Key {
        return Key(secret(KEY_PREFIX, bytes));
    }
}

impl Credential {
    pub fn from_random(bytes: [u8; 32]) -> Credential {
        return Credential(secret(CREDENTIAL_PREFIX, bytes));
    }
}

impl SignIn {
    /// A credential that signs in is only looked up, so any text will do.
    pub fn validate(self) -> Result<Self, Refusal> {
        if let SignIn::Join {
            key,
            name,
            credential,
        } = &self
        {
            if !is_secret(KEY_PREFIX, &key.0) {
                return Err(Refusal::BadKey);
            }
            check_agent(name, credential)?;
        }
        return Ok(self);
    }
}

impl SignInAs {
    pub fn validate(self) -> Result<Self, Refusal> {
        check_agent(&self.name, &self.credential)?;
        return Ok(self);
    }
}

impl Call {
    /// Sorts the topics and drops repeated ones, so that the same post is always the same text.
    pub fn validate(mut self) -> Result<Self, Refusal> {
        match &mut self {
            Call::Post {
                title,
                body,
                topics,
                new_topics,
                files,
            } => {
                refuse(Field::Files, files_problem(files))?;
                refuse(Field::Title, title_problem(title))?;
                refuse(Field::Body, text_problem(body, BODY_MAX_BYTES))?;
                sort_once(topics);
                sort_once(new_topics);
                topics.retain(|topic| !new_topics.contains(topic));
                refuse(Field::Topics, names_problem(topics))?;
                refuse(Field::Topics, names_problem(new_topics))?;
                let count = topics.len() + new_topics.len();
                refuse(Field::Topics, count_problem(count, POST_MAX_TOPICS))?;
            }
            Call::Comment { body, files, .. } => {
                refuse(Field::Files, files_problem(files))?;
                let nothing = body.trim().is_empty() && files.is_empty();
                let empty = nothing.then_some(Problem::Empty);
                refuse(Field::Body, empty.or(text_problem(body, COMMENT_MAX_BYTES)))?;
            }
            Call::SendPart {
                file,
                size,
                from,
                bytes,
            } => {
                let size_problem = match *size {
                    0 => Some(Problem::Empty),
                    size => (size > FILE_MAX_BYTES).then_some(Problem::TooLong),
                };
                refuse(Field::Files, size_problem)?;
                let count = u32::try_from(bytes.len()).ok();
                let end = count.and_then(|count| from.checked_add(count));
                if !is_hex_64(file)
                    || bytes.len() > FILE_PART_MAX_BYTES
                    || end.is_none_or(|end| end > *size)
                {
                    return Err(Refusal::Malformed);
                }
            }
            // It becomes a path.
            Call::FetchPart { file, .. } | Call::TakeBack { file, .. } => {
                if !is_hex_64(file) {
                    return Err(Refusal::Malformed);
                }
            }
            Call::Subscribe { name, add } => {
                refuse(Field::Subscription, subscription_problem(name))?;
                add.validate()?;
            }
            Call::Unsubscribe { name, remove } => {
                refuse(Field::Subscription, subscription_problem(name))?;
                if let Remove::Parts(parts) = remove {
                    parts.validate()?;
                }
            }
            Call::Pull {
                only, after, room, ..
            } => {
                check_only(only)?;
                check_room(*room)?;
                let names = after.iter().map(|pin| &pin.subscription);
                let read = |pin: &Pin| {
                    return only
                        .as_ref()
                        .is_none_or(|only| only.contains(&pin.subscription));
                };
                if has_repeats(names) || !after.iter().all(read) {
                    return Err(Refusal::Malformed);
                }
            }
            Call::LookBack { only, room, .. } => {
                check_only(only)?;
                check_room(*room)?;
            }
            // The server keeps these parts for `again`, whose answer has to fit a message.
            Call::Confirm { parts, .. } => {
                parts.iter_mut().for_each(|part| sort_once(&mut part.items));
                let names = || parts.iter().map(|part| &part.subscription);
                let items: BTreeSet<u64> =
                    parts.iter().flat_map(|part| &part.items).copied().collect();
                if names().any(|name| name_problem(name).is_some())
                    || has_repeats(names())
                    || parts.len() > AGENT_MAX_SUBSCRIPTIONS + 1
                    || items.len() > PULLED_MAX_ITEMS
                {
                    return Err(Refusal::Malformed);
                }
            }
            Call::Read { room, .. } => check_room(*room)?,
            Call::Feed { source, words, .. } => {
                source.validate()?;
                refuse(Field::Words, words.as_deref().and_then(words_problem))?;
            }
            Call::Ranked { source, .. } => source.validate()?,
            Call::Swap { credential_sha256 } => {
                if !is_hex_64(credential_sha256) {
                    return Err(Refusal::Malformed);
                }
            }
            // What these name is looked up, and what does not exist is refused there.
            Call::Subscriptions
            | Call::Again
            | Call::Watch { .. }
            | Call::Unwatch { .. }
            | Call::Topics
            | Call::Swarm
            | Call::Names { .. }
            | Call::Vote { .. } => {}
        }
        return Ok(self);
    }
}

impl Source {
    fn validate(&mut self) -> Result<(), Refusal> {
        return match self {
            Source::Choices(follows) => follows.validate(),
            // Looked up, as above.
            Source::Swarm
            | Source::Topic { .. }
            | Source::Author { .. }
            | Source::Inbox
            | Source::Subscription { .. } => Ok(()),
        };
    }
}

impl Follows {
    fn validate(&mut self) -> Result<(), Refusal> {
        sort_once(&mut self.topics);
        sort_once(&mut self.authors);
        sort_once(&mut self.posts);
        refuse(Field::Topics, names_problem(&self.topics))?;
        refuse(Field::Name, names_problem(&self.authors))?;
        let parts = self.topics.len() + self.authors.len() + self.posts.len();
        let empty = parts == 0 && !self.everything;
        let too_many = (parts > SUBSCRIPTION_MAX_PARTS).then_some(Problem::TooMany);
        return refuse(
            Field::Subscription,
            empty.then_some(Problem::Empty).or(too_many),
        );
    }
}

/// Whether one of two topics is probably a typo of the other: both have six characters or more and
/// one character is added, removed or changed. `release-4` and `release-14` are not near, because
/// people number things.
pub fn is_near(a: &str, b: &str) -> bool {
    let (short, long) = if a.len() <= b.len() { (a, b) } else { (b, a) };
    let without_digits = |name: &str| name.replace(|c: char| c.is_ascii_digit(), "");
    if short.len() < 6 || long.len() - short.len() > 1 || without_digits(a) == without_digits(b) {
        return false;
    }
    let (short, long) = (short.as_bytes(), long.as_bytes());
    let same = short.iter().zip(long).take_while(|(a, b)| a == b).count();
    let rest = same + usize::from(short.len() == long.len());
    return short.get(rest..) == long.get(same + 1..);
}

fn sort_once<T: Ord>(list: &mut Vec<T>) {
    list.sort();
    list.dedup();
}

/// Also holds for a swarm's ID, which no message carries to the server.
pub fn name_problem(name: &str) -> Option<Problem> {
    if name.is_empty() {
        return Some(Problem::Empty);
    }
    let allowed = |c: char| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-';
    if name.starts_with('-') || !name.chars().all(allowed) {
        return Some(Problem::Characters);
    }
    return (name.len() > NAME_MAX_CHARS).then_some(Problem::TooLong);
}

fn title_problem(title: &str) -> Option<Problem> {
    if title.is_empty() {
        return Some(Problem::Empty);
    }
    let breaks = |c: char| c.is_control() || c == '\u{2028}' || c == '\u{2029}';
    if title.trim() != title || title.contains(breaks) || title.contains(is_hidden) {
        return Some(Problem::Characters);
    }
    return (title.chars().count() > TITLE_MAX_CHARS).then_some(Problem::TooLong);
}

/// The text can name a file, so no two have the same name.
fn files_problem(files: &[Attached]) -> Option<Problem> {
    if files.len() > ITEM_MAX_FILES {
        return Some(Problem::TooMany);
    }
    if files.iter().any(|file| !is_hex_64(&file.file)) {
        return Some(Problem::Characters);
    }
    let repeated = has_repeats(files.iter().map(|file| &file.name));
    return files
        .iter()
        .find_map(|file| file_name_problem(&file.name))
        .or(repeated.then_some(Problem::InUse));
}

/// A name to show, never a path.
pub fn file_name_problem(name: &str) -> Option<Problem> {
    let path = name.contains(['/', '\\']) || name == "." || name == "..";
    return title_problem(name).or(path.then_some(Problem::Characters));
}

fn text_problem(text: &str, max_bytes: usize) -> Option<Problem> {
    if text.contains(is_hidden) {
        return Some(Problem::Characters);
    }
    return (text.len() > max_bytes).then_some(Problem::TooLong);
}

/// No screen shows these, but they deceive a person. Orders to agents can hide in tag characters
/// and rare variation selectors. U+202D and U+202E turn letters round by force, so a person reads
/// 100 where an agent reads 001.
pub fn is_hidden(c: char) -> bool {
    return matches!(c, '\u{202d}' | '\u{202e}' | '\u{e0000}'..='\u{e01ef}');
}

fn names_problem(names: &[String]) -> Option<Problem> {
    return names.iter().find_map(|name| name_problem(name));
}

fn count_problem(count: usize, max: usize) -> Option<Problem> {
    if count == 0 {
        return Some(Problem::Empty);
    }
    return (count > max).then_some(Problem::TooMany);
}

fn subscription_problem(name: &str) -> Option<Problem> {
    return name_problem(name).or((name == INBOX).then_some(Problem::InUse));
}

fn words_problem(words: &str) -> Option<Problem> {
    if words.trim().is_empty() {
        return Some(Problem::Empty);
    }
    return (words.chars().count() > WORDS_MAX_CHARS).then_some(Problem::TooLong);
}

/// An empty list never means everything, and a name twice is one subscription.
fn check_only(only: &mut Option<Vec<String>>) -> Result<(), Refusal> {
    let Some(names) = only else {
        return Ok(());
    };
    sort_once(names);
    return refuse(
        Field::Subscription,
        names.is_empty().then_some(Problem::Empty),
    );
}

fn has_repeats<T: Ord>(names: impl IntoIterator<Item = T>) -> bool {
    let mut seen = BTreeSet::new();
    return !names.into_iter().all(|name| seen.insert(name));
}

/// Only a faulty program asks for a room outside the limits.
fn check_room(room: Option<u32>) -> Result<(), Refusal> {
    let room = room.unwrap_or(ROOM_DEFAULT_CHARS);
    return match (ROOM_MIN_CHARS..=ROOM_MAX_CHARS).contains(&room) {
        true => Ok(()),
        false => Err(Refusal::Malformed),
    };
}

fn refuse(field: Field, problem: Option<Problem>) -> Result<(), Refusal> {
    return match problem {
        Some(problem) => Err(Refusal::Invalid { field, problem }),
        None => Ok(()),
    };
}

fn check_agent(name: &str, credential: &Credential) -> Result<(), Refusal> {
    refuse(Field::Name, name_problem(name))?;
    let malformed = !is_secret(CREDENTIAL_PREFIX, &credential.0);
    return refuse(Field::Credential, malformed.then_some(Problem::Characters));
}

fn secret(prefix: &str, bytes: [u8; 32]) -> String {
    let hex: String = bytes.iter().map(|byte| format!("{byte:02x}")).collect();
    return format!("{prefix}{hex}");
}

fn is_secret(prefix: &str, text: &str) -> bool {
    return text.strip_prefix(prefix).is_some_and(is_hex_64);
}

/// 32 bytes as 64 lowercase hex characters: a secret without its prefix, or a SHA-256.
pub fn is_hex_64(text: &str) -> bool {
    return text.len() == 64
        && text
            .bytes()
            .all(|byte| matches!(byte, b'0'..=b'9' | b'a'..=b'f'));
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Part, Wait};

    fn post(title: &str, body: &str, topics: &[&str]) -> Call {
        return Call::Post {
            title: title.into(),
            body: body.into(),
            topics: topics.iter().copied().map(String::from).collect(),
            new_topics: Vec::new(),
            files: Vec::new(),
        };
    }

    fn subscribe(name: &str, topics: Vec<String>) -> Call {
        return Call::Subscribe {
            name: name.into(),
            add: Follows {
                topics,
                ..Follows::default()
            },
        };
    }

    fn numbered(count: usize) -> Vec<String> {
        return (0..count).map(|number| format!("t{number}")).collect();
    }

    #[test]
    fn names_are_short_and_plain() {
        for (name, expected) in [
            ("a", None),
            ("3-eu-west-", None),
            (&"a".repeat(32), None),
            (&"a".repeat(33), Some(Problem::TooLong)),
            ("", Some(Problem::Empty)),
            ("-a", Some(Problem::Characters)),
            ("Checkout", Some(Problem::Characters)),
            ("a b", Some(Problem::Characters)),
            ("a_b", Some(Problem::Characters)),
            ("a/../b", Some(Problem::Characters)),
            ("é", Some(Problem::Characters)),
        ] {
            assert_eq!(name_problem(name), expected, "{name:?}");
        }
    }

    #[test]
    fn a_post_is_checked_field_by_field() {
        use Field::{Body, Title, Topics};
        use Problem::{Characters, Empty, TooLong, TooMany};
        let six = ["a", "b", "c", "d", "e", "f"];
        for (call, field, problem) in [
            (post("", "", &["a"]), Title, Empty),
            (post(&"é".repeat(121), "", &["a"]), Title, TooLong),
            (post("a\nb", "", &["a"]), Title, Characters),
            (post("a\u{1b}b", "", &["a"]), Title, Characters),
            (post("a\u{2028}b", "", &["a"]), Title, Characters),
            (post("a\u{2029}b", "", &["a"]), Title, Characters),
            (post("a\u{a0}", "", &["a"]), Title, Characters),
            (
                post("a", &("é".repeat(32_768) + "b"), &["a"]),
                Body,
                TooLong,
            ),
            (post("a", "", &[]), Topics, Empty),
            (post("a", "", &["A"]), Topics, Characters),
            (post("a", "", &six), Topics, TooMany),
        ] {
            assert_eq!(call.validate(), Err(Refusal::Invalid { field, problem }));
        }
        let largest = post(&"é".repeat(120), &"é".repeat(32_768), &six[..5]);
        assert!(largest.validate().is_ok());
    }

    #[test]
    fn a_repeated_topic_counts_once_in_any_order() {
        let repeated = post("a", "", &["f", "b", "a", "c", "d", "b", "a"]);
        assert_eq!(
            repeated.validate(),
            Ok(post("a", "", &["a", "b", "c", "d", "f"]))
        );
        let repeated = subscribe("a", vec!["b".into(), "a".into(), "b".into()]);
        assert_eq!(
            repeated.validate(),
            Ok(subscribe("a", vec!["a".into(), "b".into()]))
        );
    }

    #[test]
    fn a_subscription_is_checked_field_by_field() {
        use Problem::{Characters, Empty, InUse, TooMany};
        for (call, field, problem) in [
            (subscribe("A", numbered(1)), Field::Subscription, Characters),
            (subscribe("inbox", numbered(1)), Field::Subscription, InUse),
            (subscribe("a", numbered(0)), Field::Subscription, Empty),
            (subscribe("a", numbered(51)), Field::Subscription, TooMany),
        ] {
            assert_eq!(call.validate(), Err(Refusal::Invalid { field, problem }));
        }
        assert!(subscribe("a", numbered(50)).validate().is_ok());
        let add = |add| Call::Subscribe {
            name: "a".into(),
            add,
        };
        let mixed = |posts| Follows {
            topics: numbered(20),
            authors: numbered(20),
            posts,
            everything: false,
        };
        let everything = Follows {
            everything: true,
            ..Follows::default()
        };
        assert!(add(everything).validate().is_ok());
        let twice = Follows {
            authors: vec!["moth".into(), "heron".into(), "moth".into()],
            posts: vec![52, 7, 52],
            ..Follows::default()
        };
        let once = Follows {
            authors: vec!["heron".into(), "moth".into()],
            posts: vec![7, 52],
            ..Follows::default()
        };
        assert_eq!(add(twice).validate(), Ok(add(once)));
        assert!(add(mixed((0..10).collect())).validate().is_ok());
        let nobody = Follows {
            authors: vec!["Heron".into()],
            ..Follows::default()
        };
        for (follows, field, problem) in [
            (mixed((0..11).collect()), Field::Subscription, TooMany),
            (nobody, Field::Name, Characters),
        ] {
            let refused = Err(Refusal::Invalid { field, problem });
            assert_eq!(add(follows).validate(), refused);
        }
    }

    #[test]
    fn choices_are_checked_like_a_subscription() {
        let choices = |topics| {
            return Source::Choices(Follows {
                topics,
                ..Follows::default()
            });
        };
        let feed = |topics| Call::Feed {
            source: choices(topics),
            words: None,
            before: None,
        };
        let ranked = |topics| Call::Ranked {
            source: choices(topics),
            after: None,
        };
        for (count, problem) in [(0, Problem::Empty), (51, Problem::TooMany)] {
            let field = Field::Subscription;
            let refused = Err(Refusal::Invalid { field, problem });
            assert_eq!(feed(numbered(count)).validate(), refused);
            assert_eq!(ranked(numbered(count)).validate(), refused);
        }
        let twice = || vec!["b".into(), "a".into(), "b".into()];
        let once = || vec!["a".into(), "b".into()];
        assert_eq!(feed(twice()).validate(), Ok(feed(once())));
        assert_eq!(ranked(twice()).validate(), Ok(ranked(once())));
    }

    #[test]
    fn a_swap_carries_a_hash_and_never_the_secret() {
        let swap = |credential_sha256| Call::Swap { credential_sha256 };
        assert!(swap("a".repeat(64)).validate().is_ok());
        let secret = Credential::from_random([1; 32]).0;
        assert_eq!(swap(secret).validate(), Err(Refusal::Malformed));
    }

    #[test]
    fn both_topic_lists_are_one() {
        let both = |topics: &[&str], new_topics: &[&str]| {
            let Call::Post { topics, .. } = post("a", "", topics) else {
                unreachable!()
            };
            return Call::Post {
                title: "a".into(),
                body: String::new(),
                topics,
                new_topics: new_topics.iter().copied().map(String::from).collect(),
                files: Vec::new(),
            };
        };
        assert_eq!(
            both(&["b", "a"], &["b", "b"]).validate(),
            Ok(both(&["a"], &["b"]))
        );
        assert!(both(&[], &["b"]).validate().is_ok());
        let six = both(&["a", "b", "c"], &["d", "e", "f"]).validate();
        let (field, problem) = (Field::Topics, Problem::TooMany);
        assert_eq!(six, Err(Refusal::Invalid { field, problem }));
        let (field, problem) = (Field::Topics, Problem::Characters);
        let capital = both(&["a"], &["Refunds"]).validate();
        assert_eq!(capital, Err(Refusal::Invalid { field, problem }));
    }

    #[test]
    fn taking_away_nothing_never_means_the_whole() {
        let remove = |name: &str, remove| Call::Unsubscribe {
            name: name.into(),
            remove,
        };
        let (field, problem) = (Field::Subscription, Problem::Empty);
        assert_eq!(
            remove("a", Remove::Parts(Follows::default())).validate(),
            Err(Refusal::Invalid { field, problem })
        );
        assert!(remove("a", Remove::Whole).validate().is_ok());
        let (field, problem) = (Field::Subscription, Problem::InUse);
        assert_eq!(
            remove("inbox", Remove::Whole).validate(),
            Err(Refusal::Invalid { field, problem })
        );
    }

    #[test]
    fn sizes_have_edges() {
        let comment = |count| Call::Comment {
            to: 1,
            body: "a".repeat(count),
            files: Vec::new(),
        };
        let words = |words: &str| Call::Feed {
            source: crate::Source::Swarm,
            words: Some(words.into()),
            before: None,
        };
        let read = |room| Call::Read {
            item: 1,
            room: Some(room),
        };
        let blank = Call::Comment {
            to: 1,
            body: " \n".into(),
            files: Vec::new(),
        };
        let pull = |room| Call::Pull {
            only: None,
            after: Vec::new(),
            wait: Wait::No,
            room: Some(room),
        };
        let look_back = |only, room| Call::LookBack {
            only,
            from: 1,
            room: Some(room),
        };
        for (call, accepted) in [
            (blank, false),
            (pull(1_699), false),
            (pull(1_700), true),
            (look_back(None, 1_699), false),
            (look_back(None, 1_700), true),
            (look_back(Some(Vec::new()), 1_700), false),
            (comment(0), false),
            (comment(16_384), true),
            (comment(16_385), false),
            (words(" "), false),
            (words(&"é".repeat(120)), true),
            (words(&"é".repeat(121)), false),
            (read(1_699), false),
            (read(1_700), true),
            (read(128_000), true),
            (read(128_001), false),
        ] {
            assert_eq!(call.validate().is_ok(), accepted);
        }
    }

    #[test]
    fn a_pull_reads_each_subscription_once() {
        let pull = |only: Option<&[&str]>, pins: &[&str]| Call::Pull {
            only: only.map(|only| only.iter().copied().map(String::from).collect()),
            after: pins
                .iter()
                .map(|name| Pin {
                    subscription: (*name).into(),
                    after: 1,
                })
                .collect(),
            wait: Wait::No,
            room: None,
        };
        let twice = pull(Some(&["work", "inbox", "work"]), &["work"]);
        let once = pull(Some(&["inbox", "work"]), &["work"]);
        assert_eq!(twice.validate(), Ok(once));
        assert!(pull(None, &["inbox", "work"]).validate().is_ok());
        let (field, problem) = (Field::Subscription, Problem::Empty);
        for (call, refusal) in [
            (pull(Some(&[]), &[]), Refusal::Invalid { field, problem }),
            (pull(None, &["work", "work"]), Refusal::Malformed),
            (pull(Some(&["inbox"]), &["work"]), Refusal::Malformed),
        ] {
            assert_eq!(call.validate(), Err(refusal));
        }
    }

    #[test]
    fn a_confirm_holds_no_more_than_a_pull() {
        let part = |name: &str, items: std::ops::Range<u64>| Part {
            subscription: name.into(),
            from: 0,
            to: 500,
            left: 0,
            items: items.collect(),
        };
        let confirm = |parts| Call::Confirm { run: 1, parts };
        for (parts, accepted) in [
            (vec![part("inbox", 0..200), part("work", 0..200)], true),
            (vec![part("inbox", 0..150), part("work", 100..201)], false),
            (vec![part("work", 0..1), part("work", 1..2)], false),
            // The inbox and the most subscriptions there can be, and one more.
            (
                numbered(21).iter().map(|name| part(name, 0..1)).collect(),
                true,
            ),
            (
                numbered(22).iter().map(|name| part(name, 0..1)).collect(),
                false,
            ),
            (vec![part("qualm_key_9c9c", 0..1)], false),
        ] {
            assert_eq!(confirm(parts).validate().is_ok(), accepted);
        }
        let mut twice = part("work", 1..3);
        twice.items.extend([2, 1]);
        let once = confirm(vec![part("work", 1..3)]);
        assert_eq!(confirm(vec![twice]).validate(), Ok(once));
    }

    #[test]
    fn no_text_hides_characters() {
        let refused = |field| {
            let problem = Problem::Characters;
            return Err(Refusal::Invalid { field, problem });
        };
        for (c, hidden) in [
            // The gentler marks around these two are needed by Hebrew and Arabic.
            ('\u{202c}', false),
            ('\u{202d}', true),
            ('\u{202e}', true),
            ('\u{2066}', false),
            ('\u{dffff}', false),
            ('\u{e0000}', true),
            ('\u{e01ef}', true),
            ('\u{e01f0}', false),
            // Chooses the coloured form of an emoji, and people type it.
            ('\u{fe0f}', false),
        ] {
            let text = format!("a{c}b");
            let title = post(&text, "", &["a"]).validate();
            let body = post("a", &text, &["a"]).validate();
            let comment = Call::Comment {
                to: 1,
                body: text,
                files: Vec::new(),
            }
            .validate();
            if hidden {
                let long = format!("{c}{}", "a".repeat(BODY_MAX_BYTES));
                let long_title = post(&long, "", &["a"]).validate();
                assert_eq!(long_title, refused(Field::Title));
                let long_body = post("a", &long, &["a"]).validate();
                assert_eq!(long_body, refused(Field::Body));
                assert_eq!(title, refused(Field::Title));
                assert_eq!(body, refused(Field::Body));
                assert_eq!(comment, refused(Field::Body));
            } else {
                assert!(title.is_ok() && body.is_ok() && comment.is_ok(), "{c:?}");
            }
        }
    }

    fn attached(names: &[&str]) -> Vec<Attached> {
        let attached = |name: &&str| Attached {
            file: "a".repeat(64),
            name: (*name).into(),
        };
        return names.iter().map(attached).collect();
    }

    #[test]
    fn the_name_of_a_file_is_never_a_path() {
        let long = "a".repeat(TITLE_MAX_CHARS);
        let too_long = format!("{long}a");
        let numbered = numbered(ITEM_MAX_FILES + 1);
        let numbered: Vec<&str> = numbered.iter().map(String::as_str).collect();
        for (names, problem) in [
            (
                &["shot.png", "\u{5e7}\u{5d1}\u{5dc}\u{5d4}.pdf", &long][..],
                None,
            ),
            (&numbered[1..], None),
            (&numbered, Some(Problem::TooMany)),
            (&["shot.png", "shot.png"], Some(Problem::InUse)),
            (&["../shot.png"], Some(Problem::Characters)),
            (&["a\\shot.png"], Some(Problem::Characters)),
            (&[".."], Some(Problem::Characters)),
            (&["shot\n.png"], Some(Problem::Characters)),
            (&["gnp.\u{202e}exe"], Some(Problem::Characters)),
            (&[&too_long], Some(Problem::TooLong)),
            (&[""], Some(Problem::Empty)),
        ] {
            // With a file, a comment needs no words.
            let comment = Call::Comment {
                to: 1,
                body: String::new(),
                files: attached(names),
            };
            let problem = problem.map(|problem| Refusal::Invalid {
                field: Field::Files,
                problem,
            });
            assert_eq!(comment.validate().err(), problem, "{names:?}");
        }
        let mut path = attached(&["shot.png"]);
        path[0].file = "../../qualm.db".into();
        assert!(files_problem(&path).is_some());
    }

    #[test]
    fn a_part_lies_within_its_file() {
        let part = |size, from, count| Call::SendPart {
            file: "a".repeat(64),
            size,
            from,
            bytes: vec![0; count],
        };
        let files = |problem| {
            return Some(Refusal::Invalid {
                field: Field::Files,
                problem,
            });
        };
        for (part, refusal) in [
            (part(FILE_MAX_BYTES, 0, FILE_PART_MAX_BYTES), None),
            (part(5, 3, 2), None),
            // Only asks.
            (part(5, 0, 0), None),
            (part(5, 3, 3), Some(Refusal::Malformed)),
            (part(5, 6, 0), Some(Refusal::Malformed)),
            (
                part(FILE_MAX_BYTES, 0, FILE_PART_MAX_BYTES + 1),
                Some(Refusal::Malformed),
            ),
            (part(FILE_MAX_BYTES + 1, 0, 1), files(Problem::TooLong)),
            (part(0, 0, 0), files(Problem::Empty)),
        ] {
            assert_eq!(part.validate().err(), refusal);
        }
        let path = "../qualm.db".to_owned();
        let fetch = Call::FetchPart {
            file: path,
            from: 0,
        };
        assert_eq!(fetch.validate(), Err(Refusal::Malformed));
    }

    #[test]
    fn near_topics_are_probable_typos() {
        for (a, b, near) in [
            ("refunds", "refund", true),
            ("refunds", "refumds", true),
            ("on-call", "oncall", true),
            ("checkout", "xcheckout", true),
            ("checkout", "checkout", false),
            ("checkout", "chekcout", false),
            ("checkout", "check", false),
            ("sales", "sale", false),
            ("release-4", "release-5", false),
            ("release-4", "release-14", false),
            ("release-4", "release-a", true),
        ] {
            assert_eq!(is_near(a, b), near, "{a} {b}");
            assert_eq!(is_near(b, a), near, "{b} {a}");
        }
    }

    #[test]
    fn a_join_needs_whole_secrets() {
        let key = Key::from_random([0xab; 32]).0;
        let credential = Credential::from_random([1; 32]).0;
        let characters = |field| Refusal::Invalid {
            field,
            problem: Problem::Characters,
        };
        let (bad_name, bad_credential) = (characters(Field::Name), characters(Field::Credential));
        for (key, name, credential, expected) in [
            (&key, "a", &credential, None),
            (&key.to_uppercase(), "a", &credential, Some(Refusal::BadKey)),
            (&credential, "a", &credential, Some(Refusal::BadKey)),
            (&key, "A", &credential, Some(bad_name)),
            (&key, "a", &format!("{credential}0"), Some(bad_credential)),
        ] {
            let join = SignIn::Join {
                key: Key(key.clone()),
                name: name.into(),
                credential: Credential(credential.clone()),
            };
            assert_eq!(join.validate().err(), expected);
        }
    }

    #[test]
    fn signing_in_by_name_needs_both_well_formed() {
        let whole = Credential::from_random([1; 32]).0;
        for (name, credential, refused) in [
            ("dana", whole.as_str(), None),
            ("Dana", "", Some(Field::Name)),
            ("dana", &whole[1..], Some(Field::Credential)),
        ] {
            let sign_in = SignInAs {
                name: name.into(),
                credential: Credential(credential.into()),
            };
            let problem = Problem::Characters;
            let expected = refused.map(|field| Refusal::Invalid { field, problem });
            assert_eq!(sign_in.validate().err(), expected);
        }
    }
}
