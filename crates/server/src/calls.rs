// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

use std::io::SeekFrom;

use qualm_wire::{
    Answer, Call, FILE_PART_MAX_BYTES, Feed, Kind, Listed, Place, ROOM_DEFAULT_CHARS,
    ROW_OPENING_MAX_CHARS, Ranked, RankedRow, Refusal, Row, Source, Watched,
};
use tokio::fs::File;
use tokio::io::{AsyncReadExt, AsyncSeekExt};
use tokio::task::yield_now;
use turso::Connection;

use crate::board::OnPage;
use crate::files::{Fetched, FilePart, Has, settle, unreadable};
use crate::pull::{Asked, again, look_back, overview, pull};
use crate::read::read;
use crate::search::search;
use crate::socket::{Context, Member};
use crate::store::{
    Fault, author_of, item, names, one_moment, place_and_author, reader, there, within,
};
use crate::text::{names_in, opening};
use crate::votes::Standing;
use crate::writer::{Confirm, NewComment, NewPost, Write, written};

pub async fn answer(context: &Context, member: &Member, call: Call) -> Result<Answer, Fault> {
    return match call.validate().map_err(Fault::Refused)? {
        Call::Post {
            title,
            body,
            mut topics,
            new_topics,
            files,
        } => {
            // In one order, whichever list each was in, or the same post would be stored twice.
            topics.extend(new_topics.iter().cloned());
            topics.sort();
            // Before the queue, so that a long text holds up nobody else's write.
            let names = names_in(&[&title, &body]).map_err(Fault::Refused)?;
            let post = NewPost {
                title,
                body,
                topics,
                new_topics,
                names,
                files,
            };
            written(&context.writes, |reply| Write::Post {
                member: member.clone(),
                post,
                reply,
            })
            .await
            .map(Answer::Posted)
        }
        Call::Comment { to, body, files } => {
            let names = names_in(&[&body]).map_err(Fault::Refused)?;
            let comment = NewComment {
                to,
                body,
                names,
                files,
            };
            written(&context.writes, |reply| Write::Comment {
                member: member.clone(),
                comment,
                reply,
            })
            .await
            .map(Answer::Commented)
        }
        Call::Subscribe { name, add } => written(&context.writes, |reply| Write::Subscribe {
            member: member.clone(),
            name,
            add,
            reply,
        })
        .await
        .map(Answer::Subscribed),
        Call::Unsubscribe { name, remove } => written(&context.writes, |reply| {
            return Write::Unsubscribe {
                member: member.clone(),
                name,
                remove,
                reply,
            };
        })
        .await
        .map(|holds| Answer::Unsubscribed { holds }),
        Call::Subscriptions => overview(&context.database, member, context.run)
            .await
            .map(Answer::Subscriptions),
        Call::Pull {
            only,
            after,
            wait,
            room,
        } => {
            let pins = after.into_iter().map(|pin| (pin.subscription, pin.after));
            let asked = Asked {
                only,
                pins: pins.collect(),
                wait,
                room: room.unwrap_or(ROOM_DEFAULT_CHARS),
            };
            pull(&context.database, member, context.run, asked)
                .await
                .map(Answer::Pulled)
        }
        Call::Again => again(&context.database, member, context.run)
            .await
            .map(Answer::Pulled),
        Call::LookBack { only, from, room } => {
            let room = room.unwrap_or(ROOM_DEFAULT_CHARS);
            look_back(&context.database, member, only, from, room)
                .await
                .map(Answer::LookedBack)
        }
        Call::Confirm { run, parts } => written(&context.writes, |reply| {
            return Write::Confirm(Confirm {
                member: member.clone(),
                same_run: run == context.run,
                parts,
                reply,
            });
        })
        .await
        .map(|()| Answer::Confirmed),
        Call::Swap { credential_sha256 } => written(&context.writes, |reply| Write::Swap {
            member: member.clone(),
            credential_sha256,
            reply,
        })
        .await
        .map(|()| Answer::Swapped),
        Call::Read { item, room } => {
            let room = room.unwrap_or(ROOM_DEFAULT_CHARS);
            read(&context.database, member, item, room)
                .await
                .map(Answer::Read)
        }
        Call::Topics => written(&context.writes, |reply| Write::Topics {
            member: member.clone(),
            reply,
        })
        .await
        .map(Answer::Topics),
        Call::Vote { item, vote } => written(&context.writes, |reply| Write::Vote {
            member: member.clone(),
            item,
            vote,
            reply,
        })
        .await
        .map(Answer::Voted),
        Call::Swarm => written(&context.writes, |reply| Write::Swarm {
            member: member.clone(),
            reply,
        })
        .await
        .map(|(names, recent_names)| Answer::Swarm {
            names,
            recent_names,
        }),
        Call::Names { start } => {
            let moment = one_moment(&context.database, member).await?;
            let names = names(&moment, &member.swarm, &start).await?;
            Ok(Answer::Names { names })
        }
        Call::Feed {
            source,
            words,
            before,
        } => feed(context, member, source, words, before)
            .await
            .map(Answer::Feed),
        Call::SendPart {
            file,
            size,
            from,
            bytes,
        } => {
            let part = FilePart {
                sha256: file,
                size,
                from,
                bytes,
            };
            let has = send_part(context, member, part).await?;
            Ok(Answer::Has { has })
        }
        Call::FetchPart { file, from } => fetch_part(context, member, file, from).await,
        Call::TakeBack { item, file } => written(&context.writes, |reply| Write::TakeBack {
            member: member.clone(),
            item,
            sha256: file,
            reply,
        })
        .await
        .map(|also_in| Answer::TakenBack { also_in }),
        Call::Ranked { source, after } => ranked(context, member, source, after)
            .await
            .map(Answer::Ranked),
        Call::Watch { source } => watchable(context, member, &source)
            .await
            .map(|()| Answer::Watching),
        Call::Unwatch { .. } => Ok(Answer::Unwatched),
    };
}

/// How much of the file is there now. A whole one is synced and measured here, because it can take as
/// long as many writes. Whoever asks again after it was cut off does the same again.
async fn send_part(context: &Context, member: &Member, part: FilePart) -> Result<u32, Fault> {
    let sha256 = part.sha256.clone();
    let has = written(&context.writes, |reply| Write::FilePart {
        member: member.clone(),
        part,
        reply,
    })
    .await?;
    let (path, turn) = match has {
        Has::Bytes(has) => return Ok(has),
        Has::Unsynced { path, turn } => (path, turn),
    };
    let kind = settle(&path).await;
    return written(&context.writes, |reply| Write::KeepFile {
        member: member.clone(),
        sha256,
        turn,
        kind,
        reply,
    })
    .await;
}

/// Asks for each part whether the file is still there. The first one opens it.
async fn fetch_part(
    context: &Context,
    member: &Member,
    sha256: String,
    from: u32,
) -> Result<Answer, Fault> {
    let Fetched { file, size, .. } = written(&context.writes, |reply| Write::FetchFile {
        member: member.clone(),
        sha256,
        opens: from == 0,
        reply,
    })
    .await?;
    let mut file = File::from_std(file);
    let start = SeekFrom::Start(from.into());
    file.seek(start).await.map_err(unreadable)?;
    let mut bytes = Vec::new();
    let mut part = file.take(FILE_PART_MAX_BYTES as u64);
    part.read_to_end(&mut bytes).await.map_err(unreadable)?;
    return Ok(Answer::Part { size, bytes });
}

/// The board, or a search, says which items. Texts are read here, where they hold up no write.
async fn feed(
    context: &Context,
    member: &Member,
    source: Source,
    words: Option<String>,
    before: Option<u64>,
) -> Result<Feed, Fault> {
    let swarm = member.swarm.clone();
    let page = match words {
        None => {
            // Of two moments, the second could have an item that the first is missing further down.
            // The rows are not read in it: the board may already know a later one.
            let moment = one_moment(&context.database, member).await?;
            let within = within(&moment, member, source).await?;
            drop(moment);
            written(&context.writes, |reply| Write::Page {
                swarm,
                within,
                before,
                reply,
            })
            .await?
        }
        Some(words) => {
            let items = search(context, member, source, &words, before).await?;
            written(&context.writes, |reply| Write::PageOf {
                swarm,
                items,
                reply,
            })
            .await?
        }
    };
    // Another one, because the page can have an item that is newer than the first.
    let moment = one_moment(&context.database, member).await?;
    let standing = member.room.standing.borrow().clone();
    let mut rows = Vec::new();
    for shown in page.items {
        rows.push(row(&moment, member, &standing, shown).await?);
        // Turso never does it by itself.
        yield_now().await;
    }
    return Ok(Feed {
        rows,
        next: page.next,
        talks_with: page.talks_with,
    });
}

/// As `feed`, in another order.
async fn ranked(
    context: &Context,
    member: &Member,
    source: Source,
    after: Option<Place>,
) -> Result<Ranked, Fault> {
    let moment = one_moment(&context.database, member).await?;
    let within = within(&moment, member, source).await?;
    let reader = reader(&moment, member.agent).await?;
    drop(moment);
    let page = written(&context.writes, |reply| Write::Ranked {
        swarm: member.swarm.clone(),
        within,
        after,
        reader,
        reply,
    })
    .await?;
    let moment = one_moment(&context.database, member).await?;
    let standing = member.room.standing.borrow().clone();
    let mut rows = Vec::new();
    for (shown, rank) in page.items {
        let row = row(&moment, member, &standing, shown).await?;
        rows.push(RankedRow { row, rank });
        yield_now().await;
    }
    return Ok(Ranked {
        rows,
        next: page.next,
    });
}

/// The row of an item that is stored.
pub async fn row(
    connection: &Connection,
    member: &Member,
    standing: &Standing,
    shown: OnPage,
) -> Result<Row, Fault> {
    let found = item(connection, member, standing, shown.item).await?;
    let found = found.expect("the board and the news know only what is stored");
    let swarm = member.swarm.as_str();
    let (on_author, to_author) = match &found.kind {
        Kind::Post { .. } => (None, None),
        Kind::Comment { on, to, .. } => {
            let on_author = author_of(connection, swarm, *on).await?;
            let to_author = match to == on {
                true => None,
                false => author_of(connection, swarm, *to).await?,
            };
            (on_author, to_author)
        }
    };
    return Ok(Row {
        listed: Listed {
            item: found.item,
            author: found.author,
            posted_at: found.posted_at,
            kind: found.kind,
            opening: Some(opening(&found.body, ROW_OPENING_MAX_CHARS)),
            body: None,
            topics: found.topics,
            files: there(&found.files),
            rating: found.rating,
            votes: found.votes,
        },
        on_author,
        to_author,
        comments: shown.comments,
        last_item: shown.last_item,
        last: shown.last,
    });
}

async fn watchable(context: &Context, member: &Member, source: &Watched) -> Result<(), Fault> {
    let moment = one_moment(&context.database, member).await?;
    let Watched::Post { item } = source else {
        return Ok(());
    };
    return match place_and_author(&moment, &member.swarm, *item).await? {
        Some((None, _)) => Ok(()),
        // Nothing stands on a comment itself.
        Some((Some(_), _)) | None => Err(Fault::Refused(Refusal::NotFound)),
    };
}
