use super::{claim, Known, Rule};
use crate::{
    markdown::{Context, Piece},
    scan::Place,
    tree::{distance, name_of, slip, Tree},
    Claim, Verdict,
};

/// `npm run build`, `make test`: a task the project defines, or doesn't.
pub struct Script;

/// npm's own commands, which need no script.
const BUILT_IN: [&str; 34] = [
    "install",
    "i",
    "ci",
    "add",
    "remove",
    "rm",
    "create",
    "init",
    "dlx",
    "exec",
    "publish",
    "link",
    "update",
    "up",
    "upgrade",
    "outdated",
    "audit",
    "why",
    "list",
    "ls",
    "login",
    "pack",
    "view",
    "info",
    "config",
    "cache",
    "store",
    "import",
    "patch",
    "workspace",
    "workspaces",
    "global",
    "set",
    "x",
];

/// The runner and the task it is asked to run.
fn task(text: &str) -> Option<(&str, &str)> {
    let mut skip = false;
    // `pnpm --filter vite run build`: an option that takes a value hides one word.
    let mut words = text.split_whitespace().filter(move |w| {
        let hidden = std::mem::replace(
            &mut skip,
            [
                "--filter",
                "-F",
                "-C",
                "--dir",
                "--prefix",
                "--cwd",
                "-w",
                "--workspace",
                "-f",
            ]
            .contains(w),
        );
        !hidden
    });
    let runner = words.next()?;
    let mut word = words.find(|w| !w.starts_with('-'))?;
    let found = match runner {
        "npm" | "pnpm" | "yarn" | "bun" => {
            let run = word == "run" || word == "run-script";
            if run {
                word = words.find(|w| !w.starts_with('-'))?;
            }
            // `npm foo` isn't a script and `bun foo.ts` is a file. The rest run scripts by bare name.
            if !run
                && (BUILT_IN.contains(&word)
                    || runner == "bun"
                    || (runner == "npm" && !matches!(word, "test" | "start")))
            {
                return None;
            }
            ("package.json", word)
        }
        "make" | "just" => (
            if runner == "make" {
                "Makefile"
            } else {
                "justfile"
            },
            word,
        ),
        _ => return None,
    };
    found
        .1
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || "_-:./".contains(c))
        .then_some(found)
}

impl Rule for Script {
    fn name(&self) -> &'static str {
        "script"
    }
    fn read(&self, piece: &Piece, tree: &Tree) -> Option<Claim> {
        if !matches!(piece.context, Context::Code | Context::Shell) {
            return None;
        }
        let (file, _) = task(&piece.text)?;
        // Without a package.json of its own, "npm run dev" is about the reader's project.
        tree.files()
            .iter()
            .any(|f| name_of(f) == file)
            .then(|| claim(self.name(), piece, vec![]))?
    }
    fn judge(&self, claim: &Claim, known: &Known<'_>) -> Verdict {
        let Some((file, wanted)) = task(&claim.text) else {
            return super::unsure("not a task");
        };
        let (mut all, mut found) = (Vec::new(), None);
        // The root first: that's where people run things.
        let mut files: Vec<&String> = known
            .tree
            .files()
            .iter()
            .filter(|f| name_of(f) == file && !f.contains("node_modules/"))
            .collect();
        files.sort_by_key(|f| f.matches('/').count());
        for path in files {
            let Some(text) = known.text(path) else {
                continue;
            };
            for (name, line) in if file == "package.json" {
                scripts(&text)
            } else {
                targets(&text)
            } {
                if name == wanted {
                    found.get_or_insert(Place {
                        path: path.clone(),
                        line,
                        defined: true,
                    });
                }
                all.push(name);
            }
        }
        // pnpm and yarn also run programs by bare name, and those live in node_modules.
        let bare = matches!(claim.text.split_whitespace().next(), Some("pnpm" | "yarn"))
            && !claim.text.contains(" run ");
        match found {
            None if bare => {
                super::unsure("no such script. It may be a program the project installs")
            }
            Some(place) => Verdict::Found { place },
            None => Verdict::Missing {
                closest: all
                    .into_iter()
                    .filter(|n| {
                        distance(n, wanted) <= slip(wanted).max(1)
                            || n.split([':', '-']).any(|p| p == wanted)
                    })
                    .min_by_key(|n| distance(n, wanted)),
            },
        }
    }
}

fn scripts(text: &str) -> Vec<(String, Option<usize>)> {
    let Ok(json) = serde_json::from_str::<serde_json::Value>(text) else {
        return vec![];
    };
    let line = |name: &str| {
        text.lines()
            .position(|l| l.trim_start().starts_with(&format!("\"{name}\"")))
            .map(|i| i + 1)
    };
    json["scripts"]
        .as_object()
        .into_iter()
        .flatten()
        .map(|(n, _)| (n.clone(), line(n)))
        .collect()
}
fn targets(text: &str) -> Vec<(String, Option<usize>)> {
    text.lines()
        .enumerate()
        .filter(|(_, l)| !l.starts_with([' ', '\t', '#', '.']))
        .filter_map(|(i, l)| l.split_once(':').map(|(n, rest)| (i, n, rest)))
        .filter(|(_, n, rest)| !rest.starts_with('=') && !n.contains(['=', '$', '"']))
        // `build test: deps` names two; just writes `build target='x':`, so only the first word is safe to add there.
        .flat_map(|(i, n, _)| {
            n.split_whitespace()
                .map(move |t| (t.trim_start_matches('@').to_string(), Some(i + 1)))
                .collect::<Vec<_>>()
        })
        .collect()
}
