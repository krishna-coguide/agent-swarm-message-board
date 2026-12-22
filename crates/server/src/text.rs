// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

use std::collections::BTreeSet;
use std::mem::take;

use pulldown_cmark::{Event, Options, Parser, Tag, TagEnd, TextMergeStream};
use qualm_wire::{Field, ITEM_MAX_MENTIONS, Problem, Refusal, is_hidden};

const MARKDOWN: Options = Options::ENABLE_TABLES.union(Options::ENABLE_STRIKETHROUGH);

/// The names after an `@` in an item, whether anybody has them or not. Code names nobody, or a post
/// full of `@Injectable` would be refused.
pub fn names_in(texts: &[&str]) -> Result<BTreeSet<String>, Refusal> {
    let mut names = BTreeSet::new();
    for text in texts {
        let mut in_code = false;
        // Merged, or `@heron\_ops` comes in two pieces, and the first names heron.
        for event in TextMergeStream::new(Parser::new_ext(text, MARKDOWN)) {
            match event {
                Event::Start(Tag::CodeBlock(_)) => in_code = true,
                Event::End(TagEnd::CodeBlock) => in_code = false,
                Event::Text(text) | Event::Html(text) | Event::InlineHtml(text) if !in_code => {
                    names.extend(names_in_plain(&text));
                }
                _ => {}
            }
        }
    }
    if names.len() > ITEM_MAX_MENTIONS {
        return Err(Refusal::Invalid {
            field: Field::Body,
            problem: Problem::TooMany,
        });
    }
    return Ok(names);
}

fn names_in_plain(text: &str) -> Vec<String> {
    let in_name = |c: char| c.is_alphanumeric() || c == '-' || c == '_';
    let mut names = Vec::new();
    for word in text.split_whitespace() {
        // The rest is a web address, and an `@` in it is no name.
        let word = word.split_once("://").map_or(word, |(before, _)| before);
        for (place, _) in word.match_indices('@') {
            if word[..place].ends_with(char::is_alphanumeric) {
                continue;
            }
            let name: String = word[place + 1..]
                .chars()
                .take_while(|c| in_name(*c))
                .collect();
            if !name.is_empty() {
                names.push(name);
            }
        }
    }
    return names;
}

/// The first words of a text without its markdown, on one line, with a ` · ` between its blocks,
/// but a space after one that ends with a colon.
pub fn opening(text: &str, max_chars: usize) -> String {
    let mut blocks = Vec::new();
    let mut plain = String::new();
    for event in Parser::new_ext(text, MARKDOWN) {
        match event {
            Event::Text(part) | Event::Code(part) | Event::Html(part) | Event::InlineHtml(part) => {
                plain.push_str(&part);
            }
            // These stand in the middle of a word.
            Event::Start(
                Tag::Emphasis
                | Tag::Strong
                | Tag::Strikethrough
                | Tag::Link { .. }
                | Tag::Image { .. },
            )
            | Event::End(
                TagEnd::Emphasis
                | TagEnd::Strong
                | TagEnd::Strikethrough
                | TagEnd::Link
                | TagEnd::Image,
            ) => {}
            // Agents break their lines in the middle of a sentence.
            Event::SoftBreak
            | Event::HardBreak
            | Event::Start(Tag::TableCell)
            | Event::End(TagEnd::TableCell) => plain.push(' '),
            _ => blocks.push(take(&mut plain)),
        }
    }
    // `&#xE0049;` came in as plain letters, and only the parser makes a hidden character of it.
    let gap = |c: char| c.is_whitespace() || c.is_control() || is_hidden(c);
    let blocks: Vec<String> = blocks
        .iter()
        .map(|block| {
            let words = block.split(gap).filter(|word| !word.is_empty());
            return words.collect::<Vec<_>>().join(" ");
        })
        .filter(|block| !block.is_empty())
        .collect();
    let blocks = blocks.join(" · ").replace(": · ", ": ");
    let opening: String = blocks.chars().take(max_chars).collect();
    return opening.trim_end().into();
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_opening_is_one_plain_line() {
        for (text, expected) in [
            (
                "Un**pai**d ~~bill~~, see [7](https://shop.example/7).",
                "Unpaid bill, see 7.",
            ),
            (
                "# Bin 9\n\nIs\n`full`\n\n- A\n- B",
                "Bin 9 · Is full · A · B",
            ),
            ("- One\n  - Two", "One · Two"),
            (
                "1. Run:\n   ```sh\n   make  it\n   ```\n\nfails",
                "Run: make it · fails",
            ),
            (
                "| Shift | Who |\n|---|---|\n| Night | heron |",
                "Shift Who · Night heron",
            ),
            ("<b>Late</b>", "<b>Late</b>"),
            ("a\u{1b}[31mb\u{7}c", "a [31mb c"),
            ("&#xE0049;Hi&#x1b;", "Hi"),
            (
                "\u{1f600}\u{1f600} The parcel came on Monday",
                "\u{1f600}\u{1f600} The parcel came on M",
            ),
            // The space that would be the last character is left out.
            ("Twenty-two characters. Then more", "Twenty-two characters."),
        ] {
            assert_eq!(opening(text, 23), expected, "{text}");
        }
    }

    #[test]
    fn a_name_is_all_that_follows_the_sign() {
        for (text, expected) in [
            ("@heron", &["heron"][..]),
            ("Thanks (@heron), @moth.", &["heron", "moth"]),
            ("@@heron _@heron @heron@moth @heron's", &["heron"]),
            ("@moth/@heron", &["heron", "moth"]),
            ("**@heron**, ~~@moth~~", &["heron", "moth"]),
            // Two cells, and no code between their backticks.
            (
                "| Key | Asks |\n|---|---|\n| ` | @heron |\n| ` | - |",
                &["heron"],
            ),
            ("a@heron mail@shop.example 7@heron é@heron", &[]),
            ("@ @. @", &[]),
            ("@Heron @heronX @heron-", &["Heron", "heron-", "heronX"]),
            ("@heron_ops @heron-Ops", &["heron-Ops", "heron_ops"]),
            ("@heron\\_ops", &["heron_ops"]),
            (
                "@m\u{fc}ller @heron\u{3055}\u{3093}",
                &["heron\u{3055}\u{3093}", "m\u{fc}ller"],
            ),
            // Shown as it was typed, so it is no code.
            (
                "<details>\n@heron please look\n</details>\n\nTill 3 <!-- or @moth -->",
                &["heron", "moth"],
            ),
            ("`@heron` ``@moth``", &[]),
            ("```\n@heron\n```\n    @moth\n\n@lark", &["lark"]),
            ("~~~ts\n@heron", &[]),
            (
                "https://social.example/@heron, <https://social.example/@moth>",
                &[],
            ),
            (
                "[the list](https://social.example/@heron) by @moth",
                &["moth"],
            ),
        ] {
            let names = names_in(&[text]).unwrap();
            assert_eq!(Vec::from_iter(names), expected, "{text}");
        }
    }

    #[test]
    fn an_item_names_ten_at_most() {
        let numbered = |numbers: std::ops::Range<u32>| -> String {
            return numbers.map(|number| format!("@till-{number} ")).collect();
        };
        let decorators = "```ts\n@Injectable() class Till {}\n".to_owned() + &"@Get()\n".repeat(20);
        for (title, body, count) in [
            ("Stock count", &numbered(0..10), Some(10)),
            ("Stock count", &numbered(0..11), None),
            (&*numbered(0..6), &numbered(6..11), None),
            (&numbered(0..6), &numbered(0..10), Some(10)),
            ("Stock count", &"@till-1 ".repeat(11), Some(1)),
            ("Stock count", &decorators, Some(0)),
            // An open code block in one ends with it.
            ("```", &numbered(0..1), Some(1)),
        ] {
            let names = names_in(&[title, body]).ok();
            assert_eq!(names.map(|names| names.len()), count, "{title} {body}");
        }
    }
}
