// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

use std::collections::BTreeSet;

use qualm_wire::{INBOX, Listed, PULLED_MAX_ITEMS, Part};
use serde::Serialize;

/// Works out what fits into an answer. It asks for one line at a time, so that the caller reads
/// hardly more than it sends.
pub struct Filling {
    parts: Vec<Filled>,
    items: Vec<Listed>,
    /// Characters of JSON that are left in `items`, and half of what there was.
    room: u32,
    half: u32,
}

struct Filled {
    part: Part,
    /// From the first one on that is not listed.
    unread: BTreeSet<u64>,
    turn: Turn,
}

/// The smallest is next, and among equal ones the part whose next item is the oldest.
#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
enum Turn {
    /// The inbox, up to half of the room and of the items.
    First,
    /// Another part, by the lines it has had.
    Round(u32),
    /// The inbox, with what the others leave.
    Last,
    /// The next line does not fit.
    Over,
}

impl Filling {
    /// Each part comes as if it had nothing unread, with the numbers that are.
    pub fn new(parts: Vec<(Part, BTreeSet<u64>)>, room: u32) -> Filling {
        let room = room - 2; // The brackets around the items.
        let parts = parts.into_iter().map(|(part, unread)| {
            let turn = match part.subscription.as_str() {
                INBOX => Turn::First,
                _ => Turn::Round(0),
            };
            return Filled { part, unread, turn };
        });
        return Filling {
            parts: parts.collect(),
            items: Vec::new(),
            room,
            half: room / 2,
        };
    }

    /// Whose turn it is, and the item whose line it needs.
    pub fn next(&self) -> Option<(usize, u64)> {
        let waiting = self.parts.iter().enumerate().filter_map(|(place, one)| {
            let next = *one.unread.first()?;
            return (one.turn != Turn::Over).then_some((one.turn, next, place));
        });
        return waiting.min().map(|(_, next, place)| (place, next));
    }

    /// Takes the line that `next` asked for, without a body unless that is empty.
    pub fn list(&mut self, place: usize, line: Listed) {
        let turn = &mut self.parts[place].turn;
        let (room_kept, items_kept) = match turn {
            Turn::First => (self.half, PULLED_MAX_ITEMS / 2),
            _ => (0, 0),
        };
        let size = chars(&line) + 1; // The comma.
        let fits =
            size + room_kept <= self.room && self.items.len() + items_kept < PULLED_MAX_ITEMS;
        *turn = match (*turn, fits) {
            (Turn::Round(lines), true) => Turn::Round(lines + 1),
            (same, true) => same,
            (Turn::First, false) => Turn::Last,
            (_, false) => Turn::Over,
        };
        if !fits {
            return;
        }
        self.room -= size;
        self.items.push(line);
        for Filled { part, unread, .. } in &mut self.parts {
            // One line serves every part that has the item, but none may pass what is not listed.
            while let Some(next) = unread.first()
                && self.items.iter().any(|line| line.item == *next)
            {
                part.items.extend(unread.pop_first());
            }
        }
    }

    /// The parts, the lines in the order of their turns, and the room left for their bodies.
    pub fn finish(self) -> (Vec<Part>, Vec<Listed>, u32) {
        let parts = self.parts.into_iter().map(|filled| {
            let mut part = filled.part;
            if !filled.unread.is_empty() {
                part.to = part.items.last().copied().unwrap_or(part.from);
                part.left = u64::try_from(filled.unread.len()).expect("a count fits");
            }
            return part;
        });
        return (parts.collect(), self.items, self.room);
    }
}

/// Puts the body and the topics into the item's line if both still fit, and returns the room left.
pub fn add_body(line: &mut Listed, body: String, topics: Vec<String>, room: u32) -> u32 {
    let free = room + chars(line);
    let before = line.body.replace(body);
    line.topics = topics;
    let size = chars(line);
    if size > free {
        line.body = before;
        line.topics.clear();
        return room;
    }
    return free - size;
}

/// The room for bodies behind lines that are all listed, whether they fit or not.
pub fn room_left(lines: &[Listed], room: u32) -> u32 {
    let used: u32 = lines.iter().map(|line| chars(line) + 1).sum();
    return room.saturating_sub(2 + used);
}

pub fn chars(value: &impl Serialize) -> u32 {
    let json = serde_json::to_string(value).expect("wire types are always JSON");
    return u32::try_from(json.chars().count()).expect("an item is shorter");
}

#[cfg(test)]
mod tests {
    use qualm_wire::{
        COMMENT_OPENING_MAX_CHARS, Kind, NAME_MAX_CHARS, ROOM_DEFAULT_CHARS, ROOM_MAX_CHARS,
        ROOM_MIN_CHARS, Rating, TITLE_MAX_CHARS, Vote, Votes,
    };

    use super::*;

    const NEWEST: u64 = 10_000;

    fn post(item: u64, title: &str, body: &str) -> Listed {
        return Listed {
            item,
            author: "wren".into(),
            posted_at: 1_797_902_000,
            kind: Kind::Post {
                title: title.into(),
            },
            opening: None,
            body: Some(body.into()),
            topics: vec!["orders".into()],
            files: 0,
            rating: None,
            votes: Votes::default(),
        };
    }

    fn line(whole: Listed) -> Listed {
        return Listed {
            body: whole.body.filter(String::is_empty),
            topics: Vec::new(),
            ..whole
        };
    }

    fn part(name: &str, unread: impl IntoIterator<Item = u64>) -> (Part, BTreeSet<u64>) {
        let nothing_unread = Part {
            subscription: name.into(),
            from: 0,
            to: NEWEST,
            left: 0,
            items: Vec::new(),
        };
        return (nothing_unread, unread.into_iter().collect());
    }

    /// Fills as a pull does, with `whole` in place of the database.
    fn answer(
        parts: &[(Part, BTreeSet<u64>)],
        room: u32,
        whole: impl Fn(u64) -> Listed,
    ) -> (Vec<Part>, Vec<Listed>) {
        let mut filling = Filling::new(parts.to_vec(), room);
        while let Some((place, item)) = filling.next() {
            filling.list(place, line(whole(item)));
        }
        let (parts, mut items, mut room) = filling.finish();
        for line in &mut items {
            let whole = whole(line.item);
            room = add_body(line, whole.body.unwrap(), whole.topics, room);
        }
        return (parts, items);
    }

    fn json_chars(value: &impl Serialize) -> usize {
        return serde_json::to_string(value).unwrap().chars().count();
    }

    /// The same numbers in every run.
    fn random(seed: &mut u64, end: u64) -> u64 {
        *seed = seed.wrapping_mul(6_364_136_223_846_793_005).wrapping_add(1);
        return (*seed >> 33) % end;
    }

    #[test]
    fn nothing_is_passed_repeated_or_cut_without_need() {
        for case in 0..200 {
            let mut seed = case;
            let mut any = |end| random(&mut seed, end);
            let room = [ROOM_MIN_CHARS, ROOM_DEFAULT_CHARS, ROOM_MAX_CHARS][any(3) as usize];
            let (title_max, body_max) = (1 + any(120), 1 + any(3_000));
            let texts: Vec<(String, String)> = (0..1 + any(400))
                .map(|_| {
                    let title = "\"".repeat(1 + any(title_max) as usize);
                    return (title, "é\n".repeat(any(body_max) as usize));
                })
                .collect();
            let whole = |item: u64| {
                let (title, body) = &texts[item as usize];
                return post(item, title, body);
            };
            let mut before = Vec::new();
            for number in any(2)..1 + any(21) {
                let one_in = 1 + any(30);
                let unread = (0..texts.len() as u64).filter(|_| any(one_in) == 0);
                let name = match number {
                    0 => "inbox".into(),
                    _ => format!("feed-{number}"),
                };
                before.push(part(&name, unread));
            }

            let (parts, items) = answer(&before, room, whole);
            let (room, used) = (room as usize, json_chars(&items));
            assert!(used <= room && items.len() <= PULLED_MAX_ITEMS);
            let sent: BTreeSet<u64> = items.iter().map(|listed| listed.item).collect();
            assert_eq!(sent.len(), items.len(), "one came twice");
            let named: BTreeSet<u64> = parts.iter().flat_map(|part| part.items.clone()).collect();
            assert_eq!(named, sent);

            let lines: Vec<Listed> = sent.iter().map(|item| line(whole(*item))).collect();
            let lines = json_chars(&lines);
            for (part, (_, unread)) in parts.iter().zip(&before) {
                let mut unread = unread.iter().copied();
                let first: Vec<u64> = unread.by_ref().take(part.items.len()).collect();
                assert_eq!(part.items, first);
                assert_eq!(part.left, unread.len() as u64);
                let Some(cut) = unread.next() else {
                    assert_eq!(part.to, NEWEST);
                    continue;
                };
                assert_eq!(part.to, first.last().copied().unwrap_or(part.from));
                let longer = lines + ",".len() + json_chars(&line(whole(cut)));
                assert!(items.len() == PULLED_MAX_ITEMS || longer >= room);
            }
            for listed in &items {
                let whole = whole(listed.item);
                if listed.topics.is_empty() {
                    assert_eq!(*listed, line(whole.clone()));
                    assert!(used + json_chars(&whole) - json_chars(listed) >= room);
                } else {
                    assert_eq!(*listed, whole);
                }
            }
        }
    }

    /// Every line here is 202 characters long with its comma.
    #[test]
    fn no_part_crowds_out_another() {
        let mentions = || part("inbox", 1_000..1_500);
        let orders = || part("orders", 1_500..2_500);
        let leads = || part("leads", 2_500..2_502);
        for (parts, room, listed) in [
            ([mentions(), orders()], ROOM_DEFAULT_CHARS, [17, 17]),
            ([mentions(), orders()], ROOM_MAX_CHARS, [100, 100]),
            ([mentions(), leads()], ROOM_MAX_CHARS, [198, 2]),
            ([orders(), leads()], ROOM_DEFAULT_CHARS, [32, 2]),
        ] {
            let (parts, items) = answer(&parts, room, |item| post(item, "Order has left", ""));
            let counts: Vec<usize> = parts.iter().map(|part| part.items.len()).collect();
            assert_eq!(counts, listed);
            assert!(items.iter().all(|listed| listed.body.is_some()));
        }
    }

    #[test]
    fn a_mention_gets_its_body_before_an_older_post() {
        let parts = [part("leads", [1]), part("inbox", [2])];
        let body = "b".repeat(1_000);
        let (_, items) = answer(&parts, ROOM_MIN_CHARS, |item| post(item, "Offer", &body));
        assert_eq!(
            items,
            [post(2, "Offer", &body), line(post(1, "Offer", &body))]
        );
    }

    #[test]
    fn an_item_of_three_parts_is_sent_once_and_moves_them_all() {
        let parts = ["inbox", "helpdesk", "printers"].map(|name| part(name, [5]));
        let (parts, items) = answer(&parts, ROOM_MIN_CHARS, |item| post(item, "Paper jam", ""));
        assert_eq!(items, [post(5, "Paper jam", "")]);
        for part in parts {
            assert_eq!((part.items, part.to, part.left), (vec![5], NEWEST, 0));
        }
    }

    #[test]
    fn the_longest_lines_reach_every_part_within_five_pulls() {
        let quotes = |count| "\"".repeat(count);
        let longest = |item| Listed {
            author: "a".repeat(NAME_MAX_CHARS),
            kind: Kind::Comment {
                on: item,
                on_title: quotes(TITLE_MAX_CHARS),
                to: item,
            },
            opening: Some(quotes(COMMENT_OPENING_MAX_CHARS)),
            files: 10,
            rating: Some(Rating {
                good: u32::MAX,
                bad: u32::MAX,
                badly: false,
            }),
            votes: Votes {
                up: u32::MAX,
                down: u32::MAX,
                mine: Vote::Down,
            },
            ..post(item, "", "")
        };
        let first = (1 << 53) - 1_000;
        let mut waiting: Vec<(Part, BTreeSet<u64>)> = (0..=20)
            .map(|number| {
                let name = match number {
                    0 => "inbox".into(),
                    _ => format!("feed-{number}"),
                };
                return part(&name, (first + number..first + 1_000).step_by(21));
            })
            .collect();
        let mut served = BTreeSet::new();
        for _ in 0..5 {
            let (parts, items) = answer(&waiting, ROOM_DEFAULT_CHARS, longest);
            assert!(!items.is_empty());
            for (part, (_, unread)) in parts.into_iter().zip(&mut waiting) {
                unread.retain(|item| !part.items.contains(item));
                if !part.items.is_empty() {
                    served.insert(part.subscription);
                }
            }
        }
        assert_eq!(served.len(), 21);
    }
}
