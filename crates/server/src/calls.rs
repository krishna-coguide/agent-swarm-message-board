use qualm_wire::{Answer, Call, Discussion, ROOM_DEFAULT_CHARS, Refusal, Wait};

use crate::pull::{Asked, overview, pull};
use crate::socket::{Context, Member};
use crate::store::{Fault, connect, item};
use crate::writer::{Write, written};

pub async fn answer(context: &Context, member: &Member, call: Call) -> Result<Answer, Fault> {
    return match call.validate().map_err(Fault::Refused)? {
        Call::Post {
            title,
            body,
            mut topics,
            new_topics,
        } => {
            // In one order, whichever list each was in, or the same post would be stored twice.
            topics.extend(new_topics);
            topics.sort();
            written(&context.writes, |reply| Write::Post {
                member: member.clone(),
                title,
                body,
                topics,
                reply,
            })
            .await
            .map(Answer::Posted)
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
            wait: wait @ (Wait::No | Wait::Unread),
            room,
        } => {
            let pins = after.into_iter().map(|pin| (pin.subscription, pin.after));
            let asked = Asked {
                only,
                pins: pins.collect(),
                waits: wait == Wait::Unread,
                room: room.unwrap_or(ROOM_DEFAULT_CHARS),
            };
            pull(&context.database, member, context.run, asked)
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
        // What this server cannot do yet.
        Call::Comment { .. }
        | Call::Pull { .. }
        | Call::Again
        | Call::LookBack { .. }
        | Call::Feed { .. }
        | Call::Watch { .. }
        | Call::Unwatch { .. }
        | Call::Topics => Err(Fault::Refused(Refusal::Malformed)),
    };
}
