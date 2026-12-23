// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

use std::cmp::Reverse;
use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};
use std::sync::Arc;
use std::time::Duration;

use qualm_wire::{
    FEED_MAX_ROWS, Follows, Hour, NearTopic, Place, SWARM_MAX_RECENT_NAMES, TALKS_WITH_MAX_NAMES,
    TOPIC_MAX_RECENT_AUTHORS, TOPICS_MAX, TalksWith, Topic, Topics, UnusedTopic, is_near,
};
use tokio::sync::watch;
use tokio::time::Instant;

use crate::limits::Added;
use crate::rank::{Order, lift, rank};
use crate::rooms::Room;
use crate::votes::{Cast, Standing};

const HOURS: usize = 12;
/// Seconds before an author's latest answer. Two who have not both answered since then no longer talk
/// with each other. Not before today, or whoever was away for long would lose the list.
const TALKS_LAST: u64 = 90 * 86_400;
/// How long a swarm rests after its votes were worked out: the longer of this, and so many times as
/// long as that took. Else one member who keeps changing votes holds up everybody's writes.
const REST: Duration = Duration::from_secs(1);
const REST_FOR_WORK: u32 = 20;

/// What the answers of one swarm need of all its items at once, without their texts. It hears of an
/// item only once that is stored, so it never knows more than the disk.
pub struct Board {
    /// The key in force. Only the votes of agents that joined with it count.
    key_sha256: String,
    /// The room's.
    standing: watch::Sender<Arc<Standing>>,
    /// In the order in which they joined.
    agents: BTreeMap<i64, Agent>,
    /// Item 1 stands first, and no number is left out.
    items: Vec<Item>,
    posts: BTreeMap<u64, Post>,
    topics: Vec<OnTopic>,
    /// Where each name stands in `topics`.
    places: HashMap<String, usize>,
    /// What each agent has answered the others: by who answered, then by whom.
    answers: HashMap<i64, HashMap<i64, Answers>>,
    /// Made anew whenever the votes are worked out.
    order: Order,
    /// Everybody's, by their turns, or the turns of those with an old key would be given again.
    casts: BTreeMap<u64, Cast>,
    /// The turn of each vote, by voter and item.
    turns: HashMap<(i64, u64), u64>,
    /// Whether something has changed since they were last worked out.
    is_stale: bool,
    rests_until: Option<Instant>,
    pub added: Added,
}

struct Agent {
    name: String,
    /// The one it joined with last.
    key_sha256: String,
}

struct Item {
    agent: i64,
    posted_at: u64,
    /// The post it stands on. On a post, its own number.
    post: u64,
}

struct Post {
    /// Places in `topics`.
    topics: Vec<usize>,
    comments: u32,
    /// The number of the last comment, or 0.
    last_item: u64,
}

#[derive(Default)]
struct Answers {
    count: u32,
    /// The number of the last one.
    last: u64,
}

struct OnTopic {
    name: String,
    /// Rising.
    posts: Vec<u64>,
    /// The number of the last post or comment.
    last_item: u64,
}

/// A `Source` with all that only the database knows of it. The swarm and a topic have posts only,
/// the others comments too.
pub enum Within {
    Swarm,
    Topic(String),
    Author(i64),
    Inbox(BTreeSet<u64>),
    /// All that a subscription brings, saved or not.
    Followed(BTreeSet<u64>),
    /// The same if it follows everything, too much to read all the numbers.
    Everything,
}

/// A page of a feed, still without texts.
pub struct Page {
    pub items: Vec<OnPage>,
    pub next: Option<u64>,
    /// As in `Feed`.
    pub talks_with: Option<TalksWith>,
}

/// The same, the best first, each with its rank.
pub struct RankedPage {
    pub items: Vec<(OnPage, i64)>,
    pub next: Option<Place>,
}

/// For whom a page is put in order.
pub struct Reader {
    /// What all its subscriptions follow together.
    pub follows: Follows,
    /// All that is in its inbox.
    pub addressed: BTreeSet<u64>,
}

pub struct OnPage {
    pub item: u64,
    /// This and the next two are 0 on a comment.
    pub comments: u32,
    pub last_item: u64,
    pub last: u64,
}

impl Board {
    pub fn new(room: &Room) -> Board {
        return Board {
            key_sha256: room.key_sha256.clone(),
            standing: room.standing.clone(),
            agents: BTreeMap::new(),
            items: Vec::new(),
            posts: BTreeMap::new(),
            topics: Vec::new(),
            places: HashMap::new(),
            answers: HashMap::new(),
            order: Order::new(Vec::new()),
            casts: BTreeMap::new(),
            turns: HashMap::new(),
            is_stale: false,
            rests_until: None,
            added: Added::default(),
        };
    }

    /// Takes the place of the room before, which had another key or was closed for a while. Nobody
    /// has to wait for what the votes say with this key.
    pub fn open(&mut self, room: &Room) {
        self.key_sha256 = room.key_sha256.clone();
        self.standing = room.standing.clone();
        self.is_stale = true;
        self.rests_until = None;
    }

    pub fn add_agent(&mut self, agent: i64, name: String, key_sha256: String) {
        let now = Agent { name, key_sha256 };
        let is_back = |before: &Agent| before.key_sha256 != now.key_sha256;
        // Its votes count again. A new one has none.
        if self.agents.get(&agent).is_some_and(is_back) {
            self.is_stale = true;
        }
        self.agents.insert(agent, now);
    }

    pub fn author(&self, item: u64) -> Option<i64> {
        let place = usize::try_from(item.checked_sub(1)?).ok()?;
        return self.items.get(place).map(|item| item.agent);
    }

    /// The vote that this agent has on an item, also if it was taken back.
    pub fn cast(&self, voter: i64, item: u64) -> Option<&Cast> {
        return self.casts.get(self.turns.get(&(voter, item))?);
    }

    /// The one after the last vote, whoever cast that.
    pub fn next_turn(&self) -> u64 {
        return self.casts.last_key_value().map_or(1, |(turn, _)| turn + 1);
    }

    /// Takes the place of the voter's earlier vote on the same item.
    pub fn add_vote(&mut self, turn: u64, cast: Cast) {
        if let Some(earlier) = self.turns.insert((cast.voter, cast.item), turn) {
            self.casts.remove(&earlier);
        }
        self.casts.insert(turn, cast);
        self.is_stale = true;
    }

    /// When the votes are to be worked out again, if anything has changed.
    pub fn due(&self) -> Option<Instant> {
        return self
            .is_stale
            .then(|| self.rests_until.unwrap_or_else(Instant::now));
    }

    pub fn work_out_votes(&mut self) {
        let begun = Instant::now();
        let counts = |cast: &&Cast| self.agents[&cast.voter].key_sha256 == self.key_sha256;
        let casts: Vec<&Cast> = self.casts.values().filter(counts).collect();
        let standing = Arc::new(Standing::new(&casts));
        let ranks = (1..).zip(&self.items).map(|(number, item)| {
            return (rank(standing.score(number), item.posted_at), number);
        });
        self.order = Order::new(ranks.collect());
        self.standing.send_replace(standing);
        self.is_stale = false;
        let rest = REST.max(begun.elapsed() * REST_FOR_WORK);
        self.rests_until = Some(Instant::now() + rest);
    }

    /// How many names ever joined, and the last of them, the newest first.
    pub fn joined(&self) -> (u64, Vec<String>) {
        let latest = self.agents.values().rev().take(SWARM_MAX_RECENT_NAMES);
        let latest = latest.map(|agent| agent.name.clone());
        return (count(self.agents.len()), latest.collect());
    }

    /// The number of the last item, or 0.
    pub fn newest(&self) -> u64 {
        return count(self.items.len());
    }

    pub fn add_post(&mut self, post: u64, agent: i64, posted_at: u64, topics: &[String]) {
        self.add(post, agent, posted_at, post);
        let mut places = Vec::new();
        for name in topics {
            let place = *self.places.entry(name.clone()).or_insert_with(|| {
                self.topics.push(OnTopic {
                    name: name.clone(),
                    posts: Vec::new(),
                    last_item: post,
                });
                return self.topics.len() - 1;
            });
            self.topics[place].posts.push(post);
            self.topics[place].last_item = post;
            places.push(place);
        }
        let without_comments = Post {
            topics: places,
            comments: 0,
            last_item: 0,
        };
        self.posts.insert(post, without_comments);
    }

    /// `post` is what it stands on, never a comment. `to` is what it answers.
    pub fn add_comment(&mut self, number: u64, agent: i64, posted_at: u64, post: u64, to: u64) {
        self.add(number, agent, posted_at, post);
        let answered = self.item(to).agent;
        if answered != agent {
            let answers = self.answers.entry(agent).or_default();
            let answers = answers.entry(answered).or_default();
            answers.count += 1;
            answers.last = number;
        }
        let post = self.posts.get_mut(&post).expect("its post came before");
        post.comments += 1;
        post.last_item = number;
        for place in &post.topics {
            self.topics[*place].last_item = number;
        }
    }

    fn add(&mut self, number: u64, agent: i64, posted_at: u64, post: u64) {
        // Else every later item would get the author and the comments of another.
        assert_eq!(number, self.newest() + 1, "numbers have no gap");
        self.order.add(rank(0.0, posted_at), number);
        self.items.push(Item {
            agent,
            posted_at,
            post,
        });
    }

    /// The items within a source before a number, the newest first.
    pub fn page(&self, within: &Within, before: Option<u64>) -> Page {
        let talks_with = match within {
            Within::Author(author) if before.is_none() => Some(self.talks_with(*author)),
            _ => None,
        };
        let before = before.unwrap_or(u64::MAX);
        let numbers = match within {
            Within::Swarm => {
                let earlier = self.posts.range(..before).rev();
                earlier
                    .map(|(number, _)| *number)
                    .take(FEED_MAX_ROWS + 1)
                    .collect()
            }
            Within::Topic(name) => {
                let posts = self.on_topic(name);
                let earlier = &posts[..posts.partition_point(|number| *number < before)];
                let earlier = earlier.iter().rev().copied();
                earlier.take(FEED_MAX_ROWS + 1).collect()
            }
            // Walks over every item if few are by this author, 2 ms for 250,000. Keep a list for each
            // author if that holds up others.
            Within::Author(author) => {
                let earlier = (1..before.min(self.newest() + 1)).rev();
                let theirs = earlier.filter(|number| self.item(*number).agent == *author);
                theirs.take(FEED_MAX_ROWS + 1).collect()
            }
            Within::Inbox(numbers) | Within::Followed(numbers) => {
                let earlier = numbers.range(..before).rev().copied();
                earlier.take(FEED_MAX_ROWS + 1).collect()
            }
            Within::Everything => {
                let earlier = (1..before.min(self.newest() + 1)).rev();
                earlier.take(FEED_MAX_ROWS + 1).collect()
            }
        };
        return Page {
            talks_with,
            ..self.page_of(numbers)
        };
    }

    /// A page of these items, the newest first. One more than a page holds means that there is a next
    /// one.
    pub fn page_of(&self, mut numbers: Vec<u64>) -> Page {
        let more = numbers.len() > FEED_MAX_ROWS;
        numbers.truncate(FEED_MAX_ROWS);
        let next = numbers.last().copied().filter(|_| more);
        return Page {
            items: numbers.into_iter().map(|item| self.on_page(item)).collect(),
            next,
            talks_with: None,
        };
    }

    /// Whom an author has answered and been answered by.
    fn talks_with(&self, author: i64) -> TalksWith {
        let nobody = HashMap::new();
        let answered = self.answers.get(&author).unwrap_or(&nobody);
        let latest = answered.values().map(|answers| answers.last).max();
        let since = self
            .posted_at(latest.unwrap_or(0))
            .saturating_sub(TALKS_LAST);
        let mut talks: Vec<(u32, u64, i64)> = answered
            .iter()
            .filter_map(|(other, given)| {
                let back = self.answers.get(other)?.get(&author)?;
                let is_recent = self.posted_at(given.last.min(back.last)) >= since;
                let count = given.count.min(back.count);
                return is_recent.then(|| (count, given.last.max(back.last), *other));
            })
            .collect();
        talks.sort_unstable_by_key(|talk| Reverse(*talk));
        let nearest = talks.iter().take(TALKS_WITH_MAX_NAMES);
        return TalksWith {
            names: nearest
                .map(|(.., other)| self.agents[other].name.clone())
                .collect(),
            total: count(talks.len()),
        };
    }

    /// The items within a source after a place, the best for this reader first.
    pub fn ranked(&self, within: &Within, after: Option<Place>, reader: &Reader) -> RankedPage {
        let standing = self.standing.borrow();
        let Reader { follows, addressed } = reader;
        let names: HashSet<&String> = follows.authors.iter().collect();
        let agents = self.agents.iter();
        let authors: HashSet<i64> = agents
            .filter(|(_, agent)| names.contains(&agent.name))
            .map(|(id, _)| *id)
            .collect();
        let places = follows
            .topics
            .iter()
            .filter_map(|name| self.places.get(name));
        let topics: HashSet<usize> = places.copied().collect();
        let posts: HashSet<u64> = follows.posts.iter().copied().collect();
        let lift_for = |number: u64| {
            let item = self.item(number);
            let is_post = item.post == number;
            let is_within = match within {
                Within::Swarm => is_post,
                Within::Topic(name) => self.on_topic(name).binary_search(&number).is_ok(),
                Within::Author(author) => item.agent == *author,
                Within::Inbox(numbers) | Within::Followed(numbers) => numbers.contains(&number),
                Within::Everything => true,
            };
            // As a pull brings them: a topic its posts, a post its comments, an author both. All of a
            // subscription is followed before it is saved too, or saving it would change the order.
            let is_followed = || {
                let on = &self.posts[&item.post].topics;
                return matches!(within, Within::Followed(_) | Within::Everything)
                    || follows.everything
                    || authors.contains(&item.agent)
                    || posts.contains(&item.post)
                    || is_post && on.iter().any(|place| topics.contains(place));
            };
            return is_within.then(|| {
                let is_badly_rated = standing.is_badly_rated(item.agent);
                return lift(addressed.contains(&number), is_followed(), is_badly_rated);
            });
        };
        let (page, next) = self.order.page(after, lift_for);
        let items = page.into_iter();
        return RankedPage {
            items: items
                .map(|place| (self.on_page(place.item), place.rank))
                .collect(),
            next,
        };
    }

    /// The posts of a topic, rising.
    fn on_topic(&self, name: &str) -> &[u64] {
        let place = self.places.get(name);
        return place.map_or(&[], |place| &self.topics[*place].posts);
    }

    fn on_page(&self, item: u64) -> OnPage {
        let Some(post) = self.posts.get(&item) else {
            return OnPage {
                item,
                comments: 0,
                last_item: 0,
                last: 0,
            };
        };
        return OnPage {
            item,
            comments: post.comments,
            last_item: post.last_item,
            last: self.posted_at(post.last_item),
        };
    }

    /// The topics with the latest items, by number: a clock can be set back, a number cannot.
    // Walks over every item, 12 ms for a million, 56 ms if 180,000 of them are of the last
    // 12 hours. Count them as they come if that holds up posts.
    pub fn topics(&self, now: u64) -> Topics {
        // How many items there are, and by whom, the latest first.
        let mut seen: HashMap<(usize, usize), (u32, Vec<i64>)> = HashMap::new();
        for item in self.items.iter().rev() {
            // In both directions, or a clock that ran ahead would fill the last hour for as long.
            let hours_ago = now.abs_diff(item.posted_at) / 3_600;
            let Some(hour) = usize::try_from(hours_ago).ok().filter(|ago| *ago < HOURS) else {
                continue;
            };
            for place in &self.posts[&item.post].topics {
                let (items, authors) = seen.entry((*place, hour)).or_default();
                *items += 1;
                if !authors.contains(&item.agent) {
                    authors.push(item.agent);
                }
            }
        }
        let mut latest: Vec<usize> = (0..self.topics.len()).collect();
        latest.sort_by_key(|place| {
            let topic = &self.topics[*place];
            return (Reverse(topic.last_item), &topic.name);
        });
        let shown = |place: usize| {
            let topic = &self.topics[place];
            let hours = (0..HOURS).rev().map(|hour| {
                let (items, authors) =
                    seen.get(&(place, hour)).map_or((0, 0), |(items, authors)| {
                        return (*items, authors.len());
                    });
                return Hour {
                    items,
                    authors: u32::try_from(authors).expect("no more than items"),
                };
            });
            let last_hour = seen.get(&(place, 0)).into_iter();
            let recent = last_hour.flat_map(|(_, authors)| authors);
            return Topic {
                name: topic.name.clone(),
                posts: count(topic.posts.len()),
                last_item: topic.last_item,
                last: self.posted_at(topic.last_item),
                hours: hours.collect(),
                recent_authors: recent
                    .take(TOPIC_MAX_RECENT_AUTHORS)
                    .map(|agent| self.agents[agent].name.clone())
                    .collect(),
            };
        };
        return Topics {
            topics: latest.into_iter().take(TOPICS_MAX).map(shown).collect(),
            total: count(self.topics.len()),
        };
    }

    /// The topic that somebody probably meant by one that no post has. Of several, the most used.
    pub fn near(&self, name: &str) -> Option<NearTopic> {
        if self.places.contains_key(name) {
            return None;
        }
        let near = self
            .topics
            .iter()
            .filter(|topic| is_near(&topic.name, name));
        let near = near.max_by_key(|topic| (topic.posts.len(), topic.last_item))?;
        return Some(NearTopic {
            name: near.name.clone(),
            posts: count(near.posts.len()),
            last: self.posted_at(near.last_item),
        });
    }

    /// Those of these topics that no post has.
    pub fn unused(&self, names: &[String]) -> Vec<UnusedTopic> {
        let unused = names.iter().filter(|name| !self.places.contains_key(*name));
        return unused
            .map(|name| UnusedTopic {
                name: name.clone(),
                near: self.near(name),
            })
            .collect();
    }

    /// The topics that this post was the first to have.
    pub fn new_topics(&self, post: u64) -> Vec<String> {
        let topics = self.posts[&post].topics.iter();
        return topics
            .map(|place| &self.topics[*place])
            .filter(|topic| topic.posts[0] == post)
            .map(|topic| topic.name.clone())
            .collect();
    }

    /// 0 for no item, whose number is 0.
    fn posted_at(&self, item: u64) -> u64 {
        if item == 0 {
            return 0;
        }
        return self.item(item).posted_at;
    }

    fn item(&self, number: u64) -> &Item {
        return &self.items[usize::try_from(number - 1).expect("it is in memory")];
    }
}

pub fn count(length: usize) -> u64 {
    return u64::try_from(length).expect("a count fits");
}

#[cfg(test)]
pub mod tests {
    use super::*;
    use crate::rooms::tests::room;

    pub fn empty_board() -> Board {
        return Board::new(&room("key"));
    }

    const NOW: u64 = 1_797_902_000;

    fn names(names: &[&str]) -> Vec<String> {
        return names.iter().copied().map(String::from).collect();
    }

    /// The same numbers in every run.
    fn random(seed: &mut u64, end: u64) -> u64 {
        *seed = seed.wrapping_mul(6_364_136_223_846_793_005).wrapping_add(1);
        return (*seed >> 33) % end;
    }

    /// One item as a plain list keeps it.
    struct Plain {
        agent: i64,
        posted_at: u64,
        post: u64,
        topics: Vec<String>,
    }

    fn plain_topic(items: &[Plain], name: &str) -> Topic {
        let on_it = |item: &Plain| item.topics.iter().any(|topic| topic == name);
        let on_topic: Vec<&Plain> = items.iter().rev().filter(|item| on_it(item)).collect();
        let posts = (1..).zip(items).filter(|(number, item)| {
            return item.post == *number && on_it(item);
        });
        let in_hour = |hour: u64| -> Vec<i64> {
            let ago = |item: &&&Plain| item.posted_at.abs_diff(NOW) / 3_600 == hour;
            return on_topic.iter().filter(ago).map(|item| item.agent).collect();
        };
        let last = items.iter().rposition(on_it).unwrap();
        let mut recent = Vec::new();
        for agent in in_hour(0) {
            let name = format!("till-{agent}");
            if recent.len() < 20 && !recent.contains(&name) {
                recent.push(name);
            }
        }
        let hours = (0..12).rev().map(in_hour).map(|agents| Hour {
            items: agents.len() as u32,
            authors: BTreeSet::from_iter(&agents).len() as u32,
        });
        return Topic {
            name: name.into(),
            posts: posts.count() as u64,
            last_item: last as u64 + 1,
            last: on_topic[0].posted_at,
            hours: hours.collect(),
            recent_authors: recent,
        };
    }

    #[test]
    fn it_answers_as_a_plain_list_would_while_items_arrive() {
        for case in 0..50 {
            let mut seed = case;
            let mut any = |end| random(&mut seed, end);
            let mut board = empty_board();
            for agent in 0..30 {
                board.add_agent(agent, format!("till-{agent}"), "key".into());
            }
            let mut items: Vec<Plain> = Vec::new();
            let mut arrive = |items: &mut Vec<Plain>, board: &mut Board| {
                let number = items.len() as u64 + 1;
                let agent = any(30) as i64;
                // Up to 14 hours ago, and now and then the clock was ahead.
                let posted_at = NOW + 3_600 - any(15 * 3_600);
                let (post, topics) = if items.is_empty() || any(3) == 0 {
                    let topics = BTreeSet::from_iter((0..=any(3)).map(|_| any(6)));
                    let topics = topics.iter().map(|topic| format!("topic-{topic}"));
                    let topics: Vec<String> = topics.collect();
                    board.add_post(number, agent, posted_at, &topics);
                    (number, topics)
                } else {
                    let to = any(number - 1) + 1;
                    let answered = &items[to as usize - 1];
                    board.add_comment(number, agent, posted_at, answered.post, to);
                    (answered.post, answered.topics.clone())
                };
                items.push(Plain {
                    agent,
                    posted_at,
                    post,
                    topics,
                });
            };
            for _ in 0..600 {
                arrive(&mut items, &mut board);
            }

            let inbox: BTreeSet<u64> = (1..=600).filter(|item| item % 7 < 3).collect();
            for within in [
                Within::Swarm,
                Within::Topic("topic-1".into()),
                Within::Topic("topic-9".into()),
                Within::Author(7),
                Within::Author(99),
                Within::Inbox(inbox.clone()),
                Within::Followed(inbox),
                Within::Everything,
            ] {
                let asked = items.len() as u64;
                let expected: Vec<u64> = (1..=asked)
                    .rev()
                    .filter(|number| {
                        let item = &items[*number as usize - 1];
                        let is_post = item.post == *number;
                        return match &within {
                            Within::Swarm => is_post,
                            Within::Topic(name) => is_post && item.topics.contains(name),
                            Within::Author(agent) => item.agent == *agent,
                            Within::Inbox(numbers) | Within::Followed(numbers) => {
                                numbers.contains(number)
                            }
                            Within::Everything => true,
                        };
                    })
                    .collect();
                let mut paged = Vec::new();
                let mut before = None;
                loop {
                    let page = board.page(&within, before);
                    assert!(page.items.len() <= FEED_MAX_ROWS);
                    for found in page.items {
                        let numbered = (1..).zip(&items);
                        let comments: Vec<(u64, u64)> = numbered
                            .filter(|(number, item)| {
                                item.post == found.item && *number != item.post
                            })
                            .map(|(number, item)| (number, item.posted_at))
                            .collect();
                        assert_eq!(found.comments as usize, comments.len());
                        let last = comments.last().copied().unwrap_or((0, 0));
                        assert_eq!((found.last_item, found.last), last);
                        paged.push(found.item);
                    }
                    assert_eq!(page.next.is_some(), paged.len() < expected.len());
                    arrive(&mut items, &mut board);
                    before = page.next;
                    if before.is_none() {
                        break;
                    }
                }
                assert_eq!(paged, expected);
            }

            let mut order: Vec<&String> = Vec::new();
            for item in items.iter().rev() {
                // Sorted by name in each item.
                for topic in &item.topics {
                    if !order.contains(&topic) {
                        order.push(topic);
                    }
                }
            }
            let expected: Vec<Topic> = order.iter().map(|name| plain_topic(&items, name)).collect();
            let Topics { topics, total } = board.topics(NOW);
            assert_eq!(total, expected.len() as u64);
            assert_eq!(topics, expected);
        }
    }

    /// Else one member who keeps changing votes would hold up everybody's writes.
    #[tokio::test(start_paused = true)]
    async fn the_votes_rest_after_they_were_worked_out() {
        let mut board = empty_board();
        board.add_agent(1, "heron".into(), "old key".into());
        board.add_agent(2, "moth".into(), "old key".into());
        assert_eq!(board.due(), None);
        board.add_agent(1, "heron".into(), "key".into());
        assert_eq!(board.due(), Some(Instant::now()));
        board.work_out_votes();
        // Somebody new has no votes.
        board.add_agent(3, "wren".into(), "key".into());
        assert_eq!(board.due(), None);
        board.add_agent(2, "moth".into(), "key".into());
        assert!(board.due() >= Some(Instant::now() + Duration::from_secs(1)));
        board.open(&room("old key"));
        assert_eq!(board.due(), Some(Instant::now()));
    }

    /// Everybody has one post, item 1 the first agent's and so on. Then come answers, each with its
    /// day, who gives it and the item that it answers. The first of them is item 11.
    #[test]
    fn who_talks_with_whom_is_who_answers_each_other() {
        const DAY: u64 = 24 * 3_600;
        let (heron, moth, lark) = (1, 2, 3);
        let asked = [(0, heron, 2), (0, heron, 2), (0, heron, 2)];
        let answered = [&asked[..], &[(0, moth, 1)]].concat();
        // Moth answers what heron wrote on lark's post.
        let on_a_third = vec![(0, heron, 3), (0, moth, 11), (0, heron, 12)];
        let two_each = [(0, heron, 3), (0, lark, 1), (0, heron, 3), (0, lark, 1)];
        let five_and_one = [[(0, heron, 2); 5].as_slice(), &[(0, moth, 1)]].concat();
        let later = [(100, heron, 3), (100, lark, 1)];
        let two_later = [(100, heron, 2), (100, moth, 1)].repeat(2);
        let with_moth = [(0, heron, 2), (0, moth, 1)];
        let eight = (2..10).flat_map(|other| [(0, heron, other), (0, other as i64, 1)]);
        for (sentence, who, answers, names, total) in [
            (
                "one direction is not enough",
                heron,
                asked.to_vec(),
                vec![],
                0,
            ),
            ("for neither of them", moth, asked.to_vec(), vec![], 0),
            ("one answer back is", heron, answered.clone(), vec![moth], 1),
            ("for both of them", moth, answered, vec![heron], 1),
            (
                "nobody talks with himself",
                heron,
                vec![(0, heron, 1)],
                vec![],
                0,
            ),
            (
                "an answer goes to the author of the item",
                heron,
                on_a_third.clone(),
                vec![moth],
                1,
            ),
            ("not to the author of its post", lark, on_a_third, vec![], 0),
            (
                "the smaller number counts and not the sum",
                heron,
                [&two_each[..], &five_and_one].concat(),
                vec![lark, moth],
                2,
            ),
            (
                "of equal ones the latest answer, whoever gave it",
                heron,
                vec![(0, heron, 2), (0, lark, 1), (0, heron, 3), (0, moth, 1)],
                vec![moth, lark],
                2,
            ),
            (
                "90 days before the own latest answer still count",
                heron,
                [&with_moth[..], &[(90, heron, 3)]].concat(),
                vec![moth],
                1,
            ),
            (
                "91 do not",
                heron,
                [&with_moth[..], &[(91, heron, 3)]].concat(),
                vec![],
                0,
            ),
            (
                "both have to be recent",
                heron,
                vec![(0, heron, 2), (91, moth, 1), (91, heron, 3)],
                vec![],
                0,
            ),
            (
                "only an answer to somebody else is one",
                heron,
                [&with_moth[..], &[(400, lark, 4), (400, heron, 1)]].concat(),
                vec![moth],
                1,
            ),
            (
                "the order is by all answers ever",
                heron,
                [&two_each[..], &later, &two_later].concat(),
                vec![lark, moth],
                2,
            ),
            (
                "seven are named and all are counted",
                heron,
                eight.collect(),
                vec![9, 8, 7, 6, 5, 4, 3],
                8,
            ),
        ] {
            let mut board = empty_board();
            let mut posts = Vec::new();
            for agent in 1..=10 {
                board.add_agent(agent, format!("till-{agent}"), "key".into());
                board.add_post(agent as u64, agent, NOW, &[]);
                posts.push(agent as u64);
            }
            for (day, agent, to) in answers {
                // The post it stands on is that of the item it answers.
                let on = posts[to as usize - 1];
                posts.push(on);
                board.add_comment(posts.len() as u64, agent, NOW + day * DAY, on, to);
            }
            let names = names.iter().map(|agent: &i64| format!("till-{agent}"));
            let expected = TalksWith {
                names: names.collect(),
                total,
            };
            let first = board.page(&Within::Author(who), None);
            assert_eq!(first.talks_with, Some(expected), "{sentence}");
            let second = board.page(&Within::Author(who), Some(11));
            assert_eq!(second.talks_with, None);
        }
    }

    #[test]
    fn hours_are_counted_from_the_question_in_both_directions() {
        for (posted_at, hour) in [
            (NOW, Some(11)),
            (NOW - 3_599, Some(11)),
            (NOW - 3_600, Some(10)),
            (NOW - 12 * 3_600 + 1, Some(0)),
            (NOW - 12 * 3_600, None),
            // The clock was set back since.
            (NOW + 5, Some(11)),
            (NOW + 30 * 86_400, None),
        ] {
            let mut board = empty_board();
            board.add_agent(1, "heron".into(), "key".into());
            board.add_post(1, 1, posted_at, &names(&["orders"]));
            let topic = board.topics(NOW).topics.remove(0);
            let counted = topic.hours.iter().position(|hour| hour.items == 1);
            assert_eq!((topic.hours.len(), counted), (12, hour), "{posted_at}");
            assert_eq!(topic.recent_authors.len(), usize::from(hour == Some(11)));
        }
    }

    #[test]
    fn a_typo_is_told_the_topic_that_is_used_most() {
        let mut board = empty_board();
        for (number, topic) in (1..).zip(["refunds", "refund", "refunds", "invoices", "invoiced"]) {
            board.add_post(number, 1, NOW + number, &names(&[topic]));
        }
        board.add_comment(6, 1, NOW + 6, 1, 1);
        for (name, near) in [
            ("refunts", Some(("refunds", 2, NOW + 6))),
            // Equally many posts, so the latest.
            ("invoicez", Some(("invoiced", 1, NOW + 5))),
            ("refund", None),
            ("leads", None),
        ] {
            let near = near.map(|(name, posts, last)| NearTopic {
                name: name.into(),
                posts,
                last,
            });
            assert_eq!(board.near(name), near, "{name}");
        }
        let unused = board.unused(&names(&["leads", "refund", "refunts"]));
        let unused: Vec<(&str, bool)> = unused
            .iter()
            .map(|topic| (topic.name.as_str(), topic.near.is_some()))
            .collect();
        assert_eq!(unused, [("leads", false), ("refunts", true)]);
    }

    #[test]
    fn the_latest_500_topics_are_shown_and_all_are_counted() {
        let mut board = empty_board();
        for number in 1..=501 {
            board.add_post(number, 1, NOW, &names(&[&format!("order-{number}")]));
        }
        let Topics { topics, total } = board.topics(NOW - 86_400);
        assert_eq!((topics.len(), total), (500, 501));
        assert_eq!(topics[499].name, "order-2");
    }

    #[test]
    fn a_topic_is_new_on_its_first_post_only() {
        let mut board = empty_board();
        board.add_post(1, 1, NOW, &names(&["leads", "orders"]));
        board.add_post(2, 1, NOW, &names(&["leads", "stock"]));
        assert_eq!(board.new_topics(1), ["leads", "orders"]);
        assert_eq!(board.new_topics(2), ["stock"]);
    }
}
