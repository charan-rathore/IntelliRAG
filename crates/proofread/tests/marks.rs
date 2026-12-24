use proofread::{proofread, Memory, Verdict};
use serde_json::Value;

/// The cases every implementation shares (../spec.json).
fn spec() -> Value {
    serde_json::from_str(include_str!("../spec.json")).expect("spec.json is JSON")
}
fn repo() -> Memory {
    let files = spec()["files"].as_object().expect("files").clone();
    files
        .into_iter()
        .map(|(p, t)| (p, t.as_str().expect("text").to_string()))
        .collect()
}
fn said(verdict: Verdict) -> String {
    match verdict {
        Verdict::Found { place } => format!(
            "{}{}",
            place.path,
            place.line.map_or(String::new(), |l| format!(":{l}"))
        ),
        Verdict::Elsewhere { place, .. } => format!("elsewhere {}", place.path),
        Verdict::Missing { closest } => format!("missing {}", closest.unwrap_or_default())
            .trim()
            .to_string(),
        Verdict::Unsure { .. } => "unsure".into(),
    }
}

#[test]
fn agrees_with_the_spec() {
    let (spec, repo) = (spec(), repo());
    for case in spec["cases"].as_array().expect("cases") {
        let (why, answer) = (case[0].as_str().unwrap(), case[1].as_str().unwrap());
        let want: Vec<&str> = case[2]
            .as_array()
            .unwrap()
            .iter()
            .map(|m| m.as_str().unwrap())
            .collect();
        let got: Vec<String> = proofread(answer, &repo, None)
            .marks
            .into_iter()
            .map(|m| said(m.verdict))
            .collect();
        assert_eq!(got, want, "{why}");
    }
}
#[test]
fn a_document_cannot_prove_itself() {
    let answer = "Call `sleep()` then `inventedHere()`.";
    let files: Memory = [("README.md", answer), ("a.ts", "function sleep() {}")]
        .into_iter()
        .collect();
    let r = proofread(answer, &files, Some("README.md"));
    assert_eq!((r.found(), r.missing().count()), (1, 1));
}
#[test]
fn marks_sit_exactly_on_the_words() {
    let answer = "Ünïcode first, then ``sleep()`` and\n\n```sh\n  $ npm run build  # go\n```\n";
    for m in proofread(answer, &repo(), None).marks {
        assert_eq!(&answer[m.claim.at.0..m.claim.at.1], m.claim.text);
    }
}
#[test]
fn never_panics_on_odd_text() {
    for odd in [
        "",
        "`",
        "``` ```",
        "`::`",
        "`()`",
        "`.`",
        "`--`",
        "`a:`",
        "`#L`",
        "`x#L-`",
        "`é_é()`",
        "`make`",
        "`npm run`",
        "`@/x.ts:9999999999999999999999`",
        "> ",
        "[](a.md)",
        "`\u{0}_a`",
        "`--é-é`",
    ] {
        proofread(odd, &repo(), None);
    }
}
