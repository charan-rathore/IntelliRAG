use crate::{tree::Tree, Claim, Verdict};
use serde::Serialize;
use std::fmt;

/// An answer, marked.
#[derive(Debug, Serialize)]
pub struct Report {
    pub files: usize,
    pub marks: Vec<Mark>,
}

#[derive(Debug, Serialize)]
pub struct Mark {
    #[serde(flatten)]
    pub claim: Claim,
    #[serde(flatten)]
    pub verdict: Verdict,
}

impl Report {
    pub(crate) fn new(tree: &Tree, marks: Vec<(Claim, Verdict)>) -> Self {
        Self {
            files: tree.len(),
            marks: marks
                .into_iter()
                .map(|(claim, verdict)| Mark { claim, verdict })
                .collect(),
        }
    }
    pub fn found(&self) -> usize {
        self.marks
            .iter()
            .filter(|m| matches!(m.verdict, Verdict::Found { .. }))
            .count()
    }
    pub fn missing(&self) -> impl Iterator<Item = &Mark> {
        self.marks
            .iter()
            .filter(|m| matches!(m.verdict, Verdict::Missing { .. }))
    }
}

impl fmt::Display for Report {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        for m in &self.marks {
            let (sign, says) = match &m.verdict {
                Verdict::Found { place } => (
                    "✓",
                    format!(
                        "{}{}",
                        place.path,
                        place.line.map_or(String::new(), |l| format!(":{l}"))
                    ),
                ),
                Verdict::Elsewhere { place, said } => (
                    "↷",
                    format!(
                        "{}{}, not {said}",
                        place.path,
                        place.line.map_or(String::new(), |l| format!(":{l}"))
                    ),
                ),
                Verdict::Missing { closest } => (
                    "✗",
                    format!(
                        "nowhere in this repo{}",
                        closest
                            .as_ref()
                            .map_or(String::new(), |c| format!(". Closest: {c}"))
                    ),
                ),
                Verdict::Unsure { why } => ("?", why.clone()),
            };
            let short: String = m.claim.text.chars().take(60).collect();
            writeln!(f, "{sign} {:>4}  {short:<34}  {says}", m.claim.line)?;
        }
        let missing = self.missing().count();
        let moved = self
            .marks
            .iter()
            .filter(|m| matches!(m.verdict, Verdict::Elsewhere { .. }))
            .count();
        let unsure = self.marks.len() - self.found() - missing - moved;
        let some = |n: usize, what: &str| {
            if n > 0 {
                format!(", {n} {what}")
            } else {
                String::new()
            }
        };
        write!(
            f,
            "\n{} claims checked against {} files: {} found, {missing} nowhere{}{}",
            self.marks.len(),
            self.files,
            self.found(),
            some(moved, "in another file"),
            some(unsure, "can't tell")
        )
    }
}
