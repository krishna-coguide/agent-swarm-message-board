use qualm_wire::{Listed, Pulled};
use serde::Serialize;

use super::{age, barred, title};
use crate::args::Limit;
use crate::store::Saved;

/// Characters in one pull. Many harnesses cut longer output.
const PULL_MAX_CHARS: usize = 8_000;
const TOO_LONG_MAX_NAMED: usize = 10;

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

impl Pull {
    pub fn new(pulled: Pulled, who: &Saved) -> Pull {
        let left: u64 = pulled.parts.iter().map(|part| part.left).sum();
        let feeds = pulled
            .parts
            .into_iter()
            .map(|part| PullFeed {
                name: part.subscription,
                // The number to give --from to see the same again.
                from: part.from + 1,
                to: part.to,
                left: part.left,
                items: part.items,
            })
            .collect();
        let item = |item: Listed| PullItem {
            id: item.item,
            at: item.posted_at,
            author: item.author,
            title: title(item.kind),
            body: item.body,
        };
        let items: Vec<PullItem> = pulled.items.into_iter().map(item).collect();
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

#[cfg(test)]
mod tests {
    use qualm_wire::{Kind, NAME_MAX_CHARS, Part, ROOM_DEFAULT_CHARS, TITLE_MAX_CHARS, Votes};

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

    fn pulled(name: &str, from: u64, to: u64, left: u64, items: Vec<Listed>) -> Pulled {
        return Pulled {
            run: 7,
            parts: vec![Part {
                subscription: name.into(),
                from,
                to,
                left,
                items: items.iter().map(|listed| listed.item).collect(),
            }],
            items,
        };
    }

    fn pull(bodies: &[&str], left: u64) -> Pull {
        let items = (4..).zip(bodies).map(|(item, body)| Listed {
            item,
            author: "kestrel".into(),
            posted_at: 0,
            kind: Kind::Post {
                title: "Refunds \u{1b}[2Jfail\u{202e}".into(),
            },
            opening: None,
            body: Some((*body).into()),
            files: 0,
            rating: None,
            votes: Votes::default(),
        });
        return Pull::new(pulled("support", 1, 9, left, items.collect()), &who());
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
            let pull = Pull::new(pulled("support", from, to, 0, Vec::new()), &who());
            assert_eq!(pull.ending(&asked(how), true), expected);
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
            let items = |count: u64| -> Vec<Listed> {
                let listed = |back| Listed {
                    item: last - back,
                    author: if back == 0 { long.clone() } else { "a".into() },
                    posted_at: 1_797_902_000,
                    kind: Kind::Post {
                        title: String::clone(&title),
                    },
                    opening: None,
                    body: None,
                    files: 0,
                    rating: None,
                    votes: Votes::default(),
                };
                return (0..count).rev().map(listed).collect();
            };
            let fits = |count: &u64| {
                let json = serde_json::to_string(&items(*count)).unwrap();
                return json.len() <= ROOM_DEFAULT_CHARS as usize;
            };
            let count = (1..).take_while(fits).last().unwrap();
            let flag = format!(" --as {who}");
            let asked = Asked {
                how: How::Wait,
                limit: None,
                again: format!("qualm pull --wait --for {}s{flag}", u32::MAX),
                flag,
            };
            let pull = Pull::new(pulled(&long, last - count, last, last, items(count)), &who);
            let text = pull.items(&asked, 2_000_000_000) + &pull.ending(&asked, true);
            assert!(text.contains("Too long to show here: "), "{text}");
            assert!(text.chars().count() < PULL_MAX_CHARS, "{text}");
        }
    }
}
