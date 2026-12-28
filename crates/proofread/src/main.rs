use proofread::{proofread, Folder};
use std::{env, fs, io::Read, path::Path, process::ExitCode};

const HELP: &str = "\
Checks what an answer says about a repository against the repository.

  proofread [answer.md ...] [--repo <folder>] [--json]

With no file, or with -, the answer is read from standard input:

  pbpaste | proofread

Exits 1 when something is nowhere in the repository, so it can guard a README in CI.";

fn run() -> Result<bool, String> {
    let (mut repo, mut json, mut files) = (".".to_string(), false, Vec::new());
    let mut args = env::args().skip(1);
    while let Some(a) = args.next() {
        match a.as_str() {
            "-h" | "--help" => {
                println!("{HELP}");
                return Ok(true);
            }
            "-V" | "--version" => {
                println!("proofread {}", env!("CARGO_PKG_VERSION"));
                return Ok(true);
            }
            "--json" => json = true,
            "--repo" => repo = args.next().ok_or("--repo needs a folder")?,
            _ if a.len() > 1 && a.starts_with('-') => {
                return Err(format!("unknown option {a}. Try --help"))
            }
            _ => files.push(a),
        }
    }
    if files.is_empty() {
        files.push("-".into());
    }
    let folder = Folder::open(&repo).map_err(|e| format!("{repo}: {e}"))?;
    let (mut clean, mut reports) = (true, Vec::new());
    for file in &files {
        let mut answer = String::new();
        if file == "-" {
            std::io::stdin()
                .read_to_string(&mut answer)
                .map_err(|e| e.to_string())?;
        } else {
            answer = fs::read_to_string(file).map_err(|e| format!("{file}: {e}"))?;
        }
        // A document in the repository can't be its own evidence.
        let own = Path::new(file).canonicalize().ok().and_then(|p| {
            Some(
                p.strip_prefix(folder.root())
                    .ok()?
                    .to_str()?
                    .replace('\\', "/"),
            )
        });
        let report = proofread(&answer, &folder, own.as_deref());
        clean &= report.missing().next().is_none();
        if json {
            reports.push(serde_json::json!({ "answer": file, "report": report }));
        } else {
            if files.len() > 1 {
                println!("{file}");
            }
            println!("{report}");
        }
    }
    if json {
        println!(
            "{}",
            serde_json::to_string_pretty(&reports).map_err(|e| e.to_string())?
        );
    }
    Ok(clean)
}

fn main() -> ExitCode {
    match run() {
        Ok(true) => ExitCode::SUCCESS,
        Ok(false) => ExitCode::from(1),
        Err(e) => {
            eprintln!("proofread: {e}");
            ExitCode::from(2)
        }
    }
}
