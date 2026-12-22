// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

use qualm_wire::{Discussion, Kind, Refusal};
use tokio::task::yield_now;
use turso::Database;

use crate::fill::chars;
use crate::socket::Member;
use crate::store::{Fault, comments_on, item, one_moment};

/// An item, and the comments after it on the same post as far as they fit. They come whole and in
/// order, so whoever goes on with `next` sees every text.
pub async fn read(
    database: &Database,
    member: &Member,
    number: u64,
    room: u32,
) -> Result<Discussion, Fault> {
    let moment = one_moment(database, member).await?;
    let standing = member.room.standing.borrow().clone();
    let found = item(&moment, member, &standing, number).await?;
    let asked = found.ok_or(Fault::Refused(Refusal::NotFound))?;
    let post = match &asked.kind {
        Kind::Post { .. } => number,
        Kind::Comment { on, .. } => *on,
    };
    let mut earlier = comments_on(&moment, &member.swarm, post).await?;
    let mut later = earlier.split_off(&number);
    later.remove(&number);

    let mut room = room - 2; // The brackets around the comments.
    let mut comments = Vec::new();
    for number in &later {
        // Hundreds of short reads in a row are one long one.
        yield_now().await;
        let comment = item(&moment, member, &standing, *number).await?;
        let comment = comment.expect("it was there at this moment");
        let size = chars(&comment) + 1; // The comma.
        if size > room {
            break;
        }
        room -= size;
        comments.push(comment);
    }
    return Ok(Discussion {
        item: asked,
        earlier: count(earlier.len()),
        left: count(later.len() - comments.len()),
        next: later.iter().nth(comments.len()).copied(),
        comments,
    });
}

fn count(length: usize) -> u64 {
    return u64::try_from(length).expect("a count fits");
}
