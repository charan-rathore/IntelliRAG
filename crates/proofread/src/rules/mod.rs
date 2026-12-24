//! One file per kind of claim.
mod flag;
mod name;
mod path;
mod quote;
mod script;

use crate::{
    markdown::Piece,
    scan::{self, Hit, Place},
    source::Source,
    tree::Tree,
    Claim, Verdict,
};
use std::collections::HashMap;

/// One kind of claim. A rule reads the answer first, so that everything it wants
/// looked for is found in a single pass over the repository, then judges.
pub trait Rule: Sync {
    fn name(&self) -> &'static str;
    /// The claim in this piece, or `None` when it isn't this rule's business.
    /// Reading too little is fine; a wrong mark costs more than a missing one.
    fn read(&self, piece: &Piece, tree: &Tree) -> Option<Claim>;
    fn judge(&self, claim: &Claim, known: &Known<'_>) -> Verdict;
}

/// Everything known about the repository by the time claims are judged.
pub struct Known<'a> {
    pub source: &'a dyn Source,
    pub tree: &'a Tree,
    pub(crate) hits: &'a HashMap<String, Hit>,
    pub(crate) except: Option<&'a str>,
}

impl Known<'_> {
    pub fn place(&self, word: &str) -> Option<&Place> {
        self.hits.get(word).map(|h| &h.place)
    }
    pub fn only_in_history(&self, word: &str) -> bool {
        self.hits.get(word).is_some_and(|h| h.history_only)
    }
    pub fn closest(&self, word: &str) -> Option<String> {
        scan::closest_word(self.source, self.tree, word, self.except)
    }
    pub fn quote(&self, text: &str) -> Option<Place> {
        scan::find_quote(self.source, self.tree, text, self.except)
    }
    pub fn text(&self, path: &str) -> Option<String> {
        self.source
            .read(path)
            .map(|b| String::from_utf8_lossy(&b).into_owned())
    }
}

/// Most specific first: a piece belongs to the first rule that reads it.
pub fn standard() -> Vec<Box<dyn Rule>> {
    vec![
        Box::new(quote::Quote),
        Box::new(script::Script),
        Box::new(path::Path),
        Box::new(flag::Flag),
        Box::new(name::Name),
    ]
}

fn claim(rule: &'static str, piece: &Piece, words: Vec<String>) -> Option<Claim> {
    Some(Claim {
        rule,
        text: piece.text.clone(),
        at: (piece.range.start, piece.range.end),
        line: piece.line,
        words,
    })
}
fn unsure(why: impl Into<String>) -> Verdict {
    Verdict::Unsure { why: why.into() }
}
