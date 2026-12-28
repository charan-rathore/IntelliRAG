use super::{claim, Known, Rule};
use crate::{
    markdown::{Context, Piece},
    tree::Tree,
    Claim, Verdict,
};

/// "The docs say:" and a quoted paragraph. It has to be there, word for word.
pub struct Quote;

/// Plenty of quoted paragraphs are asides. These words say it's somebody's.
const ATTRIBUTES: [&str; 11] = [
    "docs",
    "documentation",
    "readme",
    "guide",
    "says",
    "say",
    "states",
    "quote",
    "quoting",
    "according",
    "contributing",
];

impl Rule for Quote {
    fn name(&self) -> &'static str {
        "quote"
    }
    fn read(&self, piece: &Piece, _: &Tree) -> Option<Claim> {
        // A short one could be anybody's words, and an alert box isn't a quotation.
        let words = piece.text.split_whitespace().count();
        let said = piece.before.to_lowercase();
        let attributed = said
            .split(|c: char| !c.is_alphanumeric())
            .any(|w| ATTRIBUTES.contains(&w));
        (piece.context == Context::Quote
            && attributed
            && words >= 6
            && !piece.text.starts_with("[!")
            && !piece.text.contains('…')
            && !piece.text.contains("..."))
        .then(|| claim(self.name(), piece, vec![]))?
    }
    fn judge(&self, claim: &Claim, known: &Known<'_>) -> Verdict {
        known
            .quote(&claim.text)
            .map_or(Verdict::Missing { closest: None }, |place| Verdict::Found {
                place,
            })
    }
}
