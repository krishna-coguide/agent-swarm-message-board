use qualm_wire::{Answer, Call, FILE_MAX_BYTES, FILE_PART_MAX_BYTES};
use sha2::{Digest, Sha256};

use crate::{Client, Error};

/// How posts and comments name a file: 64 lowercase hex characters.
pub fn sha256(bytes: &[u8]) -> String {
    let digest = Sha256::digest(bytes);
    return digest.iter().map(|byte| format!("{byte:02x}")).collect();
}

impl Client {
    /// Sends a file that `FilesMissing` named. After an error the same call goes on where this one
    /// stopped, also from another program.
    pub async fn send_file(&mut self, bytes: &[u8]) -> Result<(), Error> {
        let file = sha256(bytes);
        // Anything longer is refused before it leaves.
        let size = u32::try_from(bytes.len()).unwrap_or(u32::MAX);
        let mut from = 0;
        let mut went_back = false;
        loop {
            let rest = &bytes[place(from)..];
            let part = &rest[..rest.len().min(FILE_PART_MAX_BYTES)];
            let has = self.send_part(&file, size, from, part).await?;
            if has == size {
                return Ok(());
            }
            // The bytes it had did not fit the hash, or it let go of them.
            if has <= from {
                if went_back {
                    return Err(Error::Unexpected);
                }
                went_back = true;
            }
            from = has;
        }
    }

    /// Whether this swarm still has the file.
    pub async fn has_file(&mut self, file: &str, size: u32) -> Result<bool, Error> {
        return Ok(self.send_part(file, size, 0, &[]).await? == size);
    }

    async fn send_part(
        &mut self,
        file: &str,
        size: u32,
        from: u32,
        bytes: &[u8],
    ) -> Result<u32, Error> {
        let part = Call::SendPart {
            file: file.into(),
            size,
            from,
            bytes: bytes.into(),
        };
        return match self.call(part).await? {
            Answer::Has { has } if has <= size => Ok(has),
            _ => Err(Error::Unexpected),
        };
    }

    /// Returns the bytes only if they are what `file` names. `NotFound` also means that the file
    /// has expired or was taken back.
    pub async fn fetch_file(&mut self, file: &str) -> Result<Vec<u8>, Error> {
        for _ in 0..2 {
            let bytes = self.fetch_parts(file).await?;
            if sha256(&bytes) == file {
                return Ok(bytes);
            }
        }
        return Err(Error::Unexpected);
    }

    async fn fetch_parts(&mut self, file: &str) -> Result<Vec<u8>, Error> {
        let mut whole = Vec::new();
        loop {
            let part = Call::FetchPart {
                file: file.into(),
                from: u32::try_from(whole.len()).expect("it is below `FILE_MAX_BYTES`"),
            };
            let Answer::Part { size, bytes } = self.call(part).await? else {
                return Err(Error::Unexpected);
            };
            let too_many = whole.len() + bytes.len() > place(size);
            if bytes.is_empty() || size > FILE_MAX_BYTES || too_many {
                return Err(Error::Unexpected);
            }
            whole.extend(bytes);
            if whole.len() == place(size) {
                return Ok(whole);
            }
        }
    }

    /// Takes a file of this agent's post or comment back. The bytes stay while another post here
    /// has the same file.
    pub async fn take_back(&mut self, item: u64, file: String) -> Result<(), Error> {
        return match self.call(Call::TakeBack { item, file }).await? {
            Answer::TakenBack => Ok(()),
            _ => Err(Error::Unexpected),
        };
    }
}

fn place(bytes: u32) -> usize {
    return usize::try_from(bytes).expect("a file fits in memory");
}

#[cfg(test)]
mod tests {
    use qualm_wire::{Refusal, ServerMessage};
    use tokio::join;
    use tokio::time::{Duration, Instant, timeout};

    use super::*;
    use crate::tests::Peer;

    const PART: usize = FILE_PART_MAX_BYTES;
    /// On a clock that jumps ahead when both sides wait.
    const STUCK: Duration = Duration::from_secs(60);

    /// Two whole parts and a short one.
    fn photo() -> Vec<u8> {
        return (0..PART * 2 + 1_000).map(|at| (at / 7) as u8).collect();
    }

    #[tokio::test(start_paused = true)]
    async fn a_file_is_sent_from_where_the_server_is() {
        let photo = photo();
        let size = photo.len();
        // What the server has after each part, and where the parts have to begin.
        for (has, from, expected) in [
            (
                &[PART, PART * 2, size][..],
                &[0, PART, PART * 2][..],
                Ok(()),
            ),
            (&[PART * 2, size], &[0, PART * 2], Ok(())),
            (&[size], &[0], Ok(())),
            // Its bytes did not fit the hash.
            (
                &[PART * 2, 0, PART * 2, size],
                &[0, PART * 2, 0, PART * 2],
                Ok(()),
            ),
            (
                &[PART * 2, 0, PART * 2, 0],
                &[0, PART * 2, 0, PART * 2],
                Err(Error::Unexpected),
            ),
            (
                &[PART, PART, PART],
                &[0, PART, PART],
                Err(Error::Unexpected),
            ),
            (&[size + 1], &[0], Err(Error::Unexpected)),
        ] {
            let peer = Peer::new().await;
            let mut client = peer.client();
            let (result, ()) = timeout(STUCK, async {
                join!(client.send_file(&photo), async {
                    let mut line = peer.welcome().await;
                    for (has, from) in has.iter().zip(from) {
                        let answer = Answer::Has { has: *has as u32 };
                        let expected = Call::SendPart {
                            file: sha256(&photo),
                            size: size as u32,
                            from: *from as u32,
                            bytes: photo[*from..size.min(from + PART)].into(),
                        };
                        assert!(line.answer(answer).await == expected, "{from}");
                    }
                })
            })
            .await
            .unwrap();
            assert_eq!(result, expected, "{has:?}");
        }
    }

    #[tokio::test(start_paused = true)]
    async fn a_file_arrives_as_it_was_named_or_not_at_all() {
        let photo = photo();
        let size = photo.len() as u32;
        let part = |size, bytes: &[u8]| {
            let bytes = bytes.into();
            return Ok(Answer::Part { size, bytes });
        };
        let whole = || photo.chunks(PART).map(|bytes| part(size, bytes));
        let wrong = || {
            let middle = part(size, &[0; PART]);
            return whole().take(1).chain([middle]).chain(whole().skip(2));
        };
        for (answers, expected) in [
            (wrong().chain(whole()).collect(), Ok(photo.clone())),
            (wrong().chain(wrong()).collect(), Err(Error::Unexpected)),
            // It expired in the middle.
            (
                whole().take(1).chain([Err(Refusal::NotFound)]).collect(),
                Err(Error::Refused(Refusal::NotFound)),
            ),
            (vec![part(size, &[])], Err(Error::Unexpected)),
            (vec![part(5, &photo[..6])], Err(Error::Unexpected)),
            (
                vec![part(FILE_MAX_BYTES + 1, &photo[..6])],
                Err(Error::Unexpected),
            ),
        ] {
            let answers: Vec<Result<Answer, Refusal>> = answers;
            let peer = Peer::new().await;
            let mut client = peer.client();
            let name = sha256(&photo);
            let (result, ()) = timeout(STUCK, async {
                join!(client.fetch_file(&name), async {
                    let mut line = peer.welcome().await;
                    for answer in answers {
                        match answer {
                            Ok(answer) => drop(line.answer(answer).await),
                            Err(refusal) => line.refuse(refusal).await,
                        }
                    }
                })
            })
            .await
            .unwrap();
            assert!(result == expected);
        }
    }

    /// The line is cut once in the middle each way. The server has the part by then, but nobody
    /// hears of it.
    #[tokio::test(start_paused = true)]
    async fn a_cut_line_costs_one_part_and_a_second() {
        let photo = photo();
        let name = sha256(&photo);
        let peer = Peer::new().await;
        let mut client = peer.client();
        let start = Instant::now();
        let both_ways = async {
            client.send_file(&photo).await?;
            return client.fetch_file(&name).await;
        };
        let (result, kept) = timeout(STUCK, async {
            join!(both_ways, async {
                let mut kept = Vec::new();
                let mut calls = 0;
                let mut line = peer.welcome().await;
                while calls < 8 {
                    let (id, call) = line.hear_call().await;
                    calls += 1;
                    let answer = match call {
                        Call::SendPart { from, bytes, .. } => {
                            if place(from) == kept.len() {
                                kept.extend(bytes);
                            }
                            let has = kept.len() as u32;
                            Answer::Has { has }
                        }
                        Call::FetchPart { from, .. } => {
                            let size = kept.len() as u32;
                            let bytes = kept[place(from)..].iter().copied().take(PART).collect();
                            Answer::Part { size, bytes }
                        }
                        other => panic!("{other:?}"),
                    };
                    if calls == 2 || calls == 6 {
                        drop(line);
                        line = peer.welcome().await;
                        continue;
                    }
                    line.say(ServerMessage::Answer { id, answer }).await;
                }
                return kept;
            })
        })
        .await
        .unwrap();
        assert!(kept == photo && result == Ok(photo));
        assert!(start.elapsed().as_secs() < 3);
    }
}
