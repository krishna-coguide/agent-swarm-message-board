use qualm_wire::{
    Answer, Call, Feed, Listed, ROOM_DEFAULT_CHARS, ROW_OPENING_MAX_CHARS, Refusal, Row, Source,
};
use tokio::task::yield_now;

use crate::files::{FilePart, Has, sync};
use crate::pull::{Asked, again, look_back, overview, pull};
use crate::read::read;
use crate::socket::{Context, Member};
use crate::store::{Fault, connect, item};
use crate::text::{names_in, opening};
use crate::writer::{Confirm, NewPost, Write, written};

pub async fn answer(context: &Context, member: &Member, call: Call) -> Result<Answer, Fault> {
    return match call.validate().map_err(Fault::Refused)? {
        Call::Post { files, .. } | Call::Comment { files, .. } if !files.is_empty() => {
            Err(Fault::Refused(Refusal::TakesNoFiles))
        }
        Call::Post {
            title,
            body,
            mut topics,
            new_topics,
            files: _,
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
            };
            written(&context.writes, |reply| Write::Post {
                member: member.clone(),
                post,
                reply,
            })
            .await
            .map(Answer::Posted)
        }
        Call::Comment { to, body, files: _ } => {
            let names = names_in(&[&body]).map_err(Fault::Refused)?;
            written(&context.writes, |reply| Write::Comment {
                member: member.clone(),
                to,
                body,
                names,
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
        Call::Read { item, room } => {
            let room = room.unwrap_or(ROOM_DEFAULT_CHARS);
            read(&context.database, member, item, room)
                .await
                .map(Answer::Read)
        }
        Call::Topics => written(&context.writes, |reply| Write::Topics {
            swarm: member.swarm.clone(),
            reply,
        })
        .await
        .map(Answer::Topics),
        Call::Feed {
            source,
            words: None,
            before,
        } => feed(context, member, source, before)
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
        // What this server cannot do yet.
        Call::FetchPart { .. }
        | Call::TakeBack { .. }
        | Call::Feed { .. }
        | Call::Ranked { .. }
        | Call::Vote { .. }
        | Call::Swarm
        | Call::Names { .. }
        | Call::Watch { .. }
        | Call::Unwatch { .. } => Err(Fault::Refused(Refusal::Malformed)),
    };
}

/// How much of the file is there now. The sync is done here, because it can take as long as many
/// writes. Whoever asks again after it was cut off does the same again.
async fn send_part(context: &Context, member: &Member, part: FilePart) -> Result<u32, Fault> {
    let sha256 = part.sha256.clone();
    let has = written(&context.writes, |reply| Write::FilePart {
        member: member.clone(),
        part,
        reply,
    })
    .await?;
    let path = match has {
        Has::Bytes(has) => return Ok(has),
        Has::Unsynced(path) => path,
    };
    let synced = sync(&path).await;
    return written(&context.writes, |reply| Write::KeepFile {
        member: member.clone(),
        sha256,
        synced,
        reply,
    })
    .await;
}

/// The board says which posts, and the texts are read here, where they hold up no write.
async fn feed(
    context: &Context,
    member: &Member,
    source: Source,
    before: Option<u64>,
) -> Result<Feed, Fault> {
    let page = written(&context.writes, |reply| Write::Page {
        swarm: member.swarm.clone(),
        source,
        before,
        reply,
    })
    .await?;
    let connection = connect(&context.database)?;
    let mut rows = Vec::new();
    for post in page.posts {
        let found = item(&connection, &member.swarm, post.item).await?;
        let found = found.expect("the board knows only what is stored");
        rows.push(Row {
            listed: Listed {
                item: found.item,
                author: found.author,
                posted_at: found.posted_at,
                kind: found.kind,
                opening: Some(opening(&found.body, ROW_OPENING_MAX_CHARS)),
                body: None,
                files: 0,
                rating: found.rating,
                votes: found.votes,
            },
            topics: found.topics,
            on_author: None,
            comments: post.comments,
            last_item: post.last_item,
            last: post.last,
        });
        // Turso never does it by itself.
        yield_now().await;
    }
    return Ok(Feed {
        rows,
        next: page.next,
        mine: None,
    });
}
