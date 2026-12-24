use crate::{
    source::Source,
    tree::{distance, name_of, slip, Tree},
};
use aho_corasick::{AhoCorasick, MatchKind};
use rayon::prelude::*;
use serde::Serialize;
use std::collections::HashMap;

/// A line of the repository.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Place {
    pub path: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub line: Option<usize>,
    /// Declared here, not only mentioned.
    pub defined: bool,
}

/// Where each word was seen: the best place for a reader, and in what kinds of file.
#[derive(Debug, Clone)]
pub struct Hit {
    pub place: Place,
    rank: u8,
    /// Only a changelog has it, so it may be gone.
    pub history_only: bool,
}

const BIGGEST: usize = 4 << 20;

/// Files that hold words but say nothing: binaries, lockfiles, bundles, snapshots.
fn worth_reading(path: &str, bytes: &[u8]) -> bool {
    let name = name_of(path);
    bytes.len() <= BIGGEST
        && !name.ends_with(".lock")
        && !name.contains(".min.")
        && !name.ends_with(".map")
        && !matches!(name, "package-lock.json" | "pnpm-lock.yaml" | "go.sum")
        && !bytes[..bytes.len().min(4096)].contains(&0)
}
fn history(path: &str) -> bool {
    let p = path.to_ascii_lowercase();
    [
        "changelog",
        "history.",
        "changes.",
        "release-notes",
        "releases/",
        "whatsnew",
        "/news",
        "migration",
    ]
    .iter()
    .any(|h| p.contains(h))
}
fn prose(path: &str) -> bool {
    [".md", ".mdx", ".rst", ".txt"]
        .iter()
        .any(|e| path.ends_with(e))
}
fn test(path: &str) -> bool {
    let p = path.to_ascii_lowercase();
    ["test", "spec", "fixture", "example"]
        .iter()
        .any(|t| p.contains(t))
}

const DECLARES: [&str; 22] = [
    "def",
    "class",
    "fn",
    "func",
    "function",
    "const",
    "let",
    "var",
    "type",
    "interface",
    "struct",
    "enum",
    "trait",
    "impl",
    "mod",
    "module",
    "macro_rules!",
    "static",
    "export",
    "object",
    "record",
    "define",
];

pub(crate) fn is_word(b: u8) -> bool {
    b.is_ascii_alphanumeric() || b == b'_' || b >= 0x80
}

/// Whether `text` has `word` standing on its own.
pub fn has_word(text: &str, word: &str) -> bool {
    let b = text.as_bytes();
    text.match_indices(word).any(|(i, _)| {
        (i == 0 || !is_word(b[i - 1])) && b.get(i + word.len()).is_none_or(|&c| !is_word(c))
    })
}

/// One pass over every file for every word at once, so ten claims cost the same as one.
pub fn look(
    source: &dyn Source,
    tree: &Tree,
    words: &[&str],
    except: Option<&str>,
) -> HashMap<String, Hit> {
    let mut words: Vec<&str> = words.iter().copied().filter(|w| !w.is_empty()).collect();
    words.sort_unstable();
    words.dedup();
    if words.is_empty() {
        return HashMap::new();
    }
    let machine = AhoCorasick::builder()
        .match_kind(MatchKind::Standard)
        .build(&words)
        .expect("a handful of short words always builds");
    tree.files()
        .par_iter()
        .filter(|p| Some(p.as_str()) != except)
        .fold(HashMap::new, |mut seen: HashMap<usize, Hit>, path| {
            let Some(text) = source.read(path).filter(|b| worth_reading(path, b)) else {
                return seen;
            };
            let old = history(path);
            let kind = if old {
                4
            } else if prose(path) {
                3
            } else if test(path) {
                2
            } else {
                1
            };
            for m in machine.find_overlapping_iter(&text) {
                let (from, to) = (m.start(), m.end());
                let (first, last) = (text[from], text[to - 1]);
                let dashed = words[m.pattern().as_usize()].contains('-');
                let before = from.checked_sub(1).map(|i| text[i]);
                let after = text.get(to).copied();
                // `--dry` is not in `--dry-run` or `---dry`; `max` is not in `maxTasks`.
                let runs_on = |b: Option<u8>, own: u8| {
                    b.is_some_and(|b| {
                        (is_word(b) && (is_word(own) || own == b'-')) || (dashed && b == b'-')
                    })
                };
                if runs_on(before, first) || runs_on(after, last) {
                    continue;
                }
                let id = m.pattern().as_usize();
                // A better kind of place can't be beaten by a later line of a worse one.
                if seen
                    .get(&id)
                    .is_some_and(|h| h.rank == 0 || (h.rank < kind && kind > 2))
                {
                    continue;
                }
                let head = text[..from]
                    .iter()
                    .rposition(|&b| b == b'\n')
                    .map_or(0, |i| i + 1);
                let lead = String::from_utf8_lossy(&text[head..from]);
                let defined = kind < 3
                    && (lead
                        .split_whitespace()
                        .next_back()
                        .is_some_and(|w| DECLARES.contains(&w))
                        || (lead.trim_start().starts_with("func (") && lead.ends_with(") ")));
                let rank = if defined { kind - 1 } else { kind + 1 };
                let better = match seen.get(&id) {
                    Some(h) => rank < h.rank,
                    None => true,
                };
                let history_only = old && seen.get(&id).is_none_or(|h| h.history_only);
                if better {
                    let line = text[..head].iter().filter(|&&b| b == b'\n').count() + 1;
                    seen.insert(
                        id,
                        Hit {
                            place: Place {
                                path: path.clone(),
                                line: Some(line),
                                defined,
                            },
                            rank,
                            history_only,
                        },
                    );
                } else if !old {
                    if let Some(h) = seen.get_mut(&id) {
                        h.history_only = false;
                    }
                }
            }
            seen
        })
        .reduce(HashMap::new, |mut a, b| {
            for (id, h) in b {
                match a.get_mut(&id) {
                    // Ties go to the earlier path, so the same repository always gives the same answer.
                    Some(have) => {
                        let both = have.history_only && h.history_only;
                        if (h.rank, &h.place.path) < (have.rank, &have.place.path) {
                            *have = h;
                        }
                        have.history_only = both;
                    }
                    None => {
                        a.insert(id, h);
                    }
                }
            }
            a
        })
        .into_iter()
        .map(|(id, h)| (words[id].to_string(), h))
        .collect()
}

/// The name in the repository a missing one was most likely meant to be.
pub fn closest_word(
    source: &dyn Source,
    tree: &Tree,
    word: &str,
    except: Option<&str>,
) -> Option<String> {
    let far = slip(word);
    if far == 0 {
        return None;
    }
    let key = |w: &str| {
        let mut parts: Vec<String> = parts_of(w);
        parts.sort();
        parts
    };
    let mine = key(word);
    let best = tree
        .files()
        .par_iter()
        .filter(|p| Some(p.as_str()) != except && !prose(p))
        .filter_map(|path| {
            let text = source.read(path).filter(|b| worth_reading(path, b))?;
            text.split(|&b| !is_word(b))
                .filter(|w| w.len().abs_diff(word.len()) <= far && w.len() > 3)
                .filter_map(|w| {
                    let w = std::str::from_utf8(w).ok()?;
                    // `setMaxListeners` for `maxListenersSet`: the same words in another order.
                    let d = if mine.len() > 1 && key(w) == mine {
                        1
                    } else {
                        distance(w, word)
                    };
                    (d > 0 && d <= far).then(|| (d, w.to_string()))
                })
                .min()
        })
        .min();
    best.map(|(_, w)| w)
}

/// `readRepoFiles`, `read_repo_files` → read, repo, files.
pub fn parts_of(name: &str) -> Vec<String> {
    let mut out: Vec<String> = vec![String::new()];
    let mut low = false;
    for c in name.chars() {
        if c == '_' || c == '-' || (c.is_uppercase() && low) {
            out.push(String::new());
        }
        if c != '_' && c != '-' {
            out.last_mut()
                .expect("starts with one")
                .extend(c.to_lowercase());
        }
        low = c.is_lowercase() || c.is_ascii_digit();
    }
    out.retain(|p| !p.is_empty());
    out
}

/// Finds a quotation in the repository's prose, however it was wrapped or marked up.
pub fn find_quote(
    source: &dyn Source,
    tree: &Tree,
    quote: &str,
    except: Option<&str>,
) -> Option<Place> {
    let bones = |t: &str| {
        t.chars()
            .filter(|c| c.is_alphanumeric())
            .flat_map(char::to_lowercase)
            .collect::<String>()
    };
    let want = bones(quote);
    tree.files()
        .par_iter()
        .filter(|p| Some(p.as_str()) != except && prose(p))
        .find_map_first(|path| {
            let bytes = source.read(path).filter(|b| b.len() <= BIGGEST)?;
            let text = String::from_utf8_lossy(&bytes);
            let (mut all, mut ends) = (String::new(), Vec::new());
            for l in text.lines() {
                all.push_str(&bones(l));
                ends.push(all.len());
            }
            let at = all.find(&want)?;
            Some(Place {
                path: path.clone(),
                line: Some(ends.partition_point(|&e| e <= at) + 1),
                defined: false,
            })
        })
}
