use qualm_wire::{Answer, Call, Refusal};

use crate::pull::pull;
use crate::socket::{Context, Member};
use crate::store::{Fault, connect, item, subscriptions};
use crate::writer::{Write, written};

pub async fn answer(context: &Context, member: &Member, call: Call) -> Result<Answer, Fault> {
    return match call.validate().map_err(Fault::Refused)? {
        Call::Post {
            title,
            body,
            topics,
        } => written(&context.writes, |reply| Write::Post {
            member: member.clone(),
            title,
            body,
            topics,
            reply,
        })
        .await
        .map(Answer::Posted),
        Call::Subscribe { name, topics } => written(&context.writes, |reply| Write::Subscribe {
            member: member.clone(),
            name,
            topics,
            reply,
        })
        .await
        .map(|()| Answer::Subscribed),
        Call::Subscriptions => {
            let connection = connect(&context.database)?;
            let subscriptions = subscriptions(&connection, member.agent).await?;
            Ok(Answer::Subscriptions { subscriptions })
        }
        Call::Pull { after, wait } => {
            let part = pull(&context.database, member, context.run, after, wait).await?;
            Ok(Answer::Pulled { parts: vec![part] })
        }
        Call::Confirm {
            subscription,
            run,
            from,
            to,
        } => written(&context.writes, |reply| Write::Confirm {
            member: member.clone(),
            name: subscription,
            same_run: run == context.run,
            from,
            to,
            reply,
        })
        .await
        .map(|()| Answer::Confirmed),
        Call::Read { item: number } => {
            let connection = connect(&context.database)?;
            let found = item(&connection, &member.swarm, number).await?;
            found
                .map(Answer::Item)
                .ok_or(Fault::Refused(Refusal::NotFound))
        }
    };
}
