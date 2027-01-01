// Built from integrations/chrome/src by build.mjs. Do not edit.
(() => {
  // web/src/lib/calm.ts
  var LINE = 3e3;
  var RUN = 200;
  function calm(text) {
    let t = text.replace(/\r\n?/g, "\n").replace(/[\u2028\u2029]/g, " ");
    t = t.replace(/([^\S\n]|[^\w\s])\1{200,}/g, (run) => run.slice(0, RUN));
    t = t.replace(/\w{400,}/g, (word) => word.slice(0, 400));
    return t.length <= LINE ? t : t.split("\n").map((l) => l.length > LINE ? l.slice(0, LINE) : l).join("\n");
  }
  function calmPost(text) {
    if (!text) return "";
    let gap = 0, notes = 0, fences = 0;
    const few = calm(text).replace(/<!--|```/g, (mark) => (mark === "```" ? ++fences > 400 : ++notes > 100) ? "" : mark);
    return few.split("\n").filter((l) => (gap = l.trim() ? 0 : gap + 1) < 4).join("\n");
  }

  // web/src/lib/pr-review.ts
  var FAMILY = { py: "py", pyi: "py", js: "js", jsx: "js", mjs: "js", cjs: "js", ts: "js", tsx: "js", mts: "js", cts: "js", go: "go", rs: "rs" };
  var familyOf = (path) => /\.d\.ts$|\.min\.js$/.test(path) ? null : FAMILY[path.split(".").at(-1)] ?? null;
  var HEAD = {
    py: /^(\s*)(?:async\s+)?def\s+(\w+)\s*(?:\[[^\]]*\])?\s*\(/,
    js: /^(\s*)(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:function\s*\*?\s+([\w$]+)\s*(?:<[^(]*>)?\s*\(|(?:const|let)\s+([\w$]+)\s*=\s*(?:async\s*)?(?:<[^(]*>\s*)?\((?=.*=>|[^)]*$))/,
    go: /^func\s+(\([^)]*\)\s*)?(\w+)\s*(?:\[[^\]]*\])?\s*\(/,
    rs: /^(\s*)(?:pub(?:\([^)]*\))?\s+)?(?:(?:async|unsafe|const|extern "C")\s+)*fn\s+(\w+)\s*(?:<[^(]*>)?\s*\(/
  };
  var TEST = /(?:^|\/)(?:tests?|testing|__tests__|spec|e2e|fixtures?|testdata)\/|(?:^|\/)(?:test_|conftest)|[._-](?:test|spec)\.|_test\.\w+$/i;
  var ASIDE = /(?:^|\/)(?:examples?|samples?|vendor|third_party|node_modules|dist|build|benchmarks?|scripts|docs?|_vendor|gen|generated)\/|zz_generated|_pb2|\.pb\./i;
  var isAside = (path) => ASIDE.test(path);
  var isTest = (path) => TEST.test(path);
  var shaped = (n) => n.length > 5 && !/^__/.test(n) && (/[a-z\d]_[a-z\d]/i.test(n) || /[a-z][A-Z]/.test(n));
  function params(text) {
    const out = [];
    let depth = 0, from = 0, quote2 = "";
    text = text.replace(/(^|\s)(?:# |\/\/ ).*$/gm, "$1");
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quote2) {
        if (c === quote2 && text[i - 1] !== "\\") quote2 = "";
        continue;
      }
      if (c === '"' || c === "'" || c === "`") {
        if (!(c === "'" && /[&<\s]/.test(text[i - 1] ?? "") && /^'\w+\b(?!')/.test(text.slice(i)))) quote2 = c;
        continue;
      }
      if ("([{".includes(c)) depth++;
      else if (")]}".includes(c)) {
        if (!depth) {
          out.push(text.slice(from, i));
          return out.map((p) => p.trim()).filter(Boolean);
        }
        depth--;
      } else if (c === "," && !depth) {
        out.push(text.slice(from, i));
        from = i + 1;
      }
    }
    return null;
  }
  function definitions(lines, family, path) {
    const out = [];
    lines.forEach((l, i) => {
      const m = HEAD[family].exec(l.text);
      if (!m) return;
      const rest = [l.text.slice(m[0].length), ...lines.slice(i + 1, i + 40).map((x) => x.text)].join("\n");
      out.push({ name: m[2] ?? m[3], family, top: !m[1], path, params: params(rest), touched: l.mark !== " " });
    });
    return out;
  }
  function needs(list, family) {
    const given = list.filter((p) => !(family === "py" && /^(?:self|cls|\*|\/)$/.test(p)) && !(family === "rs" && /^&?(?:'\w+\s+)?(?:mut\s+)?self\b/.test(p)));
    const loose = family === "py" ? /^\*|=/ : family === "js" ? /^\.\.\.|=|^\w+\?/ : family === "go" ? /\.\.\./ : /$^/;
    const optional = (p) => loose.test(family === "js" ? p.replace(/=>/g, "") : p);
    return { all: given.length, must: given.filter((p) => !optional(p)).length, open: given.some((p) => /^\*|\.\.\./.test(p)) };
  }
  function breaks(was, now, family) {
    const a = needs(was, family), b = needs(now, family);
    return b.must > a.must || !b.open && b.all < a.must;
  }
  function asked(files) {
    const before = /* @__PURE__ */ new Map(), after = /* @__PURE__ */ new Map(), key = (d) => `${d.family}:${d.name}`, twice = /* @__PURE__ */ new Set();
    for (const f of files) {
      const family = familyOf(f.filename);
      if (!family || !f.patch || TEST.test(f.filename) || ASIDE.test(f.filename)) continue;
      for (const hunk of f.patch.split(/^@@.*$/m).slice(1)) {
        const lines = hunk.split("\n").slice(1).filter((l) => !l.startsWith("\\")).map((l) => ({ mark: l[0] === "+" || l[0] === "-" ? l[0] : " ", text: l.slice(1) }));
        for (const d of definitions(lines.filter((l) => l.mark !== "+"), family, f.filename)) {
          if (before.has(key(d))) twice.add(key(d));
          before.set(key(d), d);
        }
        for (const d of definitions(lines.filter((l) => l.mark !== "-"), family, f.filename)) {
          if (after.has(key(d))) twice.add(key(d));
          after.set(key(d), d);
        }
      }
    }
    const out = [], say = (d) => `${d.name}(${(d.params ?? []).join(", ").replace(/\s+/g, " ")})`;
    for (const [k, d] of before) {
      if (!shaped(d.name) || twice.has(k)) continue;
      const now = after.get(k);
      if (!now) out.push({ name: d.name, family: d.family, how: "gone", path: d.path });
      else if (d.params && now.params && breaks(d.params, now.params, d.family)) out.push({ name: d.name, family: d.family, how: "changed", path: now.path, was: say(d), now: say(now) });
    }
    for (const [k, d] of after) if (d.top && shaped(d.name) && !before.has(k) && !twice.has(k)) out.push({ name: d.name, family: d.family, how: "added", path: d.path, takes: d.params ?? void 0 });
    return out.slice(0, 120);
  }

  // web/src/lib/pr-review-run.ts
  function closes(text, repo) {
    const said2 = calmPost(text).replace(/<!--[\s\S]*?-->/g, "").replace(/```[\s\S]*?```/g, ""), out = /* @__PURE__ */ new Set();
    for (const m of said2.matchAll(/\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?):?\s+(?:([\w.-]+\/[\w.-]+)?#|https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/issues\/)(\d+)\b/gi)) {
      const where = m[1] ?? m[2];
      if (!where || where.toLowerCase() === repo.toLowerCase()) out.add(Number(m[3]));
    }
    return [...out];
  }
  var MADE = /\.lock$|lock\.(?:json|ya?ml)$|go\.sum$|\.min\.|zz_generated|_pb2|\.pb\.|\.(?:snap|svg|map)$|(?:^|\/)(?:vendor|node_modules|dist|gen(?:erated)?)\//i;
  var DOCS = /\.(?:mdx?|rst|txt|adoc)$|(?:^|\/)docs?\/|CHANGE|LICENSE/i;
  var kindOf = (path) => MADE.test(path) ? "made" : isTest(path) ? "tests" : DOCS.test(path) ? "docs" : "code";
  var FIX = /\b(?:fix(?:es|ed)?|bug|regression|crash|hotfix)\b|:bug:|🐛/i;
  var BOT = /\bbump\b|dependabot|renovate|translation|update dependency|release|version/i;
  var LOOKED_UP = 6;
  async function readChange(o, files, ask) {
    const { said: said2, by, at, base: base2, ...pull2 } = o, { repo, number } = o, issues = closes(said2, repo).slice(0, 3);
    const [read2, earlier] = await Promise.all([
      files,
      Promise.all(issues.map(async (issue2) => {
        const { items } = await ask(`/search/issues?per_page=50&sort=created&q=${encodeURIComponent(`repo:${repo} is:pr ${issue2} in:body,title`)}`);
        return items.filter((p) => p.number !== number && p.user?.login !== by && p.created_at < at && closes(`${p.title}
${p.body ?? ""}`, repo).includes(issue2)).map((p) => ({ number: p.number, issue: issue2, url: p.html_url, state: p.pull_request?.merged_at ? "merged" : p.state }));
      })).then((all) => [...new Map(all.flat().map((e) => [e.number, e])).values()].sort((a, b) => b.number - a.number)).catch(() => null)
    ]);
    const lines = { code: 0, tests: 0, docs: 0, made: 0 };
    for (const f of read2) lines[kindOf(f.filename)] += f.additions + f.deletions;
    const code = read2.filter((f) => f.status !== "added" && f.status !== "removed" && kindOf(f.filename) === "code");
    const since = new Date(Date.parse(at) - 5 * 365 * 864e5).toISOString();
    const first = code.length < 3 ? [] : (await Promise.all([...code].sort((a, b) => b.additions + b.deletions - a.additions - a.deletions).slice(0, LOOKED_UP).map(async (f) => {
      const log = await ask(`/repos/${repo}/commits?${new URLSearchParams({ sha: base2, path: f.previous_filename ?? f.filename, since, per_page: "100" })}`).catch(() => []);
      const said3 = log.map((c) => c.commit.message.split("\n")[0]);
      return { path: f.filename, changes: said3.length, fixes: said3.filter((s) => FIX.test(s) && !BOT.test(s)).length };
    }))).filter((f) => f.fixes > 0).sort((a, b) => b.changes + 2 * b.fixes - (a.changes + 2 * a.fixes) || (a.path < b.path ? -1 : 1));
    return { ...pull2, unread: pull2.files - read2.filter((f) => f.patch || !familyOf(f.filename)).length, lines, issues, earlier, first, asked: asked(read2), touched: read2.map((f) => f.filename) };
  }
  async function readPull(repo, number, ask) {
    const pr = await ask(`/repos/${repo}/pulls/${number}`), pages = Math.min(3, Math.ceil(pr.changed_files / 100));
    const files = Promise.all(Array.from({ length: pages }, (_, i) => ask(`/repos/${repo}/pulls/${number}/files?per_page=100&page=${i + 1}`))).then((p) => p.flat());
    return readChange({ repo, number, title: pr.title, url: pr.html_url, state: pr.merged_at ? "merged" : pr.state, head: pr.head.sha, files: pr.changed_files, said: `${pr.title}
${pr.body ?? ""}`, by: pr.user?.login, at: pr.created_at, base: pr.base.sha }, files, ask);
  }
  var times = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;
  function questions(r) {
    const out = [], tried = (r.earlier ?? []).filter((e) => e.state !== "merged"), done = (r.earlier ?? []).filter((e) => e.state === "merged");
    if (done.length) out.push(`${done.map((e) => `#${e.number}`).join(" and ")} already fixed #${done[0].issue} and ${done.length === 1 ? "was" : "were"} merged. What's left to fix?`);
    if (tried.length) out.push(`${tried.slice(0, 3).map((e) => `#${e.number}`).join(", ")} tried this before. What's different this time?`);
    for (const l of r.around?.left.slice(0, 4) ?? []) out.push(l.how === "gone" ? `\`${l.name}()\` is gone, but \`${l.places[0].path}:${l.places[0].line}\` still calls it${l.count > 1 ? ` (${times(l.count, "place")} in all)` : ""}. Is that meant?` : `\`${l.name}()\` now takes \`${l.now.slice(l.name.length + 1, -1).slice(0, 120)}\`. ${l.count === 1 ? `Does the call in \`${l.places[0].path}:${l.places[0].line}\` still work? It isn't part of this change.` : `Do the ${times(l.count, "call")} outside this pull request still work, like \`${l.places[0].path}:${l.places[0].line}\`?`}`);
    for (const t of r.around?.twins.slice(0, 4) ?? []) out.push(`There's already a \`${t.name}()\` in \`${t.place.path}:${t.place.line}\`. Could this use that one, or does it do something else?`);
    if (r.issues.length && r.lines.code && !r.lines.tests) out.push("Is there a test that fails without this change?");
    return out;
  }

  // web/src/lib/jev.ts
  var JEV_URL = "https://api.typesafe.ai/v1/systemone";
  var JEV_MODEL = "jev-1.16.0";
  var SECRET = new RegExp([
    String.raw`gh[pousr]_[A-Za-z0-9]{30,}`,
    String.raw`github_pat_[A-Za-z0-9_]{40,}`,
    String.raw`(?:AKIA|ASIA)[A-Z0-9]{16}\b`,
    String.raw`AIza[\w-]{35}`,
    String.raw`sk-(?:ant|proj|or|jev|live)-[\w-]{16,}`,
    String.raw`[sr]k_live_[A-Za-z0-9]{20,}`,
    String.raw`xox[abprs]-[A-Za-z0-9-]{10,}`,
    String.raw`glpat-[\w-]{20}`,
    String.raw`npm_[A-Za-z0-9]{36}`,
    String.raw`-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----`
  ].join("|"), "g");
  var hasSecret = (text) => text.search(SECRET) >= 0;
  var redact = (text) => text.replace(SECRET, "[removed: looks like a key]");
  var clean = (v) => typeof v === "string" ? redact(v) : Array.isArray(v) ? v.map(clean) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clean(x)])) : v;
  var JevError = class extends Error {
  };
  var WHY = { 401: "The key was refused.", 402: "The account behind the key has no credit left.", 403: "The key was refused.", 413: "The change is too long for one question.", 429: "It's getting too many questions right now." };
  var isP = (n) => typeof n === "number" && n >= 0 && n <= 1;
  function read(q, a) {
    const r = a;
    if (!r || typeof r !== "object") return null;
    if (q.type === "noul") return isP(r.noul) ? { type: "noul", noul: r.noul } : null;
    const p = r.probabilities;
    return typeof r.choice === "string" && Object.hasOwn(q.criteria, r.choice) && p && isP(p[r.choice]) ? { type: "choice", choice: r.choice, probabilities: p, ...isP(r.confidence) ? { confidence: r.confidence } : {} } : null;
  }
  async function decide(jev, state, questions2) {
    const names = Object.keys(questions2).slice(0, 40);
    if (!names.length) return {};
    const url = jev.url ?? JEV_URL, at = new URL(url);
    if (at.protocol !== "https:" && !/^(?:localhost|127\.0\.0\.1|\[::1\])$/.test(at.hostname)) throw new JevError("JEV_URL has to start with https://, unless it's on this machine.");
    let res;
    try {
      res = await (jev.fetch ?? fetch)(url, {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(jev.timeMs ?? 15e3),
        headers: { "Content-Type": "application/json", ...jev.key ? { Authorization: `Bearer ${jev.key}` } : {} },
        body: JSON.stringify({ model: jev.model ?? JEV_MODEL, state: clean(state), questions: clean(Object.fromEntries(names.map((n) => [n, questions2[n]]))) })
      });
    } catch (e) {
      throw new JevError(e instanceof Error && e.name === "TimeoutError" ? "It took too long to answer." : `Couldn't reach ${at.host}.`);
    }
    if (!res.ok) throw new JevError(WHY[res.status] ?? `It answered ${res.status}.`);
    const body = await res.json().catch(() => null);
    const out = {};
    for (const n of names) {
      const a = read(questions2[n], body?.answers?.[n]);
      if (a) out[n] = a;
    }
    return out;
  }

  // web/src/lib/second-look.ts
  function addedIn(files) {
    const lines = [], hunks = [];
    for (const f of files) {
      if (!f.patch) continue;
      let n = 0, on = false;
      for (const row of f.patch.split("\n")) {
        const at = /^@@ -\d+(?:,\d+)? \+(\d+)/.exec(row);
        if (at) {
          n = Number(at[1]);
          on = true;
          hunks.push({ path: f.filename, line: n, body: "", added: 0 });
          continue;
        }
        if (!on || row.startsWith("\\")) continue;
        const h = hunks.at(-1);
        h.body += `${row}
`;
        if (row[0] === "+") {
          h.added++;
          lines.push({ path: f.filename, line: n, text: row.slice(1), hunk: hunks.length - 1 });
        }
        if (row[0] !== "-") n++;
      }
    }
    return { lines, hunks };
  }
  var LEFTOVER = /^\s*(?:\/\/|#|\/\*|\*|<!--|--)?\s*(?:(?:\.{3}|…)\s*(?:\(?(?:the )?(?:rest|remainder) of|\(?(?:existing|remaining|previous|other|your) (?:code|implementation|methods?|functions?|logic|imports?)\b)|(?:the )?rest of (?:the|your) (?:code|file|function|implementation|class) (?:remains|stays|is|here|unchanged)|(?:certainly|sure|absolutely)[!,] (?:here|i)\b|here(?:'s| is) (?:the|your) (?:updated|modified|corrected|complete|fixed) (?:code|version|file|implementation)|as an ai (?:language )?model\b)/i;
  var MARKER = /^(?:<{7} |>{7} |={7}$|\|{7} )/;
  function certain(files) {
    const out = [], { lines } = addedIn(files), marked = new Set(lines.filter((l) => /^(?:<{7} |>{7} )/.test(l.text)).map((l) => l.path));
    for (const l of lines) {
      const here = { path: l.path, line: l.line, text: l.text.trim().slice(0, 160) };
      if (hasSecret(l.text) && !isTest(l.path)) out.push({ ...here, kind: "secret", text: "", say: "This looks like a real key. Take it out and cancel it: once it's pushed, somebody has it." });
      else if (MARKER.test(l.text) && marked.has(l.path)) out.push({ ...here, kind: "conflict", say: "A merge conflict was committed here." });
      else if (LEFTOVER.test(l.text) && familyOf(l.path)) out.push({ ...here, kind: "leftover", say: "An assistant left this in place of the real code, or was talking to you." });
    }
    return out;
  }
  var COMMENT = /^\s*(?:\/\/|#(?!!|\[|include|define|if|endif|pragma)|\*|\/\*)(.*)$/;
  var DIRECTIVE = /^(?:eslint|prettier|ts-|@ts|noqa|type:|pylint|mypy|pragma|nolint|go:|\+build|clippy|SPDX|copyright|TODO|FIXME|region|endregion|v8 ignore|istanbul|noinspection|@)/i;
  var CATCHES = /^\s*(?:\}?\s*catch\b.*\{?|except\b.*:)\s*(?:#.*|\/\/.*)?$/;
  var MOST = { comment: 14, hides: 8, unrelated: 10, rule: 8 };
  var YES = 0.7;
  function toAsk(files, said2, rules = []) {
    const code = files.filter((f) => familyOf(f.filename) && !isAside(f.filename)), { lines, hunks } = addedIn(code), out = [];
    const near = (i, n) => lines.slice(i, i + n).filter((l) => l.path === lines[i].path && l.hunk === lines[i].hunk).map((l) => l.text).join("\n");
    const put = (kind, at, text, say, q) => {
      if (out.filter((o) => o.kind === kind).length < MOST[kind]) out.push({ kind, path: at.path, line: at.line, text: text.trim().slice(0, 160), say, q });
    };
    lines.forEach((l, i) => {
      const words = COMMENT.exec(l.text)?.[1]?.slice(0, 2e3).trim().replace(/\*\/$/, "").trimEnd();
      const before = lines[i - 1], next = lines[i + 1], alone = (o) => !o || o.path !== l.path || Math.abs(o.line - l.line) > 1 || !COMMENT.test(o.text);
      if (words && !DIRECTIVE.test(words) && words.split(/\s+/).length > 1 && words.length < 90 && alone(before) && alone(next) && next?.line === l.line + 1 && next.path === l.path && next.text.trim())
        put("comment", l, l.text, "The comment says what the next line already says. Say why, or drop it.", {
          type: "noul",
          instructions: { question: "Does the comment only repeat what the code under it says, without giving a reason, a limit or anything a reader couldn't see from the code?", comment: words, code: near(i + 1, 4) },
          criteria: { true: "Deleting the comment would lose nothing.", false: "It says why, names a case, warns about something, or labels a section." }
        });
      if (CATCHES.test(l.text) && !isTest(l.path))
        put("hides", l, l.text, "This may hide a failure somebody needs to see. Catch the one error you expect, or let it fail.", {
          type: "noul",
          instructions: { question: "Does this handler swallow an error, so that something going wrong would look like nothing happened?", code: near(i, 8) },
          criteria: { true: "It catches broadly and does nothing, only logs, or returns an empty or default value without a reason.", false: "It catches an expected error, raises it again, reports it to the caller, or says why it's safe to ignore." }
        });
    });
    const told = said2.replace(/<!--[\s\S]*?-->/g, "").trim();
    if (told.length > 40 && hunks.length > 1) {
      for (const h of hunks) if (h.added && !isTest(h.path))
        put("unrelated", h, h.body.split("\n").find((r) => r[0] === "+")?.slice(1) ?? "", "Your description doesn't seem to cover this part. Say why it's here, or leave it for another pull request.", {
          type: "noul",
          instructions: { question: "Is this piece of the change unrelated to what the author says the pull request is for?", what_the_author_says: told.slice(0, 2500), file: h.path, piece: h.body.slice(0, 2500) },
          criteria: { true: "It changes something else, such as formatting, renames or another feature.", false: "It's part of the described change, or needed for it: imports, callers, types, clean-up of what it touches." }
        });
    }
    const whole = hunks.map((h) => `${h.path}:${h.line}
${h.body}`).join("\n").slice(0, 24e3);
    if (whole) for (const r of rules)
      put("rule", r, r.text, "This project's own rule, and the change may not follow it.", {
        type: "noul",
        instructions: { question: "Does the change break this rule of the project?", rule: r.text, change: whole },
        criteria: { true: "The change itself shows it: a line in it does what the rule forbids or leaves out what it asks for.", false: "It follows the rule, the rule is about something else, or the change can't show either way." }
      });
    return out;
  }
  async function secondLook(jev, files, said2, rules = []) {
    const all = toAsk(files, said2, rules);
    if (!all.length) return { asked: 0, remarks: [] };
    const got = await decide(jev, "Each question carries the piece of a pull request it is about.", Object.fromEntries(all.map((a, i) => [`q${i}`, a.q])));
    const remarks = all.flatMap(({ q: _, ...r }, i) => {
      const a = got[`q${i}`];
      return a?.type === "noul" && a.noul >= YES ? [{ ...r, likely: a.noul }] : [];
    });
    return { asked: Object.keys(got).length, remarks: remarks.sort((a, b) => b.likely - a.likely) };
  }

  // web/src/lib/whose-turn.ts
  var robot = (u) => !u || u.type === "Bot" || /\[bot\]$|-(?:bot|robot)$|^(?:codecov|copilot|k8s-ci-robot)\b/i.test(u.login);
  var order = (body) => Boolean(body.trim()) && body.split("\n").every((l) => !l.trim() || /^\s*\/[a-z]/i.test(l));

  // web/src/lib/queue.ts
  var YOURS = ["merge", "same", "done", "answered", "unread"];
  var PAGE = 100;
  var INSIDE = /^(?:OWNER|MEMBER|COLLABORATOR)$/;
  var DAY = 864e5;
  var ago = (days) => days < 1 ? "today" : days === 1 ? "yesterday" : days < 60 ? `${days} days ago` : `${Math.round(days / 30)} months ago`;
  var and = (all) => all.length < 2 ? all.join("") : `${all.slice(0, -1).join(", ")} and ${all.at(-1)}`;
  var listed = (all, total) => ({ has: new Set(all.map((i) => i.number)), since: all.length < total ? Date.parse(all.at(-1)?.updated_at ?? "") || Infinity : 0 });
  function sortQueue(repo, total, items, l, words, closed, now = Date.now()) {
    const people = items.filter((i) => !robot(i.user)), named = /* @__PURE__ */ new Map();
    const issuesOf = new Map(people.map((i) => [i.number, closes(`${i.title}
${i.body ?? ""}`, repo).filter((n) => n !== i.number)]));
    for (const i of people) for (const n of issuesOf.get(i.number)) named.set(n, [...named.get(n) ?? [], i]);
    const same = [...named].filter(([n, all]) => !closed.has(n) && new Set(all.map((i) => i.user.login)).size > 1).map(([issue2, all]) => ({ issue: issue2, numbers: all.sort((a, b) => a.created_at < b.created_at ? -1 : 1).map((i) => i.number) })).sort((a, b) => b.numbers.length - a.numbers.length || a.issue - b.issue);
    const rows = people.map((i) => {
      const me = i.user.login.toLowerCase(), said2 = words.get(i.number) ?? [], last = said2.at(-1), theirs = said2.filter((w) => w.inside && w.by.toLowerCase() !== me).at(-1);
      const at = Date.parse(i.updated_at), knows = (x) => at > x.since || x.has.has(i.number);
      const approved = l.approved.has.has(i.number), failing = l.failing.has.has(i.number), changes = l.changes.has.has(i.number);
      const issues = issuesOf.get(i.number), over = issues.length > 0 && issues.every((n) => closed.has(n)), race = same.find((s) => s.numbers.includes(i.number));
      const row = (pile, why2) => ({ number: i.number, title: i.title, url: i.html_url, author: i.user.login, opened: Date.parse(i.created_at), draft: Boolean(i.draft), comments: i.comments, issues, pile, why: why2 });
      const spoke = last && last.by.toLowerCase() === me && theirs && theirs.at < last.at;
      if (over && !i.draft) {
        const c = closed.get(issues[0]);
        return row("done", `${and(issues.map((n) => `#${n}`))} ${issues.length > 1 ? "are" : "is"} closed${c.closed_at ? `, ${ago(Math.floor((now - Date.parse(c.closed_at)) / DAY))}` : ""}${c.state_reason === "not_planned" ? ", as not planned" : ""}.`);
      }
      if (race) return row("same", `${race.numbers.length} pull requests are open for #${race.issue}.${approved ? " This one is approved." : ""}${failing ? " A check fails on this one." : ""}${i.draft ? " This one is still a draft." : ""}`);
      if (i.draft) return row("theirs", "Still a draft.");
      if (approved && !failing && knows(l.failing)) return row("merge", "Approved, and no check fails.");
      if (spoke && !failing) return row("answered", `${theirs.by} wrote ${ago(Math.floor((now - theirs.at) / DAY))}. They answered ${ago(Math.floor((now - last.at) / DAY))}.`);
      if (failing) return row("theirs", approved ? "Approved, but a check fails." : "A check fails.");
      if (changes) return row("theirs", "Changes were asked for.");
      if (theirs) return row("theirs", `${theirs.by} had the last word, ${ago(Math.floor((now - theirs.at) / DAY))}.`);
      if (!i.comments && !said2.length && knows(l.approved) && knows(l.changes)) return row("unread", `Opened ${ago(Math.floor((now - Date.parse(i.created_at)) / DAY))}. Nobody has replied.`);
      return row("quiet", `Last changed ${ago(Math.floor((now - at) / DAY))}.`);
    });
    const first = new Map(same.flatMap((s, k) => s.numbers.map((n, j) => [n, k * 1e3 + j])));
    rows.sort((a, b) => a.pile === "same" && b.pile === "same" ? first.get(a.number) - first.get(b.number) : a.opened - b.opened);
    return { repo, total, bots: items.length - people.length, rows, same };
  }
  function wordsIn(all) {
    const out = /* @__PURE__ */ new Map();
    for (const c of [...all].sort((a, b) => a.created_at < b.created_at ? -1 : 1)) {
      const n = Number((c.pull_request_url ?? c.issue_url ?? "").split("/").at(-1));
      if (!n || robot(c.user) || !c.body?.trim() || order(c.body)) continue;
      out.set(n, [...out.get(n) ?? [], { by: c.user.login, inside: INSIDE.test(c.author_association ?? ""), at: Date.parse(c.created_at) }]);
    }
    return out;
  }
  async function readQueue(repo, ask, seen2 = () => {
  }, now = Date.now()) {
    const find = async (q, pages, full = 0) => {
      const at = (p) => ask(`/search/issues?q=${encodeURIComponent(`repo:${repo} ${q}`)}&sort=updated&order=desc&per_page=${PAGE}&page=${p}`), first = await at(1), all = [...first.items];
      if (full) seen2(first.total_count, first.items.map((i) => i.title));
      const more = await Promise.all(Array.from({ length: Math.min(pages, Math.ceil(first.total_count / PAGE)) - 1 }, (_, i) => at(i + 2)));
      for (const m of more) all.push(...m.items);
      return { total: first.total_count, all: [...new Map(all.map((i) => [i.number, i])).values()] };
    };
    const open = await find("is:pr is:open", 3, 1);
    if (!open.total) return { repo, total: 0, bots: 0, rows: [], same: [] };
    const [approved, changes, failing, linked, ...said2] = await Promise.all([
      find("is:pr is:open review:approved", 2),
      find("is:pr is:open review:changes_requested", 2),
      find("is:pr is:open status:failure", 1),
      find("is:issue is:open linked:pr", 2),
      ...[1, 2, 3].map((p) => ask(`/repos/${repo}/issues/comments?sort=created&direction=desc&per_page=${PAGE}&page=${p}`)),
      ...[1, 2].map((p) => ask(`/repos/${repo}/pulls/comments?sort=created&direction=desc&per_page=${PAGE}&page=${p}`))
    ]);
    const alive = new Set(linked.all.map((i) => i.number)), ask4 = [...new Set(open.all.filter((i) => !robot(i.user)).flatMap((i) => closes(`${i.title}
${i.body ?? ""}`, repo)))].filter((n) => !alive.has(n)).slice(0, 20);
    const closed = /* @__PURE__ */ new Map();
    await Promise.all(ask4.map((n) => ask(`/repos/${repo}/issues/${n}`).then((i) => {
      if (i.state === "closed" && !i.pull_request) closed.set(n, i);
    }, () => {
    })));
    return sortQueue(repo, open.total, open.all, { approved: listed(approved.all, approved.total), changes: listed(changes.all, changes.total), failing: listed(failing.all, failing.total) }, wordsIn(said2.flat()), closed, now);
  }

  // web/src/lib/rag/github.ts
  function githubFilePath(path) {
    return path.split("/").map(encodeURIComponent).join("/");
  }
  function githubRawUrl(owner, repo, ref, path) {
    return `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encodeURIComponent(ref)}/${githubFilePath(path)}`;
  }
  var GithubApiError = class extends Error {
    constructor(status, path) {
      super(`GitHub API ${status} for ${path}`);
      this.status = status;
    }
    status;
  };
  async function githubApi(path, token, waitMs = 8e3) {
    const stuck = (e) => e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
    try {
      return await askGithub(path, token, waitMs);
    } catch (e) {
      if (!stuck(e)) throw e;
      return askGithub(path, token, waitMs).catch((again) => {
        throw stuck(again) ? new GithubApiError(504, path) : again;
      });
    }
  }
  var shut = { core: 0, search: 0 };
  var AT_ONCE = 24;
  var going = 0;
  var line = [];
  async function askGithub(path, token, waitMs) {
    if (going >= AT_ONCE) await new Promise((go) => line.push(go));
    else going++;
    try {
      return await askNow(path, token, waitMs);
    } finally {
      const next = line.shift();
      if (next) next();
      else going--;
    }
  }
  async function fileText(owner, repo, ref, path, waitMs = 6e3) {
    try {
      const r = await fetch(githubRawUrl(owner, repo, ref, path), { signal: AbortSignal.timeout(waitMs) });
      return r.ok ? await r.text() : r.status === 404 ? "" : null;
    } catch {
      return null;
    }
  }
  async function githubThreads(owner, repo, numbers, token, waitMs = 8e3) {
    const ask = numbers.filter(Number.isSafeInteger).slice(0, 25);
    if (!ask.length) return [];
    const res = await fetch("https://api.github.com/graphql", {
      method: "POST",
      signal: AbortSignal.timeout(waitMs),
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", "User-Agent": "IntelliRAG" },
      body: JSON.stringify({ query: `query($o:String!,$r:String!){repository(owner:$o,name:$r){${ask.map((n) => `i${n}:issue(number:${n}){comments(last:100){nodes{body createdAt authorAssociation author{login}}}}`).join(" ")}}}`, variables: { o: owner, r: repo } })
    });
    if (!res.ok) throw new GithubApiError(res.status, "/graphql");
    const said2 = await res.json();
    return ask.flatMap((n) => {
      const t = said2.data?.repository?.[`i${n}`];
      return t ? [[n, t.comments.nodes.map((c) => ({ body: c.body, created_at: c.createdAt, author_association: c.authorAssociation, user: c.author }))]] : [];
    });
  }
  var seen = /* @__PURE__ */ new Map();
  var held = 0;
  var HOLD = 48e6;
  function remember(key, mark, body, size) {
    held -= seen.get(key)?.size ?? 0;
    seen.delete(key);
    if (size > HOLD / 8) return;
    seen.set(key, { mark, body, size });
    held += size;
    for (const [old, was] of seen) {
      if (held <= HOLD) break;
      seen.delete(old);
      held -= was.size;
    }
  }
  async function askNow(path, token, waitMs) {
    const which = path.startsWith("/search/") ? "search" : "core";
    if (Date.now() < shut[which]) throw new GithubApiError(403, path);
    const headers = {
      Accept: "application/vnd.github+json",
      "User-Agent": "IntelliRAG"
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    const key = token && typeof window === "undefined" ? `${token} ${path}` : null, was = key ? seen.get(key) : void 0;
    if (was) headers["If-None-Match"] = was.mark;
    const res = await fetch(`https://api.github.com${path}`, { headers, signal: AbortSignal.timeout(waitMs) });
    if (res.status === 401 && token) {
      return askNow(path, void 0, waitMs);
    }
    if (res.status === 304 && was) {
      seen.delete(key);
      seen.set(key, was);
      return structuredClone(was.body);
    }
    if (!res.ok) {
      if (res.status === 403 || res.status === 429) {
        const after = Number(res.headers.get("retry-after")), reset = res.headers.get("x-ratelimit-remaining") === "0" ? Number(res.headers.get("x-ratelimit-reset")) * 1e3 : 0;
        const until = Math.max(after > 0 ? Date.now() + after * 1e3 : 0, reset);
        if (until > Date.now()) shut[which] = Math.min(until, Date.now() + 5 * 6e4);
        if (typeof window === "undefined" && process.env.VERCEL) console.warn(`github limit: ${JSON.stringify({ which, status: res.status, limit: res.headers.get("x-ratelimit-limit"), left: res.headers.get("x-ratelimit-remaining"), after: res.headers.get("retry-after"), token: Boolean(token) })}`);
      }
      throw new GithubApiError(res.status, path);
    }
    const mark = key ? res.headers.get("etag") : null;
    if (!mark) return await res.json();
    const text = await res.text(), body = JSON.parse(text);
    remember(key, mark, structuredClone(body), text.length * 2);
    return body;
  }

  // web/src/lib/rag/jev-fit.ts
  var known = (p) => Boolean(p.likes.trim() || p.languages.length || p.merged.length);
  async function fitOf(jev, issue2, person) {
    const questions2 = {
      clear: { type: "noul", instructions: "Could a newcomer start on this today with what the issue says, without asking anybody a question first?", criteria: { true: "It says what's wrong or wanted, how to see it, and what should happen instead.", false: "Something they'd need is missing, still being argued about, or left for the maintainers to decide." } },
      size: { type: "choice", instructions: "How much of the project would the smallest good fix touch?", criteria: { small: "One place, a few lines and a test.", medium: "A few files that belong together.", large: "Many files, a new design, or a change other people depend on." } },
      ...known(person) ? { suits: { type: "noul", instructions: "Is this issue close to what `person` has done or says they'd like to do?", criteria: { true: "The same kind of problem, tool or part of a project.", false: "Nothing about them points to it." } } } : {}
    };
    const got = await decide(jev, { issue: { title: issue2.title, labels: issue2.labels.slice(0, 8), body: (issue2.body ?? "").slice(0, 6e3) }, ...known(person) ? { person: { would_like: person.likes.slice(0, 80), languages: person.languages.slice(0, 5), merged_pull_requests: person.merged.slice(0, 12) } } : {} }, questions2);
    const p = (k) => {
      const a = got[k];
      return a?.type === "noul" ? a.noul : null;
    }, size = got.size;
    return { clear: p("clear"), suits: p("suits"), size: size?.type === "choice" ? size.choice : null };
  }
  var worthOfFit = (f) => (f.suits ?? 0.5) + (f.clear ?? 0.5) + ({ small: 0.3, medium: 0.15, large: 0 }[f.size ?? "medium"] ?? 0);

  // web/src/lib/project-facts.ts
  var NOT_ITS_OWN = /(?:^|\/)(?:node_modules|bower_components|vendor(?:ed)?|(?:3rd|third)[-_]?part(?:y|ies)|external[\w-]*|extern|deps|submodules|subprojects|dist|build|out|target|testdata|fixtures?|__\w+__|tests?|prototypes?|scripts|tools|test[-_]?suite|specs?|examples?|samples?|demos?|benchmarks?|docs?|website|site|public|static|templates?)\//i;
  var base = (p) => p.slice(p.lastIndexOf("/") + 1);
  var deep = (p) => p.split("/").length - 1;
  var LANGS = { py: "Python", pyx: "Cython", ts: "TypeScript", tsx: "TypeScript", mts: "TypeScript", js: "JavaScript", jsx: "JavaScript", mjs: "JavaScript", cjs: "JavaScript", go: "Go", rs: "Rust", c: "C", cc: "C++", cpp: "C++", cxx: "C++", hpp: "C++", hh: "C++", java: "Java", kt: "Kotlin", kts: "Kotlin", rb: "Ruby", php: "PHP", cs: "C#", fs: "F#", swift: "Swift", m: "Objective-C", mm: "Objective-C++", ex: "Elixir", exs: "Elixir", erl: "Erlang", hs: "Haskell", ml: "OCaml", scala: "Scala", clj: "Clojure", lua: "Lua", sh: "Shell", bash: "Shell", zsh: "Shell", fish: "Shell", pl: "Perl", r: "R", jl: "Julia", dart: "Dart", zig: "Zig", nim: "Nim", vue: "Vue", svelte: "Svelte", sc: "SuperCollider", scd: "SuperCollider", css: "CSS", scss: "CSS", html: "HTML", ps1: "PowerShell", cu: "CUDA", metal: "Metal", sol: "Solidity" };
  function languages(tree) {
    const qt = tree.some((f) => /\.(?:qrc|ui|qml|pro)$/.test(f.path)), words = /(?:^|\/)(?:translations?|ts|i18n|lang(?:uages?)?|locales?)\/(?:.*\/)?[^/]*\.ts$|[_-][a-z]{2,3}(?:[_-][A-Z]{2})?\.ts$/;
    const count2 = (skip) => {
      const by = /* @__PURE__ */ new Map();
      let headers = 0, files = 0;
      for (const f of tree) {
        const ext = /\.(\w+)$/.exec(f.path)?.[1]?.toLowerCase() ?? "";
        if (qt && words.test(f.path) || skip.test(f.path) || /\.min\.|\.d\.ts$|\bgenerated\b|lock\./i.test(f.path) || (f.size ?? 0) > 1e6) continue;
        if (ext === "h") {
          headers += f.size ?? 0;
          files++;
          continue;
        }
        const name = LANGS[ext];
        if (!name || name === "CSS" || name === "HTML") continue;
        files++;
        by.set(name, (by.get(name) ?? 0) + (f.size ?? 0));
      }
      if (headers) {
        const family = ["C++", "C", "Objective-C", "Objective-C++"].sort((a, b) => (by.get(b) ?? 0) - (by.get(a) ?? 0))[0];
        by.set(by.get(family) ? family : "C", (by.get(family) ?? 0) + headers);
      }
      const all = [...by.values()].reduce((a, b) => a + b, 0);
      return { shares: all ? [...by].map(([name, n]) => ({ name, share: n / all })).sort((a, b) => b.share - a.share) : [], files };
    };
    const own2 = count2(NOT_ITS_OWN);
    return own2.files ? own2 : count2(/(?:^|\/)(?:node_modules|vendor(?:ed)?)\//i);
  }
  var HOME = { Python: /^(?:pyproject\.toml|setup\.(?:py|cfg)|requirements\.txt)$/i, TypeScript: /^package\.json$/i, JavaScript: /^package\.json$/i, Vue: /^package\.json$/i, Svelte: /^package\.json$/i, Go: /^go\.mod$/i, Rust: /^cargo\.toml$/i, "C++": /^(?:cmakelists\.txt|meson\.build|configure\.\w+|conanfile.*|vcpkg\.json)$/i, C: /^(?:cmakelists\.txt|meson\.build|configure\.\w+)$/i, Java: /^(?:pom\.xml|build\.gradle(?:\.kts)?|gradle\.properties)$/i, Kotlin: /^(?:build\.gradle(?:\.kts)?|gradle\.properties|pom\.xml)$/i, Ruby: /\.gemspec$/i, PHP: /^composer\.json$/i, "C#": /\.csproj$|^directory\.build\.props$/i, "F#": /\.fsproj$/i, Swift: /\.podspec$|^package\.swift$/i, Elixir: /^mix\.exs$/i };
  var speaks = (p, f) => !deep(f.path) || !/(?:package|composer)\.json$|(?:pyproject|cargo)\.toml$|go\.mod$|pom\.xml$|setup\.py$|cmakelists\.txt$|build\.gradle(?:\.kts)?$/i.test(f.path) || /^(?:src|lib|core|code|source|python|js)\//i.test(f.path) || !!p.repo && f.path.toLowerCase().includes(p.repo.split("/")[1].toLowerCase().replace(/[-_.]?(?:js|py|rs|go)$/, ""));
  function inOrder(p) {
    const main = languages(p.tree).shares.slice(0, 1).map((s) => HOME[s.name]).filter((r) => !!r), worth = (f) => deep(f.path) * 2 - +main.some((r) => r.test(base(f.path)));
    return p.files.filter((f) => speaks(p, f)).sort((a, b) => worth(a) - worth(b));
  }
  var quote = (text) => ({ heading: null, text });
  var NUMBER = String.raw`v?\d+(?:\.\d+)+(?:[-+.]?[a-z][\w.-]*)?`;
  var VERSIONED = [
    [/^package\.json$|^composer\.json$/i, new RegExp(`^(?: {1,4}|\\t)"version"\\s*:\\s*"(${NUMBER})"`, "m")],
    [/^pyproject\.toml$/i, new RegExp(`^\\[(?:project|tool\\.poetry)\\][^[]*?^version\\s*=\\s*["'](${NUMBER})["']`, "m")],
    [/^setup\.(?:py|cfg)$/i, new RegExp(`^\\s*version\\s*=\\s*["']?(${NUMBER})["']?`, "m")],
    [/^cargo\.toml$/i, new RegExp(`^\\[(?:workspace\\.)?package\\](?:(?!^\\[)[\\s\\S])*?^version\\s*=\\s*"(${NUMBER})"`, "m")],
    [/^cmakelists\.txt$/i, new RegExp(`^\\s*project\\s*\\([^)]*?\\bVERSION\\s+"?(${NUMBER})`, "im")],
    [/^meson\.build$/i, new RegExp(`^project\\s*\\([^)]*?\\bversion\\s*:\\s*'(${NUMBER})'`, "m")],
    [/^configure\.(?:ac|in)$/i, new RegExp(`AC_INIT\\s*\\([^,]+,\\s*\\[?\\s*(${NUMBER})`)],
    [/^gradle\.properties$/i, new RegExp(`^\\s*(?:version|versionName|VERSION_NAME|pluginVersion|projectVersion|modVersion|mod_version|libVersion)\\s*[=:]\\s*(${NUMBER})`, "m")],
    [/^build\.gradle(?:\.kts)?$/i, new RegExp(`^\\s*(?:project\\.)?version(?:Name)?\\s*=?\\s*["'](${NUMBER})["']`, "m")],
    [/\.gemspec$|\.podspec$/i, new RegExp(`\\.version\\s*=\\s*["'](${NUMBER})["']`)],
    [/\.(?:nimble|cabal|rockspec)$/i, new RegExp(`^version\\s*[:=]\\s*["']?(${NUMBER})`, "im")],
    [/^mix\.exs$/i, new RegExp(`(?:@version\\s+|\\bversion:\\s*)"(${NUMBER})"`)],
    [/^directory\.build\.props$|\.(?:cs|fs)proj$/i, new RegExp(`<(?:Package|Assembly)?Version(?:Prefix)?>\\s*(${NUMBER})\\s*<`)],
    [/^(?:_?version|__version__|__about__|__init__)\.py$/i, new RegExp(`^_*version_*\\s*(?::\\s*\\w+\\s*)?=\\s*["'](${NUMBER})["']`, "im")],
    [/^version\.rb$/i, new RegExp(`\\bVERSION\\s*=\\s*["'](${NUMBER})["']`)],
    [/^version\.(?:go|ts|js|h|hpp)$/i, new RegExp(`\\bversion\\w*\\b\\W{1,12}(${NUMBER})`, "i")],
    [/^[\w-]*version[\w-]*(?:\.(?:txt|cmake|properties|props|in|json))?$/i, new RegExp(`^(?:[\\w."' ]*(?:version|[=:])[\\w."' ]*[=: ]\\s*)?["']?(${NUMBER})["']?`, "im")]
  ];
  var TESTS = /(?:^|[\s;&|(])((?:[A-Z_]+=\S+\s+)*(?:(?:uv run|poetry run|pipenv run|hatch run|bundle exec|python3? -m|npx|vendor\/bin\/|php|\.\/)\s*)*(?:pytest(?=\s*$|\s+[-."']|\s+\S*[/.:])|tox\b|nox\b|unittest|npm (?:run )?test|npm t\b|pnpm (?:run )?test|yarn (?:run )?test|bun (?:run )?test|cargo (?:nextest run|test)|go test|gradlew? (?::?\w+[: ])*(?:test|check)|mvnw? .*\b(?:test|verify)|dotnet test|rake (?:test|spec)|rspec|composer (?:run )?test|phpunit|ctest|meson test|mix test|swift test|xcodebuild .*\btest|busted|bats|make (?:\w+-)?(?:test|check)|just test)(?![\w-]*:)(?:[ \t][^\n]*)?)/;
  var BUILDS = /(?:^|[\s;&|(])((?:[A-Z_]+=\S+\s+)*(?:(?:uv|poetry|python3? -m|\.\/)\s*)?(?:cmake\b(?! --version)|cargo build|go build|npm run build|pnpm (?:run )?build|yarn (?:run )?build|gradlew? (?:\w+ )*(?:build|assemble\w*|buildPlugin)|mvnw? .*\b(?:package|install)|dotnet build|meson (?:setup|compile)|ninja\b|bazel build|configure\b|swift build|msbuild|python setup\.py|gem build|make(?=(?: +-(?!C (?:docs?|website|site)\b)\S+(?: [\w./$()][\w./$()-]*)??)*(?: +[A-Z_]+=\S+)*(?: *$| *[|&;>\\]| +(?:all|build(?!\S*(?:image|docs?))|compile|binar|dist\b|bin\b|world\b)))\b)[^\n]*)/;
  var COMPILED = /^(?:Go|Rust|C|C\+\+|Java|Kotlin|C#|Swift|Zig|Haskell|OCaml)$/;
  function commandOf(p, what) {
    const is = what === "test" ? TESTS : BUILDS, found = [];
    for (const f of inOrder(p)) {
      const name = base(f.path), lines = f.text.split("\n");
      if (/^package\.json$/i.test(name) && !deep(f.path)) {
        const from = lines.findIndex((l) => /^\s*"scripts"\s*:/.test(l)), n = from < 0 ? -1 : lines.findIndex((l, i) => i > from && new RegExp(`^\\s*"${what}"\\s*:`).test(l));
        if (n > 0 && !/no test specified/.test(lines[n])) found.push({ f, line: n + 1, text: `npm ${what === "test" ? "test" : "run build"}`, worth: 5, note: `The "${what}" script in ${f.path}` });
      } else if (/^(?:makefile|justfile)$/i.test(name) && !deep(f.path)) {
        const n = lines.findIndex((l) => (what === "test" ? /^(?:tests?(?:-unit|-all)?|unit-?tests?|check(?:-unit|-all)?)\s*:(?!=)/ : /^(?:build|compile)\s*:(?!=)/).test(l));
        if (n >= 0) found.push({ f, line: n + 1, text: `${/^just/i.test(name) ? "just" : "make"} ${/^[\w-]+/.exec(lines[n])[0]}`, worth: 3, note: `The "${/^[\w-]+/.exec(lines[n])[0]}" target in ${f.path}` });
        const every = what === "build" && n < 0 && COMPILED.test(languages(p.tree).shares[0]?.name ?? "") ? lines.findIndex((l) => /^all\s*:(?!=)(?!\s*clean\s*$)/.test(l)) : -1;
        if (every >= 0) found.push({ f, line: every + 1, text: `${/^just/i.test(name) ? "just" : "make"} all`, worth: 2.5, note: `The "all" target in ${f.path}` });
      } else if (/\.ya?ml$/i.test(name)) {
        if (/(?:pages|docs?|website|site)\.ya?ml$/i.test(name)) continue;
        lines.forEach((l, i) => {
          if (/^\s*[A-Z][A-Z0-9_]+\s*:/.test(l) || l.includes("${{")) return;
          if (/^\s*(?:-\s*)?(?:name|uses|if|id|key|path|description|on|#)\b\s*:?|^\s*#|\becho\b|apt(?:-get)? |brew |--version|pip3? install|\binstall\b(?!.*(?:test|package))/i.test(l) && !/^\s*-?\s*run:/.test(l)) return;
          if (/\b(?:pip3? install|apt(?:-get)?|brew|npm (?:i|ci|install)|composer install|bundle install)\b/.test(l) && !is.test(l.replace(/^.*?&&/, ""))) return;
          const cmd = is.exec(l.replace(/^\s*-?\s*(?:run:\s*[|>]?-?|script:|-)\s*/, " "))?.[1]?.trim().replace(/["']$/, "");
          if (cmd && cmd.length < 140) found.push({ f, line: i + 1, text: cmd, worth: 2 - (/ (?:-p|--package|--filter|-R) /.test(cmd) ? 1 : 0) - (/^(?:ninja|make)$/.test(cmd) ? 1 : 0) - (/\$[A-Z_{]|\\$|\|\|/.test(cmd) ? 2 : 0) - cmd.length / 90 - +/fuzz|bench|lint|docs|coverage|miri|valgrind/i.test(cmd + f.path), note: "What the project's own CI runs" });
        });
      } else if (what === "build" && !deep(f.path) && (/^cargo\.toml$/i.test(name) || /^go\.mod$/i.test(name) && p.tree.some((t) => /^(?:main\.go|cmd\/.+\.go)$/.test(t.path)))) {
        found.push({ f, line: 1, text: /cargo/i.test(name) ? "cargo build" : "go build ./...", worth: -1, note: `The usual command for a project with a ${name}. The repo doesn't spell it out` });
      } else if (what === "test" && /^cargo\.toml$|^go\.mod$|^tox\.ini$|^mix\.exs$|^package\.swift$/i.test(name) && !deep(f.path)) {
        const say = /cargo/i.test(name) ? "cargo test" : /go\.mod/i.test(name) ? "go test ./..." : /tox/i.test(name) ? "tox" : /mix/i.test(name) ? "mix test" : "swift test";
        found.push({ f, line: 1, text: say, worth: -1, note: `The usual command for a project with a ${name}. The repo doesn't spell it out` });
      }
    }
    const best = found.sort((a, b) => b.worth - a.worth)[0];
    return best ? { quotes: [quote(best.text)], path: best.f.path, lines: [best.line], note: best.note } : null;
  }
  var testCommand = (p) => commandOf(p, "test");
  var IT = String.raw`(?:it|this|that|(?:this|the|your) (?:repo|repository|project|library|lib|package|tool|app|code|codebase|module|framework|plugin|extension|gem|crate|software|thing))`;

  // web/src/lib/contributing-facts.ts
  var OURS = String.raw`(?:pull[- ]?requests?|prs?|merge requests?|contribut\w*|patch(?:es)?|submit\w*|open source policy)`;
  var ASKS = [
    ["agreement", /\b(?:cla|dco|contributor licen[sc]e agreement|developer certificate of origin|sign(?:ed)?[- ]?off)\b/i],
    ["ai", new RegExp(String.raw`^(?=.*\b(?:ai|llms?|chatgpt|copilot|claude|cursor|codex|gemini|ai[- ]generated|vibe[- ]?cod\w+)\b)(?=.*\b(?:${OURS}|ai policy|policy on ai)\b)(?=(?:can|may|am|is|are|do|does|should|what|will|could)\b)`, "i")],
    ["changelog", /\b(?:need|have|should|must|do i|do we|add|write|update|where)\b.*\b(?:change ?log|news ?fragment|news (?:entry|file)|release notes?)\b(?!.*\b(?:latest|last|version)\b)/i],
    ["branch", new RegExp(String.raw`^(?:which|what|from which|against which|to which|on which)\b.*\bbranch\b.*(?:${OURS}|\b(?:target|against|base|start|fork|work|use|branch (?:from|off))\b)|^(?:which|what) (?:is the )?(?:base|target|default|right) branch\b|^(?:where|against what) (?:do|should) (?:i|we) (?:send|open|target|submit) (?:my |a |the )?${OURS}$`, "i")],
    ["oneTest", /\brun\b.*\b(?:single|one|individual|specific|particular|only one|just one)\b.*\btests?\b|\brun\b.*\btests?\b.*\b(?:only|individually|by name|one file|single file)\b/i],
    ["lint", /^(?:how (?:do|can|should) (?:i|we)|how to|what(?:'s| is) the command to) (?:run|use|start|format|lint|check)\b.{0,20}\b(?:lint(?:er|ers|ing)?|formatter|code style|style checks?|pre-?commit|(?:the|my) code)$|^(?:which|what) (?:linter|formatter|code style)\b/i],
    ["permission", /^(?:do|does|will|are|is) (?:they|it|the project|this project|this repo|maintainers|you guys|this) (?:accept\w*|tak(?:e|ing)|want|open to|allow\w*) (?:any |new |outside |external |community )*(?:contribut\w*|pull requests?|prs?)\b|\b(?:why|will|would|what gets|what makes|can) (?:was |did |is )?(?:my |a |the )?(?:pull requests?|prs?)\b.*\bclosed?\b|\b(?:ask|permission|assigned|assign|claim|tell (?:someone|anyone))\b.*\b(?:before|issue|start|work\w*|first)\b|\bjust (?:start|open)\b.*\b(?:issue|pull request|pr)\b/i],
    ["help", /^where (?:can|do|should|could) (?:i|we) (?:ask|get help|get support|go for help|talk|chat|post)\b(?!.*\b(?:config|setting|option|file|key|token)\b)|^(?:how|where) (?:do|can) (?:i|we) (?:get help|contact|reach)\b|^is there (?:a|an) (?:discord|slack|forum|chat|community|mailing list|matrix|gitter|irc)\b/i]
  ];
  var PR_TEMPLATE = /(?:^|\/)pull_request_template(?:\.(?:md|txt))?$|(?:^|\/)pull_request_template\/[^/]+\.md$/i;
  var GUIDE = /(?:^|\/)(?:contributing(?:[_-]guid(?:e|elines))?|contribute|contributor[\w-]*|hacking)(?:\.(?:md|rst|txt|adoc))?$|(?:^|\/)(?:contributing|contributors?)\/[^/]+\.(?:md|rst|txt|adoc)$/i;
  var DEV = /(?:^|\/)(?:develop(?:ment|ing|er)?|dev(?:-guide)?|building|testing)\.(?:md|rst|txt|adoc)$/i;
  var AI_PAGE = /(?:^|\/)(?:ai|llm|genai)[_-]?(?:usage|use|tool|contribution)?s?[_-]?(?:policy|guidelines|rules)\.(?:md|rst|txt)$/i;
  var AGENTS = /^(?:\.github\/)?AGENTS\.md$/i;
  var FOR_PEOPLE = /\b(?:first[- ]time|new) contributors?\b|\b(?:not|never|only) (?:be )?(?:accept\w*|allow\w*|permit\w*)\b|\bwill be (?:closed|blocked|banned|rejected)\b/i;
  var ABOUT_US = /\b(?:contribut\w*|develop(?:ment|ing)|hacking|pull requests?|support|help|community|questions?|contact|chat|getting in touch|feedback|discuss\w*)\b/i;
  var THEIRS = /\b(?:releas(?:e|es|ing)|publish\w*|maintainers?|backport\w*|cherry|triag\w*|governance|for reviewers|merging|committers?)\b/i;
  var NOT = /\b(?:do not|don't|never|must not|should not|shouldn't|no|not allowed|not accept(?:ed|ing)?)\b/i;
  function sentences(f, rank, onlyAbout) {
    const out = [], rows = f.text.split("\n");
    let heading = "", lead = "", code = false, held2 = [];
    const flush = () => {
      if (!held2.length) return;
      let all = "";
      const at = [];
      for (const h of held2) {
        const t = (all ? " " : "") + h.t;
        for (let i = 0; i < t.length; i++) at.push(h.n);
        all += t;
      }
      let from = 0;
      const item = held2[0].item;
      if (!item) lead = /:[*_\s]*$/.test(all) && NOT.test(all) ? all : "";
      for (const m of [...all.matchAll(/(?<!\b(?:e\.g|i\.e|etc|vs|no|St|Dr))[.!?:](?:["'`*)\]]{0,3})(?=\s+(?:["'`*([_]{0,3}[A-Z0-9]))/g)].map((x) => x.index + x[0].length).concat(all.length)) {
        const t = all.slice(from, m).trim();
        if (/\w{2}/.test(t)) out.push({ text: t, line: at[from + (all.slice(from, m).length - all.slice(from, m).trimStart().length)] ?? held2[0].n, path: f.path, heading, rank, code: false, ...item && lead ? { lead } : {} });
        from = m;
      }
      held2 = [];
    };
    const about = () => !onlyAbout || ABOUT_US.test(heading);
    rows.forEach((raw, i) => {
      if (/^\s*(?:```|~~~)/.test(raw)) {
        flush();
        code = !code;
        return;
      }
      const l = raw.replace(/<!--|-->/g, " ");
      if (code) {
        if (l.trim() && about()) out.push({ text: l.trim(), line: i + 1, path: f.path, heading, rank, code: true });
        return;
      }
      const under = /^([=\-~^"'*+#])\1{3,}\s*$/.test(rows[i + 1] ?? "") && /^\S.{1,90}$/.test(l);
      const h = /^\s{0,3}#{1,6}\s+(.+?)\s*#*$/.exec(l)?.[1] ?? /^={1,5} (.+)$/.exec(l)?.[1] ?? (under ? l.trim() : void 0);
      if (h) {
        flush();
        heading = h;
        lead = "";
        if (NOT.test(h) && /\b(?:AI|LLMs?)\b/.test(h)) out.push({ text: h, line: i + 1, path: f.path, heading, rank, code: false });
        return;
      }
      if (!l.trim() || /^([=\-~^"'*+#])\1{3,}\s*$/.test(l.trim()) || /^\s*(?:\.\. |:\w+: |\[[^\]]+\]:\s|\|\s*$)/.test(l)) {
        flush();
        return;
      }
      if (!about()) return;
      const item = /^\s*(?:[-*+]|\d+[.)]|#\.)\s+(?:\[[ xX]\]\s*)?(.*)$/.exec(l) ?? /^\s*>\s?(?:\[!\w+\]\s*)?(.*)$/.exec(l);
      if (/^\s*(?:[-*+]|\d+[.)]|#\.)\s+/.test(l)) flush();
      held2.push({ t: (item?.[1] ?? l).trim(), n: i + 1, item: held2.length ? held2[0].item : /^\s*(?:[-*+]|\d+[.)]|#\.)\s+/.test(l) });
    });
    flush();
    return out;
  }
  var tidy = (t) => t.replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\[([^\]]+)\](?:\([^)]*\)|\[[^\]]*\])/g, "$1").replace(/:(?:[a-z]+:)?[a-z]+:`~?([^`<]+?)(?:\s*<[^>]*>)?`/g, "$1").replace(/`([^`<]+?)\s*<https?:[^>]*>`__?/g, "$1").replace(/``/g, "`").replace(/<(https?:[^>]+)>/g, "$1").replace(/<\/?[a-z][a-z0-9]*(?:\s[^>]*)?\/?>/gi, "").replace(/\s+/g, " ").trim();
  var NAMED = String.raw`(?:the |our |its )?(?:latest |current |default |upstream |project's |repository's )*[\`'"*]{0,3}(?:upstream\/|origin\/)?(main|master|dev|develop|development|next|staging|trunk|unstable|canary|edge|nightly|devel|v?\d+(?:\.\d+)?\.x)(?![\w/-])[\`'"*]{0,3}`;
  var AIMED = new RegExp(String.raw`\b(?:against|target(?:s|ing|ed)?|pull requests? (?:to|on|into)|prs? (?:to|on|into)|merge[ds]? (?:in)?to|submitted to|based (?:on|off(?: of)?))\s+${NAMED}`, "i");
  var CUT = new RegExp(String.raw`\b(?:branch\w*|fork\w*|checkout|start\w*)\b.{0,60}?\b(?:from|off(?: of)?|on(?:to)?)\s+${NAMED}`, "i");
  var FITS = {
    branch: (t) => AIMED.test(t) ? /\b(?:pull requests?|prs?|changes|contributions?|submit\w*|patch\w*|features?|fix\w*)\b/i.test(t) ? 5 : 3 : CUT.test(t) ? 3 : 0,
    agreement: (t, s) => /contributor licen[sc]e agreement|\bI?CLA\b|sign(?:ed)?-off|\bsign off (?:your|all|each|every|commits)\b|\bDCO\b|developer certificate/i.test(t) ? 1 + (/\b(?:must|need|required?|sign|complete|submit|accompanied|agree|accept|please|before|ask(?:ed)?|we use|made under|signed off with|check fails|git commit -s)\b/i.test(t) ? 3 : 0) + (/\b(?:before|must|need|accompanied|required)\b/i.test(t) ? 1 : 0) - (/\b(?:corporate|employer|company|grants?|ensures?)\b/i.test(t) ? 1 : 0) - (/^signed-off-by:/i.test(t) || s.code ? 2 : 0) : 0,
    ai: (t, s) => /\b(?:AI|A\.I\.|LLMs?|ChatGPT|Copilot|agentic|generative|(?:code|coding) agents?)\b/.test(t) && !/\b(?:api key|model|provider|sdk|prompt|server)\b/i.test(t) ? 1 + (/\b(?:welcome|disclos\w*|not accept\w*|must|allow\w*|prohibit\w*|responsib\w*|ban\w*|do not|don't|never|reject\w*|close[ds]?|used|using|own|understand|not permitted|policy)\b/i.test(t) ? 3 : 0) + (/\b(?:AI|LLM)\b/.test(s.heading) ? 1 : 0) + (/\b(?:welcome|disclosed?|not accept(?:ed)?|prohibit(?:ed)?|bann?(?:ed)?|not allow(?:ed)?|allowed|do not submit)\b/i.test(t) ? 2 : 0) + (/\b(?:do not|don't|never) use (?:any )?(?:AI|LLM)/i.test(t) && !/\bif\b/i.test(t) ? 3 : 0) + (AI_PAGE.test(s.path) ? 2 : 0) + (/\b(?:pull requests?|PRs?|issues?)\b.{0,90}\bonly\b.{0,40}\b(?:accepted|approved|assigned|triaged)\b|\bonly\b.{0,40}\b(?:accepted|approved|assigned) issues?\b/i.test(t) ? 7 : 0) - (/^\W*no AI\b/i.test(t) ? 4 : 0) - (/^\W*(?:please )?(?:see|read|refer to|check)\b.{0,60}\b(?:policy|guidelines)\b/i.test(t) ? 4 : 0) : 0,
    permission: (t) => {
      const work = /\b(?:issues?|work\w*|cod(?:e|ing)|start\w*|pull requests?|prs?|chang\w*|features?|implement\w*|fix\w*)\b/i.test(t);
      if (!work) return 0;
      if (/\b(?:do(?:n't| not) need|no need|not necessary|needn't|not required|without)\b.{0,40}\b(?:ask\w*|permission|assign\w*|claim\w*|wait\w*)\b/i.test(t)) return 7;
      if (/\bI(?:'m| am| was| have been) assigned to\b.{0,20}\bissue\b/i.test(t)) return 6;
      if (/\b(?:claim|assign(?:ed)?|comment on)\b.{0,50}\b(?:issue|it|yourself|you|before)\b/i.test(t) && /\b(?:before|please|should|must|only|need)\b/i.test(t)) return 5;
      if (/\b(?:before|first|prior to)\b/i.test(t) && /\b(?:open(?:ing)?|creat(?:e|ing)|fil(?:e|ing)|rais(?:e|ing)|start(?:ing)?)\s+(?:(?:an?|the|new|github)\s+)*(?:issue|discussion|ticket)\b|\bdiscuss(?:ed)?\b(?! board)|\bask\b(?! you)/i.test(t) && !/\bquestion\b|\bautomatically\b|\bbefore (?:you )?(?:creat|open|submit|fil)\w* (?:an? |the )?(?:new )?issue\b/i.test(t)) return 4;
      return 0;
    },
    changelog: (t) => /\b(?:change ?logs?|changes\.(?:md|rst|txt)|news ?fragments?|towncrier|changesets?|news (?:entry|file)|news\.(?:rst|md))\b/i.test(t) && /\b(?:add|write|creat\w*|updat\w*|includ\w*|entry|run|new|note)\b/i.test(t) && !/\b(?:release|generates?|generated|automatic\w*|tag)\b/i.test(t) ? 3 + (/\b(?:must|should|please|need|required|for (?:every|any|each)|don't|do not)\b/i.test(t) ? 1 : 0) + (/\bentry|fragment|changeset\b/i.test(t) ? 1 : 0) : 0,
    help: (t) => /\b(?:discord|slack|github discussions|discussions? (?:page|board|tab|forum)|discussions(?= (?:for|to)\b)|mailing list|forums?|(?<!\b(?:support|compatibility|version|test|build|ci|feature) )matrix(?!\s+(?:of|build|strategy|job))|zulip ?chat|gitter|keybase|irc|telegram|google groups?|subreddit|chat room|office hours)\b|\bStack ?Overflow\b|\bstackoverflow\.com|\/discussions\b/i.test(t.replace(/\bstack overflow\b/g, "")) && /\b(?:questions?|help|ask|support|join|chat|talk|discuss|community|reach|contact|stuck|hang out|find us)\b/i.test(t) ? 3 + (/\b(?:questions?|help|ask|stuck|support)\b/i.test(t) ? 2 : 0) - (t.length > 260 ? 1 : 0) : 0
  };
  var SILENT = {
    branch: "names one. GitHub points a pull request at the project's default branch by itself, which is right unless a maintainer says otherwise.",
    agreement: "asks for one. Where a project needs it, a bot usually comments on your first pull request with the link.",
    ai: "mentions it. Ask in the issue before you open the pull request, and say what you used.",
    permission: "says. One short comment on the issue, with what you plan to do, is enough.",
    changelog: "asks for one. Look at a recently merged pull request to see whether it added a line.",
    help: "gives a place to ask. Open an issue and say it's a question.",
    lint: "gives a command. Look at what runs in the project's checks on a recent pull request.",
    oneTest: "shows it, and we couldn't tell which test tool it uses."
  };
  var LINTS = /(?:^|[\s;&|(])((?:(?:uv run|poetry run|pipenv run|hatch run|bundle exec|python3? -m|npx|just|make|\.\/)\s*)?(?:(?:npm|pnpm|yarn|bun) (?:run )?(?:lint|format|fmt|check:?\w*)[\w:-]*|(?<=(?:make|just) )(?:lint|format|fmt|style|check-style)[\w-]*|(?:\.\/)?(?:tools|scripts|bin|script)\/lint[\w.-]*|ruff (?:check|format)|flake8|black |eslint|prettier|biome|pre-commit run|lefthook run|tox -e (?:lint|pre-commit|style|flake8)\w*|nox -s lint\w*|cargo (?:fmt|clippy)|golangci-lint run|gofmt|go vet|(?:rake )?rubocop|gradlew? (?:spotless\w*|ktlint\w*|detekt|checkstyle\w*)|mvnw? \w*spotless[\w:]*|clang-format|dotnet format|mix format|swiftlint|phpcs|composer (?:run )?(?:lint|cs)[\w:-]*)[^`\n]*)/;
  var ONE = /(?:::\w|(?:^|\s)-k\s|\s-run[= ]\S|\s--?t(?:ests?|estNamePattern)?[= ]\S|--filter|-E ['"]|\btest\s+[\w/.-]+[/.]\w|pytest\s+\S*\.\w|go test \.?\/?\w+\/|cargo test (?!-)\w|<\S*(?:test|file|name|path)\S*>|\/<\w+>\/|\/\.\.\.(?:\s|$)|TEST=|test[_-]?(?:name|file)\b|\w+_test\.\w+|\.test\.\w+|\.spec\.\w+|\[\w+\])/i;
  var RUNS = /^(?:[A-Z_]+=(?:"[^"]*"|(?!")\S+)\s+)*(?:cd \S+ && )?(?:(?:uv run|poetry run|pipenv run|hatch run|bundle exec|python3? -m|npx|sudo|\.\/(?:\w+\/)*|tools\/|vendor\/bin\/)\s*)?(?:pytest|tox|nox|unittest|jest|vitest|mocha|(?:npm|pnpm|yarn|bun) (?:run )?test\w*|go test|cargo (?:nextest run|test)|gradlew? \S*test|mvnw? \S*test|dotnet test|rspec|rake (?:test|spec)|ctest|phpunit|mix test|swift test|make \S*test(?:[-_](?:units?|all|python|py)[\w-]*)?|runtests|test-(?:backend|js))(?![-:]|\w*\.dev)(?=[\s\w]|$)/i;
  var ONE_BY_TOOL = [
    [/\bpytest\b/, "pytest path/to/test_file.py::test_name", "pytest"],
    [/\bcargo\b/, "cargo test part_of_the_test_name", "Cargo"],
    [/\bgo test\b/, "go test ./path/to/package -run TestName", "Go"],
    [/\bdotnet test\b/, "dotnet test --filter TestName", "dotnet"],
    [/\bgradlew?\b/, './gradlew test --tests "ClassName.testName"', "Gradle"],
    [/\bmvnw?\b/, "mvn test -Dtest=ClassName#testName", "Maven"],
    [/\brspec\b/, "bundle exec rspec spec/path_spec.rb:42", "RSpec"],
    [/\bctest\b/, "ctest -R part_of_the_test_name", "CTest"],
    [/\bphpunit\b/, "vendor/bin/phpunit --filter testName", "PHPUnit"],
    [/\bmix test\b/, "mix test test/path_test.exs:42", "Mix"],
    [/\bswift test\b/, "swift test --filter TestName", "Swift"]
  ];
  var SHUT = /\b(?:not|no longer|don't|do not|aren't|isn't|cannot|can't)\b[^.;]{0,30}\b(?:accept\w*|tak(?:e|ing)|open to|merg(?:e|ing))\b[^.;]{0,24}\b(?:contributions|pull requests|prs)\b(?!\s*(?:for|that|which|without|to|if|unless|with|from|containing|until|adding|on|in|of|or|related|against|based|generated|made|written)\b)|\bpull requests (?:are|is) (?:temporarily |currently )?(?:turned off|disabled|closed to)\b/i;
  var CLOSES = /\b(?:(?:will|may|are|is|be|get|gets) (?:be )?(?:automatically |immediately )?(?:closed|rejected)\b|automatically closed|closed (?:automatically|without review|immediately))/i;
  var STEP = /\b(?:link\w*|reference\w*|associated)\b[^.]{0,60}\bissues?\b|\b(?:assigned|vouch\w*|approved issue|accepted issue|triaged|label(?:l?ed)?)\b|\bwithout (?:an? |prior |any )?(?:\w+ )?(?:issue|approval|discussion)\b|\bno (?:previous|prior) discussion\b|\bissue you can't work on\b|\bfrom (?:anyone|anybody|everyone|everybody) else\b/i;
  var CARRIES = /\bissues? (?:must|needs? to|has to|have to) (?:already )?(?:be open and )?(?:carry|have|bear) (?:an? |the )?[`"“]([^`"”]{2,40})[`"”] label\b/i;
  function gateOf(docs) {
    const files = docs.filter((f) => GUIDE.test(f.path) || PR_TEMPLATE.test(f.path) || /^readme/i.test(f.path) || AGENTS.test(f.path));
    const says = files.flatMap((f) => sentences(f, GUIDE.test(f.path) ? f.path.split("/").length : 9, /^readme/i.test(f.path))).filter((s) => !s.code && s.text.length < 420 && !THEIRS.test(s.heading));
    const pick = (kind, hits) => {
      const s = [...hits].sort((a, b) => a.rank - b.rank || a.line - b.line)[0];
      if (!s) return null;
      const at = says.indexOf(s), why2 = kind === "step" && !CARRIES.test(tidy(s.text)) ? says.slice(Math.max(0, at - 3), at).filter((b) => b.path === s.path && s.line - b.line < 7 && /\b(?:must|unless|only)\b/i.test(b.text) && /\bissues?\b|\bpull requests?\b|\bPRs?\b/i.test(b.text)).at(-1) : void 0;
      return { kind, text: tidy(why2 ? `${why2.text} ${s.text}` : s.text), path: s.path, lines: why2 && why2.line !== s.line ? [why2.line, s.line] : [s.line] };
    };
    return pick("shut", says.filter((s) => !s.lead && SHUT.test(tidy(s.text)) && /\b(?:we|we're|project|repo|repository|pull requests are)\b/i.test(s.text) && !/\b(?:if|unless|until|when|issues?|branch|backports?)\b|^\W*see\b/i.test(tidy(s.text)))) ?? pick("step", says.filter((s) => {
      const t = tidy(s.text);
      return CLOSES.test(t) && STEP.test(t) && /\b(?:pull requests?|prs?)\b/i.test(t) && !/^\||\b(?:stale|inactiv\w*|abandon\w*|no response|days?|weeks?|AI|LLMs?|is merged|gets merged)\b/i.test(t);
    })) ?? pick("step", says.filter((s) => {
      const t = tidy(s.text);
      return CARRIES.test(t) && /\b(?:linked issue|pull requests?|prs?|accept a contribution)\b/i.test(t);
    }));
  }
  var LABELS = String.raw`((?:[\w:*./-]+|and|or|,|\s)+?)`;
  var CLOSED_WITH = new RegExp(String.raw`\bissues? (?:that (?:has|have|is|are) |labell?ed |tagged )?(?:with |marked )?(?:an? |the |any )${LABELS}\s*labels?\b`, "i");
  var MUST_HAVE = new RegExp(String.raw`\bissues? (?:must|needs? to|has to|have to) (?:already )?(?:carry|have|bear|be given) (?:an? |the )?${LABELS}\s*label\b`, "i");
  var LINKED_TO = /\b(?:linked to|link(?:s|ing)? to|reference[sd]?|referencing|without|against)\s+(?:an? |the )(?:(?:linked|existing|open) )?(?!(?:linked|existing|open|related|corresponding|associated|github)\b)([\w:.-]+) issues?\b/i;
  var labelNames = (m) => (m?.[1] ?? "").split(/\s*(?:,|\bor\b|\band\b)\s*/i).map((n) => n.trim().toLowerCase()).filter((n) => n.length > 1 && !/\s/.test(n));
  function labelRule(gate) {
    if (gate?.kind !== "step") return { closes: [], needs: [] };
    const carries = CARRIES.exec(gate.text)?.[1]?.trim().toLowerCase();
    if (carries) return { closes: [], needs: [carries], ...CLOSES.test(gate.text) ? {} : { asks: true } };
    const text = gate.text.replace(/["'“”`]/g, ""), sentences2 = text.split(/(?<=\.)\s+/);
    const unlinked = sentences2.find((s) => CLOSES.test(s) && /\b(?:not|(?:are|is|do|does|have|has)n'?t|without|unless)\b/i.test(s) && LINKED_TO.test(s)), needs2 = [...labelNames(MUST_HAVE.exec(text)), ...labelNames(unlinked ? LINKED_TO.exec(unlinked) : null)];
    const closing = sentences2.find((s) => CLOSES.test(s) && !/\b(?:without|missing|lacks?|don't|doesn't|not)\b/i.test(s));
    return { closes: closing ? labelNames(CLOSED_WITH.exec(closing)) : [], needs: needs2 };
  }
  var hasLabel = (labels, name) => labels.some((l) => /[:*]$/.test(name) ? l.toLowerCase().startsWith(name.replace(/\*$/, "")) : l.toLowerCase() === name);
  function barredBy(rule, labels, all) {
    const bad = labels.find((l) => rule.closes.some((n) => hasLabel([l], n)));
    if (bad) return `Labelled ${bad}, and this project closes pull requests for those. It can be fixed once a maintainer has sorted it.`;
    const need = rule.needs.filter((n) => hasLabel(all, n));
    return need.length && !need.some((n) => hasLabel(labels, n)) ? `It doesn't have the ${need.join(" or ")} label yet, and this project ${rule.asks ? "only takes" : "closes"} pull requests for issues ${rule.asks ? "that have it. Ask for it in the issue first" : "without it"}.` : void 0;
  }
  var FORM_BARS = /\b(?:community|external|outside|third[- ]party) (?:PRs?|pull requests?|contributions?)\b[^.\n]{0,60}\b(?:closed|not accepted|rejected|not (?:be )?(?:merged|reviewed))\b/i;
  function barredByForm(body) {
    const said2 = (body ?? "").split("\n").find((l) => FORM_BARS.test(l) && !/^\s*[-*]\s*\[ \]/.test(l));
    return said2 ? `The project's own issue form says so: “${said2.replace(/^\s*[-*]\s*(?:\[[xX]\]\s*)?/, "").trim()}”` : void 0;
  }
  var WITHOUT = new RegExp(String.raw`\b(?:don't|do not|never|please avoid)\b[^.]{0,30}\b(?:PR|pull requests?|work|start\w*)\b[^.]{0,30}\bissues? (?:without|that (?:don't|do not|doesn't) have|not label\w* (?:with )?)\s*(?:an? |the )?([^.]{2,60}?)\s*labels?\b`, "i");
  var BEFORE = [
    /\b(?:a )?maintainers? (?:will )?(?:then )?assigns? (?:it|the issue|them) to you\b|\b(?:must|need to|have to|should) be assigned\b|\bonly (?:work on|open|submit)\b[^.]{0,60}\bassigned\b/i,
    /\bwait for (?:a |the )?maintainers?(?:'s)? (?:to )?(?:approv\w*|assign\w*|confirm\w*|go[- ]ahead)\b(?![^.]*\bnot\b)/i,
    /\breview (?:from|by) another contributor\b|\breview (?:someone|somebody) else's (?:pull request|PR)\b/i,
    /\b(?:at most|no more than|up to|keep to|limit\w* to|maximum of) \w+ open (?:pull requests?|PRs?)\b|\bone open (?:pull request|PR) at a time\b/i,
    /\b(?:say|explain|describe)\b[^.]{0,90}\bin your own words\b/i,
    /\bcommits? (?:must|need to|have to|should) be (?:\w+ )?(?:signed|verified)(?! off)\b|\b(?:GPG|SSH)[- ]sign\w*|\bverified signature/i
  ];
  var FREE = /\b(?:do not|don't) (?:need|have to)\b[^.]{0,30}\b(?:permission|assign\w*|approval)\b/i;
  function claimingOf(docs) {
    const says = docs.filter((f) => GUIDE.test(f.path)).flatMap((f) => sentences(f, 1, false)).filter((s) => !s.code && s.text.length < 420 && !THEIRS.test(s.heading));
    const plain2 = says.map((s) => ({ s, t: tidy(s.text).replace(/\*\*/g, "").replace(/[\u2018\u2019]/g, "'") }));
    const label = plain2.map(({ t }) => WITHOUT.exec(t.replace(/`/g, ""))?.[1]).find(Boolean)?.trim().toLowerCase() ?? null;
    const rules = [];
    for (const is of [WITHOUT, ...BEFORE]) {
      if (is === BEFORE[1] && label) continue;
      const hit = plain2.find(({ t }) => is.test(t.replace(/`/g, "")) && !FREE.test(t));
      if (hit && !rules.some((r) => r.line === hit.s.line)) rules.push({ text: hit.t.replace(/`/g, ""), path: hit.s.path, line: hit.s.line });
    }
    return { rules, label, free: !label && plain2.some(({ t }) => FREE.test(t)) };
  }
  function askFirstFor(c, labels, all) {
    const same = (l) => l.toLowerCase().replace(/[-_]/g, " ") === c.label.replace(/[-_]/g, " ");
    return c.label && all.some(same) && !labels.some(same) ? `It doesn't have the ${c.label} label, and this project wants a maintainer's yes before a pull request for those.` : void 0;
  }
  var LINK = /<[\w./]*:|<https?:/;
  var ONLY_DOCS = /\b(?:tox|nox)\b.*\s-[es]\s*(?!(?:py|test|unit)[\w.-]*\s*$)\S+\s*$/;
  var WHOLE = (c) => c.replace(/^((?:[^\s=]+=\S+\s+)*make\s[\w-]*test[\w-]*)(?:\s+[A-Z_]+=\S*)+$/, "$1");
  var BARE = /^(?:vitest|jest|mocha)\b/;
  function testCommandIn(docs, guess = null) {
    const says = docs.filter((f) => GUIDE.test(f.path)).flatMap((f) => sentences(f, 1, false)).filter((s) => !THEIRS.test(s.heading));
    const cmds = says.flatMap((s) => s.code ? [s.text.replace(/^[$>]\s*/, "")] : [...s.text.matchAll(/`([^`]+)`/g)].map((m) => m[1])).map((c) => c.replace(/\s+#.*$/, "").trim());
    const runs = cmds.map(WHOLE).filter((c) => !(BARE.test(c) && guess) && c.length < 110 && RUNS.test(c) && !ONE.test(c) && !LINK.test(c) && !ONLY_DOCS.test(c)), tool = guess?.split(" ")[0];
    return (/^(?:make|just|tox|nox)\b/.test(runs[0] ?? "") ? runs[0] : runs.find((c) => tool && c.split(/\s+/).includes(tool)) ?? runs[0]) ?? null;
  }
  function ruleOf(docs, project, rule) {
    const all = new Map([...docs, ...project?.files ?? []].map((f) => [f.path, f])), rankOf = (p) => GUIDE.test(p) ? 1 + p.split("/").length : rule === "ai" && AI_PAGE.test(p) ? 0 : rule === "ai" && AGENTS.test(p) ? 6 : PR_TEMPLATE.test(p) ? rule === "ai" || rule === "changelog" || rule === "agreement" ? 5 : 9 : DEV.test(p) ? 7 : /^readme/i.test(p) ? 8 : 99;
    const files = [...all.values()].filter((f) => rankOf(f.path) < 99), says = files.flatMap((f) => sentences(f, rankOf(f.path), /^readme/i.test(f.path) && rule !== "help"));
    if (rule === "permission") {
      const gate = gateOf([...all.values()]);
      if (gate) return { quotes: [{ heading: null, text: gate.text }], path: gate.path, lines: gate.lines, note: gate.kind === "shut" ? "So an issue is the way to help here, not a pull request" : "Do that first, even for a small fix" };
    }
    const found = (s, text = tidy(s.lead ? `${s.lead} ${s.text}` : s.text)) => ({ quotes: [{ heading: null, text }], path: s.path, lines: [s.line] });
    const guide = files.find((f) => GUIDE.test(f.path)), away = guide && guide.text.length < 1500 ? /https?:\/\/[^\s)>\]"']*contribut[^\s)>\]"']*/i.exec(guide.text)?.[0] : void 0;
    const silent = () => ({ quotes: [], path: null, lines: [], note: away ? `Its contribution guide is somewhere else, and may say: ${away}` : `${guide ? "Nothing in its contribution guide" : `It has no contribution guide, and nothing in its ${files.some((f) => PR_TEMPLATE.test(f.path)) ? "pull request template" : "README"}`} ${SILENT[rule]}` });
    if (rule === "lint" || rule === "oneTest") {
      const cmds = says.flatMap((s) => (s.code ? [s.text.replace(/^[$>]\s*/, "")] : [...s.text.matchAll(/`{1,2}([^`]+)`{1,2}/g)].map((m) => m[1])).map((c) => ({ s, c: c.replace(/\s+#.*$/, "").trim() }))).filter(({ c, s }) => c.length < 110 && !THEIRS.test(s.heading));
      const hits = rule === "lint" ? cmds.flatMap(({ s, c }) => {
        const m = LINTS.exec(c)?.[1]?.trim();
        return m && !/install/.test(m) ? [{ s, c: /^\S*(?:cd |&&)/.test(c) ? c : m, worth: 5 + (/lint/i.test(m) ? 2 : 0) + (/lint|style|format/i.test(s.heading) ? 1 : 0) }] : [];
      }) : cmds.filter(({ c }) => RUNS.test(c) && ONE.test(c) && !/<(?:https?:|\w+:)|\s--$/.test(c)).map((x) => ({ ...x, worth: 5 + (/\b(?:single|one|specific|individual|particular|subset|only)\b/i.test(says.find((y) => y.path === x.s.path && !y.code && x.s.line - y.line >= 0 && x.s.line - y.line < 6)?.text ?? "") ? 2 : 0) + (/test/i.test(x.s.heading) ? 1 : 0) }));
      const best2 = hits.sort((a, b) => b.worth - a.worth || a.s.rank - b.s.rank || a.s.line - b.s.line)[0];
      if (best2) return found(best2.s, best2.c);
      if (rule === "lint") {
        for (const f of project?.files ?? []) {
          if (/^package\.json$/.test(f.path)) {
            const n = f.text.split("\n").findIndex((l) => /^\s*"lint"\s*:/.test(l));
            if (n >= 0) return { quotes: [{ heading: null, text: `${project.tree.some((t) => t.path === "pnpm-lock.yaml") ? "pnpm" : project.tree.some((t) => t.path === "yarn.lock") ? "yarn" : "npm run"} lint` }], path: f.path, lines: [n + 1], note: "From its scripts. The guide doesn't mention it" };
          }
          if (/^makefile$/i.test(f.path)) {
            const n = f.text.split("\n").findIndex((l) => /^(?:lint|format|fmt|style)\s*:/.test(l));
            if (n >= 0) return { quotes: [{ heading: null, text: `make ${f.text.split("\n")[n].split(":")[0].trim()}` }], path: f.path, lines: [n + 1], note: "From its Makefile. The guide doesn't mention it" };
          }
        }
        if (project?.tree.some((t) => t.path === ".pre-commit-config.yaml")) return { quotes: [{ heading: null, text: "pre-commit run --all-files" }], path: ".pre-commit-config.yaml", lines: [1], note: "It has a pre-commit setup, and this runs all of it. The guide doesn't mention it" };
        return silent();
      }
      const suite = project && testCommand(project)?.quotes[0]?.text, has = (n) => project?.tree.some((t) => n.test(t.path)), main = project && languages(project.tree).shares[0]?.name, tool = suite && ONE_BY_TOOL.find(([is]) => is.test(suite)) || ONE_BY_TOOL.find(([is]) => cmds.some(({ c }) => RUNS.test(c) && is.test(c))) || ONE_BY_TOOL.find(([, , t]) => t === "Go" && main === "Go" && has(/^go\.mod$/) || t === "Cargo" && main === "Rust" && has(/^Cargo\.toml$/)) || ONE_BY_TOOL.find(([, , t]) => t === "Go" && has(/^go\.mod$/) || t === "Cargo" && has(/^Cargo\.toml$/) || t === "Gradle" && has(/^gradlew$/) || t === "Maven" && has(/^pom\.xml$/) || t === "dotnet" && has(/^[^/]+\.(?:sln|slnx)$/));
      return tool ? { quotes: [{ heading: null, text: tool[1] }], path: null, lines: [], note: `The docs don't show it. It tests with ${tool[2]}, and this is how ${tool[2]} runs one` } : silent();
    }
    const best = says.filter((s) => (!AGENTS.test(s.path) || FOR_PEOPLE.test(s.text)) && !THEIRS.test(s.heading) && s.text.length < 420 && (!s.code || rule === "agreement")).map((s) => ({ s, worth: rule === "help" ? (tidy(s.text).match(/[a-z]{2,}/gi)?.length ?? 0) > 1 ? FITS.help(s.text, s) : 0 : FITS[rule](tidy(s.lead ? `${s.lead} ${s.text}` : s.text), s) })).filter((x) => x.worth >= 3).sort((a, b) => b.worth - a.worth || a.s.rank - b.s.rank || a.s.line - b.s.line)[0];
    if (!best) return silent();
    const next = rule === "branch" && AIMED.test(tidy(best.s.text)) ? says[says.indexOf(best.s) + 1] : void 0;
    return next && next.path === best.s.path && next.line - best.s.line < 3 && (AIMED.exec(tidy(next.text))?.[1] ?? AIMED.exec(tidy(best.s.text))[1]) !== AIMED.exec(tidy(best.s.text))[1] ? { ...found(best.s, `${tidy(best.s.text)} ${tidy(next.text)}`), lines: [.../* @__PURE__ */ new Set([best.s.line, next.line])] } : found(best.s);
  }

  // web/src/lib/landing-repo.ts
  var NOT_OWNERS = /^(?:orgs|topics|features|settings|marketplace|sponsors|collections|trending|explore|notifications|search|login|join|about|pricing|apps|users|enterprise|customer-stories|security|readme|new|codespaces|issues|pulls|stars)$/i;
  function repoFrom(text) {
    const t = text.replace(/[\u200b-\u200d\ufeff]/g, "").trim();
    const link = /(?:\b(?:www|m)\.)?\b(?:github\.(?:com|dev)[/:]|raw\.githubusercontent\.com\/|api\.github\.com\/repos\/)([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+)/i.exec(t);
    const m = link ?? /^(?:gh repo clone\s+)?["'`<(]?\/?([A-Za-z0-9-]+)\s?\/\s?([A-Za-z0-9._-]+)(?:[/?#][^\s]*)?["'`>)]?[,;:!?]*$/.exec(t);
    if (!m) return null;
    const owner = m[1], name = m[2].replace(/\.git$/i, "").replace(/\.+$/, "");
    return name && name.length <= 100 && /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(owner) && !NOT_OWNERS.test(owner) ? `${owner}/${name}` : null;
  }

  // web/src/lib/rag/text.ts
  var ASCII_TOKEN = /[a-z0-9]+/g;
  var TOKEN_PATTERN = /[\p{L}\p{N}][\p{L}\p{N}\p{M}]*/gu;
  var QUERY_STOPWORDS = /* @__PURE__ */ new Set([
    "the",
    "and",
    "for",
    "you",
    "with",
    "from",
    "that",
    "this",
    "what",
    "how",
    "why",
    "are",
    "was",
    "were",
    "into",
    "your",
    "a",
    "an",
    "of",
    "to",
    "in",
    "on",
    "or",
    "do",
    "does",
    "did",
    "is",
    "it",
    "as",
    "be",
    "by",
    "if",
    "not",
    "can",
    "should",
    "would",
    "could",
    "when",
    "which",
    "who",
    "whom",
    "been",
    "have",
    "has",
    "had",
    "will",
    "just",
    "about",
    "than",
    "then",
    "also",
    "only",
    "over",
    "after",
    "before",
    "between",
    "same",
    "each",
    "other",
    "more",
    "most",
    "such",
    "very",
    "right",
    "me",
    "my",
    "we",
    "our",
    "i",
    "explain",
    "describe",
    "tell",
    "show",
    "work",
    "works",
    "please",
    "thanks"
  ]);
  var GENERIC_OPS_TERMS = new Set(
    [
      "node",
      "nodes",
      "memory",
      "cpu",
      "cpus",
      "ram",
      "resource",
      "resources",
      "server",
      "servers",
      "service",
      "services",
      "guide",
      "runbook",
      "error",
      "errors",
      "issue",
      "issues",
      "use",
      "using",
      "used",
      "handle",
      "handling",
      "system",
      "systems",
      "process",
      "limit",
      "limits",
      "timeout",
      "timeouts",
      "request",
      "requests",
      "cluster",
      "host",
      "free",
      "enough",
      "individual",
      "aggregate",
      "pattern",
      "failure",
      "failures"
    ].map(stemToken)
  );
  function tokenize(text) {
    if (!/[\u0080-\uFFFF]/.test(text)) return text.toLowerCase().match(ASCII_TOKEN) ?? [];
    const runs = text.normalize("NFC").toLowerCase().match(TOKEN_PATTERN) ?? [];
    return UNSPACED.test(text) ? runs.flatMap(wordsInRun) : runs;
  }
  var UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
  var segmenter;
  function wordsInRun(run) {
    if (!UNSPACED.test(run)) return [run];
    if (segmenter === void 0) segmenter = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter("zh", { granularity: "word" }) : null;
    if (!segmenter) return pairs([...run]);
    const out = [];
    let loose = [];
    for (const { segment } of segmenter.segment(run)) {
      if ([...segment].length === 1) {
        loose.push(segment);
        continue;
      }
      out.push(...pairs(loose), segment);
      loose = [];
    }
    return [...out, ...pairs(loose)];
  }
  var pairs = (chars) => chars.length < 3 ? chars.length ? [chars.join("")] : [] : chars.slice(1).map((c, i) => chars[i] + c);
  var ASKING = new Set("请问 如何 怎么 怎样 怎麼 什么 什麼 哪里 哪儿 哪个 哪些 为什么 是否 可以 能否 能够 需要 我们 你们 他们 这个 那个 这里 一个 没有 有没有 多少 多久 时候 です ます ください する して した され から まで こと もの これ それ どこ どう どの どれ いつ なに 何 どうやって どのように 方法 できます でき ますか です か".split(" "));
  function stemToken(token) {
    if (token.length < 5 || token === "windows") return token;
    if (token.endsWith("ing") && token.length > 6) return token.slice(0, -3);
    if (token.endsWith("ers") && token.length > 6) return token.slice(0, -1);
    if (token.endsWith("ies") && token.length > 5) return `${token.slice(0, -3)}y`;
    if (token.endsWith("es") && token.length > 5) return token.slice(0, -2);
    if (token.endsWith("ed") && token.length > 5) {
      const minusD = token.slice(0, -1);
      if (minusD.endsWith("e")) return minusD;
      return token.slice(0, -2);
    }
    if (token.endsWith("s") && !token.endsWith("ss") && token.length > 4) return token.slice(0, -1);
    return token;
  }
  function contentToken(token) {
    return token.length > 1 && !QUERY_STOPWORDS.has(token) && !ASKING.has(token) ? stemToken(token) : null;
  }
  function contentTokens(text) {
    const out = [];
    for (const token of tokenize(text)) {
      const word = contentToken(token);
      if (word !== null) out.push(word);
    }
    return out;
  }

  // web/src/lib/rag/bm25.ts
  var BM25Index = class _BM25Index {
    static K1 = 1.5;
    static B = 0.75;
    /** Passages given, including empty ones: what document frequency is out of. */
    size;
    ids = [];
    /** Per passage: k1 * (1 - b + b * length / average length). */
    norms;
    terms = /* @__PURE__ */ new Map();
    /** Postings of term t are at starts[t] up to starts[t + 1]. */
    starts;
    docs;
    counts;
    constructor(chunks) {
      this.size = chunks.length;
      const lengths = [], df = [], lastDoc = [], lastAt = [];
      const seenTerm = [], seenDoc = [], seenCount = [];
      const spelled = /* @__PURE__ */ new Map();
      let total = 0;
      for (const chunk of chunks) {
        const doc = this.ids.length;
        let length = 0;
        for (const token of tokenize(chunk.text)) {
          let t = spelled.get(token);
          if (t === void 0) {
            const word = contentToken(token);
            t = word === null ? -1 : this.terms.get(word);
            if (t === void 0) {
              t = this.terms.size;
              this.terms.set(word, t);
              df.push(0);
              lastDoc.push(-1);
              lastAt.push(0);
            }
            spelled.set(token, t);
          }
          if (t < 0) continue;
          length++;
          if (lastDoc[t] === doc) {
            seenCount[lastAt[t]]++;
            continue;
          }
          lastDoc[t] = doc;
          lastAt[t] = seenTerm.length;
          df[t]++;
          seenTerm.push(t);
          seenDoc.push(doc);
          seenCount.push(1);
        }
        if (length) {
          this.ids.push(chunk.id);
          lengths.push(length);
          total += length;
        }
      }
      this.starts = new Uint32Array(df.length + 1);
      for (let t = 0; t < df.length; t++) this.starts[t + 1] = this.starts[t] + df[t];
      const next = this.starts.slice();
      this.docs = new Uint32Array(seenTerm.length);
      this.counts = new Uint32Array(seenTerm.length);
      for (let i = 0; i < seenTerm.length; i++) {
        const at = next[seenTerm[i]]++;
        this.docs[at] = seenDoc[i];
        this.counts[at] = seenCount[i];
      }
      const average = total / Math.max(1, lengths.length);
      this.norms = Float64Array.from(lengths, (n) => _BM25Index.K1 * (1 - _BM25Index.B + _BM25Index.B * n / average));
    }
    /** Every term with the number of passages it is in, in the order first met. */
    *frequencies() {
      for (const [term, t] of this.terms) yield [term, this.starts[t + 1] - this.starts[t]];
    }
    search(query, topK) {
      const n = this.ids.length, scores = /* @__PURE__ */ new Map();
      for (const term of contentTokens(query)) {
        const t = this.terms.get(term);
        if (t === void 0) continue;
        const from = this.starts[t], to = this.starts[t + 1], df = to - from;
        const idf = Math.log(1 + (n - df + 0.5) / (df + 0.5));
        for (let i = from; i < to; i++) {
          const doc = this.docs[i], count2 = this.counts[i];
          scores.set(doc, (scores.get(doc) ?? 0) + idf * (count2 * (_BM25Index.K1 + 1) / (count2 + this.norms[doc])));
        }
      }
      return [...scores].filter(([, s]) => s > 0).sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, topK).map(([doc, score]) => ({ id: this.ids[doc], score }));
    }
  };

  // web/src/lib/rag/issue-claims.ts
  var CLAIM_DAYS = 30;
  var DO = String.raw`(?:work(?:ing)?|continue working|start(?:ing)? work(?:ing)?) on|(?:take|taking|pick|picking)(?! (?:a (?:look|closer|step)|part|note|into|place|advantage|the (?:time|opportunity)|this opportunity))|tackl(?:e|ing)|handl(?:e|ing)|solv(?:e|ing)|(?:give|giving) (?:it|this|that) a (?:try|shot|go)|contribut(?:e|ing) to th(?:is|e) (?:issue|one)`;
  var MAKE = String.raw`(?:(?:open|submit|send|rais|prepar|creat|mak)(?:e|ing)?|put(?:ting)? (?:up|together)) (?:(?:a|an|the|my|small|quick|draft|focused) )*(?:PR|pull request|patch|fix)\b|(?:fix|implement)(?:ing)? (?:this|it|that)\b|(?:investigat|prototyp)(?:e|ing)\b(?![^.!?\n]{0,60}\b(?:if|once|when) (?:you|someone|anyone)\b)`;
  var claims = (DO2) => [
    new RegExp(String.raw`\bi(?:'d| would)? (?:really |also |still |just )?(?:like|love|want|wanted|wish|be (?:happy|glad|interested|willing|keen)) (?:to |in )(?:\w+ (?:and|or) )?(?:${DO2})\b`, "i"),
    new RegExp(String.raw`(?:^|[.!,\n]\s*|\bi(?:'m| am)? (?:\w+ )?)(?:really |very )?(?:interested in|happy to|willing to|glad to|keen to|planning to|going to) (?:${DO2})\b`, "i"),
    new RegExp(String.raw`\bi(?:'ll| will) (?:\w+ (?:and|or) )?(?:${DO2})\b`, "i"),
    new RegExp(String.raw`\b(?:can|could|may|shall) i (?:please |still |also )?(?:${DO2}|(?:be|get) (?:please )?assigned|have (?:this|it))\b`, "i"),
    /\bi(?:'ve| have) (?:already |just )?(?:picked (?:this|it)|picked up this|started (?:working )?on (?:this|it))\b/i,
    /\bi(?:'m| am) (?:already |currently |actively |now )?(?:working on (?:this|it|that|the (?:issue|fix|bug))|on it)\b/i,
    /\bassign(?:ed)?\b[^.?!\n]{0,40}\b(?:to )?me\b(?! know)/i
  ];
  var ASKS_FOR = claims(DO);
  var CLAIMS = [...claims(`${DO}|${MAKE}`), new RegExp(String.raw`\bi can (?:also |probably )?(?:${MAKE})\b`, "i")];
  var COMMAND = /^\s*(?:\/assign(?:\s+@?(\S+))?|\/(?:take|claim)|\.?take|@rustbot claim)\s*$/im;
  var POINTS_TO = /@([A-Za-z0-9-]+)\b[^.!?\n]{0,20}\bis (?:already |currently |still )?(?:working on|on it|handling|taking)\b/i;
  var OFFERS_TO = /@([A-Za-z0-9-]+)\b(?:(?!@)[\s\S]){0,200}?(?:\b(?:it|this|this one)(?:'s| is) yours if you\b|\b(?:would|do) you (?:like|want) to (?:take|work on|pick up|have a go|try|send|open)\b|\b(?:are you|if you're) (?:still )?interested in (?:taking|working|sending|fixing)\b)/i;
  var GIVES_UP = /^\s*\/unassign\b|\b(?:won't|will not|can't|cannot|not|no longer) (?:be )?(?:able to )?(?:work|working|continue|continuing|take|finish)\b|\bfree(?:ing)? (?:it|this) up\b|\bunassign(?:ing)? (?:me|myself)\b/im;
  var OPENS_UP = /\bunassign(?:ing|ed)?\b(?!\s+(?:issue|people|contributors))|\b(?:open(?:ing)? (?:it|this) (?:back )?up|up for grabs|available again)\b/i;
  var BOT2 = /\[bot\]$|^(?:stale|github-actions|k8s-ci-robot|codecov)$/i;
  var own = (body) => body.replace(/```[\s\S]*?```/g, " ").replace(/<!--[\s\S]*?-->/g, " ").replace(/^\s*>.*$/gm, " ").replace(/[’‘]/g, "'").trim();
  var said = (ways) => (body) => {
    const t = own(body);
    return !GIVES_UP.test(t) && (COMMAND.test(t) || ways.some((re) => re.test(t)));
  };
  var claimsWork = said(CLAIMS);
  var asksForIt = said(ASKS_FOR);
  var isLive = (c) => c.days === null || c.days <= CLAIM_DAYS;
  function claimsOn(thread, now) {
    const open = /* @__PURE__ */ new Map();
    thread.forEach((c, i) => {
      if (c.author && BOT2.test(c.author)) return;
      const text = own(c.body), who = c.author ?? `#${i}`;
      if (c.maintainer && OPENS_UP.test(text)) return open.clear();
      if (GIVES_UP.test(text)) return void open.delete(who);
      const named = COMMAND.exec(text)?.[1] ?? (c.maintainer ? POINTS_TO.exec(text)?.[1] : void 0);
      if (named) return void open.set(named, { by: named, at: c.at, given: true });
      const offered = c.maintainer ? OFFERS_TO.exec(text)?.[1] : void 0;
      if (offered) return void open.set(offered, { by: offered, at: c.at, given: true, offered: true });
      if (claimsWork(c.body) || open.has(who)) open.set(who, { by: c.author ?? null, at: c.at, given: open.get(who)?.given });
    });
    const days = (at) => at ? Math.max(0, Math.floor((now.getTime() - Date.parse(at)) / 864e5)) : null;
    return [...open.values()].map((c) => ({ by: c.by, days: days(c.at), ...c.given ? { given: true } : {}, ...c.offered ? { offered: true } : {} })).sort((a, b) => Number(isLive(b) && Boolean(b.given)) - Number(isLive(a) && Boolean(a.given)) || (a.days ?? 0) - (b.days ?? 0));
  }
  var ago2 = (days) => days === 0 ? "today" : days === 1 ? "yesterday" : days < 60 ? `${days} days ago` : days < 730 ? `${Math.round(days / 30)} months ago` : `${Math.floor(days / 365)} years ago`;
  function whoHasIt(claims2) {
    const last = claims2[0];
    if (!last) return null;
    const who = last.by ?? "Someone", more = claims2.length > 1 ? ` ${claims2.length} people have asked in all.` : "";
    if (last.days === null) return { held: true, say: "Someone in the thread said they're working on it." };
    if (last.given && isLive(last)) return { held: true, say: last.offered ? `A maintainer offered this to ${who} ${ago2(last.days)}. If they don't answer, ask in the thread if you can have it.` : `The project gave this to ${who} ${ago2(last.days)}.` };
    return isLive(last) ? { held: true, say: `${who} asked to take this and last wrote here ${ago2(last.days)}.${more}` } : { held: false, say: `${who} asked to take this and last wrote here ${ago2(last.days)}.${more} Ask in the thread if it's free before you start.` };
  }

  // web/src/lib/rag/issue-scout.ts
  var FIXES = /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?|address(?:e[sd])?|for|refs?)\b(?:\s+issues?)?[\s:]*((?:(?:https:\/\/github\.com\/[^\s/]+\/[^\s/]+\/issues\/|#)\d+[\s,&]*(?:and\s+)?)+)/gi;
  function issuesFixedBy(pr) {
    const found = /* @__PURE__ */ new Set();
    const body = calmPost(pr.body).replace(/<!--[\s\S]*?-->/g, "").replace(/```[\s\S]*?```/g, "");
    for (const m of `${pr.title}
${body}`.matchAll(FIXES)) for (const n of m[1].matchAll(/(?:\/|#)(\d+)/g)) found.add(Number(n[1]));
    for (const n of pr.title.matchAll(/#(\d+)/g)) found.add(Number(n[1]));
    return [...found];
  }
  function issuesNamedBy(pr, repo) {
    const fixes = new Set(issuesFixedBy(pr)), named = /* @__PURE__ */ new Set();
    const body = calmPost(pr.body).replace(/<!--[\s\S]*?-->/g, "").replace(/```[\s\S]*?```/g, "");
    for (const m of body.matchAll(/(?:^|[\s([])#(\d+)\b|https:\/\/github\.com\/([^\s/]+\/[^\s/]+)\/issues\/(\d+)/g)) {
      if (m[2] && m[2].toLowerCase() !== repo.toLowerCase()) continue;
      const n = Number(m[1] ?? m[3]);
      if (!fixes.has(n)) named.add(n);
    }
    return [...named];
  }
  var TRIES = /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\b(?:\s+issues?)?[\s:]*((?:(?:https:\/\/github\.com\/[^\s/]+\/[^\s/]+\/issues\/|#)\d+[\s,&]*(?:and\s+)?)+)/gi;
  var PART = /\b(?:relat(?:es|ed) to|part of|partial(?:ly)?(?: (?:fix(?:es)?|address(?:es)?|for))?|towards?|(?:a |first |next |another )?step (?:for|in|of)|follow[- ]?up (?:to|for|on)|contributes to|progress on)(?:\s+issues?)?[\s:]*(?:https:\/\/github\.com\/([^\s/]+\/[^\s/]+)\/issues\/|#)(\d+)/gi;
  function landedOn(pulls, repo) {
    const out = /* @__PURE__ */ new Map();
    for (const pr of [...pulls].sort((a, b) => b.number - a.number)) {
      if (!pr.html_url || !(pr.merged_at || pr.pull_request?.merged_at) || pr.user?.type === "Bot") continue;
      const said2 = `${pr.title ?? ""}
${calmPost(pr.body).replace(/<!--[\s\S]*?-->/g, "").replace(/```[\s\S]*?```/g, "")}`;
      for (const n of new Set([...said2.matchAll(PART)].filter((m) => !m[1] || m[1].toLowerCase() === repo.toLowerCase()).map((m) => Number(m[2])))) if (n !== pr.number) out.set(n, [...out.get(n) ?? [], { number: pr.number, url: pr.html_url, by: pr.user?.login ?? "ghost" }]);
    }
    return out;
  }
  function triedOn(pulls) {
    const out = /* @__PURE__ */ new Map();
    for (const pr of [...pulls].sort((a, b) => b.number - a.number)) {
      if (!pr.title || !pr.html_url || pr.merged_at || pr.pull_request?.merged_at || pr.user?.type === "Bot") continue;
      const said2 = `${pr.title}
${calmPost(pr.body).replace(/<!--[\s\S]*?-->/g, "").replace(/```[\s\S]*?```/g, "")}`;
      const here = pr.html_url.split("/pull/")[0].toLowerCase(), numbers = new Set([...pr.title.matchAll(/#(\d+)/g)].map((m) => Number(m[1])));
      for (const m of said2.matchAll(TRIES)) for (const n of m[1].matchAll(/(?:(https:\/\/github\.com\/[^\s/]+\/[^\s/]+)\/issues\/|#)(\d+)/gi)) if (!n[1] || n[1].toLowerCase() === here) numbers.add(Number(n[2]));
      for (const n of numbers) {
        const was = out.get(n) ?? [];
        if (n !== pr.number && !was.some((a) => a.number === pr.number)) out.set(n, [...was, { number: pr.number, url: pr.html_url, by: pr.user?.login ?? "ghost" }]);
      }
    }
    return out;
  }
  var SECTION = (names) => new RegExp(`^\\s{0,3}(?:#{1,6}\\s*|\\*\\*)?(?:${names})\\b[^\\n]*\\n([\\s\\S]*?)(?=^\\s{0,3}(?:#{1,6}\\s|\\*\\*[A-Z])|$(?![\\s\\S]))`, "im");
  function section(body, names) {
    const m = body.match(SECTION(names));
    const text = m?.[1]?.trim();
    return text ? text : null;
  }
  var stripRunner = (line2) => line2.trim().replace(/^E\s{2,}/, "");
  var ERROR_LINE = /^(?:[\w.]*(?:Error|Exception|Panic)|panic|fatal|FAILED)\b[:\s]/;
  function isProgramOutput(block) {
    return /^(?:\w+\s+)?Traceback \(most recent call last\)/m.test(block) || // IPython puts the error's name first
    /^Sub-process traceback:|^<ipython-input-|^-+> \d+ /im.test(block) || /^E\s{2,}\S/m.test(block) || /\bthread '.*' panicked at\b/.test(block) || /^\s+at (?:.+ \()?(?:\S+:\d+:\d+|<anonymous>|node:)/m.test(block) || /^\S*\.\w+:\d+: \w*(?:Error|Exception)\b/m.test(block);
  }
  var FROM_FILE = /^\s*(?:\/\/|#|--|\/\*|<!--|;)?\s*(?:in |from |see )?[`"]?(?:[\w.@-]+\/)*[\w.@-]+\.\w{1,5}[`"]?(?::|#L| lines? | L)\d+(?:\s*[-–]\s*L?\d+)?\W*(?:\*\/|-->)?\s*$/i;
  var EXPLAINS = /^(?:\W|\d)*(?:(?:root |likely |probable |possible |the )*causes?|(?:proposed|suggested|possible|potential|expected)\s+(?:fix|solution|change|patch|behaviou?r|result|output)|fix|solution|workaround|analysis|why (?:it|this) happens|where (?:to|the))\b/i;
  function versionsInProse(text) {
    const found = /* @__PURE__ */ new Map();
    const add = (name, version) => {
      if (!found.has(name.toLowerCase())) found.set(name.toLowerCase(), `${name} ${version}`);
    };
    for (const m of text.matchAll(/\b(Windows|macOS|Ubuntu|Debian|Fedora|Alpine|Python|Node(?:\.js)?|Java|Rust|Ruby|PHP)\s+v?(\d+(?:\.\d+)*)\b/gi)) add(m[1], m[2]);
    for (const m of text.matchAll(/\b(?:with|using|on|in|version of)\s+([A-Za-z][\w-]{1,30})\s+v?(\d+\.\d+\.\d+)\b/g)) add(m[1], m[2]);
    return [...found.values()].slice(0, 6);
  }
  function extractRepro(rawBody) {
    const body = (rawBody ?? "").replace(/\r\n/g, "\n").replace(/<!--[\s\S]*?-->/g, "");
    const stepsText = section(body, "steps to reproduce|reproduction|to reproduce|repro|how to reproduce|minimal reproduction|steps");
    const blocks = [...body.matchAll(/```([^\n]*)\n([\s\S]*?)```/g)].map((m) => {
      const code = m[2].trim(), before = body.slice(0, m.index).trimEnd().split("\n").pop() ?? "";
      const under = [...body.slice(0, m.index).matchAll(/^\s{0,3}(?:#{1,6}\s+|\*\*)([^\n]+)/gm)].pop()?.[1] ?? "";
      const printed = isProgramOutput(code) || !m[1].trim() && /^(?:\W|\d)*(?:observed|actual|current|output|logs?|stack ?trace|error|what happen)/i.test(under) || !m[1].trim() && /\b(?:output|prints?|printed|result|logs?)\b[^\n]*:\W*$/i.test(before);
      const first = Boolean(stepsText?.includes(code));
      const quoted = FROM_FILE.test(code.split("\n")[0]) || !first && EXPLAINS.test(under);
      return { code, printed, quoted, first };
    }).filter((b) => b.code);
    const outputs = blocks.filter((b) => b.printed && !b.quoted).map((b) => b.code);
    const codeBlocks = blocks.filter((b) => !b.printed && !b.quoted).sort((a, b) => Number(b.first) - Number(a.first)).map((b) => b.code);
    const steps = stepsText ? stepsText.replace(/```[\s\S]*?(?:```|$)/g, "").split("\n").map((l) => l.match(/^\s*(?:\d+[.)]|[-*])\s+(.+)/)?.[1]?.trim()).filter((s) => Boolean(s)) : [];
    const words = stepsText?.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() ?? "";
    const told = !steps.length && !stepsText?.includes("```") && words.length >= 20 && !/^_?no response_?$/i.test(words) ? words : null;
    const errorLines = /* @__PURE__ */ new Set();
    for (const line2 of body.split("\n")) {
      const t = stripRunner(line2);
      if (ERROR_LINE.test(t) || /^Traceback \(most recent call last\)/.test(t) || /\bthread '.*' panicked at\b/.test(t)) {
        errorLines.add(t.slice(0, 300));
      }
    }
    const prose = body.replace(/```[\s\S]*?```/g, " ");
    const expected = section(body, "expected(?: behaviou?r| result| output)?") ?? /\b(?:I|we)(?:'d| would)? (?:have )?expect(?:ed)?\b(?=[:*]*\s+\w)[^\n]{15,}?(?:[.!](?=\s|$)|$)/im.exec(prose)?.[0] ?? null;
    const actual = section(body, "actual(?: behaviou?r| result| output)?|current behaviou?r|what happened|observed") ?? outputs.find((o) => !isProgramOutput(o)) ?? null;
    const environment = [
      ...body.matchAll(/^\s*[-*]?\s*(?:\*\*)?((?:os|platform|node|python|rust|go|java|browser|version|[\w.-]+ version)(?:\*\*)?\s*[:=]\s*[^\n]{1,80})/gim)
    ].map((m) => m[1].replace(/\*\*/g, "").trim());
    if (!environment.length) environment.push(...versionsInProse(body.replace(/```[\s\S]*?```/g, " ")));
    const missing = [];
    if (!steps.length && !codeBlocks.length && !(told && /https?:\/\//.test(told))) missing.push("steps or a code snippet that triggers the problem");
    if (!expected) missing.push("what the reporter expected to happen");
    if (!actual && !errorLines.size) missing.push("what actually happened (an error message or wrong output)");
    if (!environment.length) missing.push("versions (the library, runtime and OS)");
    return { steps, told, codeBlocks, outputs, errors: [...errorLines], expected, actual, environment, missing };
  }
  var TAG = (names) => new RegExp(String.raw`^[^\w\[(]*(?:[\[(](?:[^\])]*\W)?(?:${names})\b[^\])]*[\])]|(?:${names})(?:\([^)]*\))?\s*[:/])`, "i");
  var TITLE_KIND = [
    [TAG("bug|regression|crash"), "bug"],
    [TAG("feature|feat|enhancement|enh|proposal|rfc|request|suggestion|idea|roadmap"), "feature"],
    [/\bfeature[ -]request\b|^\W*roadmap\b/i, "feature"],
    [TAG("docs?|documentation"), "docs"],
    [TAG("question|help|support|discussion|q"), "question"]
  ];
  var FEATURE_LABEL = /\b(?:feature|enhancement|proposal|rfc|new[ -]feature)\b/i;
  var DOCS_LABEL = /\b(?:docs?|documentation)\b/i;
  var BUG_LABEL = /\b(bug|defect|regression|crash|error|broken)\b/i;
  var FRIENDLY_LABEL = /good[ -]first[ -]issue|help[ -]wanted|beginner|easy|starter|contributions? welcome|up[ -]for[ -]grabs/i;
  var BEGINNER_LABEL = /good[ -]first[ -]issue|first[ -]timers?|beginner|newcomer|\beasy\b|starter/i;
  var HARD_LABEL = /\b(?:hard|expert|advanced|complex|difficult)\b/i;
  var BLOCKED_LABEL = /\b(wontfix|won't fix|invalid|duplicate|question|discussion|needs[ -]design|blocked|on[ -]hold|stale)\b/i;
  var LINKED_FIX = /(?<!\b(?:not|isn't|wasn't|never) )\b(?:fixed|closed|resolved|addressed) (?:(?:on|in) (?:\w+ ){0,2}?)?(?:by|in|via) (?:#\d+|https:\/\/github\.com\/\S+\/pull\/\d+)|\bopened (?:a )?(?:pr|pull request)\b/i;
  var VERSION = String.raw`\bv?\d+\.\d+(?:\.\d+)*(?:[-.]?(?:rc|beta|alpha|dev|preview|post)?[-.]?\d+)?\b`;
  var SHIPPED = new RegExp([
    String.raw`\b(?:fix(?:ed)?|resolved|addressed)\b[^\n]{0,90}?\b(?:in|with|since|on|to)\b[^\n]{0,50}?(?:${VERSION}|\b(?:main|master|dev(?:elop)?)\b)`,
    String.raw`\b(?:released|shipped|landed|available) (?:in|with|since) [^\n]{0,30}?${VERSION}`,
    String.raw`\b(?:fixed|resolved) (?:in|by|with) (?:commit )?(?:https:\/\/github\.com\/\S+\/commit\/)?[0-9a-f]{7,40}\b`,
    String.raw`\b(?:please )?(?:upgrade|update) to [^\n]{0,40}?${VERSION}`,
    String.raw`\b(?:could|can|would) you (?:please )?(?:test|try|retest|re-test|check|confirm|verify)\b[^\n]{0,60}?${VERSION}`
  ].join("|"), "i");
  var NOT_YET = /\b(?:not|never|cannot|will|would|plan(?:ned|ning)?|hope(?:fully)?|should we|once|when|until|if)\b|n't\b/i;
  var STILL_BROKEN = /\bstill (?:happen|occur|fail|see|get|broke|reproduc|an issue|the same|not (?:fixed|working))|\b(?:does(?:n't| not)|did(?:n't| not)) (?:fix|help|solve)|\breopen/i;
  function shippedFix(issue2) {
    const bodies = issue2.commentBodies ?? [];
    for (let i = bodies.length - 1; i >= 0; i--) {
      const body = bodies[i].replace(/```[\s\S]*?```/g, " ").replace(/^>.*$/gm, " ");
      if (STILL_BROKEN.test(body)) return null;
      if (!issue2.byMaintainer?.[i]) continue;
      const said2 = body.replace(/\n(?!\s*\n)/g, " ").split(/(?<=[.!?:])\s+|\n+/).find((s) => SHIPPED.test(s) && !NOT_YET.test(s));
      if (said2) {
        const quote2 = said2.trim().replace(/\s+/g, " ");
        return quote2.length > 280 ? `${quote2.slice(0, 279).trimEnd()}…` : quote2;
      }
    }
    return null;
  }
  var CHECKED = new RegExp([
    String.raw`\b(?:no longer (?:reproduces?|happens?|occurs?|fails?)|(?:can't|cannot|can not|couldn't|could not|unable to|not able to|no longer able to) reproduce)\b[^\n]{0,60}\b(?:on|in|with) (?:(?:[A-Z]\w+ )?v?\d+(?:\.\d+)*(?! \w)|(?:the )?(?:latest|current|main|master)\b)`,
    String.raw`\b(?:no longer|doesn't|does not) (?:reproduces?|happens?|occurs?|fails?|crash(?:es)?)(?: anymore| any more)?\b[^\n]{0,60}\b(?:on|in|with|since|after) (?:${VERSION}|(?:the )?(?:latest|current|main|master)\b|[0-9a-f]{7,40}\b)`,
    String.raw`\b(?:since|as of|after) (?:commit )?[0-9a-f]{7,40}\b[^\n]{0,160}\b(?:works?|filters?|returns?|passes|handles?|fixed|resolved|verified)\b`,
    String.raw`\b(?:seems?|appears?|looks?) (?:to (?:be|have been) )?(?:already )?(?:fixed|resolved)\b[^\n]{0,40}\b(?:on|in|by|since) (?:#\d+|${VERSION}|(?:the )?(?:latest|main|master)\b|[0-9a-f]{7,40}\b)`
  ].join("|"), "i");
  function saidGone(issue2) {
    const bodies = issue2.commentBodies ?? [];
    for (let i = bodies.length - 1; i >= 0; i--) {
      const body = bodies[i].replace(/```[\s\S]*?```/g, " ").replace(/^>.*$/gm, " ").replace(/\[([^\]\n]+)\]\([^)\s]*\)/g, "$1").replace(/https:\/\/github\.com\/\S+\/commit\//g, "").replace(/[\u2018\u2019]/g, "'");
      if (STILL_BROKEN.test(body) || /(?<!not )\b(?:can|able to) reproduce\b/i.test(body)) return null;
      const said2 = body.replace(/\n(?!\s*\n)/g, " ").split(/(?<=[.!?])\s+|\n+/).find((s) => CHECKED.test(s) && !/\b(?:if|until|unless|should|would|whether|broken?|breaks?|regress\w*|stopped|errors?)\b|\?\s*$/i.test(s));
      if (said2) {
        const quote2 = said2.trim().replace(/\s+/g, " ");
        return quote2.length > 240 ? `${quote2.slice(0, 239).trimEnd()}…` : quote2;
      }
    }
    return null;
  }
  var GONE = new RegExp([
    // What "we removed" names has to be the thing itself: a maintainer also removes a warning, a fallback, a test.
    String.raw`\bwe(?:'ve| have|'re| are|'ll| will)? (?:just |already |now |been |also |planning to |going to |plan to )*(?:deprecat(?:e|ed|ing)|remov(?:e|ed|ing)|drop(?:ped|ping)?|phas(?:e|ed|ing) out) (?:it|this|that|(?:the )?support)\b`,
    String.raw`\b(?:it|this|that)(?:'s| is| was| has been| will be|'ll be) (?:now |being |already |going to be )*(?:deprecated|removed|dropped|sunset(?:ted)?|phased out)\b`,
    String.raw`\bno (?:longer|more) (?:be )?(?:needed|need|using|use|used|supported|support|supporting|dependent|depend|depending|relevant|planned|maintained|maintain|necessary|applicable|applies|apply)\b`,
    String.raw`\b(?:won't|will not|(?:not|n't) (?:going|plan(?:ning)?) to) (?:be )?(?:fix(?:ed|ing)?|support(?:ed|ing)?|implement(?:ed|ing)?|accept(?:ed|ing)?|merg(?:e|ed|ing)|add(?:ed|ing)?|do(?:ing)?) (?:this|that|it)\b|\bwon't[- ]?fix\b|\b(?:is|as) (?:not planned|out of scope|working as intended)\b`
  ].join("|"), "i");
  var NOT_GONE = /\b(?:label|assign\w*|milestone|comment|tag|stale|unless|if|once|until|whether|should we|could we|maybe|might|workaround|temporar\w*)\b|\?\s*$/i;
  var WANTED = /\b(?:go ahead|feel free|assigned (?:it |this )?to you|(?:PRs?|pull requests?|contributions?|help) (?:is |are )?(?:very |always )?welcome|happy to (?:review|accept|merge)|all yours|still (?:want|need|relevant|valid)|would be (?:great|nice|good))\b/i;
  function goingAway(issue2) {
    const bodies = issue2.commentBodies ?? [];
    for (let i = bodies.length - 1; i >= 0; i--) {
      if (!issue2.byMaintainer?.[i]) continue;
      const body = bodies[i].replace(/```[\s\S]*?```/g, " ").replace(/^>.*$/gm, " ");
      if (WANTED.test(body)) return null;
      const said2 = body.replace(/\n(?!\s*\n)/g, " ").split(/(?<=[.!?:])\s+|\n+/).find((s) => GONE.test(s) && !NOT_GONE.test(s));
      if (said2) {
        const quote2 = said2.trim().replace(/\s+/g, " ");
        return quote2.length > 280 ? `${quote2.slice(0, 279).trimEnd()}…` : quote2;
      }
    }
    return null;
  }
  var OFFERS = new RegExp([
    // "I have a small fix with tests", "I already have a tested patch"
    String.raw`\bI(?:'ve| have)(?: already)?(?: got)? an? (?:(?:working|tested|small|local|simple|ready|potential|one-line|minimal|candidate) )*(?:fix|patch|PR)\b`,
    // "I can open a PR", "I'd be happy to submit a fix", "Happy to send a PR"
    String.raw`(?:\bI(?:'m| am)? ?(?:can|will|'ll|(?:happy|willing|glad) to)|\bI(?:'d| would) (?:also )?(?:be (?:happy|willing|glad)|like|love) to|(?:^|[.!?]\s+|[-*]\s+(?:\[x\]\s*)?)(?:Happy|Willing|Glad) to) (?:also )?(?:open|submit|send|create|make|raise|provide|contribute|implement|work on) (?:(?:a|the|this|small|focused|quick) )*(?:PR|pull request|fix|patch)\b`,
    String.raw`\bI(?:'m| am) interested in (?:contributing|submitting|working on|providing) (?:a |the )?(?:PR|pull request|fix|patch)\b`,
    // "I'd like to fix all of the above in one PR"
    String.raw`\bI(?:'d| would) (?:also )?(?:be (?:happy|willing|glad)|like|love) to (?:fix|implement|address) (?:this|it|that|these|them|both|all)\b`
  ].join("|"), "i");
  var ASKED = /^#+[^\n]{0,120}\b(?:you|willing)\b[^\n]{0,120}\b(?:fix|PR|pull request|patch|contribut\w*|implement\w*)\b[^\n]*\n\s*(?:- \[x\]\s*)?yes\b/im;
  var offersFix = (body) => {
    const said2 = (body ?? "").replace(/<!--[\s\S]*?-->/g, "").replace(/\u2019/g, "'");
    return ASKED.test(said2) || said2.split("\n").some((l) => OFFERS.test(l.trim()) && !/^\s*[-*]\s*\[ \]/.test(l));
  };
  var HAS_IT = [
    /\bI(?:'ve| have) (?:already )?(?:got )?(?:a |the )?(?:(?:tested|working|local|small|complete) )*(?:fix|patch|branch|PR)\b[^.!?\n]{0,40}\b(?:ready|with (?:a )?(?:regression )?tests?|and tests?|tested)\b/i,
    /\bI(?:'ve| have) (?:already )?(?:got )?(?:a |the )?(?:(?:small|complete|local) )*tested (?:fix|patch)\b/i,
    /\bI(?:'m| am) (?:already |currently )?(?:fixing|taking) this\b(?! (?:error|as|with a grain|from|into|to mean|approach))/i,
    /\bI have this working\b/i,
    /\b(?:fix|patch) (?:is )?attached\b|\battached (?:a |the )?patch\b/i
  ];
  function reporterHasIt(body) {
    const text = (body ?? "").replace(/```[\s\S]*?```/g, " ").replace(/<!--[\s\S]*?-->/g, " ").replace(/[\u2018\u2019]/g, "'").replace(/["\u201c][^"\u201d\n]{1,80}["\u201d]/g, " ").replace(/^\s*(?:>|[-*]\s*\[ \]).*$/gm, "\n");
    const said2 = text.replace(/\n(?!\s*\n|\s*[-*#\d])/g, " ").split(/(?<=[.!?])\s+|\n+/).find((t) => HAS_IT.some((re) => re.test(t)) || asksForIt(t));
    if (!said2) return null;
    const quote2 = said2.replace(/^[\s*#-]+/, "").trim().replace(/\s+/g, " ");
    return quote2.length > 200 ? `${quote2.slice(0, 199).trimEnd()}…` : quote2;
  }
  var LATER = /\b(?:start|begin|do this|work on this|pick this up|land this)\b[^.\n]{0,30}\b(?:after|once|when)\b[^.\n]{0,50}\b(?:merges?|merged|lands?|landed)\b|\bwait (?:for|until) [^.\n]{0,40}\b(?:to )?(?:lands?|landed|merges?|merged)\b|\b(?:blocked|waiting) (?:by|on) (?:PR )?#\d+|\bwill be (?:fixed|resolved|solved|closed|done|gone) (?:when|once|after|by|in|with)\b[^.\n]{0,40}#\d+/i;
  function waitsFor(issue2, open) {
    const text = (issue2.body ?? "").replace(/```[\s\S]*?```/g, " ").replace(/<!--[\s\S]*?-->/g, " ");
    for (const block of text.split(/\n\s*\n|\n(?=\s*[-*] )/)) {
      const said2 = block.replace(/\s+/g, " ").split(/(?<=[.!?])\s+(?=[A-Z#])/).find((t) => LATER.test(t));
      if (!said2) continue;
      const on = [...(/#\d/.test(said2) ? said2 : block).matchAll(/#(\d+)\b/g)].map((m) => Number(m[1])).find((n) => n !== issue2.number && open.has(n));
      if (on) return `It has to wait for #${on}, which is still open. The issue says: “${said2.replace(/^[\s*-]+/, "").trim().slice(0, 240)}”`;
    }
    return null;
  }
  var UMBRELLA = /^\W*(?:epic|umbrella|tracking(?: issue)?)\s*[\]):|–-]|^\W*tracking issue\b|[([]\s*(?:epic|umbrella|tracking issue)\s*[)\]]\s*$/i;
  var SCOPE = /^\w+(?:\([^)]*\))?!?:\s*/;
  var INDEX = /^\W*(?:start here(?=\s*(?:[:|–—(-]|with\b|$))|(?:list of |a list of )?good first (?:issues|contributions|tasks)|(?:contributor|contribution) (?:guide|index|board|roadmap)|roadmap)(?![\w'])/i;
  var UMBRELLA_LABEL = /^(?:[\w-]+[/:]\s*)?(?:epic|umbrella|tracking(?:[ -]issue)?)(?:\s*\/.*)?$/i;
  var ROBOT = /^dependency dashboard\b|\bCVE-\d{4}-\d+|\bvulnerabilit(?:y|ies) (?:detected|found|report)|\bsecurity (?:alert|scan)\b/i;
  function notOneTask(issue2) {
    const title = issue2.title.replace(SCOPE, "");
    if (UMBRELLA.test(title) || UMBRELLA.test(issue2.title) || INDEX.test(title) || issue2.labels.some((l) => UMBRELLA_LABEL.test(l))) return "It collects smaller issues rather than being one. Open it to find a piece nobody has taken.";
    return /\[bot\]$/.test(issue2.author) && ROBOT.test(issue2.title) ? "A scanner filed this, not a person. Maintainers usually handle these themselves." : null;
  }
  function issueKind(issue2) {
    const said2 = TITLE_KIND.find(([re]) => re.test(issue2.title))?.[1];
    if (said2) return said2;
    if (issue2.labels.some((l) => BUG_LABEL.test(l))) return "bug";
    if (issue2.labels.some((l) => FEATURE_LABEL.test(l))) return "feature";
    if (/\b(bug|crash(?:es|ed)?|regression|throws|fails?|broken|incorrect|wrong)\b/i.test(issue2.title)) return "bug";
    return issue2.labels.some((l) => DOCS_LABEL.test(l)) ? "docs" : "unclear";
  }
  var plainTitle = (title) => TITLE_KIND.reduce((t, [re]) => t.replace(re, ""), title).trim() || title;
  var TRY_TITLE = /^(?:\w+(?:\([^)]*\))?:\s*)?(?:try|test|verify|run|check)\b.*\b(?:real|live|physical)\s+(?:[\w.-]+\s+){0,4}?(?:sessions?|machines?|devices?|computers?|phones?|exports?|accounts?|clusters?|hardware|tool calls?)\b/i;
  var NO_CODE = /\bno code (?:changes? )?(?:is |are )?(?:needed|required|necessary)\b/i;
  var asksToTry = (issue2) => TRY_TITLE.test(issue2.title) || NO_CODE.test((issue2.body ?? "").slice(0, 3e3));
  function issueFeatures(issue2, now) {
    const labels = issue2.labels.join(" ");
    const text = `${issue2.title}
${issue2.body ?? ""}`;
    const comments = (issue2.commentBodies ?? []).join("\n");
    const repro = extractRepro(issue2.body);
    const reproQuality = 1 - repro.missing.length / 4;
    const day2 = 864e5;
    const kind = asksToTry(issue2) ? "try" : issueKind(issue2);
    const thread = (issue2.commentBodies ?? []).map((body, i) => ({ body, author: issue2.commentAuthors?.[i], at: issue2.commentDates?.[i], maintainer: issue2.byMaintainer?.[i] }));
    const claims2 = claimsOn(thread, now), taker = whoHasIt(claims2);
    return {
      kind,
      isBug: kind === "bug",
      friendlyLabel: FRIENDLY_LABEL.test(labels),
      blocked: BLOCKED_LABEL.test(labels),
      claimed: issue2.assignees.length > 0 || Boolean(taker?.held),
      taker: taker?.say ?? null,
      askers: claims2.length,
      reporterHas: reporterHasIt(issue2.body),
      reporterOffers: offersFix(issue2.body) || thread.some((c) => c.author === issue2.author && offersFix(c.body)),
      likelyHasFix: LINKED_FIX.test(comments) || LINKED_FIX.test(text),
      shipped: shippedFix(issue2),
      checked: saidGone(issue2),
      going: goingAway(issue2),
      ageDays: Math.max(0, Math.round((now.getTime() - Date.parse(issue2.createdAt)) / day2)),
      idleDays: Math.max(0, Math.round((now.getTime() - Date.parse(issue2.updatedAt)) / day2)),
      repro,
      reproQuality
    };
  }
  function normalise(weights) {
    const total = Object.values(weights).reduce((a, b) => a + Math.max(0, b), 0);
    if (!total) return {};
    return Object.fromEntries(Object.entries(weights).map(([k, v]) => [k.toLowerCase(), Math.max(0, v) / total]));
  }
  var REPORTING = /\b(?:security|vulnerabilit(?:y|ies))\b.*\b(?:reports?|reported|disclosures?|submitted|contact|policy)\b|\breport(?:ing)? (?:a |of )?(?:security|vulnerabilit)/i;
  var SAME = [["docs", "doc", "documentation"], ["perf", "performance", "slow", "speed"], ["tests", "test", "testing"], ["types", "typing", "typed"], ["a11y", "accessibility"], ["i18n", "translation", "localization"], ["ci", "build"], ["windows", "win32"], ["macos", "mac", "osx"]];
  function rankIssues(issues, profile, repoLanguages, now = /* @__PURE__ */ new Date(), first = false, likes = "") {
    const personLang = normalise(profile?.languages ?? {});
    const repoLang = normalise(repoLanguages);
    const languageFit = Object.keys(repoLang).reduce((s, l) => s + Math.min(repoLang[l], personLang[l] ?? 0), 0);
    const topRepoLang = Object.entries(repoLang).sort((a, b) => b[1] - a[1])[0]?.[0];
    const history = profile?.mergedPrTitles ?? [];
    const historyIndex = history.length ? new BM25Index(history.map((t, i) => ({ id: String(i), text: t }))) : null;
    const newcomer = first || profile !== null && profile.mergedPrCount < 3;
    const experience = Math.min(1, (profile?.mergedPrCount ?? 0) / 20);
    const liked = [...new Set(contentTokens(likes))].slice(0, 12), means = (w) => SAME.find((s) => s.some((x) => contentTokens(x).includes(w)))?.flatMap((x) => contentTokens(x)) ?? [w];
    const scored = issues.map((issue2) => {
      const f = issueFeatures(issue2, now);
      const reasons = [];
      let score = 0;
      if (f.isBug) {
        score += 1;
        reasons.push({ sign: "+", text: "It's a bug, so a reproduction and a test can prove the fix.", about: "work" });
      }
      if (f.kind === "feature") {
        score -= newcomer ? 1 : 0.4;
        reasons.push({ sign: "-", text: "It asks for something new. Check in the thread that a maintainer wants it before you build it.", about: "work" });
      } else if (f.kind === "try") {
        score -= 1;
        reasons.push({ sign: "-", text: "It asks you to try something and report what happens, not to change code. Read what it needs first: a certain machine, account or app.", about: "work" });
      } else if (f.kind === "docs") {
        score += newcomer ? 0.8 : 0.3;
        reasons.push({ sign: "+", text: "It's about the docs, so you can fix it without learning the whole codebase.", about: "work" });
      }
      if (f.friendlyLabel) {
        const beginner = issue2.labels.some((l) => BEGINNER_LABEL.test(l));
        score += (newcomer && beginner ? 1.6 : 0.8) * (1 - experience);
        reasons.push({ sign: "+", text: `Labelled ${issue2.labels.find((l) => BEGINNER_LABEL.test(l)) ?? issue2.labels.find((l) => FRIENDLY_LABEL.test(l))}, so maintainers expect outside help.`, about: "work" });
      }
      if (newcomer && issue2.labels.some((l) => HARD_LABEL.test(l))) {
        score -= 2;
        reasons.push({ sign: "-", text: `Labelled ${issue2.labels.find((l) => HARD_LABEL.test(l))}; not one to start with.`, about: "work" });
      }
      const reproduces = f.kind === "bug" || f.kind === "unclear";
      score += 1.2 * (reproduces ? f.reproQuality : 0.5);
      if (reproduces && f.reproQuality >= 0.75) reasons.push({ sign: "+", text: "The report already has enough to reproduce it.", about: "work" });
      else if (reproduces && f.repro.missing.length) reasons.push({ sign: "-", text: `The report is missing ${f.repro.missing[0]}.`, about: "work" });
      if (liked.length) {
        const named = new Set(contentTokens(`${issue2.title} ${issue2.labels.join(" ")}`)), spoken = new Set(contentTokens((issue2.body ?? "").slice(0, 4e3)));
        if (!/\b(?:types|typing|typed)\b|\btype[- ](?:hint|annotation|check|stub)|mypy|pyright/i.test(`${issue2.title} ${issue2.labels.join(" ")}`)) {
          named.delete("type");
        }
        const strong = liked.filter((w) => means(w).some((x) => named.has(x))), weak = liked.filter((w) => !strong.includes(w) && spoken.has(w));
        score += Math.min(4, 3 * strong.length + 0.7 * weak.length);
        const own2 = (w) => likes.split(/[^\w#+.-]+/).find((x) => contentTokens(x).includes(w)) ?? w;
        if (strong.length || weak.length) reasons.push({ sign: "+", text: `You asked for ${(strong.length ? strong : weak).slice(0, 3).map((w) => `“${own2(w)}”`).join(" and ")}, and ${strong.length ? "its title or labels say so" : "the report mentions it"}.`, about: "fit" });
      }
      if (profile) {
        score += 1.5 * languageFit;
        if (topRepoLang && (personLang[topRepoLang] ?? 0) > 0.05) {
          reasons.push({ sign: "+", text: `Most of this repo is ${topRepoLang}, which you write regularly.`, about: "fit" });
        } else if (topRepoLang) {
          reasons.push({ sign: "-", text: `Most of this repo is ${topRepoLang}, which isn't in your recent work.`, about: "fit" });
        }
        if (historyIndex) {
          const hits = historyIndex.search(`${issue2.title} ${issue2.labels.join(" ")}`, 1);
          const top = hits[0];
          if (top && top.score > 2) {
            score += Math.min(1.2, top.score / 6);
            reasons.push({ sign: "+", text: `Close to work you've merged before: "${history[Number(top.id)]}".`, about: "fit" });
          }
        }
      }
      if (f.idleDays <= 30) score += 0.4;
      else if (f.idleDays > 365) {
        score -= newcomer ? 1.8 : 0.6;
        reasons.push({ sign: "-", text: `No activity for ${f.idleDays} days; check it still reproduces on main.`, about: "work" });
      }
      if (issue2.comments >= 1 && issue2.comments <= 8) score += 0.3;
      if (issue2.comments > 20) {
        score -= 0.5;
        reasons.push({ sign: "-", text: `${issue2.comments} comments: likely contested or design-heavy.`, about: "work" });
      }
      if (f.reporterOffers && !f.reporterHas && !issue2.openFix) {
        score -= 0.8;
        reasons.push({ sign: "-", text: "The reporter says they can send the fix themselves; ask in the thread before you start.", about: "free" });
      }
      let pickable = true;
      const blockers = [];
      if (f.claimed) {
        pickable = false;
        blockers.push({ sign: "-", text: issue2.assignees.length ? `Assigned to ${issue2.assignees.join(", ")}.` : f.taker, about: "free" });
      } else if (f.taker) {
        score -= 0.3 * Math.min(4, f.askers) + (f.askers > 2 ? 0.8 : 0);
        reasons.push({ sign: "-", text: f.taker, about: "free" });
      }
      if (REPORTING.test(issue2.title)) {
        score -= 2;
        reasons.push({ sign: "-", text: "It's about how a security report is handled, which only the maintainers can change.", about: "work" });
      }
      if (issue2.openFix) {
        pickable = false;
        blockers.push({ sign: "-", text: issue2.openFix.count > 1 ? `${issue2.openFix.count} pull requests are already open for it, the newest #${issue2.openFix.number}. Testing one of those helps more than another fix.` : `Pull request #${issue2.openFix.number} is already open for it. Reviewing or testing that one helps more than a second fix.`, about: "free" });
      } else if (f.shipped) {
        pickable = false;
        blockers.push({ sign: "-", text: `A maintainer says it's already fixed: “${f.shipped}” Testing that on your machine and saying what you see is the help it needs.`, about: "free" });
      } else if (f.going) {
        pickable = false;
        blockers.push({ sign: "-", text: `A maintainer says this is going away or isn't wanted: “${f.going}” Ask in the thread if there is still something to do.`, about: "free" });
      } else if (f.likelyHasFix) {
        pickable = false;
        blockers.push({ sign: "-", text: "The thread points at a pull request that may already fix it.", about: "free" });
      }
      if (f.checked && !f.shipped && !issue2.openFix) {
        score -= 2;
        blockers.push({ sign: "-", text: `Somebody in the thread checked and says it's gone: “${f.checked}” Run it yourself first. If they're right, saying so in the thread is the help it needs.`, about: "free" });
      }
      if (f.reporterHas && !issue2.openFix && !f.shipped) {
        const quiet = f.idleDays > CLAIM_DAYS;
        if (quiet) score -= 0.8;
        else pickable = false;
        blockers.push({ sign: "-", text: quiet ? `The person who reported it said “${f.reporterHas}”, and it's been quiet for ${f.idleDays} days. Ask in the thread if it's free.` : `The person who reported it is already on it: “${f.reporterHas}” Offer to test their fix instead.`, about: "free" });
      }
      if (issue2.tried?.length && !issue2.openFix) {
        const people = new Set(issue2.tried.map((a) => a.by)).size, last = issue2.tried.slice(0, 3).map((a) => `#${a.number}`);
        score -= people > 1 ? 1 : 0.5;
        blockers.push({ sign: "-", text: `${people > 1 ? `${people} people have` : "Someone has"} tried this and it wasn't merged. Before you start, read why ${last.length > 1 ? `${last.slice(0, -1).join(", ")} and ${last.at(-1)} were` : `${last[0]} was`} closed.`, about: "free" });
      }
      if (issue2.landed?.length && !issue2.openFix) {
        const [l] = issue2.landed;
        reasons.push({ sign: "+", text: `#${l.number} by ${l.by} did part of this and was merged${issue2.landed.length > 1 ? `, and so were ${issue2.landed.length - 1} more` : ""}. See what is left, and send one small piece like that one.`, about: "free" });
      }
      if (issue2.mentionedBy && !issue2.openFix) {
        score -= 0.6;
        reasons.push({ sign: "-", text: `Pull request #${issue2.mentionedBy.number} names this issue without saying it fixes it. Read that one first.`, about: "free" });
      }
      if (issue2.askFirst) {
        score -= 1;
        reasons.push({ sign: "-", text: issue2.askFirst, about: "free" });
      }
      const many = notOneTask(issue2);
      if (many) {
        pickable = false;
        blockers.push({ sign: "-", text: many, about: "free" });
      }
      if (issue2.waits) {
        pickable = false;
        blockers.push({ sign: "-", text: issue2.waits, about: "free" });
      }
      if (issue2.barred) {
        pickable = false;
        blockers.push({ sign: "-", text: issue2.barred, about: "free" });
      }
      if (f.kind === "question") {
        pickable = false;
        blockers.push({ sign: "-", text: "It's a question. Answering it in the thread helps; there's no fix to write yet.", about: "free" });
      }
      if (f.blocked) {
        pickable = false;
        blockers.push({ sign: "-", text: `Labelled ${issue2.labels.find((l) => BLOCKED_LABEL.test(l))}.`, about: "free" });
      }
      return { issue: issue2, features: f, score: Math.round(score * 100) / 100, reasons: [...blockers, ...reasons], pickable };
    });
    return scored.sort((a, b) => Number(b.pickable) - Number(a.pickable) || b.score - a.score || a.issue.number - b.issue.number);
  }
  var TRACE_PATH = [
    /File "([^"]+\.\w+)", line \d+/g,
    // Python
    /\bat (?:[\w$.<>]+ )?\(?((?:[\w@.-]+\/)*[\w.-]+\.(?:[jt]sx?|mjs|cjs)):\d+(?::\d+)?\)?/g,
    // JS/TS
    /\b((?:[\w-]+\/)+[\w-]+\.(?:rs|go|java|kt|rb|php|c|cc|cpp|h|hpp|cs|swift|py|[jt]sx?)):\d+/g
    // path:line
  ];
  function resolveToRepo(candidate, files) {
    const clean2 = candidate.replace(/\\/g, "/");
    if (files.includes(clean2)) return clean2;
    const parts = clean2.split("/");
    for (let take = Math.min(parts.length, 5); take >= 1; take -= 1) {
      const tail = parts.slice(-take).join("/");
      const match = files.filter((f) => f === tail || f.endsWith(`/${tail}`));
      if (match.length === 1) return match[0];
      if (match.length > 1 && take === 1) return null;
    }
    return null;
  }
  function moduleFile(path, files) {
    const known2 = fileSet(files);
    for (const root of ["", "src/", "lib/"]) for (const end of [".py", "/__init__.py"]) if (known2.has(root + path + end) && !isTestPath(root + path + end)) return root + path + end;
    return null;
  }
  var TICKED = /^\s*[-*]\s+\[[ xX]\]\s.*$/gm;
  var HOUSE_RULES = /(^|\/)(?:contributing|code_of_conduct|security|support|governance|licen[cs]e|issue_template|pull_request_template)[^/]*\.(?:mdx?|rst|txt|adoc|ya?ml)$/i;
  var LITERAL = /* @__PURE__ */ new Set(["true", "false", "null", "none", "undefined", "this", "self", "string", "number", "boolean", "object"]);
  var FILE_NAME = /^\.?[\w-]+\.(?:html?|json|css|scss|less|svg|png|md|ya?ml|toml|lock|txt|vue|svelte|[cm]?[jt]sx?|py|rs|go|rb|java|php)$/i;
  var sets = /* @__PURE__ */ new WeakMap();
  var fileSet = (files) => {
    let s = sets.get(files);
    if (!s) sets.set(files, s = new Set(files));
    return s;
  };
  function locateFiles(issue2, files, limit = 5, project = "") {
    const title = plainTitle(issue2.title), text = `${title}
${(issue2.body ?? "").replace(TICKED, "")}`;
    const leads = /* @__PURE__ */ new Map(), aboutPages = issueKind({ title: issue2.title, labels: issue2.labels ?? [] }) === "docs";
    const add = (lead) => {
      if (!leads.has(lead.path) && (aboutPages || !HOUSE_RULES.test(lead.path))) leads.set(lead.path, lead);
    };
    for (const re of TRACE_PATH) {
      const frames = [...text.matchAll(re)];
      if (re === TRACE_PATH[0]) frames.reverse();
      for (const m of frames) {
        const hit = resolveToRepo(m[1], files);
        if (hit) add({ path: hit, why: `it's in the stack trace${/(?:line |:)(\d+)/.exec(m[0].slice(m[0].indexOf(m[1]) + m[1].length))?.[1]?.replace(/^/, ", line ") ?? ""}`, strength: "trace" });
      }
    }
    for (const m of text.matchAll(/`([\w@./-]+\.[a-z]{1,5})`|\b((?:[\w-]+\/)+[\w.-]+\.[a-z]{1,5})\b/gi)) {
      const hit = resolveToRepo(m[1] ?? m[2], files);
      if (hit) add({ path: hit, why: `the issue names it`, strength: "named" });
    }
    for (const m of text.matchAll(/(?<![\w/\\.-])([\w-]+\.(?:py|pyx|[cm]?[jt]sx?|vue|svelte|rb|go|rs|java|kt|php|cs|swift|c|cc|cpp|h))\b(?![\w/(])/g)) {
      const hit = resolveToRepo(m[1], files);
      if (hit && !isTestPath(hit)) add({ path: hit, why: `the issue names it (\`${m[1]}\`)`, strength: "named" });
    }
    const spoken = /* @__PURE__ */ new Map(), used = /* @__PURE__ */ new Map();
    for (const line2 of text.split("\n")) for (const m of line2.matchAll(/(?<![\w/@.-])([A-Za-z_]\w*(?:\.[A-Za-z_]\w*){1,7})(?![\w/-])/g)) {
      const parts = m[1].split(".");
      for (let take = parts.length; take >= 2; take -= 1) {
        const hit = moduleFile(parts.slice(0, take).join("/"), files);
        if (!hit) continue;
        const into = /^\W*(?:from|import)\s/.test(line2) || hit.endsWith("__init__.py") ? used : spoken;
        if (!into.has(hit)) into.set(hit, m[1]);
        break;
      }
    }
    const byModule = (from) => {
      for (const [path, name] of [...from].slice(0, 3)) add({ path, why: `the issue names the module \`${name}\``, strength: "named" });
    };
    byModule(spoken);
    for (const m of text.matchAll(/`([A-Za-z_][\w]*(?:\.[A-Za-z_]\w*)?)\(?\)?`/g)) {
      const sym = m[1].split(".").pop().toLowerCase();
      if (sym.length < 4 || LITERAL.has(sym) || FILE_NAME.test(m[1])) continue;
      const match = files.filter((f) => {
        const base2 = f.split("/").pop().replace(/\.\w+$/, "").toLowerCase().replace(/[-_]/g, "");
        return base2 === sym.replace(/[-_]/g, "") && !isTestPath(f);
      });
      if (match.length === 1) add({ path: match[0], why: `a file is named after \`${m[1]}\`, which the issue mentions`, strength: "symbol" });
    }
    if (leads.size < limit) {
      const index = new BM25Index(
        files.filter((f) => !isTestPath(f) && !f.startsWith(".github/") && !/(^|\/)test[_-][^/]*$/i.test(f) && (isCodePath(f) || /\.(?:mdx?|rst|adoc)$/i.test(f))).map((f) => ({ id: f, text: f.replace(/[/_.-]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2") }))
      );
      const itsName = new Set(contentTokens(project.replace(/[/_.-]+/g, " ")).concat(contentTokens(project)));
      const titleTerms = new Set(contentTokens(title).filter((t) => !itsName.has(t)));
      const hits = index.search(title, limit * 3);
      const pages = hits.filter((h) => isDocPath(h.id)), code = hits.filter((h) => !isDocPath(h.id));
      for (const hit of aboutPages ? [...pages, ...code] : [...code, ...pages]) {
        const base2 = hit.id.split("/").pop().replace(/\.\w+$/, "");
        const baseTerms = contentTokens(base2.replace(/[_.-]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2"));
        const shared = baseTerms.filter((t) => titleTerms.has(t) && t.length >= 4);
        if (!shared.length) continue;
        add({ path: hit.id, why: `its file name shares "${shared[0]}" with the issue title (weak lead: confirm by reading it)`, strength: "lexical" });
        if (leads.size >= limit) break;
      }
    }
    byModule(used);
    return [...leads.values()].slice(0, limit);
  }
  function isCodePath(path) {
    return /\.(?:py|pyx|pxd|pxi|pyi|[cm]?[jt]sx?|vue|svelte|astro|rb|go|rs|java|kt|kts|scala|cs|fs|php|swift|m|mm|c|cc|cpp|cxx|h|hh|hpp|ex|exs|erl|clj|dart|lua|r|jl|sh|sql|css|scss|less|kv|html|jinja2?)$/i.test(path) && !/(^|\/)(?:examples?|samples?|demos?|playgrounds?|fixtures?|vendor|third_party|dist|build)\//i.test(path) && !/\.min\.|(?:^|\/)(?:jquery|bootstrap)[\w.-]*\.(?:js|css)$|\/(?:test|main)\/resources\/(?!.*\.(?:java|kt|sql|html)$)/i.test(path);
  }
  function isDocPath(path) {
    return /\.(md|mdx|rst|txt|adoc)$/i.test(path) || /^(docs?|changelog)\//i.test(path);
  }
  function isTestPath(path) {
    return /(^|\/)(tests?|__tests__|spec|testing)(\/|$)|[._-](test|spec)\.\w+$|(^|\/)test_[^/]+\.py$|_test\.(go|py|rs)$/i.test(path);
  }
  var NAMED_TEST = /(?:^|\/)(?:test[_-][^/]*|[^/]*(?:[._-](?:test|spec)|Tests?))\.\w+$/;
  var TEST_HELPER = /(?:^|\/)(?:common|helpers?|utils?|support|fixtures?|testdata|test_?data|snapshots?|__snapshots__|golden|mocks?|__mocks__)\/|(?:^|\/)(?:conftest\.py|__init__\.py|mod\.rs)$/i;
  var NAMELESS = /^(?:mod|index|main|lib|__init__|init)$/;
  function suggestTestFile(source, files) {
    const parts = source.split("/"), own2 = parts.pop().replace(/\.\w+$/, "").toLowerCase();
    const tests = files.filter((f) => isTestPath(f) && (NAMED_TEST.test(f) || !TEST_HELPER.test(f)));
    const folder = parts.pop()?.toLowerCase() ?? "";
    if (NAMELESS.test(own2) && /^(?:src|source|app|lib|)$/.test(folder)) return tests.find((t) => t.split("/").pop().toLowerCase().replace(/\.\w+$/, "").replace(/^test[_-]|[._-](?:test|spec)$/g, "") === own2) ?? null;
    const base2 = NAMELESS.test(own2) ? folder : own2;
    const byName = tests.filter((t) => {
      const tb = t.split("/").pop().toLowerCase();
      return tb.includes(base2) && base2.length >= 3;
    });
    if (byName.length) {
      const dir = source.split("/").slice(0, -1);
      return byName.sort((a, b) => sharedPrefix(b, dir) - sharedPrefix(a, dir) || a.length - b.length)[0];
    }
    return null;
  }
  function sharedPrefix(path, dir) {
    const p = path.split("/");
    let n = 0;
    while (n < dir.length && p[n] === dir[n]) n += 1;
    return n;
  }
  function inTheirWords(told) {
    const link = /https?:\/\/[^\s)\]>"]+/.exec(told)?.[0], rest = told.replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/https?:\/\/\S+/g, "").trim();
    const quote2 = rest.length > 500 ? `${rest.slice(0, 499).trimEnd()}…` : rest;
    if (!link) return `The reporter says how in their own words: “${quote2}”`;
    return `The reporter made an example that shows it: ${link}
Open it and look for what the issue describes.${quote2.length >= 20 ? ` They add: “${quote2}”` : ""}`;
  }
  function wholeLines(code, max) {
    if (code.length <= max) return code;
    const cut = code.slice(0, max), at = cut.lastIndexOf("\n");
    return `${at > 0 ? cut.slice(0, at) : cut}
…the rest is in the issue`;
  }
  function buildGuide(scored, leads, files, testCommand2) {
    const { issue: issue2, features } = scored;
    const r = features.repro;
    const steps = [];
    const primary = leads[0];
    const testFile = primary ? suggestTestFile(primary.path, files) : null;
    if (issue2.askFirst) steps.push({ title: "Ask for it first", detail: `${issue2.askFirst} Comment with what's wrong, the change you'd make and the test you'd add, ask to be assigned, and wait for a yes.`, evidence: "repo" });
    if (features.kind === "try") return [
      ...steps,
      { title: "Check you have what it needs", detail: `The title says it: “${issue2.title.replace(SCOPE, "")}”. If you don't have that, pick another one.`, evidence: "issue" },
      { title: "Follow its steps exactly", detail: r.steps.length ? r.steps.map((s, i) => `${i + 1}. ${s}`).join("\n") : "Open the issue and go through it in order. Write down each command and what it printed.", evidence: r.steps.length ? "issue" : "missing" },
      { title: "Report in the thread", detail: "Say your system and versions, what you ran, what you expected and what you saw, also when it all worked. Leave out anything private.", evidence: "missing" },
      { title: "Then ask about a fix", detail: "If something broke, you're the one who can reproduce it. Offer to fix it, and that becomes your pull request.", evidence: "missing" }
    ];
    const look = leads.length ? {
      title: "Where to look",
      detail: leads.map((l) => `\`${l.path}\`: ${l.why}`).join("\n"),
      evidence: leads.some((l) => l.strength !== "lexical") ? "issue" : "repo"
    } : { title: "Where to look", detail: "Nothing in the issue points at a file. Search the code for the error message or the function named in the title.", evidence: "missing" };
    if (features.kind === "docs") return [
      ...steps,
      { ...look, title: "Find the page" },
      { title: "Fix only what the issue names", detail: "Keep the page's wording and layout, so a maintainer can check the change in one look.", evidence: "issue" },
      { title: "Read it the way readers will", detail: "Build the docs if the contributing guide says how, or use GitHub's preview, and click every link you touched.", evidence: "missing" },
      { title: "Send it", detail: `Open a PR that says "Fixes #${issue2.number}" and shows the page before and after.`, evidence: "issue" }
    ];
    const wanted = issue2.labels.find((l) => FRIENDLY_LABEL.test(l));
    if (features.kind === "feature" && !issue2.askFirst) steps.push(wanted ? { title: "Say how you'd do it", detail: `It's labelled ${wanted}, so help is welcome. Describe your approach in the thread first, in two or three sentences.`, evidence: "issue" } : { title: "Ask before you build", detail: "No label says the maintainers want this, so read the thread. If nobody has agreed yet, say in the thread what you'd add and how it would be used, and wait for a yes.", evidence: "missing" });
    steps.push(
      testCommand2 ? { title: "Get the tests running first", detail: `Copy the project to your computer (\`git clone\`) and run \`${testCommand2}\` before changing anything. If a test fails now, it isn't because of you.`, evidence: "repo" } : { title: "Get the tests running first", detail: "Copy the project to your computer (`git clone`) and find how its tests run (CONTRIBUTING.md, the CI workflow, or package scripts). Nothing in the files fetched says the command.", evidence: "missing" }
    );
    if (features.kind === "feature") {
      steps.push(look, {
        title: "Write a test for the new behaviour",
        detail: `${testFile ? `Add it to \`${testFile}\`` : "Add it next to the tests for the closest existing feature"}. It should fail now, because the feature isn't there, and it settles what you're building.`,
        evidence: testFile ? "repo" : "missing"
      }, {
        title: "Build the smallest version",
        detail: `Do only what was agreed in the thread, run the full suite, and open a PR that says "Closes #${issue2.number}" with an example of the feature in use.`,
        evidence: "issue"
      });
      return steps;
    }
    if (r.steps.length || r.told || r.codeBlocks.length) {
      const gone = "\n\nDo it on the newest code, not the last release. If it works there, somebody fixed it without closing this: say so in the thread and pick another.";
      const how = r.steps.length ? r.steps.map((s, i) => `${i + 1}. ${s}`).join("\n") : r.told ? inTheirWords(r.told) : `Run the snippet from the issue:
\`\`\`
${wholeLines(r.codeBlocks[0], 900)}
\`\`\``;
      const see = r.errors.find((e) => !/^Traceback/.test(e)) ?? r.actual ?? r.errors[0];
      steps.push({ title: "Reproduce it by hand", detail: `${how}${see ? `

You should see: ${see.slice(0, 200)}` : ""}${gone}`, evidence: "issue" });
    } else {
      steps.push({
        title: "Reproduce it by hand",
        detail: `The issue doesn't say how to trigger it. Before writing code, ask the reporter in the thread for ${r.missing.join(", ")}.`,
        evidence: "missing"
      });
    }
    steps.push({
      title: "Turn it into a failing test",
      detail: (testFile ? `Add a test to \`${testFile}\` that does what the reproduction does` : primary && isCodePath(primary.path) ? `Add a test next to \`${primary.path}\` (no existing test file matches it by name) that does what the reproduction does` : "Add a test that does what the reproduction does") + (r.expected ? `, and asserts the expected behaviour: ${r.expected.slice(0, 160).replace(/[.\s]+$/, "")}` : ", and asserts the correct behaviour") + ". Run it and watch it fail for the same reason the issue describes. A test that fails for a different reason doesn't count.",
      evidence: testFile || primary && isCodePath(primary.path) ? "repo" : "missing"
    });
    steps.push(look);
    steps.push({
      title: "Fix, then prove it",
      detail: `Make the smallest change that turns your test green, run the full suite, and open a PR that says "Fixes #${issue2.number}" and shows the test failing before and passing after.`,
      evidence: "issue"
    });
    return steps;
  }

  // web/src/lib/rag/welcome.ts
  var INSIDE2 = /^(?:OWNER|MEMBER|COLLABORATOR)$/;
  var outsider = (p) => !!p.author_association && !INSIDE2.test(p.author_association) && p.user?.type !== "Bot" && !/\[bot\]$/.test(p.user?.login ?? "[bot]");
  var ENOUGH = 5;
  var CROWDED = 50;
  var wait = (hours) => hours < 1 ? "an hour" : hours < 36 ? `${Math.round(hours)} hour${Math.round(hours) === 1 ? "" : "s"}` : `${Math.round(hours / 24)} days`;
  function welcomeOf(closed, waiting) {
    const outside = closed.filter(outsider);
    if (!closed.length) return null;
    const merged = outside.filter((p) => p.merged_at);
    const took = merged.map((p) => (Date.parse(p.merged_at) - Date.parse(p.created_at)) / 36e5).sort((a, b) => a - b);
    const hours = took.length ? took[Math.floor((took.length - 1) / 2)] : null, share = outside.length ? merged.length / outside.length : 0;
    const mood = outside.length < ENOUGH ? "few" : !merged.length ? "shut" : share >= 0.5 && hours <= 24 * 7 ? "good" : "slow";
    const people = new Set(merged.map((p) => p.user?.login)).size;
    const queue2 = waiting >= CROWDED ? ` ${waiting >= 100 ? "Over 100" : waiting} are waiting now, so yours may too.` : "";
    const say = mood === "few" ? `${outside.length ? `Only ${outside.length}` : "None"} of the last ${closed.length} pull requests closed here came from outside, so ask in the issue before you put in much work.` : mood === "shut" ? `None of the last ${outside.length} pull requests from outside was merged. Ask first if they take them.` : `${merged.length} of the last ${outside.length} pull requests from outside were merged${people > 1 ? `, from ${people} people` : ""}, half of them within ${wait(hours)}.${queue2}`;
    return { outside: outside.length, merged: merged.length, people, hours: hours === null ? null : Math.round(hours * 10) / 10, waiting, mood, say, record: null };
  }
  var DAY2 = 864e5;
  var stretches = (now) => [[75, 31], [120, 76]].map(([from, to]) => [from, to].map((d) => new Date(now - d * DAY2).toISOString().slice(0, 10)).join(".."));
  function recordOf(opened, team, sampled) {
    const judged = opened.filter((p) => outsider(p) && !team.has(p.user.login.toLowerCase()) && !(p.state === "open" && p.draft));
    if (judged.length < 10) return null;
    const merged = judged.filter((p) => p.merged_at), waiting = judged.filter((p) => p.state === "open").length, closed = judged.length - merged.length - waiting;
    const by = /* @__PURE__ */ new Map();
    for (const p of judged) by.set(p.user.login, (by.get(p.user.login) ?? 0) + 1);
    const once = judged.filter((p) => by.get(p.user.login) < 3);
    const took = merged.map((p) => (Date.parse(p.merged_at) - Date.parse(p.created_at)) / 36e5).sort((a, b) => a - b);
    const hours = took.length ? took[Math.floor((took.length - 1) / 2)] : null, share = merged.length / judged.length;
    const rest = [waiting && `${waiting} ${waiting === 1 ? "is" : "are"} still waiting`, closed && `${closed} ${closed === 1 ? "was" : "were"} closed`].filter(Boolean).join(" and ");
    const say = merged.length ? `${merged.length} of ${judged.length} pull requests from outside, opened one to four months ago, were merged${took.length >= 5 ? `, half of them within ${wait(hours)}` : ""}.${rest ? ` ${rest[0].toUpperCase()}${rest.slice(1)}.` : ""}` : `None of the ${judged.length} pull requests from outside opened one to four months ago was merged.${rest ? ` ${rest}.` : ""} Ask first if they take them.`;
    return {
      outside: judged.length,
      merged: merged.length,
      people: new Set(merged.map((p) => p.user.login)).size,
      hours: hours === null ? null : Math.round(hours * 10) / 10,
      waiting,
      mood: !merged.length ? "shut" : share >= 0.5 && hours <= 24 * 7 ? "good" : "slow",
      say,
      record: { judged: judged.length, merged: merged.length, waiting, closed, newcomers: { judged: once.length, merged: once.filter((p) => p.merged_at).length }, sampled }
    };
  }
  var BY_HAND = /^(?:GitHub-Pull-Request: \S+#\d+|Pull Request resolved: https:\/\/github\.com\/\S+\/pull\/\d+|Closes #\d+ from \S+)/m;
  function landedByHand(w, messages) {
    const n = messages.filter((m) => BY_HAND.test(m)).length;
    if (n < 5) return w;
    return { ...w, mood: "slow", byHand: n, record: null, say: `It takes changes without GitHub's merge button, so its pull requests look closed even when they went in. ${n} of its last ${messages.length} changes came from one. Read how in its contributing guide first.` };
  }
  function answerOf(w) {
    const r = w?.record;
    if (!w || !r && w.mood === "few") return "Too early to say.";
    if (w?.byHand) return "Yes, in its own way.";
    if (!w.merged) return "Not lately.";
    if (r && r.waiting > r.judged / 2) return "Most are still waiting.";
    const share = w.merged / w.outside;
    return share > 0.56 ? "Mostly, yes." : share >= 0.44 ? "About half the time." : share > 0.26 ? "Sometimes." : share >= 0.14 ? "About one in five." : "Rarely.";
  }

  // web/src/lib/rag/issue-worth.ts
  var count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  var day = 864e5;
  var ago3 = (days) => days < 1 ? "today" : days === 1 ? "yesterday" : days < 60 ? `${days} days ago` : days < 730 ? `${Math.round(days / 30)} months ago` : `${Math.floor(days / 365)} years ago`;
  function worthOf(issue2, kind, now = /* @__PURE__ */ new Date()) {
    const critical = criticalBecause(issue2, kind), matters = [];
    let short = null;
    const say = (text, few) => {
      matters.push(text);
      short ??= few;
    };
    if (critical) say(critical.because, critical.short);
    if (issue2.milestone) say(`Maintainers planned it for ${issue2.milestone}, so somebody is waiting for it.`, `planned for ${issue2.milestone}`);
    const people = issue2.reactions ?? 0;
    if (people > 1) say(`${people} people reacted to it.`, `${people} people reacted`);
    const wrote = new Set((issue2.commentAuthors ?? []).filter((a, i) => a !== issue2.author && a !== "ghost" && !/\[bot\]$/.test(a) && !issue2.byMaintainer?.[i]));
    if (wrote.size > 1) say(`${count(wrote.size, "person", "people")} besides the reporter wrote in the thread.`, `${wrote.size} others wrote in`);
    const last = issue2.byMaintainer?.lastIndexOf(true) ?? -1, who = issue2.commentAuthors?.[last], at = issue2.commentDates?.[last];
    if (last >= 0 && who && who !== issue2.author) say(`${who}, who can merge here, answered ${at ? ago3(Math.max(0, Math.floor((now.getTime() - Date.parse(at)) / day))) : "in the thread"}. Read what they want before you start.`, "a maintainer answered");
    if (!matters.length) matters.push(issue2.commentBodies === void 0 && issue2.comments > 0 ? "Its thread wasn't read, so we can't say who else needs it." : "Nobody but the reporter has asked for it yet. Fine to learn on, but it may wait longer for a review.");
    return { matters, short };
  }
  function freeOf(p) {
    const said2 = p.reasons.filter((r) => r.about === "free").map((r) => r.text);
    if (!p.pickable) return { answer: "Not right now", why: said2 };
    return said2.length ? { answer: "Ask first", why: said2 } : { answer: "Yes", why: ["No open pull request, nobody assigned, and nobody in the thread has asked for it."] };
  }

  // web/src/lib/rag/issue-map.ts
  var URGENT_LABEL = /\b(?:priority|severity|impact|importance|sev|prio)\b[\s:/_-]*(?:critical|highest|high|urgent|important|major|p?0|p1|s?0|s1)\b|^(?:[\w ]+[:/]\s*)?(?:critical(?:[- ]?(?:bug|issue|urgent))?|blocker|release[- ]blocker|showstopper|urgent|high[- ]priority|p0|p1)$|^p\d-(?:urgent|important|\w+-blocker)$/i;
  var SECURITY_LABEL = /^(?:[\w ]+[:/]\s*)?(?:security|vulnerability)(?: (?:issue|bug|vulnerability))?$/i;
  var REGRESSION_LABEL = /\bregression\b/i;
  var HARM = [
    [/\b(?:RCE|remote code execution|(?:sql|command|code|prompt|header) injection|XSS|SSRF|CSRF|path traversal|privilege escalation|auth(?:entication|orization)? bypass|(?:leaks?|exposes?|exposed) (?:[\w-]+ ){0,3}(?:secrets?|credentials?|tokens?|passwords?|api keys?))\b/i, "can let someone in or leak a secret"],
    [/\b(?:data loss|los(?:es|ing|t) (?:[\w-]+ ){0,3}(?:data|rows?|records?|messages?|events?|changes|files?|updates|writes|entries)|corrupt(?:s|ed|ing|ion)?|silently (?:drop(?:s|ped)?|los(?:es|t)|discard(?:s|ed)?|delete[sd]?|overwrit(?:es|ten)|truncate[sd]?))\b/i, "can lose or damage data"],
    [/\b(?:segfaults?|segmentation fault|SIGSEGV|SIGABRT|core dump(?:ed|s)?|panics?|crash(?:es|ed|ing)?|crashloop\w*|restart loop)\b/i, "brings the program down"],
    [/\b(?:deadlocks?|hangs?|hung|freez(?:es|ing)|frozen|infinite(?:ly)? (?:loops?|recursion|recurs\w*)|stuck (?:forever|indefinitely|in)|never (?:returns|finishes|completes|terminates))\b/i, "makes it stop responding"],
    [/\b(?:memory leaks?|leaks? (?:memory|goroutines?|connections?|file (?:descriptors?|handles?)|threads?)|out of memory|OOM(?:s|[- ]?killed)?|unbounded (?:memory|growth))\b/i, "uses up memory or connections until something breaks"],
    [/\b(?:(?:wrong|incorrect|invalid) (?:[\w-]+ )?(?:results?|values?|answers?|outputs?|totals?|counts?|gradients?|predictions?|numbers?|data)|(?:returns?|gives?|computes?|produces?|writes?|reports?) (?:the )?(?:wrong|incorrect))\b/i, "gives a wrong answer that looks right"],
    [/\bsilently (?:skip(?:s|ped)?|ignore[sd]?|swallow(?:s|ed)?|fail(?:s|ed)?|succeeds?|return(?:s|ed)?)\b/i, "goes wrong without telling anyone"],
    [/\bregression\b(?! (?:tests?|model|trees?|line|coefficients?|analysis|task|loss|head|suite))|\b(?:broken|stopped working|no longer works?|fails?|broke) (?:since|after (?:upgrading|updating)|in) v?\d+\.\d+/i, "worked before and stopped working"]
  ];
  var NOT_HARM = /\b(?:add|support|allow|improve|document|proposal|refactor|clean ?up|fuzz|evaluate|investigate|tests? for|avoid|prevent)\b[^:]{0,60}$/i;
  var NOT_HARM_AFTER = /^\W*(?:fix(?:es)?|risks?|protections?|checks?|guards?|prevention|tests?|handling|handlers?|detection|reports?|reporting|reporters?|logs?|recovery|messages?)\b/i;
  var harmIn = (title) => HARM.findIndex(([says]) => {
    const m = says.exec(title);
    return m && !NOT_HARM.test(title.slice(0, m.index)) && !NOT_HARM_AFTER.test(title.slice(m.index + m[0].length));
  });
  var plain = (title) => title.replace(/`[^`]*`/g, (m) => " ".repeat(m.length));
  function criticalBecause(issue2, kind = issueKind(issue2)) {
    if (kind === "feature" || kind === "docs" || kind === "question" || kind === "try") return null;
    const urgent = issue2.labels.find((l) => URGENT_LABEL.test(l) || SECURITY_LABEL.test(l));
    const title = plain(issue2.title);
    const at = harmIn(title);
    if (at >= 0) {
      const [says, harm] = HARM[at], said2 = `the title says “${says.exec(title)[0]}”: it ${harm}.`;
      return { short: harm, because: urgent ? `Labelled ${urgent}, and ${said2}` : said2.replace(/^t/, "T") };
    }
    if (urgent) return { short: `labelled ${urgent}`, because: `Maintainers labelled it ${urgent}.` };
    const back = issue2.labels.find((l) => REGRESSION_LABEL.test(l));
    return back ? { short: "worked before and stopped working", because: `Labelled ${back}: it worked before and stopped working.` } : null;
  }
  var TOP_LABEL = /\b(?:critical|blocker|showstopper|urgent|p?0|s0|security|vulnerability)\b/i;
  function weight(issue2) {
    const harm = harmIn(plain(issue2.title));
    const labels = issue2.labels.filter((l) => URGENT_LABEL.test(l) || SECURITY_LABEL.test(l));
    return (labels.some((l) => TOP_LABEL.test(l)) ? 10 : labels.length ? 3.5 : 0) + (harm < 0 ? 0 : HARM.length - harm);
  }
  var MAP_SIZE = 300;
  function issueMap(scored) {
    const newest = scored.length > MAP_SIZE ? [...scored].sort((a, b) => b.issue.updatedAt.localeCompare(a.issue.updatedAt)).slice(0, MAP_SIZE) : [...scored];
    const talk = (i) => (i.reactions ?? 0) * 2 + i.comments;
    return newest.map((s) => ({ s, critical: criticalBecause(s.issue, s.features.kind) })).sort((a, b) => Number(Boolean(b.critical)) - Number(Boolean(a.critical)) || (a.critical && b.critical ? weight(b.s.issue) - weight(a.s.issue) : 0) || talk(b.s.issue) - talk(a.s.issue) || b.s.issue.number - a.s.issue.number).map(({ s: { issue: issue2, features, pickable, reasons }, critical }) => ({
      number: issue2.number,
      title: issue2.title,
      url: issue2.url,
      kind: features.kind,
      labels: issue2.labels.slice(0, 3),
      comments: issue2.comments,
      reactions: issue2.reactions ?? 0,
      updatedAt: issue2.updatedAt,
      critical,
      wanted: worthOf(issue2, features.kind).short,
      held: pickable ? null : reasons[0]?.text ?? null,
      unread: pickable && issue2.comments > 0 && issue2.commentBodies === void 0
    }));
  }

  // web/src/lib/rag/issue-scout-run.ts
  var PAGES = 3;
  var COMMENT_FETCH = 8;
  var MAX_TREE_FILES = 2e4;
  var HALF = "GitHub stopped answering part way, so only the most recently active issues were read.";
  var NAME = /^[A-Za-z0-9](?:[A-Za-z0-9._-]{0,98})$/;
  function parseRepoInput(input) {
    const name = repoFrom(input);
    if (!name) return null;
    const [owner, repo] = name.split("/"), issue2 = /\/(?:issues|pull)\/(\d{1,9})(?:\D|$)/.exec(input)?.[1];
    return { owner, repo, ...issue2 ? { issue: Number(issue2) } : {} };
  }
  var LATER2 = /^\W*(?:backlog|future|some ?day|later|icebox|unplanned|untriaged|triage|parking lot|wish ?list|long[- ]term|needs? .*|no milestone|x|next(?: major)?)\W*$/i;
  function toScoutIssue(raw) {
    return {
      number: raw.number,
      title: raw.title,
      body: raw.body,
      url: raw.html_url,
      labels: raw.labels.map((l) => typeof l === "string" ? l : l.name ?? "").filter(Boolean),
      comments: raw.comments,
      reactions: raw.reactions?.total_count ?? 0,
      createdAt: raw.created_at,
      updatedAt: raw.updated_at,
      assignees: (raw.assignees ?? []).map((a) => a.login),
      author: raw.user?.login ?? "",
      ...raw.milestone?.title && raw.milestone.state !== "closed" && !LATER2.test(raw.milestone.title) ? { milestone: raw.milestone.title.slice(0, 60) } : {}
    };
  }
  function trackerIn(texts, repo) {
    for (const t of texts) for (const m of t.matchAll(/https?:\/\/[^\s)>\]"'`]+/g)) {
      const at = m[0].replace(/[.,;:]+$/, "");
      if (/^https:\/\/github\.com\//i.test(at) && (!/\/(?:issues|discussions)/i.test(at) || at.toLowerCase().includes(`${repo.toLowerCase()}/issues`))) continue;
      if (/\b(?:issues?|bugs?|bugzilla|jira|trac|tickets?|tracker|code\.djangoproject)\b/i.test(at) && !/\.(?:svg|png)\b|badge|shields/i.test(at)) return at;
    }
    return null;
  }
  function guessTestCommand(files, packageJson) {
    const has = (...names) => names.some((f) => files.includes(f)), node = packageJson?.scripts?.test && !/no test specified/.test(packageJson.scripts.test);
    const ways = [
      [Boolean(node), /\.(?:[cm]?[jt]sx?|vue|svelte)$/, has("pnpm-lock.yaml") ? "pnpm test" : has("yarn.lock") ? "yarn test" : "npm test"],
      [has("Cargo.toml"), /\.rs$/, "cargo test"],
      [has("go.mod"), /\.go$/, "go test ./..."],
      [has("pyproject.toml", "setup.py", "pytest.ini", "tox.ini"), /\.pyx?$/, files.some((f) => /(^|\/)(test_[^/]+|[^/]+_test)\.py$/.test(f)) ? "pytest" : null],
      [has("pom.xml"), /\.(?:java|kt|scala)$/, "mvn test"],
      [has("build.gradle", "build.gradle.kts"), /\.(?:java|kt|scala|groovy)$/, "./gradlew test"],
      [has("x.py") && has("Cargo.toml"), /\.rs$/, "./x test"],
      [files.includes("src/all.bash") && files.includes("src/make.bash"), /\.go$/, "cd src && ./all.bash"],
      [files.includes("tests/runtests.py"), /\.py$/, "python tests/runtests.py"],
      [has("Gemfile") && files.some((f) => f.startsWith("spec/")), /\.rb$/, "bundle exec rspec"]
    ];
    const found = ways.filter(([is]) => is).map(([, code, run]) => ({ run, n: files.filter((f) => code.test(f)).length }));
    return found.reverse().sort((x, y) => y.n - x.n)[0]?.run ?? null;
  }
  async function fetchProfile(login, token) {
    if (!NAME.test(login)) throw new Error("Not a valid GitHub username.");
    const [repos, merged] = await Promise.all([
      githubApi(
        `/users/${login}/repos?per_page=100&sort=pushed`,
        token
      ),
      githubApi(
        `/search/issues?q=${encodeURIComponent(`author:${login} is:pr is:merged`)}&per_page=50&sort=updated`,
        token
      )
    ]);
    const languages2 = {};
    const now = Date.now();
    for (const r of repos) {
      if (!r.language) continue;
      const ageYears = (now - Date.parse(r.pushed_at)) / (365 * 864e5);
      languages2[r.language] = (languages2[r.language] ?? 0) + Math.max(0.2, 1 - ageYears / 3);
    }
    return {
      login,
      languages: languages2,
      mergedPrTitles: merged.items.map((i) => i.title),
      mergedPrCount: merged.total_count
    };
  }
  async function readOpen(owner, repo, token, notes) {
    const base2 = `/repos/${owner}/${repo}`, found = /* @__PURE__ */ new Map();
    const add = (list) => {
      for (const i of list) if (!found.has(i.number)) found.set(i.number, { ...i, body: calmPost(i.body) });
    };
    for (let page = 1; page <= PAGES; page += 1) {
      const list = await githubApi(`${base2}/issues?state=open&per_page=100&sort=updated&page=${page}`, token).catch((e) => {
        if (page === 1) throw e;
        return null;
      });
      if (!list) {
        notes.push(HALF);
        break;
      }
      add(list);
      if (list.length < 100) return [...found.values()];
    }
    const [labels, prs] = await Promise.all([
      githubApi(`${base2}/labels?per_page=100`, token).catch(() => []),
      githubApi(`${base2}/pulls?state=open&per_page=100&sort=created&direction=desc`, token).catch(() => [])
    ]);
    add(prs.map((p) => ({ ...p, pull_request: {} })));
    const friendly = labels.map((l) => l.name).filter((n) => FRIENDLY_LABEL.test(n)).slice(0, 3);
    for (const list of await Promise.all(friendly.map((l) => githubApi(`${base2}/issues?state=open&per_page=50&sort=updated&labels=${encodeURIComponent(l)}`, token).catch(() => [])))) add(list);
    return [...found.values()];
  }
  async function readRecord(owner, repo, token) {
    const [team, ...pages] = await Promise.all([
      githubApi(`/repos/${owner}/${repo}/assignees?per_page=100`, token),
      ...stretches(Date.now()).map((when) => githubApi(`/search/issues?per_page=100&sort=created&order=desc&q=${encodeURIComponent(`repo:${owner}/${repo} is:pr created:${when}`)}`, token))
    ]);
    return recordOf(pages.flatMap((p) => p.items.map((i) => ({ ...i, merged_at: i.pull_request?.merged_at ?? null }))), new Set(team.map((t) => t.login.toLowerCase())), pages.some((p) => p.total_count > p.items.length));
  }
  async function readThread(owner, repo, issue2, token) {
    const last = Math.max(1, Math.ceil(issue2.comments / 100));
    const read2 = (page) => githubApi(`/repos/${owner}/${repo}/issues/${issue2.number}/comments?per_page=100${page > 1 ? `&page=${page}` : ""}`, token);
    return (await Promise.all(last > 1 ? [read2(last - 1), read2(last)] : [read2(1)])).flat();
  }
  async function readTogether(owner, repo, issues, threads, small, token) {
    const need = issues.filter((i) => i.comments <= 100 && !threads.has(i.number));
    if (need.length < 3 || !(token || small)) return;
    const got = /* @__PURE__ */ new Map();
    if (token) for (const [n, c] of await githubThreads(owner, repo, need.map((i) => i.number), token).catch(() => [])) got.set(n, c);
    else {
      const latest = await githubApi(`/repos/${owner}/${repo}/issues/comments?sort=updated&direction=desc&per_page=100`, token).catch(() => []);
      if (Array.isArray(latest)) for (const c of latest) {
        const n = Number(/\/(\d+)$/.exec(c.issue_url ?? "")?.[1]);
        if (n) got.set(n, [...got.get(n) ?? [], c]);
      }
    }
    for (const i of need) {
      const all = got.get(i.number);
      if (all && all.length >= i.comments) threads.set(i.number, Promise.resolve(all.sort((x, y) => (x.created_at ?? "").localeCompare(y.created_at ?? ""))));
    }
  }
  var SHELF_MS = 10 * 6e4;
  var SHELF_SIZE = 24;
  async function readProject(owner, repo, token, prepare) {
    const notes = [];
    const visibility = await githubApi(
      `/repos/${owner}/${repo}`,
      token
    ).catch((error) => {
      if (error instanceof GithubApiError && (error.status === 403 || error.status === 429)) throw error;
      return null;
    });
    const isPublic = visibility !== null && visibility.private === false && (visibility.visibility === void 0 || visibility.visibility === "public");
    if (!isPublic) throw new GithubApiError(404, `/repos/${owner}/${repo}`);
    const branch = visibility.default_branch ?? "main";
    prepare?.(owner, repo, branch);
    const shut2 = visibility.has_issues === false;
    if (visibility.archived) notes.push("This project is archived: nobody can merge a change there any more. Look for the project that replaced it.");
    else if (shut2) notes.push("This project doesn't take issues on GitHub. Its README or contributing guide says where they go.");
    const [rawIssues, repoLanguages, tree, closed, record] = await Promise.all([
      // Nothing to list, so nothing to page through.
      shut2 ? Promise.resolve([]) : readOpen(owner, repo, token, notes),
      githubApi(`/repos/${owner}/${repo}/languages`, token).catch(() => ({})),
      githubApi(
        `/repos/${owner}/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
        token
      ).catch(() => ({ tree: [], truncated: true })),
      githubApi(`/repos/${owner}/${repo}/pulls?state=closed&sort=updated&direction=desc&per_page=100`, token).catch(() => []),
      readRecord(owner, repo, token).catch(() => null)
    ]);
    let welcome = visibility.archived ? null : record ?? welcomeOf(Array.isArray(closed) ? closed : [], rawIssues.filter((i) => i.pull_request).length);
    if (welcome && welcome.outside >= 5 && welcome.merged / welcome.outside < 0.1) {
      const commits = await githubApi(`/repos/${owner}/${repo}/commits?per_page=100`, token).catch(() => []);
      welcome = landedByHand(welcome, commits.map((c) => c.commit.message));
    }
    const files = tree.tree.filter((e) => e.type === "blob").map((e) => e.path).slice(0, MAX_TREE_FILES);
    if (tree.truncated) notes.push("GitHub truncated the file tree, so some file leads may be missing.");
    const rules = files.filter((f) => /^(?:\.github\/|docs\/)?contributing(?:[_-]guid(?:e|elines))?\.(?:md|rst|txt)$/i.test(f) || PR_TEMPLATE.test(f)).slice(0, 3).concat(files.filter((f) => /^(?:\.github\/|docs\/)?ai[_-]?(?:usage[_-]?)?policy\.md$/i.test(f)).slice(0, 1));
    const readText = async (path) => calm(await fileText(owner, repo, branch, path) ?? await githubApi(`/repos/${owner}/${repo}/contents/${path.split("/").map(encodeURIComponent).join("/")}?ref=${encodeURIComponent(branch)}`, token).then((r) => new TextDecoder().decode(Uint8Array.from(atob((r.content ?? "").replace(/\s/g, "")), (c) => c.charCodeAt(0)))).catch(() => ""));
    const readme = shut2 ? files.find((f) => /^readme(?:\.\w+)?$/i.test(f)) : void 0;
    const read2 = await Promise.all(rules.map((path) => readText(path).then((text) => text ? { path, text } : null)));
    const guides = read2.filter((f) => f !== null), gate = gateOf(guides), claiming = claimingOf(guides);
    if (claiming.rules.length) notes.unshift(`How this project wants it done. ${claiming.rules[0].path} says: ${claiming.rules.slice(0, 3).filter((r) => r.text !== gate?.text).map((r) => `"${r.text}"`).join(" ")}`);
    else if (claiming.free) notes.unshift("You don't need permission to start here, its contributing guide says so. Leave a comment that you're on it, so nobody does it twice.");
    if (gate) notes.unshift(`${gate.kind === "shut" ? "This project isn't taking pull requests from outside" : "Read this before you pick one, or your pull request may be closed"}. ${gate.path} says: "${gate.text.replace(/[*`]/g, "")}"`);
    const ai = ruleOf(guides, void 0, "ai");
    if (ai.quotes.length && ai.path && ai.quotes[0].text !== gate?.text) {
      const said3 = ai.quotes[0].text.replace(/[*`]/g, "").trim();
      notes.push(/[:,]$|^(?:if (?:yes|so)|edit the list)\b/i.test(said3) ? `If you use AI, this project has rules about it. Read them in ${ai.path} first.` : `If you use AI: ${ai.path} says "${said3}"`);
    }
    let packageJson = null;
    if (files.includes("package.json")) {
      try {
        packageJson = JSON.parse(await readText("package.json"));
      } catch {
      }
    }
    const guess = guessTestCommand(files, packageJson), said2 = testCommandIn(guides, guess);
    const notesFile = said2 ? null : files.find((f) => f === "AGENTS.md") ?? files.find((f) => /^docs?\/.*(?:development|developing|dev)[-_]?guide\.(?:md|rst)$/i.test(f));
    const listed2 = notesFile ? testCommandIn([{ path: "CONTRIBUTING.md", text: await readText(notesFile) }], guess) : null;
    const testCommand2 = said2 ?? listed2 ?? guess;
    const tracker = shut2 ? trackerIn([...readme ? [await readText(readme)] : [], ...guides.map((g) => g.text)], `${owner}/${repo}`) : null;
    return { tracker, branch, rawIssues, repoLanguages, files, gate, claiming, testCommand: testCommand2, welcome, notes, tried: triedOn(Array.isArray(closed) ? closed : []), threads: /* @__PURE__ */ new Map() };
  }
  function fromShelf(shelf2, owner, repo, token, prepare) {
    const key = `${owner}/${repo}`.toLowerCase(), was = shelf2?.get(key);
    if (was && Date.now() - was.at < SHELF_MS) return was.read;
    const read2 = readProject(owner, repo, token, prepare);
    if (shelf2) {
      shelf2.delete(key);
      shelf2.set(key, { at: Date.now(), read: read2 });
      const drop = () => {
        if (shelf2.get(key)?.read === read2) shelf2.delete(key);
      };
      read2.then((r) => {
        if (r.notes.includes(HALF)) drop();
      }, drop);
      for (const old of shelf2.keys()) {
        if (shelf2.size <= SHELF_SIZE) break;
        shelf2.delete(old);
      }
    }
    return read2;
  }
  async function scoutRepository(input, help) {
    const target = parseRepoInput(input.repo);
    if (!target) throw new Error("Give a repository as owner/name or a github.com URL.");
    const { owner, repo, issue: asked2 } = target;
    const token = input.token;
    const wanted = Math.max(1, Math.min(10, input.limit ?? 5));
    const limit = input.jev ? Math.min(10, wanted + 4) : wanted;
    const readAt = (/* @__PURE__ */ new Date()).toISOString();
    const project = await fromShelf(help.shelf, owner, repo, token, help.prepare);
    const { tracker, branch, repoLanguages, files, gate, claiming, testCommand: testCommand2, welcome, tried, threads } = project, small = project.rawIssues.length < 100, rawIssues = [...project.rawIssues], notes = [...project.notes];
    let one = null;
    if (asked2) {
      one = rawIssues.find((i) => i.number === asked2) ?? await githubApi(`/repos/${owner}/${repo}/issues/${asked2}`, token).then((i) => ({ ...i, body: calmPost(i.body) }), () => null);
      if (!one) notes.push(`Couldn't read issue #${asked2}, so here are the project's best open issues instead.`);
      else if (one.pull_request) {
        notes.push(`#${asked2} is a pull request, so here are the project's open issues instead.`);
        one = null;
      } else {
        if (one.state === "closed") notes.push(`#${asked2} is already closed.`);
        if (!rawIssues.includes(one)) rawIssues.push(one);
      }
    }
    let profile = null;
    if (input.user) {
      try {
        profile = await fetchProfile(input.user.trim(), token);
      } catch {
        notes.push(`Couldn't read ${input.user}'s public profile, so the ranking isn't personalised.`);
      }
    }
    const fixes = /* @__PURE__ */ new Map();
    for (const pr of rawIssues) if (pr.pull_request) for (const n of issuesFixedBy(pr)) {
      if (n === pr.number) continue;
      const was = fixes.get(n), newest = !was || pr.number > was.number ? pr : { number: was.number, html_url: was.url };
      fixes.set(n, { number: newest.number, url: newest.html_url, count: (was?.count ?? 0) + 1 });
    }
    const named = /* @__PURE__ */ new Map();
    for (const pr of rawIssues) if (pr.pull_request) {
      for (const n of issuesNamedBy(pr, `${owner}/${repo}`)) if (n !== pr.number) named.set(n, { number: pr.number, url: pr.html_url });
    }
    const open = rawIssues.filter((i) => !i.pull_request).map(toScoutIssue), rule = labelRule(gate), known2 = [...new Set(open.flatMap((i) => i.labels))];
    const stillOpen = new Set(rawIssues.map((i) => i.number));
    const issues = open.map((i) => ({ ...i, waits: waitsFor(i, stillOpen) ?? void 0, openFix: fixes.get(i.number), tried: tried.get(i.number), mentionedBy: named.get(i.number), barred: (i.number === one?.number && one.state === "closed" ? `#${i.number} is closed. Only take it up again if it still happens on the newest code, and say so in the thread first.` : null) ?? barredByForm(i.body) ?? barredBy(rule, i.labels, known2), askFirst: askFirstFor(claiming, i.labels, known2) }));
    const spoken = issues.filter((i) => i.openFix).length;
    const first = rankIssues(issues, profile, repoLanguages, void 0, input.first, input.likes ?? "");
    const unreadable = /* @__PURE__ */ new Set();
    let spent = null;
    const readComments = async (s) => {
      let read2 = threads.get(s.issue.number);
      if (!read2) {
        read2 = readThread(owner, repo, s.issue, token);
        threads.set(s.issue.number, read2);
        read2.catch(() => threads.delete(s.issue.number));
      }
      const comments = await read2.catch((e) => {
        if (e instanceof GithubApiError && (e.status === 403 || e.status === 429)) spent = e;
        return null;
      });
      if (comments) {
        s.issue.commentBodies = comments.map((c) => calmPost(c.body));
        s.issue.commentAuthors = comments.map((c) => c.user?.login ?? "ghost");
        s.issue.commentDates = comments.map((c) => c.created_at ?? s.issue.updatedAt);
        s.issue.byMaintainer = comments.map((c) => /^(OWNER|MEMBER|COLLABORATOR)$/.test(c.author_association ?? ""));
      } else unreadable.add(s.issue.number);
    };
    const isUnread = (s) => s.issue.comments > 0 && s.issue.commentBodies === void 0;
    const front = first.slice(0, one ? 0 : COMMENT_FETCH).filter((s) => s.issue.comments > 0);
    const readAll = async (list) => {
      await readTogether(owner, repo, list.map((s) => s.issue), threads, small, token);
      await Promise.all(list.map(readComments));
    };
    await readAll(front);
    const rank = () => {
      const all2 = rankIssues(issues, profile, repoLanguages, void 0, input.first, input.likes ?? "");
      return one ? all2.filter((s) => s.issue.number === one.number) : all2;
    };
    let ranked = rank();
    while (!spent) {
      const unchecked = ranked.filter((s) => !unreadable.has(s.issue.number)).slice(0, limit).filter(isUnread);
      if (!unchecked.length) break;
      await readAll(unchecked);
      ranked = rank();
    }
    if (spent && (!help.last || !ranked.some((s) => s.issue.comments > 0 && !isUnread(s)))) throw spent;
    const all = one ? [] : issueMap(ranked);
    ranked = ranked.filter((s) => !isUnread(s)).slice(0, limit);
    if (spent) notes.push("GitHub's hourly limit ran out part way, so only the issues that could be checked are here. Try again within the hour for the rest.");
    else if (unreadable.size) {
      notes.push(`Couldn't read the comments on ${unreadable.size} issue(s), so they were left out of the picks.`);
    }
    const chosen = ranked.slice(0, 6).filter((s) => !s.issue.openFix).map((s) => s.issue);
    if (chosen.length) {
      const find = (more) => githubApi(`/search/issues?per_page=100&sort=created&q=${encodeURIComponent(`repo:${owner}/${repo} is:pr${more} in:title,body (${chosen.map((i) => i.number).join(" OR ")})`)}`, token).catch(() => null);
      let found = await find("");
      if (found && (found.total_count ?? 0) > 100) found = await find(" -is:merged") ?? found;
      const items = found?.items ?? [], landed = landedOn(items, `${owner}/${repo}`);
      const older = triedOn(items.filter((p) => p.state !== "open")), fixing = items.filter((p) => p.state === "open");
      let taken = false;
      for (const i of chosen) {
        i.tried = older.get(i.number) ?? i.tried;
        i.landed = landed.get(i.number);
        const prs = fixing.filter((p) => p.number !== i.number && issuesFixedBy(p).includes(i.number)).sort((x, y) => y.number - x.number);
        if (prs[0]) {
          i.openFix = { number: prs[0].number, url: prs[0].html_url, count: prs.length };
          taken = true;
        }
      }
      if (older.size || landed.size || taken) {
        const again = rank();
        ranked = taken && !one ? again.filter((s) => !isUnread(s) && !unreadable.has(s.issue.number)).slice(0, limit) : ranked.map((s) => again.find((a) => a.issue.number === s.issue.number) ?? s);
      }
    }
    const fits = /* @__PURE__ */ new Map();
    if (input.jev && ranked.length) {
      const person = { likes: input.likes ?? "", languages: profile ? Object.entries(profile.languages).sort((a, b) => b[1] - a[1]).map(([l]) => l) : [], merged: profile?.mergedPrTitles ?? [] };
      let why2 = "";
      await Promise.all(ranked.map((s) => fitOf(input.jev, s.issue, person).then((f) => {
        fits.set(s.issue.number, f);
      }, (e) => {
        why2 = e instanceof JevError ? e.message : "It didn't answer.";
      })));
      if (!fits.size) notes.push(`No second opinion this time. ${why2} The order below is ours.`);
      else ranked = ranked.map((s, i) => ({ s, i, v: fits.has(s.issue.number) ? worthOfFit(fits.get(s.issue.number)) : 0 })).sort((a, b) => Number(b.s.pickable) - Number(a.s.pickable) || b.v - a.v || a.i - b.i).map((x) => x.s);
    }
    ranked = ranked.slice(0, wanted);
    const byName = ranked.map((s) => locateFiles(s.issue, files, void 0, repo));
    const better = ranked.length ? await help.fromCode(owner, repo, branch, ranked.map((s, i) => ({ title: s.issue.title, body: s.issue.body, named: byName[i] }))) : null;
    if (ranked.length && !better) notes.push("The code itself couldn't be read this time, so files are suggested by name only.");
    const webBudget = help.search?.calls ?? 0;
    let webCalls = 0;
    let webSkipped = 0;
    const webFailures = [];
    const picks = await Promise.all(
      ranked.map(async (s, i) => {
        const leads = better?.[i] ?? byName[i];
        let seenElsewhere = [];
        const error = s.features.repro.errors.find((e) => !/^Traceback/.test(e));
        if (help.search && error && s.pickable) {
          if (webCalls >= webBudget) {
            webSkipped += 1;
          } else {
            webCalls += 1;
            seenElsewhere = await help.search.run(error).catch((e) => {
              webFailures.push(e instanceof Error ? e.message : "Web search failed.");
              return [];
            });
          }
        }
        return {
          number: s.issue.number,
          title: s.issue.title,
          url: s.issue.url,
          labels: s.issue.labels,
          score: s.score,
          pickable: s.pickable,
          reasons: s.reasons,
          matters: worthOf(s.issue, s.features.kind).matters,
          wanted: worthOf(s.issue, s.features.kind).short,
          ...fits.has(s.issue.number) ? { fit: fits.get(s.issue.number) } : {},
          leads,
          guide: buildGuide(s, leads, files, testCommand2),
          missing: ["feature", "docs", "try"].includes(s.features.kind) ? [] : s.features.repro.missing,
          seenElsewhere
        };
      })
    );
    if (webFailures.length) {
      notes.push(`Web search failed for ${webFailures.length} pick(s) (${[...new Set(webFailures)].join(" ")}), so "seen elsewhere" is empty there because the search did not run, not because nothing was found.`);
    }
    if (webSkipped) {
      notes.push(`Web search is capped at ${webBudget} call(s) per run; ${webSkipped} pick(s) were not searched.`);
    }
    return {
      repo: `${owner}/${repo}`,
      defaultBranch: branch,
      testCommand: testCommand2,
      profile: profile ? {
        login: profile.login,
        languages: Object.entries(profile.languages).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([l]) => l),
        mergedPrCount: profile.mergedPrCount
      } : null,
      considered: issues.length - (one?.state === "closed" ? 1 : 0),
      alreadyBeingFixed: spoken,
      tracker,
      picks,
      all,
      welcome,
      notes,
      readAt
    };
  }

  // integrations/chrome/src/background.ts
  var SITE = "https://tryintellirag.vercel.app";
  var REPO = /^[\w-]{1,39}\/[\w.-]{1,100}$/;
  var kept = async () => await chrome.storage.local.get(["github", "jev", "jevUrl"]);
  var jevOf = (k) => k.jev || k.jevUrl ? { key: k.jev || void 0, url: k.jevUrl || void 0 } : null;
  var cap = (t) => t[0].toUpperCase() + t.slice(1);
  var gh = (repo, path, line2, at = "HEAD") => `https://github.com/${repo}/blob/${at}/${path.split("/").map(encodeURIComponent).join("/")}${line2 ? `#L${line2}` : ""}`;
  var shelf = /* @__PURE__ */ new Map();
  async function scout(repo, k) {
    const res = await fetch(`${SITE}/api/issues?${new URLSearchParams({ repo, limit: "1" })}`, { signal: AbortSignal.timeout(45e3) }).catch(() => null);
    const body = res && await res.json().catch(() => null);
    if (res?.ok && body) return body;
    if (res && body?.code !== "rate_limited") throw new Error(body?.error ?? "Something went wrong.");
    return scoutRepository({ repo, limit: 1, token: k.github }, { last: true, shelf, fromCode: async () => null });
  }
  async function issue(repo, number, k) {
    const r = await scout(`${repo}/issues/${number}`, k), p = r.picks.find((x) => x.number === number);
    if (!p) return { ok: false, why: r.notes[0] ?? "This issue couldn't be read just now." };
    const free = freeOf(p), w = r.welcome, work = p.reasons.filter((x) => x.about === "work");
    const rows = [
      { ask: "Can I take it?", answer: free.answer, tone: free.answer === "Yes" ? "yes" : p.pickable ? "so" : "no", lines: free.why.slice(0, 3).map((text) => ({ text })) },
      { ask: "Does it matter?", answer: p.wanted ? cap(p.wanted) : "To one person so far", tone: p.wanted ? "yes" : "so", lines: p.matters.slice(0, 3).map((text) => ({ text })) },
      { ask: "Will they merge it?", answer: answerOf(w).replace(/\.$/, ""), tone: w?.mood === "good" ? "yes" : w?.mood === "shut" ? "no" : "so", lines: w ? [{ text: w.say }] : [] }
    ];
    if (p.leads.length) rows.push({ ask: "Where do I look?", answer: p.leads[0].path.split("/").at(-1), tone: "so", lines: p.leads.slice(0, 3).map((l) => ({ text: `${l.path}: ${l.why}`, href: gh(repo, l.path) })) });
    if (work.length) rows.push({ ask: "What's the work like?", answer: work[0].sign === "+" ? "Clear enough to start" : "Read this first", tone: work[0].sign === "+" ? "yes" : "so", lines: work.slice(0, 3).map((x) => ({ text: x.text })) });
    return { ok: true, card: { title: `#${number}`, rows, more: { text: "Open the full plan", href: `${SITE}/issues?${new URLSearchParams({ repo: `${repo}/issues/${number}` })}` } } };
  }
  async function pull(repo, number, mine, k) {
    const said2 = /* @__PURE__ */ new Map(), ask = async (path) => {
      const r2 = await githubApi(path, k.github);
      said2.set(path, r2);
      return r2;
    };
    const p = await readPull(repo, number, ask), raw = said2.get(`/repos/${repo}/pulls/${number}`);
    const files = [...said2].filter(([path]) => path.startsWith(`/repos/${repo}/pulls/${number}/files`)).flatMap(([, r2]) => r2);
    const near = await fetch(`${SITE}/api/review`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ repo, head: p.head, asked: p.asked, touched: p.touched.slice(0, 300) }), signal: AbortSignal.timeout(45e3) }).then(async (r2) => r2.ok ? await r2.json() : null).catch(() => null);
    const r = { ...p, around: near }, left = near?.left ?? [], twins = near?.twins ?? [], sure = certain(files), tried = (p.earlier ?? []).filter((e) => e.state !== "merged"), done = (p.earlier ?? []).filter((e) => e.state === "merged");
    const at = (path, line2) => gh(repo, path, line2, p.head);
    const missed = [
      ...left.flatMap((l) => l.places.slice(0, 2).map((x) => ({ text: `${x.path}:${x.line} still calls ${l.name}(), which ${l.how === "gone" ? "is gone" : `now takes ${l.now.slice(l.name.length)}`}`, href: at(x.path, x.line) }))),
      ...twins.map((t) => ({ text: `${t.path} adds ${t.name}(), and ${t.place.path}:${t.place.line} already has one`, href: at(t.place.path, t.place.line) }))
    ];
    const rows = [
      { ask: "Will it merge?", answer: p.state !== "open" ? `It's ${p.state}` : raw?.mergeable_state === "dirty" ? "Not yet: there's a conflict" : raw?.mergeable_state === "unknown" || !raw?.mergeable_state ? "GitHub is still checking. Ask again in a moment" : "No conflicts", tone: p.state !== "open" || !raw?.mergeable_state || raw.mergeable_state === "unknown" ? "so" : raw.mergeable_state === "dirty" ? "no" : "yes", lines: raw?.mergeable_state === "dirty" ? [{ text: `Bring ${raw.base.ref} into the branch and settle it there.` }] : [] },
      { ask: "What did it miss?", answer: near ? missed.length ? `${missed.length} ${missed.length === 1 ? "place" : "places"} to check` : "Nothing we can see" : "The rest of the repo couldn't be read", tone: near ? missed.length ? "no" : "yes" : "so", lines: missed.length ? missed.slice(0, 6) : near ? [{ text: `Looked through ${near.files} files for calls to what it changed. Found by name, so a call through a string can slip past.` }] : [] },
      { ask: "Has it been tried?", answer: p.earlier === null ? "GitHub wouldn't say" : done.length ? "Already fixed once" : tried.length ? `${tried.length} earlier ${tried.length === 1 ? "try" : "tries"}` : p.issues.length ? "No, this is the first" : "It names no issue", tone: done.length ? "no" : tried.length || !p.issues.length ? "so" : "yes", lines: [...done, ...tried].slice(0, 4).map((e) => ({ text: `#${e.number} for #${e.issue}, ${e.state}. Read why.`, href: e.url })) }
    ];
    if (sure.length) rows.push({ ask: "Anything left in by mistake?", answer: `${sure.length} ${sure.length === 1 ? "line" : "lines"}`, tone: "no", lines: sure.slice(0, 5).map((s) => ({ text: `${s.path}:${s.line}. ${s.say}`, href: at(s.path, s.line) })) });
    const jev = jevOf(k);
    if (mine && jev) {
      const look = await secondLook(jev, files, `${raw?.title ?? ""}
${raw?.body ?? ""}`).catch((e) => e instanceof Error ? e.message : "It didn't answer.");
      rows.push(typeof look === "string" ? { ask: "A second look", answer: "It didn't happen", tone: "so", lines: [{ text: look }] } : { ask: "What might a reviewer stop at?", answer: look.remarks.length ? `${look.remarks.length} ${look.remarks.length === 1 ? "thing" : "things"}, all guesses` : "Nothing stood out", tone: look.remarks.length ? "so" : "yes", lines: look.remarks.slice(0, 6).map((x) => ({ text: `${x.path}:${x.line}. ${x.say} ${Math.round(x.likely * 100)}% likely.`, href: at(x.path, x.line) })) });
    }
    const askThem = questions(r);
    if (!mine && askThem.length) rows.push({ ask: "What would you ask them?", answer: `${askThem.length} fair ${askThem.length === 1 ? "question" : "questions"}`, tone: "so", lines: askThem.slice(0, 4).map((text) => ({ text })) });
    return { ok: true, card: { title: `#${number}`, rows, more: { text: mine ? "Explain it before they ask" : "See the whole check", href: `${SITE}/review?${new URLSearchParams({ pr: `https://github.com/${repo}/pull/${number}` })}` } } };
  }
  async function queue(repo, k) {
    const q = await readQueue(repo, (path) => githubApi(path, k.github)), yours = q.rows.filter((r) => YOURS.includes(r.pile));
    const NAME2 = { merge: "Approved, waiting", same: "Racing for one issue", done: "Its issue is closed", answered: "They answered you", unread: "Nobody has replied" };
    return { ok: true, queue: q, card: { title: `${q.total} open`, rows: YOURS.map((pile) => ({ pile, all: yours.filter((r) => r.pile === pile) })).filter((x) => x.all.length).map(({ pile, all }) => ({ ask: NAME2[pile], answer: String(all.length), tone: "so", lines: all.slice(0, 5).map((r) => ({ text: `#${r.number} ${r.title}`, href: r.url })) })), more: { text: "Sort the whole queue", href: `${SITE}/review?${new URLSearchParams({ project: repo })}` } } };
  }
  var why = (e, k) => e instanceof GithubApiError ? e.status === 404 ? { ok: false, why: "GitHub has nothing public here." } : { ok: false, why: k.github ? "GitHub has had enough questions from your token for now. It resets within the hour." : "GitHub allows 60 lookups an hour without a token, and they're used up. A token with no permissions at all raises it to 5,000.", settings: !k.github } : { ok: false, why: e instanceof Error && e.name === "TimeoutError" ? "That took too long. Try again in a minute." : e instanceof Error ? e.message : "Something went wrong." };
  chrome.runtime.onMessage.addListener((m, from, send) => {
    if (from.id !== chrome.runtime.id || !from.url?.startsWith("https://github.com/")) return;
    if (m.kind === "settings") {
      void chrome.runtime.openOptionsPage();
      return;
    }
    if (!REPO.test(m.repo)) return;
    void kept().then((k) => (m.kind === "issue" ? issue(m.repo, m.number, k) : m.kind === "pull" ? pull(m.repo, m.number, m.mine, k) : queue(m.repo, k)).catch((e) => why(e, k))).then(send);
    return true;
  });
  chrome.action.onClicked.addListener(() => void chrome.runtime.openOptionsPage());
})();
