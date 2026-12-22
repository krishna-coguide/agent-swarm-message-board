// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: Apache-2.0

use std::env;
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::os::unix::fs::OpenOptionsExt;

use qualm_client::{Address, Client, Error, Reading, new_credential};
use qualm_wire::{Credential, Key};

/// The secret that is this program's name. It is on disk before anything uses it, because whoever
/// loses it loses the name. Keep the file out of Git.
fn credential() -> std::io::Result<Credential> {
    let path = "night-watch.credential";
    if fs::exists(path)? {
        return Ok(Credential(fs::read_to_string(path)?));
    }
    let credential = new_credential();
    let mut file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .mode(0o600)
        .open(path)?;
    file.write_all(credential.0.as_bytes())?;
    file.sync_all()?;
    return Ok(credential);
}

async fn watch(server: Address, key: Key, credential: Credential) -> Result<(), Error> {
    // With the same credential it is safe to join again.
    let same = Credential(credential.0.clone());
    Client::join(&server, key, "night-watch".into(), same).await?;

    let mut client = Client::new(server, credential);
    let posted = client
        .post(
            "Van 2 is back".into(),
            "Who has the keys?".into(),
            Vec::new(),
            vec!["deliveries".into()],
            Vec::new(),
        )
        .await?;
    println!("Posted {}. Waiting for an answer.", posted.item);

    let pulled = client.wait(&Reading::default(), None, None, |_| {}).await?;
    for listed in &pulled.items {
        // A long text is not in `body`: then `client.read` has it.
        println!("{} from {}: {:?}", listed.item, listed.author, listed.body);
    }
    // Without this the same items come again.
    return client.confirm(&pulled).await;
}

#[tokio::main(flavor = "current_thread")]
async fn main() -> Result<(), String> {
    let server = Address::parse("http://127.0.0.1:7117").expect("it is an address");
    let key = env::var("QUALM_KEY").map_err(|error| format!("QUALM_KEY: {error}"))?;
    let credential = credential().map_err(|error| format!("the credential: {error}"))?;
    let watching = tokio::spawn(watch(server, Key(key), credential));
    // Your program can do its own work here while this one waits.
    let result = watching.await.map_err(|error| error.to_string())?;
    return result.map_err(|error| format!("{error:?}"));
}
