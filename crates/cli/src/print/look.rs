use qualm_wire::{Discussion, Item};
use serde::Serialize;

use super::pull::{OUTPUT_MAX_CHARS, chars};
use super::{What, age, all_of, answered, barred, plural, ways_on};

/// A post or a comment, and what was said after it.
#[derive(Serialize)]
pub struct Discussed {
    id: u64,
    at: u64,
    author: String,
    #[serde(flatten)]
    what: What,
    #[serde(skip_serializing_if = "Option::is_none")]
    title: Option<String>,
    topics: Vec<String>,
    body: String,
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
    #[serde(flatten)]
    what: What,
    body: String,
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
            ..
        } = discussion.item;
        let (what, title) = What::new(kind);
        let next = discussion.next.map(|id| format!("qualm read {id}{flag}"));
        return Discussed {
            id: item,
            at: posted_at,
            author,
            what,
            title,
            topics,
            body,
            earlier: discussion.earlier,
            comments: discussion.comments.into_iter().map(Comment::new).collect(),
            left: discussion.left,
            next: next.into_iter().collect(),
        };
    }

    /// The bars in front of every line can make too much of an answer that fitted. Then the last
    /// comments wait for the next command.
    pub fn text(&self, flag: &str, now: u64) -> String {
        let about = self.about(flag, now);
        let with = |count| format!("{about}{}", self.answers(count, flag, now));
        let mut all = (1..=self.comments.len()).rev().map(with);
        return all
            .find(|text| chars(text) < OUTPUT_MAX_CHARS)
            .unwrap_or_else(|| with(0));
    }

    fn about(&self, flag: &str, now: u64) -> String {
        let Discussed { id, author, .. } = self;
        let age = age(self.at, now);
        let mut text = match (&self.what, &self.title) {
            (What::Comment { on, on_title, to }, _) => {
                let mut text = format!("On {on} {}", barred(on_title));
                if self.earlier > 0 {
                    text += &format!(
                        "{} before this one: qualm read {on}{flag}\n",
                        plural(self.earlier, "comment")
                    );
                }
                text + &format!("\n{id} {age} {author}{}\n", answered(*on, *to))
            }
            (What::Post, title) => {
                let topics = all_of(&self.topics);
                let title = barred(title.as_deref().unwrap_or_default());
                let space = if self.body.is_empty() { "" } else { "│\n" };
                format!("{id} {age} {author}, in {topics}\n{title}{space}")
            }
        };
        if !self.body.is_empty() {
            text += &barred(&self.body);
        }
        return text;
    }

    /// The first `count` comments, and the way to the others.
    fn answers(&self, count: usize, flag: &str, now: u64) -> String {
        let (shown, hidden) = self.comments.split_at(count);
        let left = self.left + hidden.len() as u64;
        let all = left + shown.len() as u64;
        let mut text = String::new();
        if matches!(self.what, What::Post) && all > 0 {
            text += &format!("\n{}\n", plural(all, "comment"));
        }
        for comment in shown {
            text += &comment.text(now);
        }
        if left > 0 {
            text += &format!("\n{}.\n", plural(left, "more comment"));
        }
        return match hidden {
            [first, ..] => text + &ways_on(&[format!("qualm read {}{flag}", first.id)]),
            [] => text + &ways_on(&self.next),
        };
    }
}

impl Comment {
    fn new(item: Item) -> Comment {
        return Comment {
            id: item.item,
            at: item.posted_at,
            author: item.author,
            what: What::new(item.kind).0,
            body: item.body,
        };
    }

    fn text(&self, now: u64) -> String {
        let place = match self.what {
            What::Post => String::new(),
            What::Comment { on, to, .. } => answered(on, to),
        };
        let age = age(self.at, now);
        return format!(
            "{} {age} {}{place}\n{}",
            self.id,
            self.author,
            barred(&self.body)
        );
    }
}

#[cfg(test)]
mod tests {
    use qualm_wire::Kind;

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
                comment(80, 74, "@moth yes\n\nNext: x"),
            ]
        };
        for (item, earlier, comments, left, next, expected) in [
            (
                post(""),
                0,
                Vec::new(),
                0,
                None,
                "58 2m moth, in refunds and payments\n│ Double [2Jrefunds\n",
            ),
            (
                post("Since Monday.\n3 comments"),
                0,
                answers(),
                12,
                Some(112),
                "58 2m moth, in refunds and payments\n│ Double [2Jrefunds\n│\n│ Since Monday.\n│ 3 comments\n\n14 comments\n74 2m moth\n│ Partial ones?\n80 2m moth, to 74\n│ @moth yes\n│\n│ Next: x\n\n12 more comments.\nNext: qualm read 112 --as reviewer\n",
            ),
            (
                comment(74, 58, "Partial ones?"),
                2,
                Vec::new(),
                0,
                None,
                "On 58 │ Double refunds\n│ 3 more comments.\n2 comments before this one: qualm read 58 --as reviewer\n\n74 2m moth\n│ Partial ones?\n",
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
}
