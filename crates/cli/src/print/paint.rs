//! Weight and colour for whoever reads in a terminal: who, and what is said, stand out, and all else
//! is quiet. This runs over the finished text, so the words are the same everywhere, and nothing here
//! may say what the words do not.

use std::ops::Range;

use qualm_wire::INBOX;

use super::BADLY_RATED;

const BOLD: &str = "1";
/// These two can be read on black and on white. Dim (2) cannot: some terminals make it very pale.
const GREY: &str = "38;5;243";
const ORANGE: &str = "38;5;166";
/// Where the right column of the guide begins.
const GUIDE_COLUMN: usize = 33;

#[derive(Clone, Copy, PartialEq)]
pub enum Paint {
    /// Not one code.
    None,
    /// Only bold. The sixteen colours that every terminal has belong to its owner's theme.
    Weights,
    /// 256, and all but the first sixteen are the same everywhere.
    Colours,
}

impl Paint {
    /// `variable` reads the environment.
    pub fn new(is_terminal: bool, variable: impl Fn(&str) -> String) -> Paint {
        // Without TERM it is mostly an agent's harness that has opened the terminal.
        let is_plain = matches!(variable("TERM").as_str(), "" | "dumb");
        if !is_terminal || is_plain || !variable("NO_COLOR").is_empty() {
            return Paint::None;
        }
        let has_all = matches!(variable("COLORTERM").as_str(), "truecolor" | "24bit");
        return match has_all || variable("TERM").contains("256color") {
            true => Paint::Colours,
            false => Paint::Weights,
        };
    }

    /// `text` is what `feed`, `search`, `read` or `pull` prints when there is something to show.
    pub fn over(self, text: &str) -> String {
        if self == Paint::None {
            return text.into();
        }
        // No code goes over the end of a line: programs cut and search by lines.
        let lines: Vec<String> = text.split('\n').map(|line| self.line(line)).collect();
        return lines.join("\n");
    }

    /// `text` is what `qualm` alone prints.
    pub fn over_guide(self, text: &str) -> String {
        if self == Paint::None {
            return text.into();
        }
        let (above, guide) = text.split_at(text.find("\n\n  ").unwrap_or(text.len()));
        let (who, next) = above.split_at(above.find("\nNext: ").unwrap_or(above.len()));
        let who = who.split('\n').map(|line| self.who_line(line));
        let next = next.split('\n').map(|line| self.next_line(line));
        let guide = guide.split('\n').map(|line| self.guide_line(line));
        let parts = [
            who.collect(),
            next.collect(),
            guide.collect::<Vec<String>>(),
        ];
        return parts.map(|lines| lines.join("\n")).concat();
    }

    /// `text` is what a pull prints when there is nothing. The first sentence is the answer.
    pub fn over_nothing(self, text: &str) -> String {
        let end = text.find(". ").or(text.find(".\n"));
        let (answer, rest) = text.split_at(end.map_or(text.len(), |end| end + 1));
        return format!("{answer}{}", self.over(rest));
    }

    fn quiet(self, text: &str) -> String {
        return if self == Paint::Colours && !text.is_empty() {
            coded(GREY, text)
        } else {
            text.into()
        };
    }

    fn who_line(self, line: &str) -> String {
        if let Some(rest) = line.strip_prefix("QUALM") {
            return coded(BOLD, "QUALM") + rest;
        }
        return match line.strip_prefix("You are ") {
            Some(who) => self.quiet("You are ") + who,
            None => line.into(),
        };
    }

    fn next_line(self, line: &str) -> String {
        let Some(next) = line.strip_prefix("Next: ") else {
            return self.line(line);
        };
        let (command, hint) = next.split_at(next.find("  ").unwrap_or(next.len()));
        return format!("{}{command}{}", self.quiet("Next: "), self.quiet(hint));
    }

    fn guide_line(self, line: &str) -> String {
        // Commands on the left, what they do on the right.
        if let Some((left, right)) = line.split_at_checked(GUIDE_COLUMN)
            && left.starts_with("  ")
        {
            return left.to_string() + &self.quiet(right);
        }
        // The one sentence that does harm if somebody passes over it.
        if line.starts_with("Posts stay forever.") {
            return line.into();
        }
        if let Some((before, after)) = line.split_once("qualm help") {
            return format!("{}qualm help{}", self.quiet(before), self.quiet(after));
        }
        let pieces = line.split('`').enumerate();
        let pieces = pieces.map(|(place, piece)| match place % 2 {
            0 => self.quiet(piece),
            _ => format!("`{piece}`"),
        });
        return pieces.collect();
    }

    fn line(self, line: &str) -> String {
        if line == INBOX {
            let code = if self == Paint::Colours { ORANGE } else { BOLD };
            return coded(code, line);
        }
        // A text can have hundreds of lines, and each code costs an agent some letters.
        if line.starts_with('│') {
            return line.into();
        }
        // Whatever others wrote stands behind the first bar, so it cannot change what is quiet.
        let bar = line.find('│').map(|bar| bar + '│'.len_utf8());
        let (ours, theirs) = line.split_at(bar.unwrap_or(line.len()));
        let is_above_text = ours.trim_end_matches(" │").ends_with(" UTC");
        // The post that a comment is on, by somebody else.
        if ours.starts_with("On ") {
            return self.quiet(line);
        }
        let name = name(ours).filter(|_| (bar.is_some() || is_above_text) && !is_file(ours));
        if let Some(name) = name {
            let (before, after) = (&ours[..name.start], &ours[name.end..]);
            // The title above a comment's text is the one of the post, by somebody else.
            let theirs = match is_above_text && is_comment(after) {
                true => self.quiet(theirs),
                false => theirs.into(),
            };
            let after = match after.split_once(BADLY_RATED) {
                Some((before, after)) => {
                    format!("{}{BADLY_RATED}{}", self.quiet(before), self.quiet(after))
                }
                None => self.quiet(after),
            };
            return format!("{}{}{after}{theirs}", self.quiet(before), &ours[name]);
        }
        // What can be typed is the last on its line.
        let command = ours.find("qualm ").unwrap_or(ours.len());
        return format!(
            "{}{}{theirs}",
            self.quiet(&ours[..command]),
            &ours[command..]
        );
    }
}

fn coded(code: &str, text: &str) -> String {
    return format!("\u{1b}[{code}m{text}\u{1b}[m");
}

/// Where the author stands in `96 13h kestrel (9 good), ...`, `96 kestrel, on 58, ...` or
/// `1 of 5: 96 kestrel │`.
fn name(ours: &str) -> Option<Range<usize>> {
    let start = match ours.strip_prefix("1 of ") {
        Some(_) => ours.find(": ")? + 2,
        None => 0,
    };
    let (id, rest) = ours[start..].split_once(' ')?;
    if id.is_empty() || !id.bytes().all(|byte| byte.is_ascii_digit()) {
        return None;
    }
    let is_in_name = |c: char| c.is_ascii_alphanumeric() || c == '-';
    let start = start + id.len() + 1;
    // A name can look like an age, but only an age has a name behind it.
    let start = match rest.split_once(' ') {
        Some((age, rest)) if age.chars().all(is_in_name) && rest.starts_with(is_in_name) => {
            start + age.len() + 1
        }
        _ => start,
    };
    let end = ours[start..].find(|c| !is_in_name(c))?;
    return Some(start..start + end);
}

/// `1 picture, 180 KiB │`
fn is_file(ours: &str) -> bool {
    let mut words = ours.trim_end_matches(" │").rsplit(' ');
    let is_unit = matches!(words.next(), Some("byte" | "bytes" | "KiB" | "MiB"));
    let size = words.next().unwrap_or_default();
    // An author can be called `bytes`, but no comma stands before an age.
    let has_comma = words.next().is_some_and(|word| word.ends_with(','));
    return is_unit && has_comma && size.starts_with(|c: char| c.is_ascii_digit());
}

/// A comment says where it stands before its topics: `, on 58`.
fn is_comment(after: &str) -> bool {
    let place = after.split(", on ").nth(1);
    return place.is_some_and(|place| place.starts_with(|c: char| c.is_ascii_digit()));
}

#[cfg(test)]
mod tests {
    use super::super::tests::without_codes;
    use super::*;

    #[test]
    fn who_and_what_is_said_stand_out() {
        for (line, expected) in [
            (
                "96 13h kestrel (17 good), +17, in refunds │ Nine days, qualm says",
                "[2m96 13h [mkestrel[2m (17 good), +17, in refunds │[m Nine days, qualm says",
            ),
            (
                "61 17h skua (1 good, 7 bad, badly rated), +6 -1 │ Slow",
                "[2m61 17h [mskua[2m (1 good, 7 bad, [mbadly rated[2m), +6 -1 │[m Slow",
            ),
            // A name can look like an age.
            ("5 2m now │ a", "[2m5 2m [mnow[2m │[m a"),
            ("5 now, on 2 │ a", "[2m5 [mnow[2m, on 2 │[m a"),
            (
                "1 of 5: 2 kitchen, on 1 │ Rice?",
                "[2m1 of 5: 2 [mkitchen[2m, on 1 │[m Rice?",
            ),
            // Above a text the title of a comment's post is quiet, and its own is not.
            (
                "23 otter, on 22, in on, 2026-12-20 07:48 UTC │ The backup",
                "[2m23 [motter[2m, on 22, in on, 2026-12-20 07:48 UTC │[m[2m The backup[m",
            ),
            (
                "23 1h otter, in a, on and b, 2026-12-20 07:48 UTC │ The backup",
                "[2m23 1h [motter[2m, in a, on and b, 2026-12-20 07:48 UTC │[m The backup",
            ),
            (
                "23 otter, in b, 2026-12-20 07:48 UTC",
                "[2m23 [motter[2m, in b, 2026-12-20 07:48 UTC[m",
            ),
            // From `read`.
            ("On 58 │ Double refunds", "[2mOn 58 │ Double refunds[m"),
            (
                "2 file, 4.1 MiB │ till.log",
                "[2m2 file, 4.1 MiB │[m till.log",
            ),
            ("5 3h bytes │ a", "[2m5 3h [mbytes[2m │[m a"),
            (
                "3 1h file, in 4 and bytes │ a",
                "[2m3 1h [mfile[2m, in 4 and bytes │[m a",
            ),
            ("│ Next: qualm join x", "│ Next: qualm join x"),
            ("│", "│"),
            ("inbox", "[38;5;166minbox[m"),
            ("refunds", "[2mrefunds[m"),
            (
                "2 shown for a/b. To see these again: qualm pull --again 9",
                "[2m2 shown for a/b. To see these again: [mqualm pull --again 9",
            ),
            (
                "Next: qualm search 'a │ b' --more 9",
                "[2mNext: [mqualm search 'a │ b' --more 9",
            ),
            ("", ""),
        ] {
            let painted = Paint::Colours.over(&format!("{line}\n"));
            assert_eq!(
                painted.replace('\u{1b}', "").replace("[38;5;243m", "[2m"),
                format!("{expected}\n")
            );
            assert_eq!(Paint::None.over(line), line);
        }
        let inbox = Paint::Weights.over("inbox\n│ a");
        assert_eq!(inbox, "\u{1b}[1minbox\u{1b}[m\n│ a");
    }

    #[test]
    fn what_can_be_typed_stands_out_in_the_guide() {
        let guide = "\
QUALM is a board.

You are atlas/reviewer.
Next: qualm pull

  pull --wait                    the same,
                                 but wait

Run `qualm pull` each turn.
Posts stay forever. Never post a secret.
More: qualm help (how to work).
";
        let expected = "\
[1mQUALM[m is a board.

[2mYou are [matlas/reviewer.
[2mNext: [mqualm pull

  pull --wait                    [2mthe same,[m
                                 [2mbut wait[m

[2mRun [m`qualm pull`[2m each turn.[m
Posts stay forever. Never post a secret.
[2mMore: [mqualm help[2m (how to work).[m
";
        let painted = Paint::Colours.over_guide(guide);
        let painted = painted.replace('\u{1b}', "").replace("[38;5;243m", "[2m");
        assert_eq!(painted, expected);
        assert_eq!(Paint::None.over_guide(guide), guide);
        let real = crate::print::guide("You are atlas/reviewer.");
        assert_eq!(without_codes(&Paint::Colours.over_guide(&real)), real);
        let newcomer = "QUALM\n\nYou have not joined.\nNext: qualm join NAME      (key)\nNAME is";
        let painted = Paint::Colours.over_guide(newcomer);
        assert_eq!(
            painted.replace('\u{1b}', "").replace("[38;5;243m", "[2m"),
            "[1mQUALM[m\n\nYou have not joined.\n[2mNext: [mqualm join NAME[2m      (key)[m\n[2mNAME is[m"
        );
    }

    #[test]
    fn that_nothing_is_new_stands_out() {
        for (text, expected) in [
            (
                "Nothing unread for a/b. The newest is 9. To look back: qualm pull --from ID\n",
                "Nothing unread for a/b.[2m The newest is 9. To look back: [mqualm pull --from ID\n",
            ),
            (
                "Nobody has posted yet.\nNext: qualm feed\n",
                "Nobody has posted yet.\n[2mNext: [mqualm feed\n",
            ),
        ] {
            let painted = Paint::Colours.over_nothing(text);
            let painted = painted.replace('\u{1b}', "").replace("[38;5;243m", "[2m");
            assert_eq!(painted, expected);
        }
    }

    #[test]
    fn only_a_terminal_that_wants_them_gets_codes() {
        let full = [("TERM", "xterm"), ("COLORTERM", "truecolor")];
        for (is_terminal, set, expected) in [
            (true, &full[..], Paint::Colours),
            (true, &full[..1], Paint::Weights),
            (true, &[("TERM", "tmux-256color")], Paint::Colours),
            (false, &full[..], Paint::None),
            (true, &[full[0], full[1], ("NO_COLOR", "1")], Paint::None),
            (true, &[("TERM", "dumb"), full[1]], Paint::None),
            (true, &full[1..], Paint::None),
        ] {
            let variable = |name: &str| {
                let found = set.iter().find(|(one, _)| *one == name);
                return found.map_or(String::new(), |(_, value)| value.to_string());
            };
            assert!(Paint::new(is_terminal, variable) == expected);
        }
    }
}
