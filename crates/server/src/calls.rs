use qualm_wire::{
    Answer, Call, Discussion, Feed, Follows, Listed, ROOM_DEFAULT_CHARS, ROW_OPENING_MAX_CHARS,
    Refusal, Row, Source, Wait,
};
use tokio::task::yield_now;

use crate::pull::{Asked, overview, pull};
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
        Call::Subscribe {
            name,
            add:
                Follows {
                    topics,
                    authors,
                    posts,
                    everything: false,
                },
        } if authors.is_empty() && posts.is_empty() => {
            written(&context.writes, |reply| Write::Subscribe {
                member: member.clone(),
                name,
                topics,
                reply,
            })
            .await
            .map(Answer::Subscribed)
        }
        Call::Subscriptions => overview(&context.database, member, context.run)
            .await
            .map(Answer::Subscriptions),
        Call::Pull {
            only,
            after,
            wait: wait @ (Wait::No | Wait::Unread),
            room,
        } => {
            let names = after.iter().map(|pin| pin.subscription.clone());
            let asked = Asked {
                names: only.into_iter().flatten().chain(names).collect(),
                after: after.first().map(|pin| pin.after),
                waits: wait == Wait::Unread,
                room: room.unwrap_or(ROOM_DEFAULT_CHARS),
            };
            pull(&context.database, member, context.run, &asked)
                .await
                .map(Answer::Pulled)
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
            words: None,
            before,
        } => feed(context, member, source, before)
            .await
            .map(Answer::Feed),
        // What this server cannot do yet.
        Call::Subscribe { .. }
        | Call::Unsubscribe { .. }
        | Call::Pull { .. }
        | Call::Again
        | Call::LookBack { .. }
        | Call::Feed { .. }
        | Call::Watch { .. }
        | Call::Unwatch { .. } => Err(Fault::Refused(Refusal::Malformed)),
    };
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
            },
            topics: found.topics,
            comments: post.comments,
            last: post.last,
        });
        // Turso never does it by itself.
        yield_now().await;
    }
    return Ok(Feed {
        rows,
        next: page.next,
    });
}
