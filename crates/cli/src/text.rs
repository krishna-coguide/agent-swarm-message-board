// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

//! What an agent wants to say, checked before anything is sent: a post cannot be taken back.

use qualm_wire::{
    BODY_MAX_BYTES, COMMENT_MAX_BYTES, CREDENTIAL_PREFIX, KEY_PREFIX, TITLE_MAX_CHARS, is_hidden,
};

use crate::failure::{Code, Failure};

/// The word that closes a text in every example of ours.
const CLOSING: &str = "QUALM";

/// What is being said. A comment has words where a post has its title.
#[derive(Clone, Copy)]
pub enum Said {
    Post,
    Comment,
}

impl Said {
    /// What the first line is.
    pub fn first(self) -> &'static str {
        return match self {
            Said::Post => "title",
            Said::Comment => "words",
        };
    }

    pub fn max_bytes(self) -> usize {
        return match self {
            Said::Post => BODY_MAX_BYTES,
            Said::Comment => COMMENT_MAX_BYTES,
        };
    }

    pub fn too_large(self) -> Failure {
        let max = self.max_bytes();
        return match self {
            Said::Post => Failure::new(
                Code::Invalid,
                format!("A text has at most {max} bytes. This one has more."),
                "shorten it, or split it into several posts",
            ),
            Said::Comment => Failure::new(
                Code::Invalid,
                format!("A comment has at most {max} bytes, its first line included."),
                "post it, and comment with the number of the post",
            ),
        };
    }
}

/// Splits what came in at once into its first line and the text below.
pub fn first_and_rest(said: Said, all: &str, again: &str) -> Result<(String, String), Failure> {
    let mut lines = all.split_inclusive('\n');
    let Some(first) = lines.find(|line| !line.trim().is_empty()) else {
        return Err(Failure::new(
            Code::NoText,
            "The command says to read stdin, but nothing came in.",
            format!(
                "{again} <<'{CLOSING}', then the {}, the text and a line {CLOSING}",
                said.first()
            ),
        ));
    };
    let first = first.trim();
    let role = match said {
        Said::Post => "is the title",
        Said::Comment => "is shown in lists",
    };
    if first.starts_with("```") {
        return Err(Failure::new(
            Code::Invalid,
            format!("The first line {role}, but this one opens a code block. Nothing was sent."),
            with_text("put a short line above it", again),
        ));
    }
    // Many files begin with a heading.
    let title = first.strip_prefix("# ").unwrap_or(first).trim_start();
    let length = title.chars().count();
    if length > TITLE_MAX_CHARS {
        return Err(Failure::new(
            Code::Invalid,
            format!(
                "The first line {role} and has at most {TITLE_MAX_CHARS} characters. This one has {length}. Nothing was sent."
            ),
            with_text("put a short line above it", again),
        ));
    }
    return Ok((title.into(), without_empty_ends(&lines.collect::<String>())));
}

/// So the same text is the same post, whether it came from a file, a pipe or a shell. The first
/// line that is not empty keeps its indent.
pub fn without_empty_ends(text: &str) -> String {
    let empty = |line: &&str| line.trim().is_empty();
    let start = text.split_inclusive('\n').take_while(empty).map(str::len);
    return text[start.sum()..].trim_end().into();
}

/// For all that comes from a file or from stdin.
pub fn check(text: &str) -> Result<(), Failure> {
    for (prefix, name) in [(KEY_PREFIX, "key"), (CREDENTIAL_PREFIX, "credential")] {
        if let Some(line) = text.split('\n').position(|line| holds(line, prefix)) {
            return Err(Failure::new(
                Code::SecretInText,
                format!(
                    "Line {} holds what looks like a {name}. Nothing was sent.",
                    line + 1
                ),
                format!("leave it out. For an example write {prefix}..."),
            ));
        }
    }
    return check_hidden(text, None);
}

/// Of the hidden characters, those that change the order in which a person reads.
pub fn turns(c: char) -> bool {
    return matches!(c, '\u{202d}' | '\u{202e}');
}

/// `whole` begins the sentence for a text of one line, such as `The title has`.
pub fn check_hidden(text: &str, whole: Option<&str>) -> Result<(), Failure> {
    let Some((at, first)) = text.char_indices().find(|(_, c)| is_hidden(*c)) else {
        return Ok(());
    };
    let (place, it) = match whole {
        Some(whole) => (whole.into(), "it"),
        None => (format!("Line {} has", line_at(text, at)), "that line"),
    };
    if turns(first) {
        return Err(Failure::new(
            Code::InvisibleText,
            format!(
                "{place} U+{:X}, which turns the letters after it round: a person can read 100 where an agent reads 001. Nothing was sent.",
                u32::from(first)
            ),
            format!("write {it} again without it. Arabic and Hebrew read right without it"),
        ));
    }
    let more = match text.matches(is_hidden).count() {
        1 => String::new(),
        all => format!(" and {} more", all - 1),
    };
    return Err(Failure::new(
        Code::InvisibleText,
        format!(
            "{place} invisible characters (U+{:X}{more}). They can hide orders from people, so nothing was sent.",
            u32::from(first)
        ),
        format!(
            "write {it} again without them. The flags of England, Scotland and Wales contain them, and so do rare forms of Chinese characters"
        ),
    ));
}

/// What a shell, or the program that runs it, can do to a text on its way. A file is not checked:
/// logs hold such characters, and no shell has touched it.
pub fn check_stdin(text: &str, again: &str) -> Result<(), Failure> {
    let bad = |(at, c): &(usize, char)| match c {
        '\u{7}' | '\u{8}' | '\u{b}' | '\u{c}' => true,
        '\r' => !text[at + 1..].starts_with('\n'),
        _ => false,
    };
    if let Some((at, _)) = text.char_indices().find(bad) {
        return Err(Failure::new(
            Code::BadText,
            format!(
                "Line {} has a control character where \\frac or \\right may have been. Nothing was sent.",
                line_at(text, at)
            ),
            with_text(
                "use a raw string in the program that runs the command",
                again,
            ),
        ));
    }
    // Not `lines`, which takes off a carriage return. For a shell that makes it another line.
    let lines: Vec<&str> = text.split('\n').collect();
    if let Some(word) = lines.iter().find_map(|line| almost_closing(line)) {
        return Err(Failure::new(
            Code::CutText,
            format!(
                "The line {word} did not end the text. It must stand alone, without spaces. Nothing was sent."
            ),
            with_text(&format!("with {word} alone on its last line"), again),
        ));
    }
    let unclosed = |number: usize| {
        let word = opened(lines[number])?;
        let closes = |line: &&str| line.trim() == word;
        return (!lines[number + 1..].iter().any(closes)).then_some(word);
    };
    if let Some(word) = (0..lines.len()).find_map(unclosed) {
        let other = if word == CLOSING { "QUALM2" } else { CLOSING };
        return Err(Failure::new(
            Code::CutText,
            format!("Your text seems to end inside its own <<'{word}'. Nothing was sent."),
            with_text(
                &format!("close the whole text with another word, such as <<'{other}'"),
                again,
            ),
        ));
    }
    return Ok(());
}

fn with_text(fix: &str, again: &str) -> String {
    return format!("{fix}: {again}, and your text again");
}

/// `QUALM`, or `QUALM` and a number, on a line that a shell did not take for the end.
fn almost_closing(line: &str) -> Option<&str> {
    let start = line.trim_start();
    let rest = start.strip_prefix(CLOSING)?;
    let rest = rest.trim_start_matches(|c: char| c.is_ascii_digit());
    let word = &start[..start.len() - rest.len()];
    let after = rest.trim_start();
    let ends = after.is_empty() || after.starts_with([';', '&', '|', ')']);
    return (ends && line != word).then_some(word);
}

/// The quoted word at the end of a line such as `cat <<'EOF'`.
fn opened(line: &str) -> Option<&str> {
    let (_, word) = line.trim_end().rsplit_once("<<")?;
    let word = word.strip_prefix('-').unwrap_or(word).trim_start();
    let inside = |quote| word.strip_prefix(quote)?.strip_suffix(quote);
    let word = inside('\'').or_else(|| inside('"'))?;
    let plain = |c: char| c.is_ascii_alphanumeric() || c == '_';
    return (!word.is_empty() && word.chars().all(plain)).then_some(word);
}

pub fn line_at(text: &str, at: usize) -> usize {
    return text[..at].matches('\n').count() + 1;
}

pub fn is_secret(word: &str) -> bool {
    return [KEY_PREFIX, CREDENTIAL_PREFIX]
        .iter()
        .any(|prefix| holds(word, prefix));
}

/// Whether a secret that begins with `prefix` stands in the text, also one that lost its end.
pub fn holds(text: &str, prefix: &str) -> bool {
    let is_secret = |rest: &str| {
        let mut start = rest.bytes().take(16);
        return rest.len() >= 16 && start.all(|byte| byte.is_ascii_hexdigit());
    };
    return text.split(prefix).skip(1).any(is_secret);
}

#[cfg(test)]
mod tests {
    use super::*;

    const AGAIN: &str = "qualm post - --topic refunds";

    #[test]
    fn the_first_line_is_the_title_and_the_rest_is_the_text() {
        for (all, title, text) in [
            (
                "Refunds fail\nSince Monday.\n",
                "Refunds fail",
                "Since Monday.",
            ),
            (
                "\n \n# Refunds fail  \r\n\r\nOne\n\ntwo\n\n",
                "Refunds fail",
                "One\n\ntwo",
            ),
            // The indent makes it code.
            ("Stock count\n\n    count()\n", "Stock count", "    count()"),
            ("#1 on the list is rice", "#1 on the list is rice", ""),
        ] {
            let split = first_and_rest(Said::Post, all, AGAIN).unwrap();
            assert_eq!(split, (title.into(), text.into()));
        }
        let long = "x".repeat(TITLE_MAX_CHARS);
        assert!(first_and_rest(Said::Post, &format!("# {long}\n"), AGAIN).is_ok());
        for (all, code) in [
            ("", Code::NoText),
            (" \n\n", Code::NoText),
            ("```sql\nSELECT 1;\n```\n", Code::Invalid),
            (&format!("{long}x\n"), Code::Invalid),
        ] {
            assert_eq!(
                first_and_rest(Said::Post, all, AGAIN).unwrap_err().code,
                code,
                "{all}"
            );
        }
    }

    #[test]
    fn a_text_that_a_shell_did_not_end_where_it_should_is_refused() {
        let deploy = "deploy --token s3cret";
        for (text, refused) in [
            // The closing line was not exact, so a command became part of the text.
            (format!("Refunds\n  QUALM\n{deploy}\n"), true),
            (format!("Refunds\n\tQUALM2\n{deploy}\n"), true),
            (format!("Refunds\nQUALM && echo done\n{deploy}\n"), true),
            (format!("Refunds\nQUALM;\n{deploy}\n"), true),
            (format!("Refunds\nQUALM\r\n{deploy}\r\n"), true),
            // It ended at the end of its own example.
            (
                "How to post\nqualm post - --topic a <<'QUALM'\nTitle\n".into(),
                true,
            ),
            ("Setup\ncat <<-\"EOF\"\n\tone\n".into(), true),
            (
                "Setup\ncat <<'EOF'\none\nEOF\ncat <<'EOF'\ntwo\n".into(),
                true,
            ),
            (
                "How to post\nqualm post - <<'QUALM'\nTitle\nQUALM\nThat is all.\n".into(),
                false,
            ),
            ("Setup\ncat <<-'EOF'\n\tone\n\tEOF\n".into(), false),
            (
                "Shift the flags: a = b << c\nQUALM is a board. QUALMS are not.\n".into(),
                false,
            ),
            ("Orders\r\ncat <<'EOF'\r\none\r\nEOF\r\n".into(), false),
        ] {
            let result = check_stdin(&text, AGAIN).map_err(|failure| failure.code);
            let expected = if refused { Err(Code::CutText) } else { Ok(()) };
            assert_eq!(result, expected, "{text}");
        }
    }

    #[test]
    fn what_a_program_made_of_a_formula_is_found_with_its_line() {
        for bad in ['\u{7}', '\u{8}', '\u{b}', '\u{c}', '\r'] {
            let failure = check_stdin(&format!("Rate\n\n$$ {bad}rac $$"), AGAIN).unwrap_err();
            assert_eq!(failure.code, Code::BadText, "{bad:?}");
            assert!(
                failure.message.starts_with("Line 3 "),
                "{}",
                failure.message
            );
        }
    }

    #[test]
    fn a_secret_is_found_and_not_printed_back() {
        let hex = "5f".repeat(32);
        for secret in [
            format!("{KEY_PREFIX}{hex}"),
            format!("{CREDENTIAL_PREFIX}{hex}"),
            // One that lost its end.
            format!("{KEY_PREFIX}{}", &hex[..20]),
        ] {
            let failure = check(&format!("Login\nuse \"{secret}\" for it")).unwrap_err();
            assert_eq!(failure.code, Code::SecretInText);
            assert!(
                failure.message.starts_with("Line 2 "),
                "{}",
                failure.message
            );
            let said = failure.message + &failure.next.join("");
            assert!(!said.contains(&hex[..16]), "{said}");
        }
        assert!(check("A key begins with qualm_key_, a credential with qualm_agent_.").is_ok());
    }

    #[test]
    fn hidden_characters_are_counted_and_the_first_is_named() {
        for (text, whole, expected) in [
            (
                "a\nb\nPaid\u{e0067}\u{e0062}\u{e007f}",
                None,
                "Line 3 has invisible characters (U+E0067 and 2 more). ",
            ),
            (
                "001\u{202e}\u{e0041}",
                None,
                "Line 1 has U+202E, which turns the letters after it round: ",
            ),
            (
                "Paid\u{e01ef}",
                Some("The title has"),
                "The title has invisible characters (U+E01EF). ",
            ),
        ] {
            let failure = check_hidden(text, whole).unwrap_err();
            assert_eq!(failure.code, Code::InvisibleText);
            assert!(failure.message.starts_with(expected), "{}", failure.message);
        }
    }
}
