use std::collections::{HashMap, HashSet};

/// The repository's file names, ready to be asked about.
pub struct Tree {
    files: Vec<String>,
    exact: HashSet<String>,
    folders: HashSet<String>,
    by_name: HashMap<String, Vec<usize>>,
}

/// What a path in an answer turned out to be.
#[derive(Debug, PartialEq, Eq)]
pub enum At<'a> {
    File(&'a str),
    Folder(&'a str),
    Several(usize),
    Nowhere,
}

impl Tree {
    pub fn new(files: Vec<String>) -> Self {
        let (mut folders, mut by_name) = (HashSet::new(), HashMap::<String, Vec<usize>>::new());
        for (i, f) in files.iter().enumerate() {
            by_name.entry(name_of(f).to_string()).or_default().push(i);
            for (at, _) in f.match_indices('/') {
                folders.insert(f[..at].to_string());
            }
        }
        Self {
            exact: files.iter().cloned().collect(),
            files,
            folders,
            by_name,
        }
    }
    pub fn files(&self) -> &[String] {
        &self.files
    }
    pub fn len(&self) -> usize {
        self.files.len()
    }
    pub fn is_empty(&self) -> bool {
        self.files.is_empty()
    }

    /// Finds a path as people write it: from the root, or from any folder up ("rag/text.ts").
    pub fn find(&self, path: &str) -> At<'_> {
        let path = path.trim_start_matches("./").trim_end_matches('/');
        if let Some(f) = self.exact.get(path) {
            return At::File(f);
        }
        if let Some(f) = self.folders.get(path) {
            return At::Folder(f);
        }
        let tail = format!("/{path}");
        let same: Vec<&String> = self
            .by_name
            .get(name_of(path))
            .into_iter()
            .flatten()
            .map(|&i| &self.files[i])
            .filter(|f| f.ends_with(&tail))
            .collect();
        match same[..] {
            [one] => At::File(one),
            [] => self
                .folders
                .iter()
                .filter(|f| f.ends_with(&tail))
                .min()
                .map_or(At::Nowhere, |f| At::Folder(f)),
            _ => At::Several(same.len()),
        }
    }

    /// Is there a folder with exactly this path?
    pub fn has_folder(&self, path: &str) -> bool {
        self.folders.contains(path)
    }

    /// Whether the first folder of `path` is one this repository has.
    pub fn knows_start(&self, path: &str) -> bool {
        path.split_once('/')
            .is_some_and(|(top, _)| self.folders.contains(top))
    }

    /// The file most likely meant: the same name elsewhere, or a slip of the pen in the same place.
    pub fn closest(&self, path: &str) -> Option<&str> {
        let name = name_of(path);
        if let Some(&i) = self.by_name.get(name).and_then(|all| all.first()) {
            return Some(&self.files[i]);
        }
        let stem = stem_of(name);
        let same_stem = self
            .files
            .iter()
            .filter(|f| stem.len() > 3 && stem_of(name_of(f)).eq_ignore_ascii_case(stem))
            .min_by_key(|f| (distance(f, path), f.len()));
        same_stem
            .or_else(|| {
                self.files
                    .iter()
                    .filter(|f| distance(name_of(f), name) <= slip(name))
                    .min_by_key(|f| (distance(f, path), f.len()))
            })
            .map(String::as_str)
    }
}

pub fn name_of(path: &str) -> &str {
    path.rsplit('/').next().unwrap_or(path)
}
pub fn stem_of(name: &str) -> &str {
    name.split_once('.')
        .map_or(name, |(s, _)| if s.is_empty() { name } else { s })
}
/// How many letters off still counts as the same word misspelt.
pub fn slip(word: &str) -> usize {
    match word.len() {
        0..=4 => 0,
        5..=8 => 1,
        9..=15 => 2,
        _ => 3,
    }
}

/// Levenshtein distance over bytes; names in code are nearly always ASCII.
pub fn distance(a: &str, b: &str) -> usize {
    let (a, b) = (a.as_bytes(), b.as_bytes());
    let mut row: Vec<usize> = (0..=b.len()).collect();
    for (i, x) in a.iter().enumerate() {
        let mut before = row[0];
        row[0] = i + 1;
        for (j, y) in b.iter().enumerate() {
            let next = (before + usize::from(x != y))
                .min(row[j] + 1)
                .min(row[j + 1] + 1);
            before = std::mem::replace(&mut row[j + 1], next);
        }
    }
    row[b.len()]
}
