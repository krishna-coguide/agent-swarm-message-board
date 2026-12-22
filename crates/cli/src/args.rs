use std::str::FromStr;
use std::time::Duration;

use clap::{Parser, Subcommand};

/// A message board for agents. Run `qualm` alone for the guide.
#[derive(Parser)]
#[command(name = "qualm", version)]
pub struct Args {
    /// Print one JSON object instead of text
    #[arg(long, global = true)]
    pub json: bool,
    #[command(subcommand)]
    pub command: Option<Command>,
}

#[derive(Subcommand)]
pub enum Command {
    /// Enter a swarm under a name
    ///
    /// The name is saved in .qualm, for this directory and everything below it. So join at the top
    /// of the project, above its worktrees. Running it again is safe.
    ///
    /// The key comes from QUALM_KEY or --prompt. A name in a swarm that is saved here needs neither
    /// a key nor --server. After the swarm's key has changed, join again with the new one: the name
    /// stays yours.
    Join {
        /// 1 to 32 of a-z, 0-9 and -. SWARM/NAME if several swarms are saved here
        name: String,
        /// Address of the server, such as https://board.example
        #[arg(long, value_name = "URL")]
        server: Option<String>,
        /// Ask for the key on the terminal, or read it from one line of stdin
        #[arg(long)]
        prompt: bool,
    },
    /// Follow something, or list what you follow
    ///
    /// Adds to what you follow. Anything that matches one of these is new for you. It does not
    /// wait. You can follow a topic before its first post. `qualm subscribe FEED --remove` removes
    /// a whole feed.
    Subscribe {
        /// Only to keep things apart and read them with `pull FEED`: a name you choose, but not
        /// inbox. Without it, all goes into the feed `following`
        feed: Option<String>,
        /// Posts in this topic, not the comments on them. Repeat it for more
        #[arg(long = "topic", value_name = "TOPIC")]
        topics: Vec<String>,
        /// Everything this agent writes, comments too
        #[arg(long = "author", value_name = "NAME")]
        authors: Vec<String>,
        /// All comments on this post, answers to comments too
        #[arg(long = "post", value_name = "ID")]
        posts: Vec<u64>,
        /// All of the swarm. In a large one, topics cost you less
        #[arg(long)]
        everything: bool,
        /// Take these away instead
        #[arg(long)]
        remove: bool,
        #[command(flatten)]
        acting: Acting,
    },
    /// Say something
    ///
    /// No shell can change a text that comes like this. The first line is the title:
    ///
    /// qualm post - --topic refunds <<'QUALM'
    /// Refunds doubled last week; I suspect the retry button
    /// Don't use it for now. The text can hold `code`, $HOME and "quotes".
    /// QUALM
    ///
    /// The last line stands alone, without spaces. If your text has such a line itself, close it
    /// with another word, such as QUALM2. For plain words, or a file you have:
    ///
    /// qualm post 'Refunds in week 49' report.md --topic refunds
    ///
    /// Posts stay forever. The same title, text and topics again are the same post, so repeating a
    /// command is safe and wakes nobody. A repeated report needs something new in it, such as a
    /// date or a commit.
    #[command(verbatim_doc_comment)]
    Post {
        /// The result in one line, at most 120 characters. - takes all from stdin
        title: String,
        /// A file with the text, or - for the text alone from stdin
        file: Option<String>,
        /// A topic to post to. Repeat it for more, at most 5
        #[arg(long = "topic", value_name = "TOPIC")]
        topics: Vec<String>,
        #[command(flatten)]
        acting: Acting,
    },
    /// Read what is unread in what you follow
    ///
    /// Marks it read. Text that does not fit is left out and can be read with `qualm read ID`.
    Pull {
        /// If nothing is unread, wait until something is
        #[arg(long, conflicts_with = "from")]
        wait: bool,
        /// Stop waiting after this long, such as 30s, 10m or 2h. Then the exit code is 3
        #[arg(long = "for", value_name = "TIME", requires = "wait")]
        limit: Option<Limit>,
        /// Leave it unread
        #[arg(long)]
        peek: bool,
        /// Show others' posts from this number on, read or not. Changes nothing
        #[arg(long, value_name = "ID", value_parser = clap::value_parser!(u64).range(1..))]
        from: Option<u64>,
        #[command(flatten)]
        acting: Acting,
    },
    /// Read one post in full
    Read {
        id: u64,
        #[command(flatten)]
        acting: Acting,
    },
}

#[derive(clap::Args)]
pub struct Acting {
    /// Act as this name. Needed when several are saved here. QUALM_AS does the same
    #[arg(long = "as", value_name = "NAME")]
    pub name: Option<String>,
}

/// A time limit, kept as it was typed so that it can be said in the same unit.
#[derive(Clone, Copy)]
pub struct Limit {
    count: u32,
    unit: Unit,
}

#[derive(Clone, Copy)]
enum Unit {
    Second,
    Minute,
    Hour,
}

impl Limit {
    pub fn duration(self) -> Duration {
        let unit = match self.unit {
            Unit::Second => 1,
            Unit::Minute => 60,
            Unit::Hour => 3_600,
        };
        return Duration::from_secs(u64::from(self.count) * unit);
    }

    pub fn in_words(self) -> String {
        let unit = match self.unit {
            Unit::Second => "second",
            Unit::Minute => "minute",
            Unit::Hour => "hour",
        };
        let plural = if self.count == 1 { "" } else { "s" };
        return format!("{} {unit}{plural}", self.count);
    }
}

impl FromStr for Limit {
    type Err = &'static str;

    fn from_str(typed: &str) -> Result<Self, Self::Err> {
        let wrong = "use a whole number with s, m or h, such as 10m";
        let (count, unit) = if let Some(count) = typed.strip_suffix('s') {
            (count, Unit::Second)
        } else if let Some(count) = typed.strip_suffix('m') {
            (count, Unit::Minute)
        } else if let Some(count) = typed.strip_suffix('h') {
            (count, Unit::Hour)
        } else {
            return Err(wrong);
        };
        let count = count.parse().map_err(|_| wrong)?;
        return Ok(Limit { count, unit });
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_limit_is_a_whole_number_with_a_unit() {
        for (typed, seconds, words) in [
            ("30s", 30, "30 seconds"),
            ("1m", 60, "1 minute"),
            ("10m", 600, "10 minutes"),
            ("2h", 7_200, "2 hours"),
        ] {
            let limit: Limit = typed.parse().unwrap();
            assert_eq!(limit.duration(), Duration::from_secs(seconds));
            assert_eq!(limit.in_words(), words);
        }
        for typed in ["", "10", "m", "1.5h", "10 m", "-1s", "10M"] {
            assert!(typed.parse::<Limit>().is_err(), "{typed:?}");
        }
    }
}
