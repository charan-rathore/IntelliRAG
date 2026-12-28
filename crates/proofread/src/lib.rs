//! Checks what an answer says about a repository against the repository.
//!
//! An assistant's answer about code is mostly right, and the wrong part looks
//! exactly like the rest. Some of what it says can be settled without another
//! model: a file is there or it isn't, a function is named somewhere or
//! nowhere, `npm run x` is a script or it's not. This crate finds those claims,
//! looks, and says where. What it can't settle it leaves unmarked.
//!
//! ```text
//! answer ──► markdown::pieces ──► rules read claims ──► scan looks once
//!                                       ▲                    │
//!                                       └──── rules judge ◄──┘
//! ```
//!
//! The parts meet at two traits. [`Source`] is where files come from (a folder,
//! memory, later an archive). [`Rule`] is one kind of claim: how to recognise
//! it and how to judge it. Adding either touches nothing else.
mod markdown;
mod report;
pub mod rules;
mod scan;
mod source;
mod tree;

pub use markdown::{Context, Piece};
pub use report::Report;
pub use rules::{Known, Rule};
pub use scan::Place;
pub use source::{Folder, Memory, Source};
pub use tree::Tree;

use serde::Serialize;

/// Something the answer says that the repository can settle.
#[derive(Debug, Clone, Serialize)]
pub struct Claim {
    /// The rule that read it.
    pub rule: &'static str,
    /// As written in the answer.
    pub text: String,
    /// Where it is in the answer, in bytes, so it can be marked in place.
    pub at: (usize, usize),
    /// Line of the answer, from 1.
    pub line: usize,
    /// Exact words to look for in the repository.
    #[serde(skip)]
    pub words: Vec<String>,
}

/// What the repository says about a claim. Every variant is literally true:
/// `Missing` means "nowhere in this repository", never "wrong".
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "verdict", rename_all = "lowercase")]
pub enum Verdict {
    Found {
        place: Place,
    },
    /// The name is real, but not in the file the answer puts it in.
    Elsewhere {
        place: Place,
        said: String,
    },
    Missing {
        closest: Option<String>,
    },
    Unsure {
        why: String,
    },
}

/// Checks `answer` against `source` with the standard rules. `except` is the
/// path of the answer itself when it lives in the repository, so a README can't
/// prove its own claims.
pub fn proofread(answer: &str, source: &dyn Source, except: Option<&str>) -> Report {
    proofread_with(&rules::standard(), answer, source, except)
}

/// "`solve()` in `resolver.rs`" says two things: both exist, and one holds the
/// other. The second is where a half-remembered answer slips, so it's checked too.
fn misplaced(answer: &str, marks: &mut [(Claim, Verdict)], known: &Known<'_>) {
    for i in 1..marks.len() {
        let (before, after) = marks.split_at_mut(i);
        let ((name, named), (file, filed)) = (&mut before[i - 1], &after[0]);
        let (Verdict::Found { place }, Verdict::Found { place: at }) = (&*named, filed) else {
            continue;
        };
        if name.rule != "name"
            || file.rule != "path"
            || at.path.ends_with('/')
            || name.at.1 > file.at.0
        {
            continue;
        }
        let between = answer[name.at.1..file.at.0]
            .trim_matches(|c: char| c == '`' || c == '(' || c.is_whitespace())
            .to_lowercase();
        if !matches!(
            between.as_str(),
            "in" | "from"
                | "is in"
                | "are in"
                | "lives in"
                | "defined in"
                | "is defined in"
                | "implemented in"
                | "found in"
        ) || place.path == at.path
        {
            continue;
        }
        let word = name.words.last().expect("a name has one");
        if known
            .text(&at.path)
            .is_some_and(|t| !scan::has_word(&t, word))
        {
            *named = Verdict::Elsewhere {
                place: place.clone(),
                said: at.path.clone(),
            };
        }
    }
}

pub fn proofread_with(
    rules: &[Box<dyn Rule>],
    answer: &str,
    source: &dyn Source,
    except: Option<&str>,
) -> Report {
    let tree = Tree::new(source.paths());
    let mut claims: Vec<(usize, Claim)> = Vec::new();
    for piece in markdown::pieces(answer) {
        // The first rule that recognises a piece owns it, so rules are ordered most specific first.
        if let Some((i, claim)) = rules
            .iter()
            .enumerate()
            .find_map(|(i, r)| r.read(&piece, &tree).map(|c| (i, c)))
        {
            claims.push((i, claim));
        }
    }
    let words: Vec<&str> = claims
        .iter()
        .flat_map(|(_, c)| c.words.iter().map(String::as_str))
        .collect();
    let hits = scan::look(source, &tree, &words, except);
    let known = Known {
        source,
        tree: &tree,
        hits: &hits,
        except,
    };
    let mut marks = claims
        .into_iter()
        .map(|(i, c)| {
            let v = rules[i].judge(&c, &known);
            (c, v)
        })
        .collect::<Vec<_>>();
    misplaced(answer, &mut marks, &known);
    Report::new(&tree, marks)
}
