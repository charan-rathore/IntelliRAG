use super::{claim, unsure, Known, Rule};
use crate::{
    markdown::{Context, Piece},
    tree::Tree,
    Claim, Verdict,
};

/// `readRepo()`, `MAX_FILES`, `Queue.add`: something in the code has that name, or nothing does.
pub struct Name;

/// The parts of a dotted name, when the text is one.
fn parts(text: &str) -> Option<(Vec<&str>, bool)> {
    let text = text
        .trim_start_matches(['@', '&', '*'])
        .trim_end_matches(['!', '?']);
    let (head, called) = match text.split_once('(') {
        Some((h, rest)) if rest.ends_with(')') => (h, true),
        Some(_) => return None,
        None => (text, false),
    };
    let head = head.split_once('<').map_or(head, |(h, _)| h);
    let parts: Vec<&str> = head.split("::").flat_map(|p| p.split(['.', '#'])).collect();
    let ident = |p: &&str| {
        p.len() > 1
            && p.starts_with(|c: char| c.is_alphabetic() || c == '_' || c == '$')
            && p.chars()
                .all(|c| c.is_alphanumeric() || c == '_' || c == '$')
    };
    // `.add()` is a method written without its owner.
    let parts = if parts.first() == Some(&"") {
        parts[1..].to_vec()
    } else {
        parts
    };
    (!parts.is_empty() && parts.len() < 6 && parts.iter().all(ident)).then_some((parts, called))
}

/// Shaped like code: `max_files`, `maxFiles`, `MaxFiles`. "timeout" alone is a word.
fn shaped(word: &str) -> bool {
    let inner = word.trim_matches('_');
    let hump = inner
        .as_bytes()
        .windows(2)
        .any(|w| w[0].is_ascii_lowercase() && w[1].is_ascii_uppercase());
    inner.contains('_') || hump
}

impl Rule for Name {
    fn name(&self) -> &'static str {
        "name"
    }
    fn read(&self, piece: &Piece, _: &Tree) -> Option<Claim> {
        if piece.context != Context::Code {
            return None;
        }
        let (parts, called) = parts(&piece.text)?;
        let last = parts.last()?;
        // Product names have humps too: GitHub, JavaScript.
        if [
            "GitHub",
            "JavaScript",
            "TypeScript",
            "PyPI",
            "PostgreSQL",
            "MySQL",
            "OpenAI",
            "GraphQL",
            "WebSocket",
        ]
        .contains(last)
        {
            return None;
        }
        if last.len() < 3 || !(called || parts.len() > 1 || shaped(last)) {
            return None;
        }
        claim(
            self.name(),
            piece,
            parts.iter().map(|p| p.to_string()).collect(),
        )
    }
    fn judge(&self, claim: &Claim, known: &Known<'_>) -> Verdict {
        let (last, owner) = (
            claim.words.last().expect("read() found one"),
            claim.words.first().filter(|_| claim.words.len() > 1),
        );
        match known.place(last) {
            Some(_) if known.only_in_history(last) => {
                unsure("only the changelog mentions it, so it may be gone")
            }
            Some(place) => Verdict::Found {
                place: place.clone(),
            },
            // `np.quantile` in a project that imports numpy: real, but not this project's to prove.
            None if owner.is_some_and(|o| known.place(o).is_some()) => unsure(format!(
                "{} is here, {last} isn't. It may belong to a library",
                owner.expect("checked")
            )),
            None => Verdict::Missing {
                closest: known.closest(last),
            },
        }
    }
}
