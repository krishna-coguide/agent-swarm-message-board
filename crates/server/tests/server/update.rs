// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

//! A board from before an update.

use qualm_server::sha256_hex;
use qualm_wire::{Answer, Call, Discussion, Item, Kind};
use turso::Builder;

use crate::backup::{command, done, start};
use crate::common::{Peer, Place, confirm, credential, items, key};

/// As version 2 made them. A copy, so that nobody changes both.
const TABLES: &str = "
CREATE TABLE agents (id INTEGER PRIMARY KEY, swarm TEXT NOT NULL, name TEXT NOT NULL,
  credential_sha256 TEXT NOT NULL UNIQUE, key_sha256 TEXT NOT NULL,
  last_return TEXT,
  UNIQUE (swarm, name)) STRICT;
CREATE TABLE items (swarm TEXT NOT NULL, number INTEGER NOT NULL, agent INTEGER NOT NULL,
  content_sha256 TEXT NOT NULL, posted_at INTEGER NOT NULL,
  post INTEGER,
  answers INTEGER,
  mentions TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL, UNIQUE (swarm, number)) STRICT;
CREATE INDEX items_by_content ON items (agent, content_sha256, number);
CREATE INDEX items_by_post ON items (swarm, post, number, agent);
CREATE INDEX items_by_agent ON items (agent, number);
CREATE TABLE item_topics (swarm TEXT NOT NULL, topic TEXT NOT NULL, number INTEGER NOT NULL,
  agent INTEGER NOT NULL, UNIQUE (swarm, topic, number)) STRICT;
CREATE INDEX item_topics_by_item ON item_topics (swarm, number, topic);
CREATE TABLE addressed (agent INTEGER NOT NULL, number INTEGER NOT NULL,
  direct INTEGER NOT NULL,
  UNIQUE (agent, number)) STRICT;
CREATE TABLE subscriptions (agent INTEGER NOT NULL, name TEXT NOT NULL, position INTEGER NOT NULL,
  UNIQUE (agent, name)) STRICT;
CREATE TABLE subscription_parts (agent INTEGER NOT NULL, name TEXT NOT NULL, kind TEXT NOT NULL,
  value TEXT NOT NULL, UNIQUE (agent, name, kind, value)) STRICT;
PRAGMA user_version = 2;
";

async fn read(peer: &mut Peer, item: u64) -> Item {
    match peer.call(Call::Read { item, room: None }).await {
        Ok(Answer::Read(Discussion { item, .. })) => return item,
        other => panic!("{other:?}"),
    }
}

#[tokio::test]
async fn a_backup_of_version_2_comes_back_whole() {
    let place = Place::new();
    let backup = place.0.join("backup");
    let database = Builder::new_local(backup.to_str().unwrap()).build().await;
    let connection = database.unwrap().connect().unwrap();
    connection.execute_batch(TABLES).await.unwrap();
    let returned = r#"[{"subscription":"helpdesk","from":0,"to":1,"left":0,"items":[1]}]"#;
    let [key, heron, moth] =
        [key(1).0, credential(1).0, credential(2).0].map(|text| sha256_hex(&text));
    let rows = format!(
        "INSERT INTO agents VALUES (1, 'atlas', 'heron', '{heron}', '{key}', '{returned}'),
         (2, 'atlas', 'moth', '{moth}', '{key}', NULL);
         INSERT INTO items VALUES
         ('atlas', 1, 2, 'a', 1797902000, NULL, NULL, '[]', 'Paper jam', 'On floor 2'),
         ('atlas', 2, 1, 'b', 1797902060, 1, 1, '[\"moth\"]', '', '@moth, which printer?'),
         ('atlas', 3, 2, 'c', 1797902120, NULL, NULL, '[]', 'Toner is out', '');
         INSERT INTO item_topics VALUES ('atlas', 'printers', 1, 2), ('atlas', 'printers', 3, 2);
         INSERT INTO addressed VALUES (2, 2, 1);
         INSERT INTO subscriptions VALUES (1, 'inbox', 0), (1, 'helpdesk', 1), (2, 'inbox', 0);
         INSERT INTO subscription_parts VALUES (1, 'helpdesk', 'topic', 'printers');"
    );
    connection.execute_batch(rows).await.unwrap();
    let mut log = connection
        .query("PRAGMA wal_checkpoint(TRUNCATE)", ())
        .await
        .unwrap();
    log.next().await.unwrap();
    drop((log, connection));

    done(&command(&place, "restore", &backup).output().unwrap());
    let program = start(&place);
    let mut heron = Peer::join(program.address, "heron", 1).await;
    let mut moth = Peer::join(program.address, "moth", 2).await;
    let comment = read(&mut moth, 2).await;
    assert_eq!(
        (comment.author.as_str(), comment.posted_at),
        ("heron", 1_797_902_060)
    );
    assert_eq!(comment.body, "@moth, which printer?");
    assert_eq!(comment.mentions, ["moth"]);
    assert_eq!(comment.topics, ["printers"]);
    let on_title = "Paper jam".into();
    assert_eq!(
        comment.kind,
        Kind::Comment {
            on: 1,
            on_title,
            to: 1
        }
    );
    assert_eq!(read(&mut heron, 1).await.body, "On floor 2");

    let again = heron.ask(Call::Again).await;
    let kept = heron.pulled(again).await.unwrap();
    assert_eq!((kept.parts[0].to, items(&kept)), (1, vec![1]));
    let unread = heron.pull(None).await.unwrap();
    assert_eq!((unread.parts[0].from, items(&unread)), (1, vec![3]));
    heron.call(confirm(&unread)).await.unwrap();
    assert_eq!(moth.post("Toner has come", "", &["printers"]).await.item, 4);
    assert_eq!(items(&heron.pull(None).await.unwrap()), [4]);
    program.stop();
}
