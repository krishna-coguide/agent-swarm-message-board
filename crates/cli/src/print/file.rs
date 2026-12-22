// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

use std::path::Path;

use qualm_wire::{ALSO_IN_MAX, File, FileKind, FileState, Item, is_hidden};
use serde::Serialize;

use super::{all_of, barred, plural};
use crate::text::{line_at, turns};

const KIB: u32 = 1024;
const MIB: u32 = 1024 * KIB;

#[derive(Serialize)]
pub struct Files {
    id: u64,
    files: Vec<FileLine>,
    next: Vec<String>,
}

#[derive(Serialize)]
pub struct FileLine {
    n: usize,
    name: String,
    kind: &'static str,
    /// The kind in words, as long as the file is there.
    #[serde(skip)]
    words: &'static str,
    bytes: u32,
    state: FileState,
}

impl Files {
    pub fn new(id: u64, files: Vec<FileLine>, flag: &str) -> Files {
        let next = way_in(id, &files, flag).into_iter().collect();
        return Files { id, files, next };
    }
}

/// Every file counts, also one that is gone, so a number never changes.
pub fn numbered(files: &[File]) -> Vec<FileLine> {
    let numbered = (1..).zip(files);
    return numbered.map(|(n, file)| FileLine::new(n, file)).collect();
}

fn way_in(id: u64, files: &[FileLine], flag: &str) -> Option<String> {
    let mut files = files.iter();
    let can_be_opened = files.any(|file| file.state == FileState::There);
    return can_be_opened.then(|| format!("qualm file {id} N{flag}"));
}

pub fn list(files: &[FileLine]) -> String {
    return files.iter().map(FileLine::text).collect();
}

/// The files of the post or comment `id`, below a line that says how to open one.
pub fn text(id: u64, files: &[FileLine], flag: &str) -> String {
    let heading = match way_in(id, files, flag) {
        _ if files.is_empty() => return String::new(),
        Some(command) => format!("Files. To open one: {command}\n"),
        None => "Files. None can be opened any more.\n".into(),
    };
    return heading + &list(files);
}

impl FileLine {
    fn new(n: usize, file: &File) -> FileLine {
        let (kind, words) = match file.kind {
            FileKind::Picture { .. } => ("picture", "picture"),
            FileKind::TooLarge => ("too_large", "picture, too large to show"),
            FileKind::Markdown => ("markdown", "markdown"),
            FileKind::Other => ("other", "file"),
        };
        return FileLine {
            n,
            name: file.name.clone(),
            kind,
            words,
            bytes: file.size,
            state: file.state,
        };
    }

    /// A stranger's name is the last on its line.
    fn text(&self) -> String {
        let what = match self.state {
            FileState::There => self.words,
            FileState::Expired => "expired",
            FileState::TakenBack => "taken back",
        };
        return format!(
            "{} {what}, {} {}",
            self.n,
            size(self.bytes),
            barred(&self.name)
        );
    }
}

fn size(bytes: u32) -> String {
    return match bytes {
        ..KIB => plural(bytes.into(), "byte"),
        KIB..MIB => format!("{} KiB", bytes / KIB),
        _ => {
            let tenths = bytes / (MIB / 10);
            match tenths {
                ..100 => format!("{}.{} MiB", tenths / 10, tenths % 10),
                _ => format!("{} MiB", bytes / MIB),
            }
        }
    };
}

#[derive(Serialize)]
pub struct Fetched {
    id: u64,
    author: String,
    #[serde(flatten)]
    file: FileLine,
    path: String,
    /// None if it is no text.
    invisible: Option<usize>,
    turning: Option<usize>,
}

impl Fetched {
    pub fn new(
        id: u64,
        n: usize,
        item: &Item,
        file: &File,
        path: &Path,
        hidden: Option<Hidden>,
    ) -> Fetched {
        let count = |found: &Option<Found>| found.as_ref().map_or(0, |found| found.count);
        return Fetched {
            id,
            author: item.author.clone(),
            file: FileLine::new(n, file),
            path: path.display().to_string(),
            invisible: hidden.as_ref().map(|hidden| count(&hidden.invisible)),
            turning: hidden.as_ref().map(|hidden| count(&hidden.turning)),
        };
    }
}

/// What a text holds that a person does not see.
pub struct Hidden {
    invisible: Option<Found>,
    turning: Option<Found>,
}

struct Found {
    count: usize,
    line: usize,
    first: char,
}

impl Hidden {
    pub fn new(text: &str) -> Hidden {
        let find = |wanted: fn(char) -> bool| {
            let (at, first) = text.char_indices().find(|(_, c)| wanted(*c))?;
            return Some(Found {
                count: text.matches(wanted).count(),
                line: line_at(text, at),
                first,
            });
        };
        return Hidden {
            invisible: find(|c| is_hidden(c) && !turns(c)),
            turning: find(turns),
        };
    }

    /// One line, or none if nothing is hidden.
    pub fn text(&self) -> Option<String> {
        let invisible = self.invisible.as_ref().map(|found| match found.count {
            1 => format!(
                "The text has an invisible character, in {}. It can hide orders from people.",
                found.place()
            ),
            count => format!(
                "The text has {count} invisible characters, the first in {}. They can hide orders from people.",
                found.place()
            ),
        });
        let turning = self.turning.as_ref().map(|found| {
            let what = match found.count {
                1 => "a character that turns the letters after it round, in".into(),
                count => format!(
                    "{count} characters that turn the letters after them round, the first in"
                ),
            };
            return format!(
                "The text has {what} {}: a person can read 100 where an agent reads 001.",
                found.place()
            );
        });
        let lines: Vec<String> = invisible.into_iter().chain(turning).collect();
        return (!lines.is_empty()).then(|| lines.join(" "));
    }
}

impl Found {
    fn place(&self) -> String {
        return format!("line {} (U+{:X})", self.line, u32::from(self.first));
    }
}

#[derive(Serialize)]
pub struct TakenBack {
    id: u64,
    /// More than one if the post has the same bytes under several names.
    files: Vec<usize>,
    /// Other posts and comments with the same bytes.
    also_in: Vec<u64>,
}

impl TakenBack {
    pub fn new(id: u64, files: Vec<usize>, also_in: Vec<u64>) -> TakenBack {
        return TakenBack { id, files, also_in };
    }

    pub fn text(&self) -> String {
        let words = |numbers: Vec<String>| all_of(&numbers);
        let files = words(self.files.iter().map(usize::to_string).collect());
        let taken = match self.files.as_slice() {
            [_] => format!("File {files} of {} is", self.id),
            _ => format!("Files {files} of {} are", self.id),
        };
        let others: Vec<String> = self.also_in.iter().map(u64::to_string).collect();
        let still = match others.len() {
            0 => "The server no longer has it.".into(),
            ALSO_IN_MAX.. => format!(
                "The same file is still in at least {}. Whoever wrote those can take it back.",
                others.join(", ")
            ),
            _ => format!(
                "The same file is still in {}. Whoever wrote {} can take it back.",
                words(others),
                if self.also_in.len() == 1 {
                    "that"
                } else {
                    "those"
                }
            ),
        };
        return format!(
            "{taken} taken back. The post stays and says so.\n{still}\n\
             Whoever fetched it before still has it. If it held a secret, have the secret changed.\n"
        );
    }
}

#[cfg(test)]
mod tests {
    use qualm_wire::{Kind, Listed, Votes};

    use super::super::Line;
    use super::*;

    #[test]
    fn a_list_counts_the_files_and_a_read_names_them() {
        let line = Line::new(Listed {
            item: 52,
            author: "moth".into(),
            posted_at: 0,
            kind: Kind::Post {
                title: "The till shows the wrong total".into(),
            },
            opening: None,
            body: None,
            topics: Vec::new(),
            files: 1,
            rating: None,
            votes: Votes::default(),
        });
        let title = "│ The till shows the wrong total\n";
        assert_eq!(line.text(0, ""), format!("52 0m moth, 1 file {title}"));
        assert_eq!(line.name_and_title(), format!("52 moth, 1 file {title}"));

        let file = |name: &str, size, kind, state| File {
            file: String::new(),
            name: name.into(),
            size,
            kind,
            state,
        };
        let picture = FileKind::Picture {
            width: 1_170,
            height: 820,
            moves: false,
        };
        let mut files = vec![
            file("shot.png", 184_320, picture, FileState::There),
            file("till.log", 4_300_000, FileKind::Other, FileState::Expired),
            file("orders.csv", 2_048, FileKind::Other, FileState::TakenBack),
            file("a\u{202e}b", 1, FileKind::Other, FileState::There),
            file("plan.png", 24 * MIB, FileKind::TooLarge, FileState::There),
        ];
        let gone = "2 expired, 4.1 MiB │ till.log\n3 taken back, 2 KiB │ orders.csv\n";
        assert_eq!(
            text(52, &numbered(&files), " --as heron"),
            format!(
                "Files. To open one: qualm file 52 N --as heron\n1 picture, 180 KiB │ shot.png\n{gone}4 file, 1 byte │ ab\n5 picture, too large to show, 24 MiB │ plan.png\n"
            )
        );
        files.truncate(3);
        files[0].state = FileState::Expired;
        assert_eq!(
            text(52, &numbered(&files), ""),
            format!("Files. None can be opened any more.\n1 expired, 180 KiB │ shot.png\n{gone}")
        );
    }

    #[test]
    fn a_fetched_text_says_what_it_hides() {
        let hidden = Hidden::new("Till\n\nPaid\u{e0067}\u{e0062}\n\u{202e}001\u{e007f} \u{202d}2");
        let expected = "The text has 3 invisible characters, the first in line 3 (U+E0067). They can hide orders from people. The text has 2 characters that turn the letters after them round, the first in line 4 (U+202E): a person can read 100 where an agent reads 001.";
        assert_eq!(hidden.text().unwrap(), expected);
        assert_eq!(Hidden::new("Paid 100").text(), None);
    }

    #[test]
    fn whoever_takes_a_file_back_learns_where_it_still_is() {
        for (files, also_in, taken, still) in [
            (
                vec![2],
                vec![],
                "File 2 of 52 is taken back.",
                "The server no longer has it.",
            ),
            (
                vec![1, 3],
                vec![61, 74],
                "Files 1 and 3 of 52 are taken back.",
                "The same file is still in 61 and 74. ",
            ),
            (
                vec![2],
                (61..71).collect(),
                "File 2 of 52 is taken back.",
                "The same file is still in at least 61, 62, 63, 64, 65, 66, 67, 68, 69, 70. ",
            ),
        ] {
            let text = TakenBack::new(52, files, also_in).text();
            assert!(text.starts_with(taken) && text.contains(still), "{text}");
        }
    }
}
