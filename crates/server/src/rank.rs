// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

//! The order of a page that has the best first.

use std::collections::BTreeSet;

use qualm_wire::{FEED_MAX_ROWS, Place};

/// In seconds, what one trusted vote up outweighs. One value for a quiet company and a busy swarm:
/// a longer one shows a swarm what is days old.
const DAY: f64 = 86_400.0;
/// As much as one trusted vote up, so a day of freshness.
const FOLLOWED: i64 = 1_000;
/// As much as three. No lift is larger.
const ADDRESSED: i64 = 2_000;

/// Where an item stands for a reader whom it does not concern, in thousandths of 24 hours of
/// freshness. The time of asking is not in it, so pages do not shift by themselves.
pub fn rank(score: f64, posted_at: u64) -> i64 {
    let votes = score.signum() * (1.0 + score.abs()).log2();
    let days = posted_at as f64 / DAY;
    // Down, also below 0. A lift is whole thousands, so adding it later gives the same.
    return ((votes + days) * 1_000.0).floor() as i64;
}

/// What an item gains for one reader. Whoever is badly rated gains nothing by naming people.
pub fn lift(addressed: bool, followed: bool, badly: bool) -> i64 {
    if addressed && !badly {
        return ADDRESSED;
    }
    return if followed { FOLLOWED } else { 0 };
}

/// The items of one swarm by `rank`, without anybody's lift, so one list serves all readers.
pub struct Order {
    /// Rank and number, rising: of equal ranks the newest is the best, and a new item goes near the
    /// end.
    items: Vec<(i64, u64)>,
}

impl Order {
    pub fn new(mut items: Vec<(i64, u64)>) -> Self {
        items.sort_unstable();
        return Self { items };
    }

    pub fn add(&mut self, rank: i64, item: u64) {
        let at = self.items.partition_point(|other| *other < (rank, item));
        self.items.insert(at, (rank, item));
    }

    /// The best that come after a place, and the place to go on from if there are more. `lift` has
    /// none for an item that the page does not list.
    // ponytail: a source with few items walks over the whole swarm, 2 ms for 250,000. Rank an
    // author's own items if that holds up others.
    pub fn page(
        &self,
        after: Option<Place>,
        lift: impl Fn(u64) -> Option<i64>,
    ) -> (Vec<Place>, Option<Place>) {
        let after = after.map(|place| (place.rank, place.item));
        // A lift only raises, so whatever stands above without one was on an earlier page.
        let end = after.map_or(self.items.len(), |(last, _)| {
            return self.items.partition_point(|(rank, _)| *rank <= last);
        });
        // One more than a page has, to know whether another follows.
        let mut best = BTreeSet::new();
        for (rank, item) in self.items[..end].iter().rev() {
            // Every later item is lower still.
            let highest = (rank + ADDRESSED, *item);
            if best.len() > FEED_MAX_ROWS && best.first().is_some_and(|worst| highest < *worst) {
                break;
            }
            let Some(lift) = lift(*item) else {
                continue;
            };
            let place = (rank + lift, *item);
            if after.is_some_and(|after| place >= after) {
                continue;
            }
            best.insert(place);
            if best.len() > FEED_MAX_ROWS + 1 {
                best.pop_first();
            }
        }
        let more = best.len() > FEED_MAX_ROWS;
        let places = best.into_iter().rev().take(FEED_MAX_ROWS);
        let page: Vec<Place> = places.map(|(rank, item)| Place { rank, item }).collect();
        let next = page.last().copied().filter(|_| more);
        return (page, next);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const NOW: u64 = 1_797_902_000;
    const HOUR: u64 = 3_600;
    const MONTH: u64 = 30 * 24 * HOUR;

    /// The lift of each item.
    type Reader = fn(u64) -> Option<i64>;

    #[test]
    fn votes_freshness_and_concern_are_weighed_in_days() {
        let mention = lift(true, false, false);
        let followed = lift(false, true, false);
        // Each stands above the next one: score, age, lift.
        for (what, better, worse) in [
            (
                "a mention over followed",
                (0.0, 0, mention),
                (0.0, 0, followed),
            ),
            ("followed over neither", (0.0, 0, followed), (0.0, 0, 0)),
            (
                "a good post of today over an old mention",
                (3.0, 0, 0),
                (0.0, MONTH, mention),
            ),
            (
                "no votes over many a month ago",
                (0.0, 0, 0),
                (100_000.0, MONTH, 0),
            ),
            (
                "followed over a spammer's mention",
                (0.0, 0, followed),
                (0.0, 0, lift(true, false, true)),
            ),
            (
                "a followed spammer over neither",
                (0.0, 0, lift(true, true, true)),
                (0.0, 0, 0),
            ),
            (
                "votes of nobody trusted still count",
                (0.5, 0, 0),
                (0.0, HOUR, 0),
            ),
            ("and against", (0.0, HOUR, 0), (-0.5, 0, 0)),
        ] {
            let place = |(score, age, lift)| rank(score, NOW - age) + lift;
            assert!(place(better) > place(worse), "{what}");
        }
        for (score, thousandths) in [(1.0, 1_000), (3.0, 2_000), (7.0, 3_000), (-3.0, -2_000)] {
            assert_eq!(rank(score, 0), thousandths, "{score}");
        }
        assert_eq!(rank(-0.5, 0), -585, "down, not towards 0");
    }

    #[test]
    fn pages_one_after_the_other_are_the_whole_list_in_order() {
        // Few scores and few times, so many ranks are equal.
        let own = |item: u64| {
            let score = [0.0, 1.0, -1.0, 3.0, 0.5][(item / 3 % 5) as usize];
            return rank(score, NOW - item * 7 % 12 * 6 * HOUR);
        };
        let mut order = Order::new((1..=200).map(|item| (own(item), item)).collect());
        for item in 201..=400 {
            order.add(own(item), item);
        }
        let follows_half: Reader = |item| {
            return Some(lift(item.is_multiple_of(3), item.is_multiple_of(2), false));
        };
        let readers: [(&str, Reader); 5] = [
            ("follows nothing", |_| Some(0)),
            ("follows half", follows_half),
            ("follows one author", |item| {
                Some(lift(false, item.is_multiple_of(40), false))
            }),
            ("one author's page", |item| {
                item.is_multiple_of(133).then_some(FOLLOWED)
            }),
            ("a source of two full pages", |item| {
                (item > 300).then_some(0)
            }),
        ];
        for (reader, lift) in readers {
            let mut all: Vec<(i64, u64)> = (1..=400)
                .filter_map(|item| Some((own(item) + lift(item)?, item)))
                .collect();
            all.sort_by(|one, other| other.cmp(one));
            let mut pages = Vec::new();
            let mut after = None;
            loop {
                let (page, next) = order.page(after, lift);
                pages.push(Vec::from_iter(
                    page.iter().map(|place| (place.rank, place.item)),
                ));
                after = next;
                if next.is_none() {
                    break;
                }
            }
            let expected: Vec<Vec<(i64, u64)>> = all.chunks(50).map(Vec::from).collect();
            assert_eq!(pages, expected, "{reader}");
        }
        assert_eq!(order.page(None, |_| None), (Vec::new(), None));
    }
}
