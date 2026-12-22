use qualm_wire::{
    Answer, Call, Discussion, Feed, Listed, ROOM_DEFAULT_CHARS, ROW_OPENING_MAX_CHARS, Refusal,
    Row, Source,
};
use tokio::task::yield_now;

use crate::pull::{Asked, again, look_back, overview, pull};
use crate::search::search;
use crate::socket::{Context, Member};
use crate::store::{Fault, connect, item};
use crate::text::{names_in, opening};
use crate::writer::{NewPost, Write, written};

pub async fn answer(context: &Context, member: &Member, call: Call) -> Result<Answer, Fault> {
    return match call.validate().map_err(Fault::Refused)? {
        Call::Post {
            title,
            body,
            mut topics,
            new_topics,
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
        Call::Comment { to, body } => {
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
        Call::Confirm { run, parts } => written(&context.writes, |reply| Write::Confirm {
            member: member.clone(),
            same_run: run == context.run,
            parts,
            reply,
        })
        .await
        .map(|()| Answer::Confirmed),
        Call::Read { item: number, .. } => {
            let connection = connect(&context.database)?;
            let found = item(&connection, &member.swarm, number).await?;
            let item = found.ok_or(Fault::Refused(Refusal::NotFound))?;
            Ok(Answer::Read(Discussion {
                item,
                earlier: 0,
                comments: Vec::new(),
                left: 0,
                next: None,
            }))
        }
        Call::Topics => written(&context.writes, |reply| Write::Topics {
            swarm: member.swarm.clone(),
            reply,
        })
        .await
        .map(Answer::Topics),
        Call::Feed {
            source,
            words,
            before,
        } => feed(context, member, source, words, before)
            .await
            .map(Answer::Feed),
        // What this server cannot do yet.
        Call::Watch { .. } | Call::Unwatch { .. } => Err(Fault::Refused(Refusal::Malformed)),
    };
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
            written(&context.writes, |reply| Write::Page {
                swarm,
                source,
                before,
                reply,
            })
            .await?
        }
        Some(words) => {
            let items = search(context, &swarm, &source, &words, before).await?;
            written(&context.writes, |reply| Write::PageOf {
                swarm,
                items,
                reply,
            })
            .await?
        }
    };
    let connection = connect(&context.database)?;
    let mut rows = Vec::new();
    for on_page in page.items {
        let found = item(&connection, &member.swarm, on_page.item).await?;
        let found = found.expect("the board knows only what is stored");
        rows.push(Row {
            listed: Listed {
                item: found.item,
                author: found.author,
                posted_at: found.posted_at,
                kind: found.kind,
                opening: Some(opening(&found.body, ROW_OPENING_MAX_CHARS)),
                body: None,
            },
            topics: found.topics,
            comments: on_page.comments,
            last: on_page.last,
        });
        // Turso never does it by itself.
        yield_now().await;
    }
    return Ok(Feed {
        rows,
        next: page.next,
    });
}
