use ignore::WalkBuilder;
use std::{collections::BTreeMap, fs, path::PathBuf};

/// Where a repository's files come from. Paths are relative and use `/`.
pub trait Source: Sync {
    fn paths(&self) -> Vec<String>;
    /// The file's bytes, or `None` when it's gone or unreadable.
    fn read(&self, path: &str) -> Option<Vec<u8>>;
}

/// A checkout on disk. Ignored files are left out, as git would.
pub struct Folder {
    root: PathBuf,
    paths: Vec<String>,
}

impl Folder {
    pub fn open(root: impl Into<PathBuf>) -> std::io::Result<Self> {
        let root = root.into().canonicalize()?;
        // `.github` and friends are part of the repository; `.git` is not.
        let walk = WalkBuilder::new(&root)
            .hidden(false)
            .filter_entry(|e| e.file_name() != ".git")
            .build();
        let mut paths: Vec<String> = walk
            .filter_map(Result::ok)
            .filter(|e| e.file_type().is_some_and(|t| t.is_file() || t.is_symlink()))
            .filter_map(|e| {
                Some(
                    e.path()
                        .strip_prefix(&root)
                        .ok()?
                        .to_str()?
                        .replace('\\', "/"),
                )
            })
            .collect();
        paths.sort_unstable();
        Ok(Self { root, paths })
    }
    pub fn root(&self) -> &std::path::Path {
        &self.root
    }
}

impl Source for Folder {
    fn paths(&self) -> Vec<String> {
        self.paths.clone()
    }
    fn read(&self, path: &str) -> Option<Vec<u8>> {
        fs::read(self.root.join(path)).ok()
    }
}

/// Files held in memory: tests, and callers that fetched them some other way.
#[derive(Default)]
pub struct Memory(BTreeMap<String, String>);

impl<P: Into<String>, T: Into<String>> FromIterator<(P, T)> for Memory {
    fn from_iter<I: IntoIterator<Item = (P, T)>>(files: I) -> Self {
        Self(
            files
                .into_iter()
                .map(|(p, t)| (p.into(), t.into()))
                .collect(),
        )
    }
}

impl Source for Memory {
    fn paths(&self) -> Vec<String> {
        self.0.keys().cloned().collect()
    }
    fn read(&self, path: &str) -> Option<Vec<u8>> {
        self.0.get(path).map(|t| t.clone().into_bytes())
    }
}
