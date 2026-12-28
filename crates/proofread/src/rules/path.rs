use super::{claim, unsure, Known, Rule};
use crate::{
    markdown::{Context, Piece},
    scan::Place,
    tree::{name_of, At, Tree},
    Claim, Verdict,
};

/// `src/index.ts`, `docs/`, `core.py:120`: a file is there, or it isn't.
pub struct Path;

const EXTENSIONS: [&str; 52] = [
    "ts", "tsx", "js", "jsx", "mjs", "cjs", "mts", "cts", "py", "pyi", "pyx", "rs", "go", "java",
    "kt", "swift", "rb", "php", "c", "h", "cc", "cpp", "hpp", "cs", "ex", "exs", "scala", "clj",
    "lua", "sh", "ps1", "sql", "css", "scss", "html", "vue", "svelte", "md", "mdx", "rst", "txt",
    "json", "yaml", "yml", "toml", "ini", "cfg", "ipynb", "proto", "graphql", "mk", "tf",
];
/// Made by a build, so they are right to be absent.
const BUILT: [&str; 11] = [
    "dist",
    "build",
    "node_modules",
    "target",
    "out",
    "coverage",
    "htmlcov",
    ".venv",
    "venv",
    "__pycache__",
    ".git",
];
/// Files every project has its own copy of. Bare, they mean the reader's.
const YOURS: [&str; 16] = [
    ".env",
    "pyproject.toml",
    "setup.py",
    "setup.cfg",
    "requirements.txt",
    "conftest.py",
    "package.json",
    "tsconfig.json",
    "Dockerfile",
    "docker-compose.yml",
    "main.py",
    "app.py",
    "index.html",
    "Cargo.toml",
    "go.mod",
    ".gitignore",
];

/// The path without its line number, and the last line it points at.
fn split(text: &str) -> (&str, Option<usize>) {
    if let Some((p, l)) = text.split_once("#L") {
        return (p, l.rsplit(['-', 'L']).next().and_then(|n| n.parse().ok()));
    }
    if let Some((p, l)) = text.split_once(':') {
        if l.starts_with(|c: char| c.is_ascii_digit()) {
            return (
                p,
                l.split(':')
                    .next()
                    .and_then(|n| n.rsplit('-').next())
                    .and_then(|n| n.parse().ok()),
            );
        }
    }
    (text.split('#').next().unwrap_or(text), None)
}

/// `foo.ts` stands for a file of yours. `footer.ts` and `dummy_spec.rb` don't.
fn is_placeholder(path: &str) -> bool {
    let path = path.to_lowercase();
    let starts_a_word = |at: usize| !path[..at].ends_with(|c: char| c.is_ascii_lowercase());
    let ends_a_word = |at: usize| !path[at..].starts_with(|c: char| c.is_ascii_lowercase());
    path.contains("path/to")
        || path.contains("xxx")
        || ["your", "example", "my-", "my_", "bar."]
            .iter()
            .any(|w| path.match_indices(w).any(|(at, _)| starts_a_word(at)))
        || path
            .match_indices("foo")
            .any(|(at, w)| starts_a_word(at) && ends_a_word(at + w.len()))
}

impl Rule for Path {
    fn name(&self) -> &'static str {
        "path"
    }
    fn read(&self, piece: &Piece, tree: &Tree) -> Option<Claim> {
        if !matches!(piece.context, Context::Code | Context::Link) {
            return None;
        }
        let (path, _) = split(&piece.text);
        let name = name_of(path.trim_end_matches('/'));
        let odd = path.is_empty()
            || path.starts_with(['/', '~', '@', '-', '%', '\\'])
            || path.starts_with("../")
            || path.contains("//")
            || path
                .chars()
                .any(|c| c.is_whitespace() || "*{}<>$()=,;'\"|?[]!…".contains(c));
        if odd {
            return None;
        }
        let extension = name.rsplit_once('.').is_some_and(|(s, e)| {
            (!s.is_empty() || name.starts_with(".env")) && EXTENSIONS.contains(&e)
        });
        let folder = path.ends_with('/') && path.len() > 2;
        let known = tree.knows_start(path);
        if !(extension || folder || known || piece.context == Context::Link) {
            return None;
        }
        if tree.find(path) == At::Nowhere {
            let first = path.split('/').next().unwrap_or("");
            let stem = name.split('.').next().unwrap_or("");
            // In a folder that's really here, only the file's own name can be a placeholder.
            let folder_is_real = path
                .rsplit_once('/')
                .is_some_and(|(folder, _)| tree.has_folder(folder));
            let example = is_placeholder(if folder_is_real { name } else { path });
            // "Node.js" and "Next.js" are names, not files.
            let brand = !path.contains('/')
                && name.ends_with(".js")
                && stem.starts_with(char::is_uppercase);
            if example
                || brand
                || name.starts_with(".env")
                || BUILT.iter().any(|b| path.split('/').any(|p| p == *b))
                || (first == name && YOURS.contains(&name))
                || piece.is_proposal()
            {
                return None;
            }
            // Without an extension or a folder we know, a/b is as likely a branch, a ratio or owner/repo.
            if !extension && !known && piece.context == Context::Code {
                return None;
            }
        }
        claim(self.name(), piece, vec![name.to_string()])
    }
    fn judge(&self, claim: &Claim, known: &Known<'_>) -> Verdict {
        let (path, line) = split(&claim.text);
        match known.tree.find(path) {
            At::File(file) => {
                if let Some(wanted) = line {
                    let has = known.text(file).map_or(0, |t| t.lines().count());
                    if wanted > has {
                        return Verdict::Missing {
                            closest: Some(format!("{file} ends at line {has}")),
                        };
                    }
                }
                Verdict::Found {
                    place: Place {
                        path: file.to_string(),
                        line,
                        defined: true,
                    },
                }
            }
            At::Folder(folder) => Verdict::Found {
                place: Place {
                    path: format!("{folder}/"),
                    line: None,
                    defined: true,
                },
            },
            At::Several(n) => unsure(format!("{n} files have this name")),
            // Vite writes `_metadata.json` itself: no such file, but its code names it.
            At::Nowhere if !path.contains('/') && known.place(path).is_some() => {
                let p = known.place(path).expect("checked");
                unsure(format!(
                    "no such file, but {}:{} names it",
                    p.path,
                    p.line.unwrap_or(1)
                ))
            }
            At::Nowhere => Verdict::Missing {
                closest: known
                    .tree
                    .closest(path.trim_end_matches('/'))
                    .map(str::to_string),
            },
        }
    }
}
