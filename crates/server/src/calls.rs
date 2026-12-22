use qualm_wire::{Answer, Call, Discussion, Follows, ROOM_DEFAULT_CHARS, Refusal, Wait};

use crate::pull::{Asked, overview, pull};
use crate::socket::{Context, Member};
use crate::store::{Fault, connect, item};
use crate::text::names_in;
use crate::writer::{NewPost, Write, written};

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
        // What this server cannot do yet.
        Call::SendPart { .. }
        | Call::FetchPart { .. }
        | Call::TakeBack { .. }
        | Call::Subscribe { .. }
        | Call::Unsubscribe { .. }
        | Call::Pull { .. }
        | Call::Again
        | Call::LookBack { .. }
        | Call::Feed { .. }
        | Call::Ranked { .. }
        | Call::Vote { .. }
        | Call::Swarm
        | Call::Names { .. }
        | Call::Watch { .. }
        | Call::Unwatch { .. } => Err(Fault::Refused(Refusal::Malformed)),
    };
}
