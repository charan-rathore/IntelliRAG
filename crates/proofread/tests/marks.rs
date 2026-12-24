use proofread::{proofread, Memory, Verdict};

fn repo() -> Memory {
    [
        ("README.md", "# Queue\n\nTasks run one at a time unless you\nraise the *concurrency* limit first.\n"),
        ("CHANGELOG.md", "- removed `oldName`\n- kept `addAll`\n"),
        ("package.json", "{\n  \"scripts\": {\n    \"build\": \"tsc\",\n    \"test:unit\": \"node --test\"\n  }\n}\n"),
        ("Makefile", "IMAGE := x\nlint fmt: deps\n\tgo vet\n"),
        ("src/queue.ts", "import { sleep } from './wait';\nexport class Queue {\n  addAll(tasks) {}\n  setMaxTasks(n) {}\n}\n"),
        ("src/wait.ts", "export function sleep(ms) {}\nparse({ 'dry-run': Boolean });\nwrite('_state.json');\n"),
        ("docs/guide/index.md", "Call `sleep()` first.\n"),
    ].into_iter().collect()
}
/// The marks on an answer, one word each.
fn marks(answer: &str) -> Vec<(String, String)> {
    proofread(answer, &repo(), None)
        .marks
        .into_iter()
        .map(|m| {
            (
                m.claim.text,
                match m.verdict {
                    Verdict::Found { place } => format!(
                        "{}{}",
                        place.path,
                        place.line.map_or(String::new(), |l| format!(":{l}"))
                    ),
                    Verdict::Elsewhere { place, .. } => format!("elsewhere {}", place.path),
                    Verdict::Missing { closest } => {
                        format!("missing {}", closest.unwrap_or_default())
                            .trim()
                            .to_string()
                    }
                    Verdict::Unsure { .. } => "unsure".into(),
                },
            )
        })
        .collect()
}
fn mark(answer: &str) -> String {
    let all = marks(answer);
    assert_eq!(all.len(), 1, "{answer}: {all:?}");
    all[0].1.clone()
}

#[test]
fn names_point_at_the_declaration_before_a_mention() {
    assert_eq!(mark("Call `sleep()`."), "src/wait.ts:1");
    assert_eq!(mark("`Queue.addAll` takes a list."), "src/queue.ts:3");
}
#[test]
fn a_name_must_stand_alone_to_count() {
    assert_eq!(mark("Use `maxTasks`."), "missing");
}
#[test]
fn a_wrong_name_gets_the_nearest_real_one() {
    assert_eq!(mark("Call `setMaxTask()`."), "missing setMaxTasks");
    assert_eq!(mark("Call `setTasksMax()`."), "missing setMaxTasks");
}
#[test]
fn a_name_only_the_changelog_has_may_be_gone() {
    assert_eq!(mark("Call `oldName()`."), "unsure");
}
#[test]
fn a_right_name_in_the_wrong_file_is_caught() {
    assert_eq!(
        marks("`addAll()` in `src/wait.ts`")[0].1,
        "elsewhere src/queue.ts"
    );
    assert_eq!(marks("`addAll()` in `src/queue.ts`")[0].1, "src/queue.ts:3");
}
#[test]
fn paths_are_found_from_the_root_or_any_folder_up() {
    assert_eq!(mark("See `src/queue.ts`."), "src/queue.ts");
    assert_eq!(mark("See `guide/index.md`."), "docs/guide/index.md");
    assert_eq!(mark("See `docs/`."), "docs/");
    assert_eq!(mark("See `src/queues.ts`."), "missing src/queue.ts");
    assert_eq!(mark("See [the guide](docs/guide/start.md)."), "missing");
}
#[test]
fn a_line_past_the_end_is_wrong() {
    assert_eq!(mark("At `src/queue.ts:3`."), "src/queue.ts:3");
    assert_eq!(
        mark("At `src/queue.ts:300`."),
        "missing src/queue.ts ends at line 5"
    );
}
#[test]
fn a_file_the_code_writes_is_not_a_missing_file() {
    assert_eq!(mark("It saves `_state.json`."), "unsure");
}
#[test]
fn scripts_and_targets() {
    assert_eq!(mark("```sh\n$ npm run build\n```"), "package.json:3");
    assert_eq!(mark("Run `npm run unit`."), "missing test:unit");
    assert_eq!(mark("Run `make fmt`."), "Makefile:2");
    assert_eq!(mark("Run `make deploy`."), "missing");
    assert_eq!(mark("Run `pnpm --filter web run build`."), "package.json:3");
}
#[test]
fn flags_are_found_however_the_parser_spells_them() {
    assert_eq!(mark("Pass `--dry-run`."), "src/wait.ts:2");
    assert_eq!(mark("Pass `--force-all`."), "missing");
}
#[test]
fn quotations_are_matched_through_wrapping_and_markup() {
    assert_eq!(mark("The README says:\n\n> Tasks run one at a time unless you raise the concurrency limit first."), "README.md:3");
    assert_eq!(
        mark(
            "The README says:\n\n> Tasks run two at a time unless you lower the concurrency limit."
        ),
        "missing"
    );
}
#[test]
fn what_is_not_a_claim_is_left_alone() {
    for quiet in [
        "Create `src/new.ts` first.",
        "Save it, for example, as `lib/mine.py`.",
        "Built with `Node.js`.",
        "Look in `path/to/file.ts`.",
        "Output lands in `dist/index.js`.",
        "The `timeout` option.",
        "Install with `npm install`.",
        "```sh\ngit commit --amend\n```",
        "> Just an aside that nobody in particular wrote down.",
        "See [site](https://example.com/a.md).",
        "Set `x > 3`.",
        "Put it in `web/.env`.",
        "A ratio of `and/or`.",
    ] {
        assert_eq!(marks(quiet), vec![], "{quiet}");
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
