// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

use std::collections::BTreeSet;

use qualm_wire::{FEED_MAX_ROWS, Source};
use regex::{Regex, RegexBuilder, escape};
use tokio::task::yield_now;
use turso::Error;

use crate::board::Within;
use crate::socket::{Context, Member};
use crate::store::{
    Fault, ROWS_AT_ONCE, all, number, one_moment, read_ahead, some_number, to_sql, unanswered,
    within,
};

/// Rows after which it pays to read the whole file. A common word fills its page before that.
const ROWS_BEFORE_ALL: usize = 1_000;

/// The latest items of a source, before a number, that hold every word. One more than a page has,
/// if there are as many. A comment is on the topics of its post.
// ponytail: reads every text until the page is full. Near a million items it needs an index.
pub async fn search(
    context: &Context,
    member: &Member,
    source: Source,
    words: &str,
    before: Option<u64>,
) -> Result<Vec<u64>, Fault> {
    let words: Vec<Regex> = words.split_whitespace().map(pattern).collect();
    let swarm = member.swarm.as_str();
    // Of two moments, the second could have a post that is not yet among the topic's in the first.
    let moment = one_moment(&context.database, member).await?;
    let within = within(&moment, member, source).await?;
    let on_topic: BTreeSet<u64> = match &within {
        Within::Topic(name) => {
            let sql = "SELECT number FROM item_topics WHERE swarm = ?1 AND topic = ?2";
            let posts = all(&moment, sql, (swarm, name.as_str()), |row| number(row, 0));
            posts.await?.into_iter().collect()
        }
        Within::Swarm
        | Within::Author(_)
        | Within::Inbox(_)
        | Within::Followed(_)
        | Within::Everything => BTreeSet::new(),
    };
    let oldest = match &within {
        Within::Swarm | Within::Author(_) | Within::Everything => Some(&0),
        // Nothing on a topic is older than its first post.
        Within::Topic(_) => on_topic.first(),
        Within::Inbox(numbers) | Within::Followed(numbers) => numbers.first(),
    };
    let Some(oldest) = oldest else {
        return Ok(Vec::new());
    };
    // Not with `LIKE` or a join: Turso would look for the next hit without ever giving way.
    let mut rows = moment
        .query(
            "SELECT number, post, agent, title, body FROM items
             WHERE swarm = ?1 AND number >= ?2 AND number < ?3 ORDER BY number DESC",
            (swarm, to_sql(*oldest), to_sql(before.unwrap_or(u64::MAX))),
        )
        .await
        .map_err(unanswered)?;
    let mut found = Vec::new();
    let mut read = 0_usize;
    while let Some(row) = rows.next().await.map_err(unanswered)? {
        read += 1;
        if read.is_multiple_of(ROWS_AT_ONCE) {
            yield_now().await;
        }
        if read == ROWS_BEFORE_ALL {
            let ahead = read_ahead(&context.database_file).await;
            ahead.map_err(|error| unanswered(Error::IoError(error.kind(), "read")))?;
        }
        let item = number(&row, 0).map_err(unanswered)?;
        let post = some_number(&row, 1).map_err(unanswered)?.unwrap_or(item);
        let author: i64 = row.get(2).map_err(unanswered)?;
        let is_within = match &within {
            Within::Swarm | Within::Everything => true,
            Within::Topic(_) => on_topic.contains(&post),
            Within::Author(agent) => author == *agent,
            Within::Inbox(numbers) | Within::Followed(numbers) => numbers.contains(&item),
        };
        if !is_within {
            continue;
        }
        let title: String = row.get(3).map_err(unanswered)?;
        let body: String = row.get(4).map_err(unanswered)?;
        if holds(&words, &title, &body) {
            found.push(item);
            if found.len() > FEED_MAX_ROWS {
                break;
            }
        }
    }
    return Ok(found);
}

/// Finds the word itself in any case, whatever signs are in it. One or two letters from a to z count
/// only where no such letter stands before them, or "ai" would find every "again".
fn pattern(word: &str) -> Regex {
    let is_short = word.len() <= 2 && word.bytes().all(|byte| byte.is_ascii_alphabetic());
    let before = if is_short { "(?:^|[^a-z])" } else { "" };
    let pattern = RegexBuilder::new(&format!("{before}{}", escape(word)))
        .case_insensitive(true)
        .build();
    return pattern.expect("a short word without signs is always a pattern");
}

fn holds(words: &[Regex], title: &str, body: &str) -> bool {
    return words
        .iter()
        .all(|word| word.is_match(title) || word.is_match(body));
}
