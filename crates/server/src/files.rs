//! The files that came with posts and comments, beside the database.

use std::cmp::Reverse;
use std::collections::BTreeMap;

/// A file on the disk, whole or half.
pub struct Held {
    pub swarm: String,
    /// The author of the first item that has it. None from its coming until an item is stored with
    /// it, also if older items had it before it expired.
    pub payer: Option<i64>,
    /// Bytes on the disk.
    pub size: u64,
    /// Counts all openings, because a clock can be set back: then what has just come would go first.
    pub opened: u64,
}

/// What one swarm holds, the oldest last.
#[derive(Default)]
struct Share {
    size: u64,
    senders_size: u64,
    senders: Vec<usize>,
    others: Vec<usize>,
}

/// Which files go, as places in `held`, so that `needed` bytes become free. The swarm that holds
/// the most pays, so nobody pushes out a smaller one. In it a sender with more than a tenth pays
/// first, else whatever nobody has opened for the longest time.
///
/// A file without a payer is not the sender's own: the first files of a large post would make room
/// for its last ones, and it could never be stored.
// ponytail: walks over all files, 4 ms for 36,000 and 122 for 500,000, and a full store asks for
// each part of a file. Keep the shares from call to call if a store gets that many.
pub fn who_pays(held: &[Held], needed: u64, sender: Option<i64>) -> Vec<usize> {
    let mut latest_first: Vec<usize> = (0..held.len()).collect();
    latest_first.sort_by_key(|place| Reverse(held[*place].opened));
    let mut shares: BTreeMap<&str, Share> = BTreeMap::new();
    for place in latest_first {
        let file = &held[place];
        let share = shares.entry(&file.swarm).or_default();
        share.size += file.size;
        if file.payer.is_some() && file.payer == sender {
            share.senders_size += file.size;
            share.senders.push(place);
        } else {
            share.others.push(place);
        }
    }
    let mut gone = Vec::new();
    let mut freed = 0;
    while freed < needed {
        let Some(share) = shares.values_mut().max_by_key(|share| share.size) else {
            break;
        };
        let senders_turn = match (share.senders.last(), share.others.last()) {
            (Some(senders), Some(others)) => {
                share.senders_size * 10 > share.size || held[*senders].opened < held[*others].opened
            }
            (senders, _) => senders.is_some(),
        };
        let oldest = if senders_turn {
            share.senders.pop()
        } else {
            share.others.pop()
        };
        let Some(place) = oldest else {
            break;
        };
        let size = held[place].size;
        share.size -= size;
        if senders_turn {
            share.senders_size -= size;
        }
        freed += size;
        gone.push(place);
    }
    return gone;
}

#[cfg(test)]
mod tests {
    use super::*;

    const HERON: Option<i64> = Some(1);
    const MOTH: Option<i64> = Some(2);
    const WREN: Option<i64> = Some(3);

    /// The first was opened the longest time ago.
    fn held(files: &[(&str, Option<i64>, u64)]) -> Vec<Held> {
        return (0..)
            .zip(files)
            .map(|(opened, (swarm, payer, size))| Held {
                swarm: (*swarm).into(),
                payer: *payer,
                size: *size,
                opened,
            })
            .collect();
    }

    #[test]
    fn the_swarm_that_holds_the_most_pays_with_its_oldest() {
        let files = held(&[
            ("sales", WREN, 30),
            ("atlas", HERON, 25),
            ("atlas", MOTH, 25),
            ("atlas", HERON, 25),
        ]);
        for (needed, expected) in [
            (0, vec![]),
            (1, vec![1]),
            (25, vec![1]),
            (26, vec![1, 2]),
            // Then atlas holds less than sales.
            (51, vec![1, 2, 0]),
            (1_000, vec![1, 2, 0, 3]),
        ] {
            assert_eq!(who_pays(&files, needed, None), expected, "{needed}");
        }
    }

    #[test]
    fn a_sender_with_more_than_a_tenth_pays_first() {
        let of_heron = |size| {
            return held(&[
                ("sales", WREN, 20),
                ("atlas", MOTH, 100 - size),
                ("atlas", HERON, size),
            ]);
        };
        for (files, sender, expected) in [
            (of_heron(10), HERON, 1),
            (of_heron(11), HERON, 2),
            (of_heron(11), None, 1),
            // More than a tenth of its own swarm, but that one is small.
            (of_heron(11), WREN, 1),
        ] {
            assert_eq!(who_pays(&files, 1, sender), [expected], "{sender:?}");
        }
        // Down to a tenth, and then like everybody.
        let files = held(&[
            ("atlas", MOTH, 50),
            ("atlas", MOTH, 45),
            ("atlas", HERON, 8),
            ("atlas", HERON, 8),
        ]);
        assert_eq!(who_pays(&files, 9, HERON), [2, 0]);
        let files = held(&[("atlas", HERON, 5), ("atlas", MOTH, 95)]);
        assert_eq!(who_pays(&files, 1, HERON), [0]);
    }

    #[test]
    fn files_without_a_payer_are_not_the_senders_own() {
        let files = held(&[
            ("atlas", MOTH, 25),
            ("atlas", None, 25),
            ("atlas", None, 25),
        ]);
        assert_eq!(who_pays(&files, 1, HERON), [0]);
        assert_eq!(who_pays(&files, 1, None), [0]);
        // They go in their turn all the same.
        assert_eq!(who_pays(&files, 26, HERON), [0, 1]);
    }
}
