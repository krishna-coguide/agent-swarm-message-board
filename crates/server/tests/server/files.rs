//! Files that go up in parts, with a server that is told how much room they have.

use std::fs::File;
use std::time::SystemTime;

use qualm_server::sha256_hex;
use qualm_wire::{
    Answer, Attached, Call, ClientMessage, FILE_PART_MAX_BYTES, FileKind, FileState, Item, Refusal,
    ServerMessage, Source, VERSION, base64,
};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};

use crate::common::{Browser, Peer, Place, Server, comment, credential, follow, join, key, post};
use crate::credential::replace;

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

fn with_files(mut call: Call, attached: &[(&str, &str)]) -> Call {
    if let Call::Post { files, .. } | Call::Comment { files, .. } = &mut call {
        files.extend(attached.iter().map(|(name, text)| Attached {
            file: sha256_hex(text),
            name: (*name).into(),
        }));
    }
    return call;
}

async fn read(peer: &mut Peer, item: u64) -> Item {
    match peer.call(Call::Read { item, room: None }).await {
        Ok(Answer::Read(discussion)) => return discussion.item,
        other => panic!("{other:?}"),
    }
}

fn states(item: &Item) -> Vec<FileState> {
    return item.files.iter().map(|file| file.state).collect();
}

#[tokio::test]
async fn a_post_is_stored_once_all_its_files_are_there() {
    let place = Place::new();
    let server = Server::start(&with_room(&place)).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    let (notes, table) = ("# Belt 4", "speed;slip");
    let attached = [
        ("notes.md", notes),
        ("speed.csv", table),
        ("copy.csv", table),
    ];
    let slips = || with_files(post("Belt 4 slips", "", &["belts"]), &attached);
    let missing = |texts: &[&str]| {
        let files = texts.iter().copied().map(sha256_hex).collect();
        return Err(Refusal::FilesMissing { files });
    };
    assert_eq!(heron.call(slips()).await, missing(&[notes, table]));
    // Nobody sends a file for a post that is refused anyway.
    let nowhere = with_files(comment(7, ""), &attached);
    assert_eq!(heron.call(nowhere).await, Err(Refusal::NotFound));
    send_part(&mut heron, table, 0, table.len()).await.unwrap();
    assert_eq!(heron.call(slips()).await, missing(&[notes]));
    send_part(&mut heron, notes, 0, notes.len()).await.unwrap();
    // Another swarm does not learn that they are there.
    let sign_in = join(key(2), "wren", credential(2));
    let mut wren = Peer::sign_in(server.address, sign_in).await.ok().unwrap();
    assert_eq!(wren.call(slips()).await, missing(&[notes, table]));

    let Ok(Answer::Posted(posted)) = heron.call(slips()).await else {
        panic!("all its files are there");
    };
    assert_eq!((posted.item, posted.new), (1, true));
    // The words alone are another post, and a comment with a file needs none.
    assert_eq!(heron.post("Belt 4 slips", "", &["belts"]).await.item, 2);
    let table_only = with_files(comment(1, ""), &attached[1..2]);
    let commented = heron.call(table_only).await;
    assert!(
        matches!(commented, Ok(Answer::Commented(_))),
        "{commented:?}"
    );

    let found = read(&mut heron, 1).await.files;
    let kinds = found.iter().map(|file| {
        return (file.name.as_str(), file.size, file.kind, file.state);
    });
    let there = FileState::There;
    assert_eq!(
        kinds.collect::<Vec<_>>(),
        [
            ("notes.md", 8, FileKind::Markdown, there),
            ("speed.csv", 10, FileKind::Other, there),
            ("copy.csv", 10, FileKind::Other, there),
        ]
    );
    server.stop().await;

    let directory = place.0.join("qualm.db.files/atlas");
    std::fs::remove_file(directory.join(sha256_hex(notes))).unwrap();
    let server = Server::start(&with_room(&place)).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    let expected = [FileState::Expired, there, there];
    assert_eq!(states(&read(&mut heron, 1).await), expected);
    let feed = heron.feed(Source::Swarm, None).await;
    assert_eq!(feed.rows[1].listed.files, 2);
    let mut moth = Peer::join(server.address, "moth", 3).await;
    moth.call(follow(&["belts"])).await.unwrap();
    let pulled = moth.pull(Some(0)).await.unwrap();
    assert_eq!((pulled.items[0].item, pulled.items[0].files), (1, 2));
    let Ok(Answer::Posted(again)) = heron.call(slips()).await else {
        panic!("it is stored already");
    };
    assert_eq!((again.item, again.new), (1, false));
    // Whoever still has it sends it again, and it is there again wherever it was.
    send_part(&mut heron, notes, 0, notes.len()).await.unwrap();
    assert_eq!(states(&read(&mut heron, 1).await), [there; 3]);
    server.stop().await;
}

#[tokio::test]
async fn a_file_is_what_its_bytes_say_also_after_a_restart() {
    let place = Place::new();
    // One stands still. The other moves, with 8,224 by 8,224 pixels.
    let (photo, wave) = ("RIFF----WEBPVP8L----/d\0,\0", "GIF89a    \0\0\0;");
    let notes = "# Belt 4";
    let picture = FileKind::Picture {
        width: 101,
        height: 177,
        moves: false,
    };
    for (item, names, by_name) in [
        (1, ["photo.md", "wave.gif", "notes.md"], FileKind::Markdown),
        (2, ["photo.webp", "wave.webp", "notes"], FileKind::Other),
        (3, ["photo", "wave", "NOTES.MARKDOWN"], FileKind::Markdown),
    ] {
        let server = Server::start(&with_room(&place)).await;
        let mut heron = Peer::join(server.address, "heron", 1).await;
        if item == 1 {
            for text in [photo, wave, notes] {
                send_part(&mut heron, text, 0, text.len()).await.unwrap();
            }
        }
        let attached = names.into_iter().zip([photo, wave, notes]);
        let attached: Vec<(&str, &str)> = attached.collect();
        let new = with_files(post(&format!("Slip {item}"), "", &["belts"]), &attached);
        assert!(heron.call(new).await.is_ok());
        let kinds = read(&mut heron, item).await.files;
        let kinds: Vec<FileKind> = kinds.iter().map(|file| file.kind).collect();
        assert_eq!(kinds, [picture, FileKind::TooLarge, by_name]);
        server.stop().await;
    }
}

async fn fetch_part(peer: &mut Peer, text: &str, from: usize) -> Result<(u32, String), Refusal> {
    let part = Call::FetchPart {
        file: sha256_hex(text),
        from: from.try_into().unwrap(),
    };
    return match peer.call(part).await? {
        Answer::Part { size, bytes } => Ok((size, String::from_utf8(bytes).unwrap())),
        other => panic!("{other:?}"),
    };
}

#[tokio::test]
async fn a_member_fetches_a_file_in_parts() {
    let place = Place::new();
    let server = Server::start(&with_room(&place)).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    let mut moth = Peer::join(server.address, "moth", 3).await;
    moth.call(follow(&["tills"])).await.unwrap();
    let sign_in = join(key(2), "wren", credential(2));
    let mut wren = Peer::sign_in(server.address, sign_in).await.ok().unwrap();
    // One part and a bit.
    let text = "till;total\n".repeat(25_000);
    let (all, cut) = (text.len(), FILE_PART_MAX_BYTES);
    let size = u32::try_from(all).unwrap();
    for (from, to) in [(0, cut), (cut, all)] {
        send_part(&mut heron, &text, from, to).await.unwrap();
    }
    let totals = with_files(post("Totals", "", &["tills"]), &[("totals.csv", &text)]);
    assert!(heron.call(totals).await.is_ok());

    // Only the first part opens it, and to name it does not.
    let path = place.0.join("qualm.db.files/atlas").join(sha256_hex(&text));
    let bytes = File::open(&path).unwrap();
    bytes.set_modified(SystemTime::UNIX_EPOCH).unwrap();
    let is_old = || bytes.metadata().unwrap().modified().unwrap() == SystemTime::UNIX_EPOCH;
    assert_eq!(moth.pull(Some(0)).await.unwrap().items[0].files, 1);
    assert_eq!(states(&read(&mut moth, 1).await), [FileState::There]);
    for (from, expected) in [(cut, &text[cut..]), (all, ""), (all + 1, "")] {
        let part = fetch_part(&mut moth, &text, from).await;
        assert_eq!(part, Ok((size, expected.into())));
    }
    assert!(is_old());
    let first = fetch_part(&mut moth, &text, 0).await;
    assert_eq!(first, Ok((size, text[..cut].into())));
    assert!(!is_old());

    let not_found = Err(Refusal::NotFound);
    assert_eq!(fetch_part(&mut wren, &text, 0).await, not_found);
    assert_eq!(fetch_part(&mut moth, "another", 0).await, not_found);
    // It goes between two parts.
    assert!(take_back(&mut heron, 1, &text).await.is_ok());
    assert_eq!(fetch_part(&mut moth, &text, cut).await, not_found);
    server.stop().await;
}

async fn take_back(peer: &mut Peer, item: u64, text: &str) -> Result<Vec<u64>, Refusal> {
    let file = sha256_hex(text);
    return match peer.call(Call::TakeBack { item, file }).await? {
        Answer::TakenBack { also_in } => Ok(also_in),
        other => panic!("{other:?}"),
    };
}

#[tokio::test]
async fn an_author_takes_a_file_back() {
    let place = Place::new();
    let server = Server::start(&with_room(&place)).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    let mut moth = Peer::join(server.address, "moth", 3).await;
    let text = "Key to the safe: 4711";
    let bytes = place.0.join("qualm.db.files/atlas").join(sha256_hex(text));
    let (there, taken_back) = (FileState::There, FileState::TakenBack);
    let twice = [("safe.txt", text), ("copy.txt", text)];

    send_part(&mut heron, text, 0, text.len()).await.unwrap();
    let safe = with_files(post("The safe", "", &["office"]), &twice);
    assert!(heron.call(safe).await.is_ok());
    for number in 2..=12 {
        let answer = with_files(comment(1, &format!("Copy {number}")), &twice);
        assert!(moth.call(answer).await.is_ok());
    }
    assert_eq!(
        take_back(&mut heron, 13, text).await,
        Err(Refusal::NotFound)
    );
    let another = take_back(&mut heron, 1, "another").await;
    assert_eq!(another, Err(Refusal::NotFound));
    assert_eq!(take_back(&mut moth, 1, text).await, Err(Refusal::NotYours));
    // Everywhere in the item, and the first ten of the others are named.
    let first: Vec<u64> = (2..=11).collect();
    assert_eq!(take_back(&mut heron, 1, text).await, Ok(first));
    assert_eq!(states(&read(&mut heron, 1).await), [taken_back; 2]);
    assert_eq!(states(&read(&mut heron, 2).await), [there; 2]);
    for number in 2..=11 {
        assert!(take_back(&mut moth, number, text).await.is_ok());
    }
    assert_eq!(take_back(&mut heron, 1, text).await, Ok(vec![12]));

    // The disk refuses to delete it.
    std::fs::remove_file(&bytes).unwrap();
    std::fs::create_dir(&bytes).unwrap();
    let refused = take_back(&mut moth, 12, text).await;
    assert_eq!(refused, Err(Refusal::CannotStore));
    std::fs::remove_dir(&bytes).unwrap();
    std::fs::write(&bytes, text).unwrap();
    for _ in 0..2 {
        assert_eq!(take_back(&mut moth, 12, text).await, Ok(Vec::new()));
        assert!(!bytes.exists());
    }

    // Sent again, it does not come back where it was taken back.
    send_part(&mut moth, text, 0, text.len()).await.unwrap();
    for body in ["Once more", "And again"] {
        let answer = with_files(comment(1, body), &twice);
        assert!(moth.call(answer).await.is_ok());
    }
    assert_eq!(states(&read(&mut heron, 13).await), [there; 2]);
    assert_eq!(states(&read(&mut heron, 1).await), [taken_back; 2]);
    server.stop().await;

    // Also where no files are taken any more.
    let server = Server::start(&place.file()).await;
    let mut moth = Peer::join(server.address, "moth", 3).await;
    assert_eq!(take_back(&mut moth, 13, text).await, Ok(vec![14]));
    std::fs::remove_file(&bytes).unwrap();
    // Nobody can fetch it there any more, so it is not named.
    assert_eq!(take_back(&mut moth, 13, text).await, Ok(Vec::new()));
    server.stop().await;
}

/// The status, the headers in the order of the alphabet, and the body.
async fn get(browser: &Browser, path: &str) -> (String, Vec<String>, String) {
    let (head, body) = browser.request("GET", path, "").await;
    let mut lines = head.lines().map(String::from);
    let status = lines.next().unwrap();
    let mut headers: Vec<String> = lines.filter(|line| !line.starts_with("date: ")).collect();
    headers.sort();
    return (status, headers, body);
}

/// With a thread for the server while the test waits for a command.
#[tokio::test(flavor = "multi_thread", worker_threads = 1)]
async fn a_browser_gets_a_file_that_does_nothing() {
    let place = Place::new();
    let server = Server::start(&with_room(&place)).await;
    let mut heron = Peer::join(server.address, "heron", 1).await;
    let sign_in = join(key(2), "wren", credential(2));
    assert!(Peer::sign_in(server.address, sign_in).await.is_ok());
    let photo = "RIFF----WEBPVP8L----/d\0,\0";
    let page = "<!doctype html><script>alert(1)</script>";
    let files = [
        ("a.webp", photo),
        ("b.gif", "GIF89a    \0\0\0;"),
        ("c.svg", "<svg xmlns='http://www.w3.org/2000/svg'/>"),
        ("d.html", page),
    ];
    for (_, text) in files {
        send_part(&mut heron, text, 0, text.len()).await.unwrap();
    }
    let belts = with_files(post("Belt 4", "", &["belts"]), &files);
    assert!(heron.call(belts).await.is_ok());

    let signed_in = |number| Browser {
        // None comes with a picture.
        origin: None,
        cookie: Some(format!("qualm={}", credential(number).0)),
        more: vec![("sec-fetch-site", "same-origin".into())],
        ..Browser::new(server.address)
    };
    let own = signed_in(1);
    let address = |text: &str| format!("/s/atlas/files/{}", sha256_hex(text));
    let tag = |text: &str| format!("\"{}\"", sha256_hex(text));
    let with_rules = |more: &[String]| {
        let mut headers = [
            "cache-control: private, no-cache",
            "connection: close",
            "content-security-policy: default-src 'none'; sandbox; frame-ancestors 'none'",
            "cross-origin-resource-policy: same-origin",
            "x-content-type-options: nosniff",
        ]
        .map(String::from)
        .to_vec();
        headers.extend_from_slice(more);
        headers.sort();
        return headers;
    };
    for (_, text) in files {
        let (content_type, disposition) = match text == photo {
            true => ("image/webp", "inline"),
            false => ("application/octet-stream", "attachment"),
        };
        let headers = with_rules(&[
            format!("content-disposition: {disposition}"),
            format!("content-length: {}", text.len()),
            format!("content-type: {content_type}"),
            format!("etag: {}", tag(text)),
        ]);
        let expected = ("HTTP/1.1 200 OK".into(), headers, text.into());
        for path in [address(text), format!("{}?2", address(text))] {
            assert_eq!(get(&own, &path).await, expected);
        }
    }

    // To look again counts as opening too.
    let path = place.0.join("qualm.db.files/atlas").join(sha256_hex(photo));
    let bytes = File::open(&path).unwrap();
    bytes.set_modified(SystemTime::UNIX_EPOCH).unwrap();
    let again = Browser {
        more: vec![("if-none-match", tag(photo))],
        ..own.clone()
    };
    let headers = with_rules(&[format!("etag: {}", tag(photo))]);
    let expected = ("HTTP/1.1 304 Not Modified".into(), headers, String::new());
    assert_eq!(get(&again, &address(photo)).await, expected);
    let opened = bytes.metadata().unwrap().modified().unwrap();
    assert_ne!(opened, SystemTime::UNIX_EPOCH);

    assert!(take_back(&mut heron, 1, photo).await.is_ok());
    let headers = with_rules(&["content-length: 0".into()]);
    let not_found = ("HTTP/1.1 404 Not Found".into(), headers, String::new());
    let stranger = Browser {
        cookie: None,
        ..own.clone()
    };
    let other_port = Browser {
        more: vec![("sec-fetch-site", "same-site".into())],
        ..own.clone()
    };
    // Whoever opens the address sees a page. It is one and the same, so it does not tell why.
    let asked_for = |browser: &Browser, what: &str| {
        let mut browser = browser.clone();
        browser.more.push(("sec-fetch-dest", what.into()));
        return browser;
    };
    let shown = get(&asked_for(&stranger, "document"), &address(page)).await;
    let (_, rest) = shown.2.split_once("<style>").unwrap();
    let (style, _) = rest.split_once("</style>").unwrap();
    let style = base64::encode(&Sha256::digest(style));
    let mut headers = with_rules(&[
        format!("content-length: {}", shown.2.len()),
        "content-type: text/html; charset=utf-8".into(),
    ]);
    let policy = headers.iter_mut().find(|line| line.contains("default-src"));
    *policy.unwrap() += &format!("; style-src 'sha256-{style}'");
    assert_eq!((&shown.0, &shown.1), (&not_found.0, &headers));
    let in_sales = address(page).replace("atlas", "sales");
    for (browser, path) in [
        (&again, address(photo)),
        (&own, address("another")),
        (&own, "/s/atlas/files/qualm.db".into()),
        (&own, in_sales.clone()),
        (&stranger, address(page)),
        (&other_port, address(page)),
        (&signed_in(2), address(page)),
        (&signed_in(2), in_sales),
        (&signed_in(3), address(page)),
    ] {
        assert_eq!(get(browser, &path).await, not_found, "{path}");
        for (what, expected) in [("image", &not_found), ("document", &shown)] {
            let answer = get(&asked_for(browser, what), &path).await;
            assert_eq!(answer, *expected, "{path}");
        }
    }
    // The old cookie is worth nothing any more.
    assert!(replace(&place, "atlas", "heron").status.success());
    assert_eq!(get(&own, &address(page)).await, not_found);
    // Only files have these rules.
    let (_, headers, _) = get(&own, "/s/atlas/files").await;
    let policy = "content-security-policy: default-src 'self'; ";
    assert!(headers.iter().any(|header| header.starts_with(policy)));
    server.stop().await;
}

#[tokio::test]
async fn the_welcome_says_whether_files_are_taken() {
    let place = Place::new();
    for (file, expected) in [(place.file(), false), (with_room(&place), true)] {
        let server = Server::start(&file).await;
        let mut peer = Peer::connect(server.address).await;
        let sign_in = join(key(1), "heron", credential(1));
        let version = VERSION;
        peer.send(&ClientMessage::Hello { version, sign_in }).await;
        let Some(ServerMessage::Welcome { takes_files, .. }) = peer.receive().await else {
            panic!("heron may come in");
        };
        assert_eq!(takes_files, expected);
        drop(peer);
        server.stop().await;
    }
}
