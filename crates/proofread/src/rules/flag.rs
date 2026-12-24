use super::{claim, unsure, Known, Rule};
use crate::{
    markdown::{Context, Piece},
    tree::Tree,
    Claim, Verdict,
};

/// `--dry-run`, set on its own. Inside a longer command it may belong to git or docker.
pub struct Flag;

impl Rule for Flag {
    fn name(&self) -> &'static str {
        "flag"
    }
    fn read(&self, piece: &Piece, _: &Tree) -> Option<Claim> {
        if piece.context != Context::Code {
            return None;
        }
        let flag = piece.text.split(['=', ' ']).next()?;
        let bare = flag.strip_prefix("--")?;
        if bare.len() < 3
            || !bare.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
            || !bare.starts_with(|c: char| c.is_ascii_alphabetic())
        {
            return None;
        }
        // Parsers often declare it without the dashes: as a string, or as a field.
        // The word alone proves nothing: "force" is in half the comments ever written.
        let mut words = vec![
            flag.to_string(),
            format!("\"{bare}\""),
            format!("'{bare}'"),
            format!("{bare}:"),
        ];
        if bare.contains('-') {
            words.extend([bare.replace('-', "_"), camel(bare)]);
        }
        claim(self.name(), piece, words)
    }
    fn judge(&self, claim: &Claim, known: &Known<'_>) -> Verdict {
        match claim
            .words
            .iter()
            .find_map(|w| known.place(w).map(|p| (w, p)))
        {
            Some((w, _)) if known.only_in_history(w) => {
                unsure("only the changelog mentions it, so it may be gone")
            }
            Some((_, place)) => Verdict::Found {
                place: place.clone(),
            },
            None => Verdict::Missing { closest: None },
        }
    }
}

fn camel(name: &str) -> String {
    name.split('-')
        .enumerate()
        .map(|(i, p)| {
            if i == 0 {
                p.to_string()
            } else {
                p[..1.min(p.len())].to_uppercase() + &p[1.min(p.len())..]
            }
        })
        .collect()
}
