//! Files that go up in parts, with a server that is told how much room they have.

use qualm_server::sha256_hex;
use qualm_wire::{Answer, Call, Refusal};
use serde_json::{Value, json};

use crate::common::{Peer, Place, Server};

fn with_room(place: &Place) -> String {
    let mut file: Value = serde_json::from_str(&place.file()).unwrap();
    file["files_gib"] = json!(1);
    return file.to_string();
}

async fn send_part(peer: &mut Peer, text: &str, from: usize, to: usize) -> Result<u32, Refusal> {
    let part = Call::SendPart {
        file: sha256_hex(text),
        size: text.len().try_into().unwrap(),
        from: from.try_into().unwrap(),
        bytes: text.as_bytes()[from..to].into(),
    };
    return match peer.call(part).await? {
        Answer::Has { has } => Ok(has),
        other => panic!("{other:?}"),
    };
}

#[tokio::test]
async fn a_file_goes_up_where_there_is_room_for_files() {
    let place = Place::new();
    let text = "Belt 4 slips when it is wet.";
    let server = Server::start(&with_room(&place)).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    assert_eq!(send_part(&mut heron, text, 0, 9).await, Ok(9));
    // The line breaks, and the next connection goes on from there.
    let mut heron = Peer::join(server.address, "heron", 1).await;
    assert_eq!(send_part(&mut heron, text, 0, 0).await, Ok(9));
    let all = text.len();
    let size = u32::try_from(all).unwrap();
    assert_eq!(send_part(&mut heron, text, 9, all).await, Ok(size));
    assert_eq!(send_part(&mut heron, text, 0, 0).await, Ok(size));
    server.stop().await;

    let server = Server::start(&place.file()).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    let refused = send_part(&mut heron, text, 0, 0).await;
    assert_eq!(refused, Err(Refusal::TakesNoFiles));
    server.stop().await;
}
