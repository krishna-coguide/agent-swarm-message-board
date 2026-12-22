use std::collections::HashMap;

use qualm_wire::{Rating, Vote};

/// The first names that vote are trusted without anybody's opinion, or trust could never begin.
/// With three of them, one alone decides nothing.
const SEATS: usize = 3;
/// By how many more trusted agents one side has to win before it changes whom the swarm trusts: one
/// agent's opinion is not enough.
const LEAD: i32 = 2;

/// The vote that an agent has on an item now. A changed one was cast when it was changed.
pub struct Cast {
    pub voter: i64,
    pub author: i64,
    pub item: u64,
    /// `None` if it was taken back.
    pub vote: Vote,
    /// When this voter first voted on this item, on the counter that orders all votes.
    pub first_turn: u64,
}

/// What all votes of a swarm say together.
#[derive(Default)]
pub struct Standing {
    seats: Vec<i64>,
    /// Of each author: trusted agents who rate them well, minus those who rate them badly.
    balances: HashMap<i64, i32>,
    /// By voter and author.
    opinions: HashMap<(i64, i64), Opinion>,
    /// Of each author, how many opinions are good and how many bad.
    ratings: HashMap<i64, (u32, u32)>,
    #[cfg(test)]
    scores: HashMap<u64, f64>,
}

/// Ups minus downs of one voter on all items of one author. Only the sign counts, so a hundred
/// votes are one opinion.
#[derive(Default)]
struct Opinion {
    all: i32,
    /// Apart from `all`, or a trusted agent's downvote would only weaken the ups it gave before it
    /// was trusted, and so help the author.
    while_trusted: i32,
}

#[cfg(test)]
#[derive(Default)]
struct Tally {
    trusted: i32,
    up: u32,
    down: u32,
}

impl Standing {
    /// Takes the votes of the names that hold the present key, in the order they were cast.
    // ponytail: always all votes, 26 ms for 100,000 and 0.8 s for a million. New votes can go on
    // from the last pass when a swarm has that many.
    pub fn new(casts: &[&Cast]) -> Standing {
        let mut standing = Standing {
            seats: seats(casts),
            ..Standing::default()
        };
        for cast in casts {
            let is_trusted = standing.is_trusted(cast.voter);
            let opinion = standing.opinions.entry((cast.voter, cast.author));
            let opinion = opinion.or_default();
            opinion.all += value(cast.vote);
            if is_trusted {
                let before = opinion.while_trusted.signum();
                opinion.while_trusted += value(cast.vote);
                let change = opinion.while_trusted.signum() - before;
                *standing.balances.entry(cast.author).or_default() += change;
            }
        }
        for ((_, author), opinion) in &standing.opinions {
            let (good, bad) = standing.ratings.entry(*author).or_default();
            *good += u32::from(opinion.all > 0);
            *bad += u32::from(opinion.all < 0);
        }
        #[cfg(test)]
        {
            standing.scores = standing.count(casts);
        }
        return standing;
    }

    /// The score of each item, by who is trusted now and not when the vote was cast.
    #[cfg(test)]
    fn count(&self, casts: &[&Cast]) -> HashMap<u64, f64> {
        let mut tallies: HashMap<u64, Tally> = HashMap::new();
        for cast in casts {
            let tally = tallies.entry(cast.item).or_default();
            if self.is_trusted(cast.voter) {
                tally.trusted += value(cast.vote);
            } else {
                tally.up += u32::from(cast.vote == Vote::Up);
                tally.down += u32::from(cast.vote == Vote::Down);
            }
        }
        let score = |tally: Tally| {
            let [up, down] = [tally.up, tally.down].map(f64::from);
            // All others together weigh less than one trusted vote.
            return f64::from(tally.trusted) + (up - down) / (up + down + 1.0);
        };
        return tallies
            .into_iter()
            .map(|(item, tally)| (item, score(tally)))
            .collect();
    }

    fn balance(&self, agent: i64) -> i32 {
        return self.balances.get(&agent).copied().unwrap_or_default();
    }

    fn is_trusted(&self, agent: i64) -> bool {
        if self.seats.contains(&agent) {
            return !self.is_badly_rated(agent);
        }
        return self.balance(agent) >= LEAD;
    }

    pub fn is_badly_rated(&self, author: i64) -> bool {
        return self.balance(author) <= -LEAD;
    }

    /// None if there is nothing to say of the author.
    pub fn rating(&self, author: i64) -> Option<Rating> {
        let (good, bad) = self.ratings.get(&author).copied().unwrap_or_default();
        let badly = self.is_badly_rated(author);
        // Those who rate them badly can have given as many ups before they were trusted.
        return (good + bad > 0 || badly).then_some(Rating { good, bad, badly });
    }

    /// On which side of the rating this reader is counted.
    #[cfg(test)]
    pub fn opinion(&self, reader: i64, author: i64) -> Vote {
        let opinion = self.opinions.get(&(reader, author));
        return from_value(opinion.map_or(0, |opinion| opinion.all));
    }

    /// 0 without votes.
    #[cfg(test)]
    pub fn score(&self, item: u64) -> f64 {
        return self.scores.get(&item).copied().unwrap_or_default();
    }
}

/// By the first vote ever, also if it was changed or taken back since, or a changed vote would move
/// a seat.
fn seats(casts: &[&Cast]) -> Vec<i64> {
    let mut first: HashMap<i64, u64> = HashMap::new();
    for cast in casts {
        let first = first.entry(cast.voter).or_insert(cast.first_turn);
        *first = cast.first_turn.min(*first);
    }
    let mut voters: Vec<i64> = first.keys().copied().collect();
    voters.sort_by_key(|voter| first[voter]);
    voters.truncate(SEATS);
    return voters;
}

pub fn value(vote: Vote) -> i32 {
    return match vote {
        Vote::Up => 1,
        Vote::Down => -1,
        Vote::None => 0,
    };
}

pub fn from_value(value: i32) -> Vote {
    return match value.signum() {
        1 => Vote::Up,
        -1 => Vote::Down,
        _ => Vote::None,
    };
}

#[cfg(test)]
mod tests {
    use super::Vote::{Down, None as Back, Up};
    use super::*;

    /// Item 91 is agent 9's first.
    fn author(item: u64) -> i64 {
        return (item / 10) as i64;
    }

    /// What is stored after these votes, one after the other.
    fn stored(votes: &[(i64, u64, Vote)]) -> Vec<Cast> {
        let mut casts: Vec<Cast> = Vec::new();
        for (now, (voter, item, vote)) in (1..).zip(votes) {
            let same = |cast: &Cast| (cast.voter, cast.item) == (*voter, *item);
            let before = casts.iter().position(same).map(|place| casts.remove(place));
            casts.push(Cast {
                voter: *voter,
                author: author(*item),
                item: *item,
                vote: *vote,
                first_turn: before.map_or(now, |cast| cast.first_turn),
            });
        }
        return casts;
    }

    /// Each row is one sentence of the rule. Asked for: who is trusted, the rating of agent 9 (good,
    /// bad, badly), the score of item 91.
    #[test]
    fn votes_count_as_the_rule_says() {
        // Takes the three seats and leaves everybody's balance at 1.
        let seated = [(1, 81, Up), (2, 71, Up), (3, 61, Up)];
        let after = |votes: &[(i64, u64, Vote)]| [&seated, votes].concat();
        for (sentence, votes, trusted, rating, score) in [
            (
                "the first three to vote are trusted, all others share less than one vote",
                vec![
                    (1, 91, Up),
                    (2, 81, Up),
                    (3, 71, Up),
                    (4, 91, Up),
                    (5, 91, Up),
                ],
                vec![1, 2, 3],
                Some((3, 0, false)),
                1.0 + 2.0 / 3.0,
            ),
            (
                "the first vote keeps its seat when it is taken back",
                vec![
                    (1, 91, Up),
                    (1, 91, Back),
                    (2, 81, Up),
                    (3, 71, Up),
                    (4, 91, Up),
                ],
                vec![1, 2, 3],
                Some((1, 0, false)),
                0.5,
            ),
            (
                "and when it is changed after others have voted",
                vec![
                    (1, 91, Up),
                    (2, 81, Up),
                    (3, 71, Up),
                    (4, 61, Up),
                    (1, 51, Up),
                    (1, 91, Down),
                ],
                vec![1, 2, 3],
                Some((0, 1, false)),
                -1.0,
            ),
            (
                "many votes on one author are one opinion",
                vec![(1, 91, Up), (1, 92, Up), (1, 93, Up), (1, 94, Down)],
                vec![1],
                Some((1, 0, false)),
                1.0,
            ),
            (
                "two trusted agents who rate it well make an agent trusted",
                vec![(1, 91, Up), (2, 92, Up)],
                vec![1, 2, 9],
                Some((2, 0, false)),
                1.0,
            ),
            (
                "agents that are not trusted make nobody trusted",
                after(&[(4, 91, Up), (5, 91, Up), (6, 91, Up)]),
                vec![1, 2, 3],
                Some((3, 0, false)),
                0.75,
            ),
            (
                "nor badly rated",
                after(&[(4, 91, Down), (5, 91, Down), (6, 91, Down)]),
                vec![1, 2, 3],
                Some((0, 3, false)),
                -0.75,
            ),
            (
                "one trusted agent takes no seat away",
                vec![(9, 81, Up), (1, 91, Down)],
                vec![1, 9],
                Some((0, 1, false)),
                -1.0,
            ),
            (
                "two do",
                vec![(9, 81, Up), (1, 91, Down), (2, 91, Down)],
                vec![1, 2],
                Some((0, 2, true)),
                -2.0,
            ),
            (
                "an item is scored by who is trusted now: 4 and 5 were not when they voted",
                after(&[
                    (4, 91, Down),
                    (5, 91, Down),
                    (1, 41, Up),
                    (2, 41, Up),
                    (1, 51, Up),
                    (2, 51, Up),
                ]),
                vec![1, 2, 3, 4, 5],
                Some((0, 2, false)),
                -2.0,
            ),
            (
                "and 1 is not any more",
                vec![(1, 91, Up), (2, 11, Down), (3, 11, Down)],
                vec![2, 3],
                Some((1, 0, false)),
                0.5,
            ),
            (
                "a downvote of a trusted agent never helps, whatever it gave before it was trusted",
                after(&[
                    (4, 91, Up),
                    (4, 92, Up),
                    (1, 41, Up),
                    (2, 41, Up),
                    (1, 91, Down),
                    (4, 93, Down),
                ]),
                vec![1, 2, 3, 4],
                Some((1, 1, true)),
                0.0,
            ),
            (
                "badly rated is said, also if no opinion is left to show",
                after(&[
                    (4, 91, Up),
                    (5, 91, Up),
                    (1, 41, Up),
                    (2, 41, Up),
                    (1, 51, Up),
                    (2, 51, Up),
                    (4, 92, Down),
                    (5, 92, Down),
                ]),
                vec![1, 2, 3, 4, 5],
                Some((0, 0, true)),
                2.0,
            ),
            (
                "who took back every vote has no opinion",
                vec![(1, 91, Down), (1, 91, Back)],
                vec![1],
                None,
                0.0,
            ),
        ] {
            let casts = stored(&votes);
            let standing = Standing::new(&casts.iter().collect::<Vec<_>>());
            let is_trusted = |agent: &i64| standing.is_trusted(*agent);
            let found: Vec<i64> = (1..=9).filter(is_trusted).collect();
            assert_eq!(found, trusted, "{sentence}");
            let expected = rating.map(|(good, bad, badly)| Rating { good, bad, badly });
            assert_eq!(standing.rating(9), expected, "{sentence}");
            assert_eq!(standing.score(91), score, "{sentence}");
            // Each reader finds itself on the side it is counted on.
            let side = |side| {
                let on = (1..=9).filter(|reader| standing.opinion(*reader, 9) == side);
                return on.count() as u32;
            };
            let (good, bad, _) = rating.unwrap_or_default();
            assert_eq!((side(Up), side(Down)), (good, bad), "{sentence}");
        }
    }
}
