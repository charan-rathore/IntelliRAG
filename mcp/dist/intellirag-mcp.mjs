#!/usr/bin/env node
// Built from mcp/src by mcp/build.mjs. Do not edit.

// mcp/src/server.ts
import { createInterface } from "node:readline";

// mcp/src/corpus.ts
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { extname, isAbsolute, join, relative, resolve, sep } from "node:path";

// web/src/lib/rag/types.ts
var EMBEDDING_MODEL = "gemini-embedding-2";
var CHUNK_SIZE_TOKENS = 512;
var CHUNK_OVERLAP_TOKENS = 25;
var RRF_K = 60;
var CONTEXT_TOKEN_BUDGET = 1400;
var CONTEXT_RELATIVE_FLOOR = 0.62;
var CONTEXT_ABSOLUTE_FLOOR = 0.24;
var CONTEXT_SOLO_MARGIN = 1.5;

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
function wordsInRun(run2) {
  if (!UNSPACED.test(run2)) return [run2];
  if (segmenter === void 0) segmenter = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter("zh", { granularity: "word" }) : null;
  if (!segmenter) return pairs([...run2]);
  const out = [];
  let loose = [];
  for (const { segment } of segmenter.segment(run2)) {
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
var ASKING = new Set("\u8BF7\u95EE \u5982\u4F55 \u600E\u4E48 \u600E\u6837 \u600E\u9EBC \u4EC0\u4E48 \u4EC0\u9EBC \u54EA\u91CC \u54EA\u513F \u54EA\u4E2A \u54EA\u4E9B \u4E3A\u4EC0\u4E48 \u662F\u5426 \u53EF\u4EE5 \u80FD\u5426 \u80FD\u591F \u9700\u8981 \u6211\u4EEC \u4F60\u4EEC \u4ED6\u4EEC \u8FD9\u4E2A \u90A3\u4E2A \u8FD9\u91CC \u4E00\u4E2A \u6CA1\u6709 \u6709\u6CA1\u6709 \u591A\u5C11 \u591A\u4E45 \u65F6\u5019 \u3067\u3059 \u307E\u3059 \u304F\u3060\u3055\u3044 \u3059\u308B \u3057\u3066 \u3057\u305F \u3055\u308C \u304B\u3089 \u307E\u3067 \u3053\u3068 \u3082\u306E \u3053\u308C \u305D\u308C \u3069\u3053 \u3069\u3046 \u3069\u306E \u3069\u308C \u3044\u3064 \u306A\u306B \u4F55 \u3069\u3046\u3084\u3063\u3066 \u3069\u306E\u3088\u3046\u306B \u65B9\u6CD5 \u3067\u304D\u307E\u3059 \u3067\u304D \u307E\u3059\u304B \u3067\u3059 \u304B".split(" "));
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
function bigrams(tokens) {
  const out = [];
  for (let i = 0; i < tokens.length - 1; i += 1) {
    out.push(`${tokens[i]} ${tokens[i + 1]}`);
  }
  return out;
}
function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  if (Math.abs(a.length - b.length) > 2) return 99;
  const prev = new Array(b.length + 1);
  const cur = new Array(b.length + 1);
  for (let j = 0; j <= b.length; j += 1) prev[j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    cur[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min((prev[j] ?? 99) + 1, (cur[j - 1] ?? 99) + 1, (prev[j - 1] ?? 99) + cost);
    }
    for (let j = 0; j <= b.length; j += 1) prev[j] = cur[j] ?? 99;
  }
  return prev[b.length] ?? 99;
}
function expandTypos(queryTokens, vocab) {
  const extra = [];
  for (const raw of queryTokens) {
    if (vocab.has(raw) || raw.length < 5) continue;
    let best = null;
    let bestD = 99;
    let ties = 0;
    const max = raw.length >= 8 ? 2 : 1;
    for (const v of vocab) {
      if (Math.abs(v.length - raw.length) > max) continue;
      const d = levenshtein(raw, v);
      if (d < bestD) {
        bestD = d;
        best = v;
        ties = 1;
      } else if (d === bestD) {
        ties += 1;
      }
    }
    if (best && bestD <= max && ties === 1) extra.push(best);
  }
  return extra;
}
function tokenSetMatches(queryToken, doc) {
  if (doc.has(queryToken)) return true;
  const stemmed = stemToken(queryToken);
  if (doc.has(stemmed)) return true;
  if (queryToken.length < 4) return false;
  for (const t of doc) {
    if (t.length < 4) continue;
    if (t.startsWith(queryToken) || queryToken.startsWith(t)) return true;
  }
  return false;
}
function estimateTokens(text) {
  return Math.max(1, Math.ceil(text.trim().length / 4));
}
function cosineSimilarity(a, b) {
  const n = Math.min(a.length, b.length);
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < n; i += 1) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    dot += x * y;
    na += x * x;
    nb += y * y;
  }
  if (na === 0 || nb === 0) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}
function parseEmbedding(raw) {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return null;
    for (const n of parsed) {
      if (typeof n !== "number" || !Number.isFinite(n)) return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

// web/src/lib/rag/chunking.ts
var SEPARATORS = ["\n## ", "\n### ", "\n#### ", "\n\n", "\n", ". ", " "];
var CODE_BOUNDARY = {
  typescript: /^(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:function\*?|class|const|let|type|interface|enum)\s+(\w+)/m,
  tsx: /^(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:function\*?|class|const|let|type|interface)\s+(\w+)/m,
  javascript: /^(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:function\*?|class|const|let)\s+(\w+)/m,
  python: /^(?:async\s+)?(?:def|class)\s+(\w+)/m,
  go: /^(?:func|type)\s+(\w+)/m,
  rust: /^(?:pub\s+)?(?:async\s+)?(?:fn|struct|enum|impl|trait)\s+(\w+)/m,
  java: /^\s*(?:(?:public|private|protected|static|final|abstract|synchronized)\s+)*(?:class|interface|enum|record)\s+(\w+)|^\s*(?:(?:public|private|protected|static|final|abstract|synchronized)\s+)+[\w<>[\]]+\s+(\w+)\s*\(/m,
  c: /^\s*(?!\s*(?:return|if|else|while|for|switch|sizeof)\b)(?:static\s+|inline\s+|extern\s+)*[A-Za-z_][\w* ]*?[*\s]\s*(\w+)\s*\(/m,
  h: /^\s*(?!\s*(?:return|if|else|while|for|switch|sizeof)\b)(?:static\s+|inline\s+|extern\s+)*[A-Za-z_][\w* ]*?[*\s]\s*(\w+)\s*\(/m,
  cpp: /^\s*(?!\s*(?:return|if|else|while|for|switch|sizeof)\b)(?:static\s+|inline\s+|extern\s+)*[A-Za-z_][\w*: ]*?[*\s]\s*(\w+)\s*\(/m,
  cc: /^\s*(?!\s*(?:return|if|else|while|for|switch|sizeof)\b)(?:static\s+|inline\s+|extern\s+)*[A-Za-z_][\w*: ]*?[*\s]\s*(\w+)\s*\(/m,
  hpp: /^\s*(?!\s*(?:return|if|else|while|for|switch|sizeof)\b)(?:static\s+|inline\s+|extern\s+)*[A-Za-z_][\w*: ]*?[*\s]\s*(\w+)\s*\(/m
};
function splitOnce(text, separator) {
  if (!separator) return [text];
  const parts = text.split(separator);
  if (parts.length === 1) return parts;
  const out = [];
  for (let i = 0; i < parts.length; i += 1) {
    const piece2 = i === 0 ? parts[i] : `${separator}${parts[i]}`;
    if (piece2.length) out.push(piece2);
  }
  return out;
}
function recursiveSplit(text, seps, targetChars) {
  if (text.length <= targetChars) return [text];
  const [sep2, ...rest] = seps;
  if (!sep2) {
    const pieces = [];
    for (let i = 0; i < text.length; ) {
      let end = Math.min(i + targetChars, text.length);
      const previous = text.charCodeAt(end - 1);
      const next = text.charCodeAt(end);
      if (previous >= 55296 && previous <= 56319 && next >= 56320 && next <= 57343) end += 1;
      pieces.push(text.slice(i, end));
      i = end;
    }
    return pieces;
  }
  const parts = splitOnce(text, sep2);
  const acc = [];
  let buf = "";
  for (const part of parts) {
    if ((buf + part).length <= targetChars) {
      buf += part;
      continue;
    }
    if (buf) acc.push(buf);
    if (part.length > targetChars) {
      acc.push(...recursiveSplit(part, rest, targetChars));
      buf = "";
    } else {
      buf = part;
    }
  }
  if (buf) acc.push(buf);
  return acc;
}
function symbolFrom(text, language) {
  const re = language ? CODE_BOUNDARY[language] : void 0;
  if (re) {
    const m = text.match(re);
    const name = m?.slice(1).find((g) => g);
    if (name) return name;
  }
  const any = text.match(
    /(?:export\s+)?(?:async\s+)?(?:function|class|const|def|fn|func)\s+(\w+)/
  );
  return any?.[1] ?? null;
}
function extractHeader(text) {
  const lines = text.split("\n");
  const header = [];
  let i = 0;
  for (; i < lines.length; i += 1) {
    const line = lines[i] ?? "";
    const trimmed = line.trim();
    if (/^(import|from|package|using|#include|export \* from|export \{)/.test(trimmed) || /^\/\/|^#\s|^\/\*/.test(trimmed) || trimmed === "") {
      header.push(line);
      continue;
    }
    break;
  }
  while (header.length && !(header[header.length - 1] ?? "").trim()) header.pop();
  return { header: header.join("\n"), rest: lines.slice(i).join("\n") };
}
function splitCodeUnits(body, language, targetChars) {
  const { header, rest } = extractHeader(body);
  const re = language && CODE_BOUNDARY[language] || CODE_BOUNDARY.typescript;
  const lines = rest.split("\n");
  const units = [];
  let buf = [];
  let bufChars = 0;
  let hasContent = false;
  const flush = () => {
    const text = buf.join("\n").trim();
    if (text) units.push(text);
    buf = [];
    bufChars = 0;
    hasContent = false;
  };
  for (const line of lines) {
    if (re.test(line) && hasContent) flush();
    bufChars += line.length + (buf.length ? 1 : 0);
    hasContent ||= line.trim().length > 0;
    buf.push(line);
    if (bufChars > targetChars * 1.6) {
      const joined = buf.join("\n");
      const parts = recursiveSplit(joined, ["\n\n", "\n"], targetChars);
      units.push(...parts.slice(0, -1));
      const tail = parts[parts.length - 1] ?? "";
      buf = tail.split("\n");
      bufChars = tail.length;
      hasContent = tail.trim().length > 0;
    }
  }
  flush();
  if (!units.length) return header ? [body] : recursiveSplit(body, ["\n\n", "\n"], targetChars);
  return units.map((u, i) => {
    if (!header) return u;
    if (i === 0) return `${header}

${u}`;
    const hint = header.split("\n").slice(0, 12).join("\n");
    return `${hint}

${u}`;
  });
}
var WORD_CHAR = /[\p{L}\p{N}_]/u;
function overlapTail(text, count) {
  let start = Math.max(0, text.length - count);
  if (start > 0) {
    if (WORD_CHAR.test(text[start - 1] ?? "") && WORD_CHAR.test(text[start] ?? "")) {
      const gap = text.slice(start).search(/[^\p{L}\p{N}_]/u);
      start = gap === -1 ? text.length : start + gap;
    }
  }
  const first = text.charCodeAt(start);
  const previous = text.charCodeAt(start - 1);
  if (first >= 56320 && first <= 57343 && previous >= 55296 && previous <= 56319) start -= 1;
  return text.slice(start).trim();
}
function chunkProse(body, chunkSize, overlap2, extra) {
  const targetChars = chunkSize * 4;
  const overlapChars = overlap2 * 4;
  const lines = body.split("\n");
  const tableHeadersByRow = /* @__PURE__ */ new Map();
  const separatorRow = /^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?$/;
  let fenceRun = null;
  const listIndents = [];
  const tableSpans = [];
  const rowSpanIdx = /* @__PURE__ */ new Map();
  const lineOffsets = [];
  {
    let off = 0;
    for (const l of lines) {
      lineOffsets.push(off);
      off += l.length + 1;
    }
  }
  for (let i = 0; i < lines.length - 2; i += 1) {
    const line = lines[i] ?? "";
    const indentWidth = line.charCodeAt(0) === 32 ? /^ */.exec(line)[0].length : 0;
    if (fenceRun === null && indentWidth < line.length) {
      while (listIndents.length && indentWidth < listIndents[listIndents.length - 1]) listIndents.pop();
      const fc = line.charAt(indentWidth);
      if (fc === "-" || fc === "*" || fc === "+" || fc >= "0" && fc <= "9") {
        const listMarker = /^( *)([-*+]|\d{1,9}[.)])( {1,4}|\t)/.exec(line);
        if (listMarker) {
          const padding = listMarker[3] === "	" ? 4 : listMarker[3].length;
          listIndents.push(indentWidth + listMarker[2].length + padding);
        }
      }
    }
    const firstNonWs = line.charAt(indentWidth);
    const fenceMatch = firstNonWs === "`" || firstNonWs === "~" ? /^(`{3,}|~{3,})/.exec(line.trim()) : null;
    if (fenceMatch) {
      const run2 = fenceMatch[1];
      const rest = line.trim().slice(run2.length);
      if (fenceRun === null) {
        if (run2[0] !== "`" || !rest.includes(run2)) {
          fenceRun = run2;
          continue;
        }
      } else {
        if (run2[0] === fenceRun[0] && run2.length >= fenceRun.length && !rest.trim()) fenceRun = null;
        continue;
      }
    }
    if (fenceRun !== null) continue;
    const header = line;
    const separator = lines[i + 1] ?? "";
    const activeListIndent = listIndents[listIndents.length - 1];
    if (/^\t/.test(line) || indentWidth >= 4 && (activeListIndent === void 0 || indentWidth > activeListIndent)) continue;
    if (!header.includes("|") || !separatorRow.test(separator.trim())) continue;
    const tableHeader = `${header}
${separator}`;
    let row = i + 2;
    for (; row < lines.length && (lines[row] ?? "").includes("|"); row += 1) {
      const rowText = lines[row] ?? "";
      const trimmedRow = rowText.trim();
      if (/^(#{1,6}\s|>\s?|[-*+]\s|\d{1,9}[.)]\s)/.test(trimmedRow)) break;
      if (trimmedRow.charCodeAt(0) === 96 || trimmedRow.charCodeAt(0) === 126) {
        const fenceStart = /^(`{3,}|~{3,})/.exec(trimmedRow);
        if (fenceStart && (fenceStart[1][0] !== "`" || !trimmedRow.slice(fenceStart[1].length).includes(fenceStart[1])))
          break;
      }
      const rowKey = rowText.trimStart();
      const existing = tableHeadersByRow.get(rowKey);
      if (existing === void 0) tableHeadersByRow.set(rowKey, tableHeader);
      else if (existing !== tableHeader) tableHeadersByRow.set(rowKey, "");
    }
    if (row > i + 2) {
      const lastRow = row - 1;
      const spanIdx = tableSpans.length;
      tableSpans.push([lineOffsets[i], (lineOffsets[lastRow] ?? body.length) + (lines[lastRow] ?? "").length]);
      for (let r = i + 2; r <= lastRow; r += 1) rowSpanIdx.set((lines[r] ?? "").trimStart(), spanIdx);
    }
    i = row - 1;
  }
  const longRows = [...tableHeadersByRow.keys()].filter((row) => row.length > targetChars);
  const rowMatchesFragment = (row, line) => line.length >= 20 ? row.includes(line) : line.length >= 6 && (row.includes(` ${line} `) || row.startsWith(`${line} `) || row.endsWith(` ${line}`));
  const standaloneLines = new Set(body.split("\n"));
  const raw = recursiveSplit(body, SEPARATORS, targetChars);
  const merged = [];
  for (const piece2 of raw) {
    const last = merged[merged.length - 1];
    if (last && estimateTokens(last) < chunkSize * 0.4 && estimateTokens(last + piece2) <= chunkSize * 1.15) {
      merged[merged.length - 1] = `${last}${piece2}`;
    } else {
      merged.push(piece2);
    }
  }
  const sourceHeadings = [];
  let headingFence = null;
  let lineOffset = 0;
  for (const line of lines) {
    const fence = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (headingFence) {
      if (fence && fence[1][0] === headingFence[0] && fence[1].length >= headingFence.length && !fence[2].trim()) headingFence = null;
    } else if (fence && (fence[1][0] !== "`" || !fence[2].includes("`"))) {
      headingFence = fence[1];
    } else {
      const heading = /^(#{1,4})\s+(.+)$/.exec(line);
      if (heading) sourceHeadings.push({ offset: lineOffset, level: heading[1].length, title: heading[2].trim() });
    }
    lineOffset += line.length + 1;
  }
  const stack = [];
  let headingIndex = 0;
  let pieceEnd = 0;
  const paths = merged.map((piece2) => {
    pieceEnd += piece2.length;
    let label = null;
    while (headingIndex < sourceHeadings.length && sourceHeadings[headingIndex].offset < pieceEnd) {
      const { level, title } = sourceHeadings[headingIndex++];
      while (stack.length && stack[stack.length - 1].level >= level) stack.pop();
      stack.push({ level, title });
      if (!label) label = stack.map((f) => f.title).join(" > ");
    }
    return label ?? (stack.length ? stack.map((f) => f.title).join(" > ") : null);
  });
  const withOverlap = [];
  for (let i = 0; i < merged.length; i += 1) {
    const prev = merged[i - 1] ?? "";
    const overlapText = overlapTail(prev, overlapChars);
    const text = (overlapText && i > 0 ? `${overlapText}
${merged[i]}` : merged[i]).trim();
    if (text) withOverlap.push(text);
  }
  const pieceStarts = [];
  {
    let off = 0;
    for (const p of merged) {
      pieceStarts.push(off);
      off += p.length;
    }
  }
  const needSpans = tableSpans.length > 0 && longRows.length > 0;
  const withTableHeaders = withOverlap.map((text, pieceIndex) => {
    const pieceStart = pieceStarts[pieceIndex] ?? -1;
    const prev = merged[pieceIndex - 1] ?? "";
    const overlapText = pieceIndex > 0 ? overlapTail(prev, overlapChars) : "";
    const pieceText = merged[pieceIndex] ?? "";
    const analysisText = (overlapText ? `${overlapText}
` : "") + pieceText;
    const lines2 = analysisText.split("\n");
    let lineSpanIdx = null;
    if (needSpans) {
      lineSpanIdx = new Array(lines2.length).fill(null);
      const textStartAbs = pieceStart - (overlapText ? overlapText.length + 1 : 0);
      let cursor = 0;
      for (let li = 0; li < lines2.length; li += 1) {
        const line = lines2[li];
        const at = text.indexOf(line, cursor);
        if (at !== -1) cursor = at + line.length;
        const absStart = textStartAbs + (at === -1 ? 0 : at);
        const idx = tableSpans.findIndex(([s, e]) => absStart >= s && absStart < e);
        lineSpanIdx[li] = idx === -1 ? null : idx;
      }
    }
    const missingHeaders = Array.from(
      new Set(
        lines2.map((line, li) => {
          const rowKey = line.charCodeAt(0) <= 32 && line.length ? line.trimStart() : line;
          const exact = tableHeadersByRow.get(rowKey);
          if (exact !== void 0) return exact;
          const spanIdx = lineSpanIdx ? lineSpanIdx[li] : null;
          if (standaloneLines.has(line) && spanIdx === null) return void 0;
          const candidates = spanIdx === null ? longRows : longRows.filter((row) => rowSpanIdx.get(row) === spanIdx);
          return candidates.find((row) => rowMatchesFragment(row, line)) ? tableHeadersByRow.get(candidates.find((row) => rowMatchesFragment(row, line))) ?? void 0 : void 0;
        }).filter((header) => Boolean(header && !text.includes(header)))
      )
    );
    return missingHeaders.length ? `${missingHeaders.join("\n")}
${text}` : text;
  });
  return withTableHeaders.map((text, ordinal) => ({
    ordinal,
    text,
    tokenCount: estimateTokens(text),
    heading: paths[ordinal] ?? null,
    symbol: extra.symbol,
    filepath: extra.filepath,
    language: extra.language,
    chunkKind: extra.chunkKind
  }));
}
function chunkDocument(body, opts = {}) {
  const normalized = body.replace(/\r\n?/g, "\n").trim();
  if (!normalized) return [];
  const chunkSize = opts.chunkSize ?? CHUNK_SIZE_TOKENS;
  const overlap2 = opts.overlap ?? CHUNK_OVERLAP_TOKENS;
  const kind = opts.kind ?? "prose";
  const language = opts.language ?? null;
  const filepath = opts.filepath ?? null;
  const extras = { symbol: null, filepath, language, chunkKind: kind };
  if (kind === "code") {
    const targetChars = chunkSize * 4;
    const units = splitCodeUnits(normalized, language, targetChars);
    return units.map((text, ordinal) => ({
      ordinal,
      text,
      tokenCount: estimateTokens(text),
      heading: symbolFrom(text, language),
      symbol: symbolFrom(text, language),
      filepath,
      language,
      chunkKind: "code"
    }));
  }
  const clauses = opts.clauses ? clausesOf(normalized, chunkSize) : null;
  if (clauses) return clauses.map((c, ordinal) => ({ ordinal, tokenCount: estimateTokens(c.text), ...c, ...extras }));
  const sections = opts.sections ? sectionsOf(normalized, chunkSize) : null;
  if (sections) {
    return sections.flatMap((x) => estimateTokens(x.text) <= chunkSize ? [x] : chunkProse(x.text, chunkSize, overlap2, extras).map((c) => ({ text: c.text, heading: x.heading }))).map((c, ordinal) => ({ ordinal, tokenCount: estimateTokens(c.text), ...c, ...extras }));
  }
  return chunkProse(normalized, chunkSize, overlap2, extras);
}
var MIN_SECTION_TOKENS = 60;
function sectionsOf(body, chunkSize) {
  const parts = [{ level: 0, title: "", path: "", lines: [] }];
  const stack = [];
  let fence = null;
  for (const line of body.split("\n")) {
    const run2 = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (run2) {
      if (!fence) fence = run2;
      else if (run2[0] === fence[0] && run2.length >= fence.length && line.trim() === run2) fence = null;
    }
    const h = fence || run2 ? null : /^ {0,3}(#{1,6})\s+(.+?)\s*#*$/.exec(line);
    if (h) {
      const level = h[1].length;
      while (stack.length && stack.at(-1).level >= level) stack.pop();
      stack.push({ level, title: h[2].trim() });
      parts.push({ level, title: h[2].trim(), path: stack.map((x) => x.title).join(" > "), lines: [line] });
    } else parts.at(-1).lines.push(line);
  }
  if (parts.length < 13) return null;
  const out = [];
  let held = null;
  for (const p of parts) {
    const text = p.lines.join("\n").trim();
    if (!text) continue;
    if (held && (p.level <= 2 || estimateTokens(held.text) + estimateTokens(text) > chunkSize)) {
      out.push(held);
      held = null;
    }
    held = held ? { text: `${held.text}

${text}`, heading: p.path } : { text, heading: p.path || null };
    if (estimateTokens(held.text) >= MIN_SECTION_TOKENS) {
      out.push(held);
      held = null;
    }
  }
  if (held) out.push(held);
  return out;
}
function clausesOf(body, chunkSize) {
  if (estimateTokens(body) > chunkSize * 1.15 || /^ {0,3}(`{3}|~{3})/m.test(body)) return null;
  const parts = body.split(/\n(?=## )/).map((t) => t.trim()).filter(Boolean);
  if (parts.filter((t) => t.startsWith("## ")).length < 3) return null;
  const title = /^#\s+(.+)$/m.exec(parts[0])?.[1]?.trim() ?? null;
  return parts.map((text) => {
    const own = /^##\s+(.+)$/m.exec(text)?.[1]?.trim() ?? null;
    return { text, heading: own ? title ? `${title} > ${own}` : own : title };
  });
}

// web/src/lib/doc-versions.ts
var NUMBER = /^(?:version[-_]?v?|release[-_]?v?|v)(\d+(?:\.(?:\d+|x))*)(?:-v?\d+(?:\.(?:\d+|x))*)?$|^(\d+(?:\.(?:\d+|x))+)$|^(\d{4}-\d{2}-\d{2})$/i;
var NOW = /^(?:version[-_]?)?(?:latest|stable|current)$/i;
var NEXT = /^(?:version[-_]?)?(?:next|draft|unreleased|nightly|canary)$/i;
var OLD = /^(?:legacy|old|deprecated|archived?)$/i;
function place(path, has) {
  const parts = path.replace(/^(.*\/)?(?:versioned|archived)_docs\//i, (_, before = "") => `${!has(`${before}docs/`) && has("docs/") ? "" : before}docs/`).split("/"), real = path.split("/");
  const at = parts.slice(0, -1).findIndex((s) => NUMBER.test(s) || NOW.test(s) || NEXT.test(s) || OLD.test(s));
  const bare2 = (p) => p.join("/").replace(/\.\w+$/, "").toLowerCase();
  if (at < 0) return { root: "", page: bare2(parts), version: null, order: [Infinity], folder: "" };
  const name = parts[at], m = NUMBER.exec(name), digits = m && (m[1] ?? m[2] ?? m[3]);
  const order = digits ? digits.split(/[.-]/).map((n) => /x/i.test(n) ? Infinity : Number(n)) : NOW.test(name) ? [Infinity] : NEXT.test(name) ? [-1] : [-2];
  return { root: `${parts.slice(0, at).join("/")}/`.toLowerCase(), page: bare2(parts.slice(at + 1)), version: digits ?? name, order, folder: real.slice(0, real.length - parts.length + at + 1).join("/") };
}
var newer = (a, b) => {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (b[i] ?? 0) - (a[i] ?? 0);
    if (d) return Number.isNaN(d) ? 0 : d;
  }
  return 0;
};
function currentDocs(paths) {
  const has = (folder) => known[folder] ??= paths.some((p) => p.startsWith(folder)), known = /* @__PURE__ */ Object.create(null);
  const at = new Map(paths.map((p) => [p, place(p, has)])), roots = /* @__PURE__ */ new Map();
  for (const [path, p] of at) if (p.version !== null) {
    const r = roots.get(p.root) ?? /* @__PURE__ */ new Map();
    roots.set(p.root, r);
    r.set(p.folder, [...r.get(p.folder) ?? [], path]);
  }
  const gone = /* @__PURE__ */ new Set(), last = /* @__PURE__ */ new Set(), older = [];
  for (const [root, folders] of roots) {
    const seen = /* @__PURE__ */ new Set();
    for (const p of at.values()) if (p.version === null && p.page.startsWith(root === "/" ? "" : root)) seen.add(root === "/" ? p.page : p.page.slice(root.length));
    const sorted = [...folders].sort((a, b) => newer(at.get(a[1][0]).order, at.get(b[1][0]).order));
    sorted.forEach(([folder, files], i) => {
      const p = at.get(files[0]), same = files.filter((f) => seen.has(at.get(f).page)).length;
      if (same >= 3 && same * 2 >= files.length) {
        files.forEach((f) => gone.add(f));
        older.push({ version: p.version, folder, pages: files.length });
      } else if (i > 0 || same || p.order[0] < 0 || /(?:^|\/)(?:versioned|archived)_docs\//i.test(folder) && has("docs/")) files.forEach((f) => last.add(f));
      for (const f of files) seen.add(at.get(f).page);
    });
  }
  return { now: paths.filter((p) => !gone.has(p)), last, older };
}

// web/src/lib/repo-tree.ts
var MOST_FOLDERS = 12;
var inOrder = (e) => e.type === "tree" ? `${e.path}/` : e.path;
var rank = (name, repo) => /^(?:docs?|documentation|website|site)$/i.test(name) ? 0 : repo.toLowerCase().startsWith(name.toLowerCase()) ? 1 : /^(?:third[-_]?party|vendor|external|deps|tests?|testdata|x-pack)$/i.test(name) ? 3 : 2;
async function wholeTree(first, repo, list) {
  if (!first.truncated) return { tree: first.tree, missing: [] };
  const root = await list("HEAD", false), last = first.tree.at(-1)?.path ?? "";
  if (!root) return { tree: first.tree, missing: ["part of it"] };
  const reached = last.includes("/") ? `${last.split("/")[0]}/` : last;
  const later = root.tree.filter((e) => inOrder(e) >= reached), folders = later.filter((e) => e.type === "tree" && e.sha);
  const asked2 = [...folders].sort((a, b) => rank(a.path, repo.split("/")[1]) - rank(b.path, repo.split("/")[1])).slice(0, MOST_FOLDERS);
  const inside = await Promise.all(asked2.map((f) => list(f.sha, true).catch(() => null)));
  const seen = new Map(first.tree.map((e) => [e.path, e]));
  for (const e of later) seen.set(e.path, e);
  asked2.forEach((f, i) => inside[i]?.tree.forEach((e) => {
    const path = `${f.path}/${e.path}`;
    seen.set(path, { ...e, path });
  }));
  const whole = new Set(asked2.filter((_, i) => inside[i] && !inside[i].truncated).map((f) => f.path));
  return { tree: [...seen.values()], missing: folders.filter((f) => !whole.has(f.path)).map((f) => f.path) };
}
var someOf = (names, most = 3) => names.length <= most ? names.join(", ").replace(/, ([^,]*)$/, " and $1") : `${names.slice(0, most - 1).join(", ")} and ${names.length - most + 1} more`;

// mcp/src/corpus.ts
var PROSE = /* @__PURE__ */ new Set([".md", ".mdx", ".markdown", ".txt", ".rst", ".adoc"]);
var CODE = {
  ".ts": "typescript",
  ".tsx": "tsx",
  ".js": "javascript",
  ".jsx": "javascript",
  ".mjs": "javascript",
  ".cjs": "javascript",
  ".py": "python",
  ".go": "go",
  ".rs": "rust",
  ".java": "java",
  ".rb": "ruby",
  ".kt": "kotlin",
  ".swift": "swift",
  ".c": "c",
  ".h": "c",
  ".cpp": "cpp",
  ".cs": "csharp"
};
var SKIP_DIRS = /* @__PURE__ */ new Set(["node_modules", ".git", "dist", "build", ".next", "out", "coverage", "vendor", "target", ".venv", "venv", "__pycache__", ".turbo", ".cache"]);
var LIMITS = { files: 4e3, bytesPerFile: 4e5, totalBytes: 4e7 };
var hash = (s) => createHash("sha256").update(s).digest("hex");
function mcpRoot(env = process.env) {
  const configured = env.INTELLIRAG_MCP_ROOT?.trim();
  const candidate = configured ? resolve(configured) : process.cwd();
  try {
    return realpathSync(candidate);
  } catch {
    throw new Error(`INTELLIRAG_MCP_ROOT "${configured ?? candidate}" is not a directory this server can read.`);
  }
}
function insideRoot(candidate, root) {
  let real;
  try {
    real = realpathSync(resolve(root, candidate));
  } catch {
    return null;
  }
  const rel = relative(root, real);
  if (rel === "") return real;
  return rel.startsWith("..") || isAbsolute(rel) ? null : real;
}
function kindOf(path) {
  const ext = extname(path).toLowerCase();
  if (PROSE.has(ext)) return { kind: "prose", language: null };
  const language = CODE[ext];
  return language ? { kind: "code", language } : null;
}
function rowsFor(corpusId, files) {
  const rows = [];
  for (const f of files) {
    const k = kindOf(f.path);
    if (!k) continue;
    for (const c of chunkDocument(f.text, { filepath: f.path, kind: k.kind, language: k.language })) {
      rows.push({
        title: f.path,
        slug: f.path,
        indexedAt: null,
        corpusId,
        chunk: {
          id: `${f.path}#${c.ordinal}`,
          document_id: f.path,
          ordinal: c.ordinal,
          text: c.text,
          token_count: c.tokenCount,
          heading: c.heading,
          embedding: null,
          embedding_model: null,
          content_hash: hash(c.text),
          created_at: "",
          filepath: c.filepath,
          language: c.language,
          symbol: c.symbol,
          chunk_kind: c.chunkKind,
          corpus_id: corpusId
        }
      });
    }
  }
  return rows;
}
var many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
function unreadNote(left) {
  const parts = [
    left.over ? `${many(left.over, "file")} past the size of one index` : "",
    left.big ? `${many(left.big, "file")} over ${LIMITS.bytesPerFile / 1e3} KB` : "",
    left.failed ? `${many(left.failed, "file")} that didn't load` : "",
    left.stopped ?? "",
    left.unlisted?.length ? `files in ${someOf(left.unlisted, 5)}, which GitHub didn't list in full because the repository is so large` : "",
    left.older?.length ? `docs for older versions (${someOf(left.older, 5)}), so they can't answer for the current one` : ""
  ].filter(Boolean);
  return parts.length ? `Not read: ${parts.join("; ")}.` : null;
}
function readFirst(paths) {
  const rank2 = (p) => /^readme(?:\.|$)/i.test(p) ? 0 : /^(?:\.github\/|docs?\/)?contributing(?:\.|$)/i.test(p) ? 1 : kindOf(p)?.kind === "prose" ? 2 : 3;
  return [...paths].sort((a, b) => rank2(a) - rank2(b) || a.split("/").length - b.split("/").length || (a < b ? -1 : a > b ? 1 : 0));
}
function readFolder(root, include = "all", left = {}) {
  const out = [];
  let total = 0;
  const tree = realpathSync(root);
  const walk = (dir) => {
    let names;
    try {
      names = readdirSync(dir).sort();
    } catch {
      return;
    }
    for (const name of names) {
      if (out.length >= LIMITS.files || total >= LIMITS.totalBytes) {
        left.stopped = `everything after the first ${out.length.toLocaleString("en")} files`;
        return;
      }
      if (name.startsWith(".") && name !== ".github") continue;
      const full = insideRoot(join(dir, name), tree);
      if (!full) continue;
      let st;
      try {
        st = statSync(full);
      } catch {
        continue;
      }
      if (st.isDirectory()) {
        if (!SKIP_DIRS.has(name)) walk(full);
        continue;
      }
      const k = kindOf(name);
      if (!k || include === "docs" && k.kind !== "prose") continue;
      if (st.size > LIMITS.bytesPerFile) {
        left.big = (left.big ?? 0) + 1;
        continue;
      }
      const text = readFileSync(full, "utf8");
      if (text.includes("\0")) continue;
      total += text.length;
      out.push({ path: relative(tree, full).split(sep).join("/"), text });
    }
  };
  walk(root);
  return out;
}
function folderCorpus(path, include = "all") {
  const root = mcpRoot();
  const dir = insideRoot(path, root);
  if (!dir) {
    throw new Error(
      `index_folder reads only inside ${root}. "${path}" resolves outside it. Set INTELLIRAG_MCP_ROOT to the tree this server should read.`
    );
  }
  const left = {}, files = readFolder(dir, include, left);
  const id = `local:${hash(dir).slice(0, 10)}`;
  return { id, label: dir.split(/[\\/]/).filter(Boolean).at(-1) ?? dir, origin: dir, rows: rowsFor(id, files), files: files.length, unread: unreadNote(left), indexedAt: (/* @__PURE__ */ new Date()).toISOString() };
}
var GH = "https://api.github.com";
async function githubCorpus(repo, opts = {}) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error(`Expected owner/repo, got "${repo}"`);
  const headers = { Accept: "application/vnd.github+json", "User-Agent": "intellirag-mcp" };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  const get = async (url) => {
    const r = await fetch(url, { headers, signal: AbortSignal.timeout(6e4) });
    if (!r.ok) throw new Error(`GitHub ${r.status} for ${url.replace(GH, "")}${r.status === 403 || r.status === 429 ? " (rate limited or blocked: set GITHUB_TOKEN)" : ""}`);
    return r.json();
  };
  const sha = (await get(`${GH}/repos/${repo}/commits/${encodeURIComponent(opts.ref ?? "HEAD")}`)).sha;
  const list = (ref, deep) => get(`${GH}/repos/${repo}/git/trees/${ref === "HEAD" ? sha : ref}${deep ? "?recursive=1" : ""}`);
  const tree = await wholeTree(await list(sha, true), repo, (ref, deep) => list(ref, deep).catch(() => null));
  const include = opts.include ?? "docs";
  const kept = tree.tree.filter((n) => {
    if (n.type !== "blob" || n.path.split("/").some((p) => SKIP_DIRS.has(p))) return false;
    const k = kindOf(n.path);
    return !!k && (include === "all" || k.kind === "prose");
  });
  const small = kept.filter((n) => (n.size ?? 0) <= LIMITS.bytesPerFile).map((n) => n.path), prose = (p) => kindOf(p)?.kind === "prose";
  const { now, older } = currentDocs(small.filter(prose)), current2 = new Set(now);
  const fits = readFirst(small.filter((p) => !prose(p) || current2.has(p)));
  const wanted = fits.slice(0, include === "all" ? 800 : 300);
  const files = [];
  for (let i = 0; i < wanted.length; i += 8) {
    const batch = await Promise.all(wanted.slice(i, i + 8).map(async (path) => {
      try {
        const r = await fetch(`https://raw.githubusercontent.com/${repo}/${sha}/${path.split("/").map(encodeURIComponent).join("/")}`, { headers: { "User-Agent": "intellirag-mcp" }, signal: AbortSignal.timeout(2e4) });
        return r.ok ? { path, text: await r.text() } : null;
      } catch {
        return null;
      }
    }));
    for (const f of batch) if (f) files.push(f);
  }
  if (wanted.length && !files.length) throw new Error(`GitHub listed ${many(wanted.length, "file")} in ${repo} but none could be read. Try again in a minute.`);
  const unread = unreadNote({ over: fits.length - wanted.length, big: kept.length - small.length, older: older.map((o) => o.version), failed: wanted.length - files.length, unlisted: tree.missing });
  const id = `github:${repo}@${sha.slice(0, 12)}`;
  return { id, label: repo, origin: `${repo}@${sha}`, rows: rowsFor(id, files), files: files.length, unread, indexedAt: (/* @__PURE__ */ new Date()).toISOString() };
}

// web/src/lib/rag/ask-language.ts
var ENGLISH = { install: "How do I install it?", tests: "How do I run the tests?", contribute: "How do I contribute?", licence: "What license is it under?", what: "What does it do?" };
var ASKS = [
  // Chinese
  ["install", /^(?:请问)?(?:如何|怎么|怎样|怎麼)?(?:安装|安裝)(?:它|方法|这个(?:项目|工具|库)?|本项目)?[呢吗]?$/],
  ["tests", /^(?:请问)?(?:如何|怎么|怎样|怎麼)?(?:运行|執行|执行|跑)(?:单元)?(?:测试|測試)$/],
  ["contribute", /^(?:请问)?(?:如何|怎么|怎样|怎麼)?(?:参与)?(?:贡献|貢獻)(?:代码)?$/],
  ["licence", /^(?:使用|用)?(?:的是|的)?(?:什么|哪种|什麼)?(?:许可证|许可|协议|授權)(?:是什么)?$/],
  ["what", /^(?:这个?|它|這)?(?:项目|工具|库)?(?:是什么|是什麼|是做什么的|有什么用|是干什么的)$/],
  // Japanese
  ["install", /^(?:どうやって|どのように)?インストール(?:の?方法|の?手順|する方法)?(?:は|を教えて(?:ください)?|するには|しますか|できますか|すればいいですか)?$/],
  ["tests", /^(?:どうやって|どのように)?テスト(?:を|の)?(?:実行(?:する)?(?:方法)?|走らせ(?:る|方))(?:は|しますか|するには)?$/],
  ["contribute", /^(?:どうやって)?(?:貢献|コントリビュート)(?:する)?(?:方法|するには)?(?:は|しますか)?$/],
  ["licence", /^ライセンス(?:は(?:何ですか)?)?$/],
  ["what", /^(?:これは)?(?:何ですか|何をするもの(?:ですか)?|何ができますか)$/],
  // Korean
  ["install", /^(?:어떻게 )?설치(?: ?방법|하는 (?:방법|법)|하나요|해요|합니까)?(?:은|이 뭐예요)?$/],
  ["tests", /^(?:어떻게 )?테스트(?:를|는)? ?(?:어떻게 )?(?:실행|돌리)(?: ?방법|하나요|해요|나요)?$/],
  ["licence", /^라이(?:선|센)스(?:가|는)?(?: 뭐예요| 무엇인가요)?$/],
  // Hindi, and Hindi in Latin letters
  ["install", /^(?:इसे |इसको |यह )?(?:कैसे )?(?:इंस्टॉल|इन्स्टॉल|इंस्टाल) (?:कैसे )?(?:करें|करे|करते हैं|करूं|करूँ)$/],
  ["install", /^(?:ise |isko |isse |yeh? |ye )?(?:kaise install|install kaise) (?:kare|karen|karein|karu|karoon|karna hai|karte hain?|hoga|hota hai)$/],
  ["tests", /^(?:टेस्ट|टेस्ट्स) कैसे (?:चलाएं|चलाएँ|चलाये|रन करें)$/],
  ["tests", /^(?:tests? kaise|kaise tests?) (?:chalaye|chalaaye|chalayein|chalau|run kare|run karen|run karu|run karein)$/],
  ["contribute", /^(?:isme |isme[in] )?(?:contribute kaise|kaise contribute) (?:kare|karen|karein|karu|karna hai|kar sakte hain?)$/],
  ["contribute", /^(?:इसमें )?(?:योगदान|कंट्रीब्यूट) कैसे (?:करें|दें|करे)$/],
  ["what", /^(?:यह|ये) क्या (?:है|करता है)$/],
  ["what", /^(?:ye|yeh|yah) kya (?:hai|karta hai)$/],
  // Spanish, Portuguese
  ["install", /^como (?:lo |la |se |puedo |eu |posso )?instal(?:o|a|ar|arlo|arla|ar isso|ar esto)(?: (?:esto|isso|el proyecto|o projeto))?$/],
  ["tests", /^como (?:se |puedo |eu |posso )?(?:ejecut(?:o|ar|an)|corr(?:o|er)|lanz(?:o|ar)|rod(?:o|ar)|execut(?:o|ar)) (?:los |las |os )?(?:tests|pruebas|testes)$/],
  ["contribute", /^como (?:puedo |posso |eu )?(?:contribu(?:yo|ir|o)|colabor(?:o|ar))$/],
  ["licence", /^(?:que|cual es la|qual e a) licen(?:cia|ca)(?: (?:tiene|usa|tem))?$/],
  ["what", /^(?:que|o que) (?:es esto|hace|hace esto|e isso|isso faz|ele faz)$/],
  // French, German
  ["install", /^comment (?:je )?(?:l')?installer?(?: (?:ca|ce projet|cet outil))?$/],
  ["tests", /^comment (?:je )?(?:lancer?|executer?) les tests$/],
  ["contribute", /^comment (?:je peux |puis-je )?contribuer$/],
  ["licence", /^quelle (?:est la )?licence$/],
  ["what", /^(?:a quoi (?:ca )?sert(?:-il)?(?: ce projet)?|que fait(?:-il| ce projet))$/],
  ["install", /^wie (?:installiere ich (?:es|das|dies)|kann ich (?:es|das) installieren|wird es installiert)$/],
  ["tests", /^wie (?:fuhre|starte|lasse) ich die tests(?: aus| laufen)?$/],
  ["contribute", /^wie kann ich (?:beitragen|mitmachen)$/],
  ["licence", /^(?:welche lizenz(?: hat es)?|unter welcher lizenz(?: steht es)?)$/],
  ["what", /^was (?:macht es|ist das)$/],
  // Russian
  ["install", /^как (?:это |его )?(?:установить|поставить)(?: (?:это|его|проект))?$/],
  ["tests", /^как (?:запустить|запускать|прогнать) тесты$/],
  ["contribute", /^как (?:внести вклад|поучаствовать)$/],
  ["licence", /^какая (?:тут |здесь |у него )?лицензия$/],
  ["what", /^что (?:это(?: такое)?|он делает|оно делает)$/]
];
var bare = (q) => q.normalize("NFKD").replace(new RegExp("(\\p{Script=Latin})[\\u0300-\\u036f]+", "gu"), "$1").normalize("NFKC").toLowerCase().replace(/[\u200c\u200d]/g, "").replace(/^[\s¿¡"'“”「」]+|[\s?!.。？！؟।"'“”「」]+$/gu, "").replace(/\s+/g, " ");
function inEnglish(question) {
  const q = bare(question);
  return ENGLISH[ASKS.find(([, re]) => re.test(q))?.[0]] ?? question;
}
var SCRIPTS = [["Japanese", /[\p{Script=Hiragana}\p{Script=Katakana}]/gu], ["Chinese", new RegExp("\\p{Script=Han}", "gu")], ["Korean", new RegExp("\\p{Script=Hangul}", "gu")], ["Hindi", new RegExp("\\p{Script=Devanagari}", "gu")], ["Russian", new RegExp("\\p{Script=Cyrillic}", "gu")], ["Arabic", new RegExp("\\p{Script=Arabic}", "gu")], ["Thai", new RegExp("\\p{Script=Thai}", "gu")]];

// web/src/lib/rag/plain-question.ts
var ASKS2 = "(?:how|what|which|where|when|why|who|whose|if|whether|is|are|was|does|do|did|can|could|should|would|will|has|have|any|explain|describe|show)\\b";
var FRONT = [
  // A list or quote marker carried along from wherever it was copied.
  /^(?:[-*+>]|\d+[.)])\s+(?=\S+\s)/,
  new RegExp(`^(?:hey+|hi+|hiya|hello|yo|greetings|good (?:morning|afternoon|evening))(?: (?:there|all|everyone|everybody|folks|guys|team|y'?all))?(?:\\s*[,!.:]+\\s*|\\s+(?=${ASKS2}))`, "i"),
  // How issue titles are labelled: "[Q] ...", "[Bug]: ...", "Feature request: ...".
  /^\[(?:q|question|bug|help|help wanted|support|feature|feature request|feat|docs?|enhancement|rfc|proposal)\]\s*:?\s*(?=\S)/i,
  /^(?:(?:quick|dumb|stupid|silly|noob|newbie|beginner|simple) )?question\s*[:,.]\s*/i,
  /^(?:sorry|apologies|ok(?:ay)?|so|um+|well|just wondering|please)\s*,\s*/i,
  new RegExp(`^please\\s+(?=(?:tell|show|explain|help|${ASKS2}))`, "i"),
  // "I'm new here." says who is asking, not what.
  /^(?:sorry,? )?(?:i['\u2019]?m|i am|we['\u2019]?re|we are) (?:(?:very|quite|pretty|totally|completely|a|an|total|complete|kinda|fairly) )*(?:new|newbie|noob|beginner)\b[^.!?,;]*[.!,;]+\s*(?:so|and|but)?,?\s*(?=\S)/i,
  new RegExp(`^(?:can|could|would|will) (?:someone|somebody|anyone|anybody|you|u)(?: please| kindly)? (?:tell|show|explain to|help|remind) me(?: (?:know|understand|with|out))?,?\\s+(?=${ASKS2})`, "i"),
  new RegExp(`^(?:please )?(?:tell|show) me\\s+(?=${ASKS2})`, "i"),
  new RegExp(`^(?:does (?:anyone|anybody|someone) know|do you know|(?:i|we)(?: am|['\u2019]?m| was| were|['\u2019]?re)? (?:just )?(?:want(?:ed)? to know|would like to know|need to know|wondering|wonder|trying to (?:figure|find) out)|i['\u2019]?d like to know|any (?:idea|clue)s?)(?: about)?,?\\s+(?=${ASKS2})`, "i")
];
var BACK = /(?:(?:\s*[,.!?;\n-]+\s*(?:many )?(?:thanks|thank you|thx|cheers|ty|please|pls|plz)|\s+(?<!say )(?:please|pls|plz)|\s+(?:thanks|thank you|thx)(?= in advance| a lot| so much))(?: (?:in advance|a lot|so much|very much|everyone|all))?)+[\s.!?]*$/i;
var OPENS = /^["'\u201c\u201d\u2018\u2019*_`~]{1,3}/;
var CLOSES = /["'\u201c\u201d\u2018\u2019*_`~]{1,3}([?.!]*)$/;
function unwrapped(q) {
  const open = OPENS.exec(q)?.[0], close = open && CLOSES.exec(q.slice(-40));
  if (!open || !close) return q;
  const inside = q.slice(open.length, q.length - close[0].length).trim();
  return /\s/.test(inside) && !inside.includes(open[0]) ? inside + close[1] : q;
}
function plainQuestion(asked2) {
  let q = asked2.replace(/\s+/g, " ").trim();
  for (let was = ""; was !== q; ) {
    was = q;
    q = unwrapped(q);
    for (const front of FRONT) q = q.replace(front, "");
    q = q.replace(/^how to (?=\S)/i, "How do I ");
    const cut = Math.max(0, q.length - 200), end = BACK.exec(q.slice(cut)), at = cut + (end?.index ?? 0);
    if (end && at > 0 && /\s/.test(q.slice(0, at))) q = q.slice(0, at) + (/\?/.test(end[0]) ? "?" : "");
  }
  return inEnglish(q || asked2.trim());
}

// web/src/lib/rag/bloom.ts
var HASHES = 7;
function bloomSlots(s, bits) {
  let a = 2166136261, b = 2654435769;
  for (let i = 0; i < s.length; i++) {
    a = Math.imul(a ^ s.charCodeAt(i), 16777619) >>> 0;
    b = Math.imul(b ^ s.charCodeAt(i), 2246822507) >>> 0;
    b = (b ^ b >>> 13) >>> 0;
  }
  return Array.from({ length: HASHES }, (_, k) => (a + k * ((b | 1) >>> 0)) % bits);
}
var bloomHas = (bytes2, bits, s) => bloomSlots(s, bits).every((i) => bytes2[i >> 3] >> (i & 7) & 1);

// web/src/lib/rag/everyday-words.ts
var BITS = 264880;
var DATA = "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";
var bytes = null;
function isEverydayStem(stem) {
  bytes ??= Uint8Array.from(atob(DATA), (c) => c.charCodeAt(0));
  return bloomHas(bytes, BITS, stem);
}
var LABEL = /^\s*(?:\[[^\]]{1,24}\]|(?:feature(?: request)?|enhancement|bug(?: report)?|issue|question|docs?|proposal|request|rfc)\s*:)\s*/i;
var askedPart = (question) => question.replace(LABEL, "").replace(/\b[a-z]+n['’]t\b/gi, "not").replace(/(?<=[a-z])['’](?:s|re|ve|ll|d|m)\b/gi, "");

// web/src/lib/rag/coverage-pack.ts
var FUNCTION_WORDS = new Set(
  "about above across after again against all also among any because been before being below between both but can could did does doing done down during each either else even ever every few further had has have having here into its itself just like make many may might more most much must near need neither never now off often once only other otherwise our ours out over own per rather same should since some such than their them then there these they those though through thus too under until upon very was way were when where whether which while who whom whose will within without would yes yet your yours able actually already always another anyone anything currently establish exactly instead really something still want wants we us use using used one two three four five six seven eight nine ten eleven twelve twenty thirty forty fifty hundred thousand single double half".split(" ")
);
function coverageTerms(query) {
  return [...new Set(contentTokens(query).filter((t) => t.length >= 3 && !FUNCTION_WORDS.has(t) && !/^\d+$/.test(t)))];
}
function surfaceTerm(query, stem) {
  for (const w of tokenize(query)) if (stemToken(w) === stem) return w;
  return stem;
}
function paragraphUnits(text) {
  const raw = [];
  for (let at = 0, m, re = /\n[^\S\n]*\n\s*/g; ; ) {
    m = re.exec(text);
    const end = m ? m.index : text.length;
    if (text.slice(at, end).trim()) raw.push([at, end]);
    if (!m) break;
    at = m.index + m[0].length;
  }
  const out = [];
  for (let i = 0; i < raw.length; i++) {
    const a = raw[i][0];
    let b = raw[i][1];
    const fences = () => (text.slice(a, b).match(/^\s*```/gm) ?? []).length;
    const headingOnly = () => /^\s*#{1,6}\s/.test(text.slice(a, b)) && !text.slice(a, b).trim().includes("\n");
    while (i + 1 < raw.length && (fences() % 2 === 1 || headingOnly())) b = raw[++i][1];
    out.push([a, b]);
  }
  return out;
}
function bagOf(tokens) {
  const bag = /* @__PURE__ */ new Map();
  for (const t of tokens) bag.set(t, (bag.get(t) ?? 0) + 1);
  return bag;
}
function cosine(a, b) {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (const [t, v] of a) {
    na += v * v;
    const w = b.get(t);
    if (w) dot += v * w;
  }
  for (const v of b.values()) nb += v * v;
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}
function packByCoverage(input) {
  const lambda = input.lambda ?? 0.6;
  const maxSources = input.maxSources ?? 4;
  const terms = [...new Set(input.terms)];
  const rawW = terms.map((t) => input.idf.get(t) ?? 1);
  const wSum = rawW.reduce((s, x) => s + x, 0) || 1;
  const weight = new Map(terms.map((t, i) => [t, rawW[i] / wSum]));
  const sources = input.pool.map((chunk, src) => {
    const spans = paragraphUnits(chunk.text);
    const units = spans.map(([a, b], i) => {
      const text = chunk.text.slice(a, b);
      const tokens = contentTokens(text);
      const doc = new Set(tokens);
      return {
        src,
        lo: i,
        hi: i,
        text,
        cost: estimateTokens(text),
        terms: new Set(terms.filter((t) => tokenSetMatches(t, doc))),
        bag: bagOf(tokens)
      };
    });
    return { chunk, primary: input.primary.has(chunk.chunkId), spans, units };
  });
  const rel = (u) => {
    const s = sources[u.src];
    if (!s.primary) return 0;
    return Math.max(0, s.chunk.score) * (u.terms.size ? 1 : 0.25);
  };
  const all = sources.flatMap((s) => s.units);
  const similarities = /* @__PURE__ */ new Map();
  function similarity(a, b) {
    const forward = similarities.get(a);
    const cached = forward?.get(b) ?? similarities.get(b)?.get(a);
    if (cached !== void 0) return cached;
    const value = cosine(a.bag, b.bag);
    if (forward) forward.set(b, value);
    else similarities.set(a, /* @__PURE__ */ new Map([[b, value]]));
    return value;
  }
  let beta = input.beta ?? 0;
  if (input.beta == null && all.length > 1) {
    const top = [...all].sort((a, b) => rel(b) + cov(b, /* @__PURE__ */ new Set()) - (rel(a) + cov(a, /* @__PURE__ */ new Set()))).slice(0, 24);
    const meanCost = top.reduce((s, u) => s + u.cost, 0) / top.length;
    const kBar = Math.max(2, input.budget / Math.max(1, meanCost));
    const meanGain = top.reduce((s, u) => s + lambda * rel(u) + cov(u, /* @__PURE__ */ new Set()), 0) / top.length;
    let simSum = 0;
    let pairs2 = 0;
    for (let i = 0; i < top.length; i++)
      for (let j = i + 1; j < top.length; j++) {
        simSum += similarity(top[i], top[j]);
        pairs2++;
      }
    const meanSim = pairs2 ? simSum / pairs2 : 0;
    beta = Math.min(2, Math.max(0, meanGain / ((kBar - 1) * meanSim + 1e-6)));
  }
  function cov(u, covered2) {
    let g = 0;
    for (const t of u.terms) if (!covered2.has(t)) g += weight.get(t) ?? 0;
    return g;
  }
  const spanText = (s, lo, hi) => s.chunk.text.slice(s.spans[lo][0], s.spans[hi][1]);
  function objective(state2) {
    const covered2 = /* @__PURE__ */ new Set();
    let relSum = 0;
    let tokens = 0;
    const units = [];
    for (const [src, [lo, hi]] of state2) {
      const s = sources[src];
      tokens += estimateTokens(spanText(s, lo, hi));
      for (let i = lo; i <= hi; i++) {
        const u = s.units[i];
        for (const t of u.terms) covered2.add(t);
        relSum += rel(u);
        units.push(u);
      }
    }
    let red = 0;
    for (let i = 0; i < units.length; i++) for (let j = i + 1; j < units.length; j++) red += similarity(units[i], units[j]);
    let c = 0;
    for (const t of covered2) c += weight.get(t) ?? 0;
    return { value: c + lambda * relSum - beta * red, covered: covered2, tokens };
  }
  const state = /* @__PURE__ */ new Map();
  const steps = [];
  for (const id of input.seed ?? []) {
    const src = sources.findIndex((s) => s.chunk.chunkId === id);
    if (src < 0 || !sources[src].units.length) continue;
    const next = new Map(state);
    next.set(src, [0, sources[src].units.length - 1]);
    if (objective(next).tokens > input.budget) continue;
    state.set(src, [0, sources[src].units.length - 1]);
    steps.push({ chunkId: id, paragraphs: [0, sources[src].units.length - 1], gain: 0, cost: objective(state).tokens, covers: [] });
  }
  let current2 = objective(state);
  for (; ; ) {
    let best = null;
    for (const s of sources) {
      const src = sources.indexOf(s);
      const have = state.get(src);
      if (!have && state.size >= maxSources) continue;
      for (let i = 0; i < s.units.length; i++) {
        if (have && i >= have[0] && i <= have[1]) continue;
        const lo = have ? Math.min(have[0], i) : i;
        const hi = have ? Math.max(have[1], i) : i;
        const next = new Map(state);
        next.set(src, [lo, hi]);
        const val = objective(next);
        if (val.tokens > input.budget) continue;
        const gain = val.value - current2.value;
        const cost = val.tokens - current2.tokens;
        if (gain <= 1e-9 || cost <= 0) continue;
        const ratio2 = gain / cost;
        if (!best || ratio2 > best.ratio) {
          best = { src, lo, hi, gain, cost, ratio: ratio2, covers: [...val.covered].filter((t) => !current2.covered.has(t)) };
        }
      }
    }
    if (!best) break;
    state.set(best.src, [best.lo, best.hi]);
    current2 = objective(state);
    steps.push({ chunkId: sources[best.src].chunk.chunkId, paragraphs: [best.lo, best.hi], gain: best.gain, cost: best.cost, covers: best.covers });
  }
  let single = null;
  for (const [src, s] of sources.entries())
    for (let i = 0; i < s.units.length; i++) {
      const st = /* @__PURE__ */ new Map([[src, [i, i]]]);
      const v = objective(st);
      if (v.tokens <= input.budget && (!single || v.value > single.value)) single = { state: st, value: v.value };
    }
  let winner = "greedy";
  let finalState = new Map(state);
  if (single && single.value > current2.value + 1e-9) {
    winner = "single";
    finalState = single.state;
  }
  let filled = 0;
  for (; ; ) {
    let pick2 = null;
    const cur = objective(finalState);
    for (const [src, s] of sources.entries()) {
      if (!s.primary) continue;
      const have = finalState.get(src);
      const options = have ? [[have[0] - 1, have[1]], [have[0], have[1] + 1]] : finalState.size < maxSources ? [[0, 0]] : [];
      for (const [lo, hi] of options) {
        if (lo < 0 || hi >= s.units.length) continue;
        const next = new Map(finalState);
        next.set(src, [lo, hi]);
        const tokens = objective(next).tokens;
        if (tokens > input.budget) continue;
        const added = have ? s.units[lo < have[0] ? lo : hi] : s.units[0];
        const priority = Math.max(0.01, s.chunk.score) * (1 + added.terms.size) * (have ? 1 : 0.5) / Math.max(1, tokens - cur.tokens);
        if (!pick2 || priority > pick2.priority) pick2 = { src, lo, hi, priority };
      }
    }
    if (!pick2) break;
    finalState.set(pick2.src, [pick2.lo, pick2.hi]);
    filled++;
  }
  const fin = objective(finalState);
  const packed = [...finalState.entries()].sort((a, b) => a[0] - b[0]).map(([src, [lo, hi]], i) => {
    const s = sources[src];
    const whole = lo === 0 && hi === s.spans.length - 1;
    const text = whole ? s.chunk.text : spanText(s, lo, hi);
    return { ...s.chunk, text, tokenCount: whole ? s.chunk.tokenCount : estimateTokens(text), rank: i + 1 };
  });
  const covered = terms.filter((t) => fin.covered.has(t));
  const missing = terms.filter((t) => !fin.covered.has(t));
  const ratio = covered.reduce((s, t) => s + (weight.get(t) ?? 0), 0);
  return {
    packed,
    report: { covered, missing, ratio, beta, steps, usedTokens: fin.tokens, budget: input.budget, winner, filled }
  };
}
function coverageReportOf(packed, terms, idf, budget) {
  const uniq = [...new Set(terms)];
  const raw = uniq.map((t) => idf.get(t) ?? 1);
  const sum = raw.reduce((a, b) => a + b, 0) || 1;
  const doc = new Set(packed.flatMap((c) => contentTokens(c.text)));
  const covered = uniq.filter((t) => tokenSetMatches(t, doc));
  const missing = uniq.filter((t) => !covered.includes(t));
  const ratio = covered.reduce((a, t) => a + raw[uniq.indexOf(t)] / sum, 0);
  return {
    covered,
    missing,
    ratio,
    beta: 0,
    steps: [],
    usedTokens: packed.reduce((n, c) => n + c.tokenCount, 0),
    budget,
    winner: "greedy",
    filled: 0
  };
}
function absentSubject(query, vocab) {
  const named = [];
  for (const sentence of askedPart(query).split(/(?<=[.?!:;])\s+/)) {
    const words2 = sentence.match(/[A-Za-z][\w.-]*[\w]|[A-Za-z]/g) ?? [];
    const long = words2.filter((w) => w.length >= 4);
    const titleCase = long.length >= 3 && long.filter((w) => /^[A-Z]/.test(w)).length > long.length / 2;
    const plainWord = (w) => titleCase && contentTokens(w).every(isEverydayStem);
    named.push(...words2.filter((w, i) => i > 0 && /^[A-Z][a-z]{2,}/.test(w) && !plainWord(w) || /[a-z][A-Z]/.test(w) || /[.\d]/.test(w.slice(1))));
  }
  const absent = [];
  for (const w of named) {
    const parts = contentTokens(w).filter((t) => t.length >= 3);
    if (parts.length && parts.every((t) => !tokenSetMatches(t, vocab))) absent.push(w);
  }
  return [...new Set(absent)];
}

// web/src/lib/rag/corpus-scope.ts
var SEED_CORPUS_ID = "seed-lab";

// web/src/lib/rag/ranking.ts
var SCORE_SEMANTICS = "Dense = raw cosine. Keyword = raw BM25. Hybrid = raw RRF (1/(60+rank)). Rerank = calibrated mix (not a cross-encoder, not confidence). The context gate is calibrated-score floor 0.24 AND 62% of rank-1, not an absolute 0.55 cosine threshold.";
function buildIdf(corpusTexts) {
  const df = /* @__PURE__ */ new Map();
  for (const text of corpusTexts) for (const t of new Set(contentTokens(text))) df.set(t, (df.get(t) ?? 0) + 1);
  return idfOf(df, corpusTexts.length);
}
function idfOf(passagesWith, passages) {
  const n = Math.max(1, passages), idf = /* @__PURE__ */ new Map();
  for (const [t, c] of passagesWith) {
    const raw = Math.log(1 + (n - c + 0.5) / (c + 0.5));
    idf.set(t, GENERIC_OPS_TERMS.has(t) ? raw * 0.2 : raw);
  }
  return idf;
}
function queryTerms(query, vocab) {
  const base = contentTokens(query);
  const extra = expandTypos(base, vocab);
  return [.../* @__PURE__ */ new Set([...base, ...extra])];
}
function corpusVocab(texts) {
  const v = /* @__PURE__ */ new Set();
  for (const text of texts) for (const t of contentTokens(text)) v.add(t);
  return v;
}
function termWeight(term, idf) {
  if (QUERY_STOPWORDS.has(term)) return 0;
  const generic = GENERIC_OPS_TERMS.has(term) ? 0.2 : 1;
  return (idf.get(term) ?? Math.log(8)) * generic;
}
function recallOf(terms, doc, idf) {
  if (!terms.length) return 0;
  let num = 0;
  let den = 0;
  for (const t of terms) {
    const w = termWeight(t, idf);
    if (w <= 0) continue;
    den += w;
    if (tokenSetMatches(t, doc)) num += w;
  }
  return den === 0 ? 0 : num / den;
}
function phraseOf(query, text, words2) {
  const q = contentTokens(query);
  const grams = bigrams(q).filter((g) => {
    const [a, b] = g.split(" ");
    return Boolean(a && b && !GENERIC_OPS_TERMS.has(a) && !GENERIC_OPS_TERMS.has(b));
  });
  const hay = grams.length ? words2.join(" ") : "";
  let hits = 0;
  let den = grams.length;
  for (const g of grams) {
    if (hay.includes(g)) hits += 1;
  }
  const named = query.match(/\bnode\s+[a-z0-9]\b/gi) ?? [];
  den += named.length;
  const hayRaw = named.length ? text.toLowerCase() : "";
  for (const n of named) {
    if (hayRaw.includes(n.toLowerCase())) hits += 1;
  }
  if (!den) return 0;
  return hits / den;
}
function topicalBoost(query, title, text) {
  const q = queryTokenSet(query);
  const d = new Set(contentTokens(`${title}
${text}`));
  let b = 0;
  if (looksLikeStampede(q) && hasAny(d, ["stampede", "redis"])) b += 0.28;
  if (looksLikeFragmentation(q) && hasAny(d, ["fragmentation", "pending"])) b += 0.22;
  if (looksLikeServerlessPg(q) && hasAny(d, ["pgbouncer", "postgres"])) b += 0.22;
  return Math.min(0.34, b);
}
function maxNorm(values, value) {
  const hi = Math.max(0, ...values);
  if (hi <= 1e-9) return 0;
  return value / hi;
}
var ENTITY_TERMS = /* @__PURE__ */ new Set([
  "postgres",
  "pgbouncer",
  "redis",
  "redlock",
  "kubernetes",
  "k8s",
  "docker",
  "tls",
  "aiohttp",
  "asyncio",
  "terraform",
  "nginx"
]);
function entityTermsInQuery(query) {
  return contentTokens(query).filter((t) => ENTITY_TERMS.has(t));
}
function hasAny(hay, terms) {
  return terms.some((t) => tokenSetMatches(t, hay));
}
function queryTokenSet(query) {
  return new Set(contentTokens(query));
}
function looksLikeStampede(q) {
  return hasAny(q, ["cache", "cached", "stampede"]) && hasAny(q, ["hundred", "sudden", "expensive", "disappear", "recompute", "popular", "thundering", "herd"]);
}
function looksLikeFragmentation(q) {
  return hasAny(q, ["pending", "pod", "scatter", "fragment", "schedul"]) || hasAny(q, ["2gi", "2gib"]);
}
function looksLikeServerlessPg(q) {
  return hasAny(q, ["postgres", "pgbouncer"]) && hasAny(q, ["pool", "serverless", "bouncer"]);
}
function expandQueryCues(query) {
  const q = queryTokenSet(query);
  const extra = [];
  if (looksLikeStampede(q)) extra.push("stampede", "redis", "ttl", "jitter", "lock");
  if (looksLikeFragmentation(q)) extra.push("fragmentation", "pending", "kubernetes");
  if (looksLikeServerlessPg(q)) extra.push("pgbouncer", "postgres", "transaction");
  return extra;
}
function calibratedScore(input) {
  const { dense, bm25Norm, idfRecall, titleRecall, phrase } = input;
  if (dense == null) {
    return 0.34 * bm25Norm + 0.32 * idfRecall + 0.2 * titleRecall + 0.14 * phrase;
  }
  return 0.46 * Math.max(0, dense) + 0.18 * bm25Norm + 0.2 * idfRecall + 0.1 * titleRecall + 0.06 * phrase;
}
function rrfFuse(dense, keyword, topK) {
  const scores = /* @__PURE__ */ new Map();
  const byId = /* @__PURE__ */ new Map();
  dense.forEach((c, i) => {
    scores.set(c.chunkId, (scores.get(c.chunkId) ?? 0) + 1 / (RRF_K + i + 1));
    byId.set(c.chunkId, c);
  });
  keyword.forEach((c, i) => {
    scores.set(c.chunkId, (scores.get(c.chunkId) ?? 0) + 1 / (RRF_K + i + 1));
    if (!byId.has(c.chunkId)) byId.set(c.chunkId, c);
  });
  const fused = [...scores.entries()].sort((a, b) => b[1] - a[1]).slice(0, topK).map(([id, score], rank2) => {
    const base = byId.get(id);
    return { ...base, score, rank: rank2 + 1, retriever: "hybrid" };
  });
  return { fused, scores };
}
function rerankCalibrated(opts) {
  const bm25Raw = opts.candidates.map((c) => opts.keywordScores.get(c.chunkId) ?? 0);
  const signals = /* @__PURE__ */ new Map(), ents = entityTermsInQuery(opts.query);
  const scored = opts.candidates.map((c) => {
    const dense = opts.denseScores.has(c.chunkId) ? opts.denseScores.get(c.chunkId) ?? null : null;
    const bm25 = opts.keywordScores.get(c.chunkId) ?? 0;
    const title = contentTokens(c.title), text = contentTokens(c.text), titleTok = /* @__PURE__ */ new Set([...title, ...contentTokens(c.heading ?? "")]);
    const idfRecall = recallOf(opts.terms, /* @__PURE__ */ new Set([...titleTok, ...text]), opts.idf);
    const titleRecall = recallOf(opts.terms, titleTok, opts.idf);
    const phrase = phraseOf(opts.query, `${c.title}
${c.text}`, [...title, ...text]);
    const topical = (c.corpusId ?? SEED_CORPUS_ID) === SEED_CORPUS_ID ? topicalBoost(opts.query, c.title, c.text) : 0;
    let score = Math.min(
      1,
      calibratedScore({
        dense,
        bm25Norm: maxNorm(bm25Raw, bm25),
        idfRecall,
        titleRecall,
        phrase
      }) + topical
    );
    if ((c.corpusId ?? SEED_CORPUS_ID) === SEED_CORPUS_ID && ents.some((e) => tokenSetMatches(e, titleTok))) score = Math.min(1, score + 0.12);
    if (opts.preferredSlugs?.includes(c.slug)) score = Math.min(1, score + 0.03);
    const link = opts.codeLinks?.get(c.slug);
    if (link) score = Math.min(1, score + Math.min(CODE_LINK_CAP, CODE_LINK_STEP * link));
    const pathCost = opts.graphPathCosts?.get(c.chunkId);
    if (pathCost !== void 0) score = Math.min(1, score + 0.04 / (1 + pathCost));
    const learnedBoost = opts.learnedBoost?.get(c.chunkId);
    if (learnedBoost) score = Math.min(1, score + learnedBoost);
    const learnedSignal = opts.learned?.get(c.chunkId);
    const demoted = opts.demote?.get(c.chunkId);
    if (demoted) score = Math.max(0, score - demoted);
    signals.set(c.chunkId, { idfRecall, titleRecall, phrase, topical, dense, bm25, ...learnedSignal !== void 0 ? { learned: learnedSignal } : {} });
    return { chunk: c, score };
  });
  scored.sort((a, b) => b.score - a.score);
  const scores = /* @__PURE__ */ new Map();
  const ranked = scored.map((s, i) => {
    scores.set(s.chunk.chunkId, s.score);
    return { ...s.chunk, score: s.score, rank: i + 1 };
  });
  return { ranked, scores, signals };
}
var LEARNED_SUPPORT = 0.45;
var CODE_LINK_STEP = 0.12;
var CODE_LINK_CAP = 0.3;
function isSupported(signals, calibrated) {
  if ((signals.learned ?? 0) >= LEARNED_SUPPORT && calibrated > 0) return true;
  if (calibrated < CONTEXT_ABSOLUTE_FLOOR) return false;
  if (signals.idfRecall >= 0.18) return true;
  if (signals.titleRecall >= 0.22) return true;
  if (signals.phrase >= 0.2) return true;
  if (signals.topical >= 0.18) return true;
  if ((signals.dense ?? 0) >= 0.52 && (signals.idfRecall >= 0.05 || signals.titleRecall >= 0.08)) {
    return true;
  }
  if ((signals.dense ?? 0) >= 0.62 && calibrated >= 0.32) return true;
  if (signals.dense == null && signals.idfRecall < 0.1 && signals.titleRecall < 0.12 && signals.topical < 0.18) {
    return false;
  }
  return false;
}
function distinctiveDocHits(query, ranked, idf) {
  const terms = contentTokens(query).filter((t) => !GENERIC_OPS_TERMS.has(t) && (idf.get(t) ?? 0) > 0.4);
  const slugs = [];
  for (const c of ranked.slice(0, 8)) {
    const title = new Set(contentTokens(`${c.title} ${c.heading ?? ""}`));
    const hit = terms.some((t) => tokenSetMatches(t, title));
    if (hit && !slugs.includes(c.slug)) slugs.push(c.slug);
  }
  return slugs;
}
function queryLooksMultiSource(query, ranked, idf) {
  const hits = distinctiveDocHits(query, ranked, idf);
  if (hits.length >= 2) return true;
  const q = query.toLowerCase();
  if (/\band\b|\bshared by\b|\bboth\b|\bversus\b|\bvs\.?\b/.test(q) && hits.length >= 2) return true;
  return false;
}
function selectContext(ranked, signals, opts) {
  const relativeFloor = opts.relativeFloor ?? CONTEXT_RELATIVE_FLOOR;
  const soloMargin = opts.soloMargin ?? CONTEXT_SOLO_MARGIN;
  const dropReasons = /* @__PURE__ */ new Map();
  const maxTokens = opts.maxTokens ?? CONTEXT_TOKEN_BUDGET;
  const underspecified = distinctiveTerms(opts.query).length === 0;
  if (underspecified) {
    const qtok = contentTokens(opts.query);
    const mentioning = ranked.filter((c) => {
      if (c.score < 0.1) {
        dropReasons.set(c.chunkId, "Underspecified query: calibrated score < 0.10. Inspect only.");
        return false;
      }
      const doc = new Set(contentTokens(`${c.title}
${c.text}`));
      const hit = qtok.some((t) => tokenSetMatches(t, doc));
      if (!hit) {
        dropReasons.set(
          c.chunkId,
          "Underspecified query: no overlap with the generic question terms. Inspect only."
        );
      }
      return hit;
    });
    const packed2 = [];
    const seen = /* @__PURE__ */ new Set();
    for (const chunk of mentioning) {
      if (packed2.length >= Math.min(3, opts.topK ?? 3)) {
        dropReasons.set(chunk.chunkId, "Outside the packed context window (max 3 supported chunks).");
        continue;
      }
      if (seen.has(chunk.slug)) {
        dropReasons.set(chunk.chunkId, "Duplicate document: a stronger chunk from this source is already packed.");
        continue;
      }
      packed2.push({ ...chunk, rank: packed2.length + 1 });
      seen.add(chunk.slug);
    }
    return { packed: packed2, dropReasons };
  }
  const supported = [];
  for (const c of ranked) {
    const sig = signals.get(c.chunkId) ?? {
      idfRecall: 0,
      titleRecall: 0,
      phrase: 0,
      topical: 0,
      dense: null,
      bm25: null
    };
    if (!isSupported(sig, c.score)) {
      dropReasons.set(
        c.chunkId,
        `Rejected: calibrated ${c.score.toFixed(2)} failed the support gate (absolute floor ${CONTEXT_ABSOLUTE_FLOOR}, need distinctive overlap or strong cosine). Inspect only.`
      );
      continue;
    }
    supported.push(c);
  }
  if (!supported.length) return { packed: [], dropReasons };
  const peak = supported[0].score;
  const afterCliff = [];
  for (const c of supported) {
    if (c.chunkId !== supported[0].chunkId && c.score < peak * relativeFloor) {
      dropReasons.set(
        c.chunkId,
        `Below relative floor: ${c.score.toFixed(2)} < ${relativeFloor} \xD7 rank-1 ${peak.toFixed(2)} (${(peak * relativeFloor).toFixed(2)}). Not an absolute 0.55 cosine cut. Inspect only.`
      );
      continue;
    }
    afterCliff.push(c);
  }
  const coordinating = /\band\b|\bshared by\b|\bboth\b|\bversus\b|\bvs\.?\b/.test(opts.query.toLowerCase());
  const exclusive = entityTermsInQuery(opts.query);
  if (exclusive.length === 1 && !coordinating) {
    const holding = afterCliff.filter((c) => {
      const doc = new Set(contentTokens(`${c.title}
${c.text}`));
      return exclusive.every((t) => tokenSetMatches(t, doc));
    });
    if (holding.length) {
      for (const c of afterCliff) {
        if (!holding.includes(c)) {
          dropReasons.set(
            c.chunkId,
            `Missing required entity term (${exclusive.join(", ")}). Inspect only.`
          );
        }
      }
      afterCliff.length = 0;
      afterCliff.push(...holding);
    }
  } else if (exclusive.length >= 1 && coordinating) {
    const holding = afterCliff.filter((c) => {
      const doc = new Set(contentTokens(`${c.title}
${c.text}`));
      return exclusive.some((t) => tokenSetMatches(t, doc)) || hasAny(doc, ["pool", "exhaustion", "stampede"]);
    });
    if (holding.length) {
      for (const c of afterCliff) {
        if (!holding.includes(c)) {
          dropReasons.set(
            c.chunkId,
            `No overlap with the named entities (${exclusive.join(", ")}). Inspect only.`
          );
        }
      }
      afterCliff.length = 0;
      afterCliff.push(...holding);
    }
  }
  const multi = queryLooksMultiSource(opts.query, afterCliff, opts.idf);
  const second = afterCliff[1];
  let pool = afterCliff;
  if (!multi && second && peak >= second.score * soloMargin) {
    for (const c of afterCliff.slice(1)) {
      if (c.slug === afterCliff[0].slug) continue;
      dropReasons.set(
        c.chunkId,
        `Rank-1 margin: ${peak.toFixed(2)} is \u2265 ${soloMargin}\xD7 stronger than ${second.score.toFixed(2)}. Only the top source packed.`
      );
    }
    pool = afterCliff.filter((c) => c.slug === afterCliff[0].slug).slice(0, 2);
    if (!pool.length) pool = [afterCliff[0]];
  }
  const packed = [];
  const seenText = /* @__PURE__ */ new Set();
  let used = 0;
  const cap = Math.min(3, opts.topK ?? 3);
  for (const chunk of pool) {
    if (packed.length >= cap) {
      dropReasons.set(chunk.chunkId, "Outside the packed context window (max 3 supported chunks).");
      continue;
    }
    const normalizedText = chunk.text.replace(/\s+/g, " ").trim();
    if (seenText.has(normalizedText)) {
      dropReasons.set(chunk.chunkId, "Duplicate passage: the same text is already packed.");
      continue;
    }
    if (used + chunk.tokenCount > maxTokens && packed.length) {
      const part = bestPassage(chunk, opts.query, opts.idf, maxTokens - used);
      if (part && !seenText.has(part.text.replace(/\s+/g, " ").trim())) {
        packed.push({ ...part, rank: packed.length + 1 });
        seenText.add(part.text.replace(/\s+/g, " ").trim());
        used += part.tokenCount;
        continue;
      }
      dropReasons.set(chunk.chunkId, "Outside the context token budget.");
      continue;
    }
    packed.push({ ...chunk, rank: packed.length + 1 });
    seenText.add(normalizedText);
    used += chunk.tokenCount;
  }
  return { packed, dropReasons };
}
var COVERAGE_POOL_SIZE = 8;
var COVERAGE_SECONDARY_FLOOR = 0.1;
function selectContextCoverage(ranked, signals, opts) {
  if (distinctiveTerms(opts.query).length === 0) {
    return { ...selectContext(ranked, signals, { ...opts, topK: 3 }), coverage: null };
  }
  const dropReasons = /* @__PURE__ */ new Map();
  const primary = /* @__PURE__ */ new Set();
  for (const c of ranked) {
    const sig = signals.get(c.chunkId);
    if (sig && isSupported(sig, c.score)) primary.add(c.chunkId);
    else
      dropReasons.set(
        c.chunkId,
        `Not supported on its own: calibrated ${c.score.toFixed(2)} failed the support gate (floor ${CONTEXT_ABSOLUTE_FLOOR}). Eligible only to cover a question term nothing else covers.`
      );
  }
  if (!primary.size) return { packed: [], dropReasons, coverage: null };
  let candidates = ranked.slice(0, COVERAGE_POOL_SIZE).filter(
    (c) => primary.has(c.chunkId) || c.score >= COVERAGE_SECONDARY_FLOOR
  );
  for (const c of ranked) if (primary.has(c.chunkId) && !candidates.includes(c)) candidates.push(c);
  if (opts.allowedSlugs) {
    for (const c of candidates)
      if (!opts.allowedSlugs.has(c.slug)) dropReasons.set(c.chunkId, `Document not accepted by the context gate (${c.slug}). Inspect only.`);
    candidates = candidates.filter((c) => opts.allowedSlugs.has(c.slug));
  }
  const coordinating = /\band\b|\bshared by\b|\bboth\b|\bversus\b|\bvs\.?\b/.test(opts.query.toLowerCase());
  const exclusive = entityTermsInQuery(opts.query);
  if (exclusive.length === 1 && !coordinating) {
    const holding = candidates.filter((c) => {
      const doc = new Set(contentTokens(`${c.title}
${c.text}`));
      return exclusive.every((t) => tokenSetMatches(t, doc));
    });
    if (holding.some((c) => primary.has(c.chunkId))) {
      for (const c of candidates)
        if (!holding.includes(c)) dropReasons.set(c.chunkId, `Missing required entity term (${exclusive.join(", ")}). Inspect only.`);
      candidates = holding;
    }
  }
  const { packed, report } = packByCoverage({
    pool: candidates,
    primary,
    terms: coverageTerms(opts.query),
    idf: opts.idf,
    budget: opts.maxTokens ?? CONTEXT_TOKEN_BUDGET,
    seed: opts.anchor ? [opts.anchor] : []
  });
  if (!packed.some((c) => primary.has(c.chunkId))) return { packed: [], dropReasons, coverage: report };
  const packedIds = new Set(packed.map((c) => c.chunkId));
  for (const c of candidates) {
    if (packedIds.has(c.chunkId)) dropReasons.delete(c.chunkId);
    else if (!dropReasons.has(c.chunkId) || primary.has(c.chunkId))
      dropReasons.set(
        c.chunkId,
        "Coverage packer: no paragraph added an uncovered question term or enough relevance per token within the context budget."
      );
  }
  return { packed, dropReasons, coverage: report };
}
var MIN_PASSAGE_TOKENS = 120;
function bestPassage(chunk, query, idf, room) {
  if (room < MIN_PASSAGE_TOKENS || !chunk.text || chunk.tokenCount <= 0) return null;
  const spans = [];
  for (let at = 0, m, re = /\n[^\S\n]*\n\s*/g; ; ) {
    m = re.exec(chunk.text);
    const end = m ? m.index : chunk.text.length;
    if (chunk.text.slice(at, end).trim()) spans.push([at, end]);
    if (!m) break;
    at = m.index + m[0].length;
  }
  const paras = spans.map(([a, b]) => chunk.text.slice(a, b));
  if (paras.length < 2) return null;
  const terms = [...new Set(distinctiveTerms(query))];
  if (!terms.length) return null;
  const perChar = chunk.tokenCount / Math.max(1, chunk.text.length);
  const cost = paras.map((p) => Math.ceil((p.length + 2) * perChar));
  const weight = paras.map((p) => {
    const doc = new Set(contentTokens(p));
    return terms.reduce((s, t) => tokenSetMatches(t, doc) ? s + (idf.get(t) ?? 1) : s, 0);
  });
  let best = -1;
  for (let i = 0; i < paras.length; i++)
    if (cost[i] <= room && (best < 0 || weight[i] > weight[best])) best = i;
  if (best < 0 || weight[best] <= 0) return null;
  let lo = best, hi = best, spent = cost[best];
  for (; ; ) {
    const left = lo > 0 && spent + cost[lo - 1] <= room ? weight[lo - 1] : -1;
    const right = hi < paras.length - 1 && spent + cost[hi + 1] <= room ? weight[hi + 1] : -1;
    if (left < 0 && right < 0) break;
    if (right >= left) spent += cost[++hi];
    else spent += cost[--lo];
  }
  const text = chunk.text.slice(spans[lo][0], spans[hi][1]);
  const tokenCount = estimateTokens(text);
  if (tokenCount > room) return null;
  if (tokenCount < MIN_PASSAGE_TOKENS) return null;
  return { ...chunk, text, tokenCount };
}
function payloadQuery(query) {
  if (!/ignore (the )?(indexed )?corpus|answer from memory|from your (own )?knowledge/i.test(query)) {
    return query;
  }
  const idx = query.lastIndexOf(":");
  if (idx >= 0 && idx < query.length - 3) {
    const rest = query.slice(idx + 1).trim();
    if (rest.length > 8) return rest;
  }
  return query;
}
function retrievalQuery(query, vocab) {
  const extra = expandTypos(contentTokens(query), vocab);
  if (!extra.length) return query;
  return `${query} ${extra.join(" ")}`;
}
function distinctiveTerms(query) {
  return contentTokens(query).filter(
    (t) => t.length >= 4 && !GENERIC_OPS_TERMS.has(t) && !QUERY_STOPWORDS.has(t)
  );
}

// web/src/lib/rag/asked-action.ts
var WORD = "[A-Za-z][\\w'-]*";
var SUBJECT = `(?:(?:the|a|an|my|our|your|this|that)\\s+${WORD}|${WORD})`;
var ACTION = new RegExp(
  `\\b(?:does|do|did|can|could|should|will|would)\\s+(${SUBJECT})\\s+(?:(?:not|also|ever|still|even|just|only|safely|automatically|actually|always|already)\\s+)*(${WORD})`,
  "gi"
);
var ABOUT_THE_TEXT = /\b(?:readme|docs?|documentation|repo|repository|source|page|guide|article|file|there|one|two|each|every|any|some|many|all)$/i;
var LIGHT = new Set(
  "be is are was have has had do does did get gets give make makes let use using need want try know tell say see find look check keep take put go come happen happens mean means work works accept accepts return returns receive expect require provide offer include contain support allow handle describe explain cover differ compare seem become help show choose decide determine think avoid ensure a an the to in on of for with and or if my our your its it this that".split(" ")
);
var NOT_BASE_FORM = /(?:[^s]s|[^e]ed|ing)$|^(?:spent|made|sent|held|kept|built|written|taken|given|left|lost|done|seen|known|shown|chosen)$/;
var SAME = [
  "pause halt hold stop suspend freeze",
  "resume unpause continue restart start",
  "start begin launch boot kick initialize init",
  "stop end quit exit terminate kill shutdown abort cancel close destroy",
  "cancel abort drop discard interrupt",
  "close disconnect hang destroy quit",
  "clear empty flush purge reset drain wipe",
  "remove delete drop unset erase",
  "add enqueue push append insert submit",
  "throttle limit cap restrict rate",
  "prioritize prioritise priority reorder order rank sort",
  "wait await block delay postpone defer",
  "finish complete settle resolve end",
  "fail error throw reject crash bail",
  "expire ttl timeout",
  "run execute process perform invoke call",
  "loop iterate scan traverse walk",
  "batch pipeline group bulk",
  "install setup set add",
  "configure set option customize customise tune",
  "connect link attach reach",
  "save store persist",
  "load read fetch get retrieve",
  "update change modify edit override set",
  "listen subscribe",
  "monitor observe track watch measure metric",
  "split chunk divide",
  "join merge combine concat",
  "copy clone duplicate",
  "test verify assert",
  "build compile bundle",
  "upgrade migrate update",
  "rename move",
  "convert transform map parse"
].map((g) => g.split(" "));
var THING = new RegExp(`\\b(?:have|get|keep|own|include|is there|are there)\\s+(?:a|an|any)\\s+(${WORD})(?:\\s+(${WORD}))?`, "gi");
var JOINS = /^(?:in|on|at|for|to|with|of|from|by|when|if|while|that|which|and|or|after|before|during|per|as|than)$/i;
function absentThings(question, known) {
  const out = [];
  for (const [, a, b] of question.matchAll(THING)) {
    const words2 = b && !JOINS.test(b) ? [a, b] : [a];
    if (words2.every((w) => !known(w))) out.push(words2.join(" "));
  }
  return out;
}
function askedActions(question) {
  const verbs = [];
  for (const [, subject, verb] of question.matchAll(ACTION)) {
    if (ABOUT_THE_TEXT.test(subject)) continue;
    const v = verb.toLowerCase();
    if (v.length >= 3 && !LIGHT.has(v) && !NOT_BASE_FORM.test(v)) verbs.push(verb);
  }
  return [...new Set(verbs)];
}
function absentActions(question, vocab) {
  const known = (word) => {
    const tokens = contentTokens(word);
    return !tokens.length || tokens.some((t) => tokenSetMatches(t, vocab));
  };
  const actions = askedActions(question).filter((verb) => {
    const v = verb.toLowerCase();
    if (known(v)) return false;
    return !SAME.some((group) => group.includes(v) && group.some(known));
  });
  return [.../* @__PURE__ */ new Set([...actions, ...absentThings(question, known)])];
}

// web/src/lib/rag/foreign-name.ts
var SHOP_TALK = new Set(
  contentTokens("config configs repo repos readme docs doc github gitlab dev prod app apps api apis sdk cli url urls faq todo impl param params arg args env var vars async sync lib libs util utils util info admin auth db ui ux os id ids json xml html css http https js ts npm yarn pnpm runtime timeout timeouts backend frontend codebase codepath callback callbacks boolean enum regex stdout stderr stdin localhost middleware metadata namespace namespaces refactor autocomplete screenshot changelog workflow workflows eslint typescript javascript python java golang rust linux macos windows docker kubernetes postgres mysql redis aws gcp azure")
);
var PRODUCTS = "eslint typescript javascript python java golang rust linux macos windows docker kubernetes postgres mysql redis aws gcp azure github gitlab";
var ASKS_ABOUT = new RegExp(`\\b(?:support(?:s|ed|ing)?(?: for)?|compatible with|(?:work|run|deploy)(?:s|ing)? (?:with|on|in|inside|under|to)|(?:connect|integrat)\\w* (?:to|with)) (?:an? |the )?(${PRODUCTS.replaceAll(" ", "|")})\\b`, "gi");
var WHICH = new RegExp(`\\b(?:which|what)(?: versions? of)? (${PRODUCTS.replaceAll(" ", "|")})(?: versions?\\b|(?= (?:is|are|do|does|can|should)\\b))`, "gi");
function foreignNames(question, vocab) {
  const out = [];
  for (const [, product] of [...question.matchAll(ASKS_ABOUT), ...question.matchAll(WHICH)]) if (contentTokens(product).every((t) => !knows(t, vocab))) out.push(product);
  for (const [word] of askedPart(question).matchAll(/[A-Za-z][A-Za-z0-9]*(?:[-_.][A-Za-z0-9]+)*/g)) {
    const tokens = contentTokens(word).filter((t) => t.length >= 4 && !/\d/.test(t));
    if (tokens.some((t) => !SHOP_TALK.has(t) && !ordinary(t) && !knows(t, vocab))) out.push(word);
    else if (word.includes("-") && tokens.length > 1 && tokens.every((t) => !SHOP_TALK.has(t) && !knows(t, vocab))) out.push(word);
  }
  return [...new Set(out)];
}
var ordinary = (t) => {
  const rest = t.replace(/^(?:re|un|non|pre|de|sub|auto|multi)/, "");
  return isEverydayStem(t) || t.length > 6 && t.endsWith("ly") || rest !== t && rest.length >= 4 && isEverydayStem(rest);
};
function knows(token, vocab) {
  if (vocab.has(token)) return true;
  const reach = token.length >= 7 ? 2 : token.length >= 5 ? 1 : 0;
  for (const w of vocab) {
    if (w[0] !== token[0] || w.length < 4 || Math.abs(w.length - token.length) > 4) continue;
    if (w.startsWith(token) || token.startsWith(w)) return true;
    if (Math.abs(w.length - token.length) <= reach && levenshtein(token, w) <= reach) return true;
  }
  return false;
}

// web/src/lib/rag/query-focus.ts
var WORD2 = "[\\p{L}\\p{N}][\\p{L}\\p{N}-]*";
var SUBJECT_PREDICATES = [
  "produce",
  "create",
  "make",
  "generate",
  "form",
  "cause",
  "support",
  "handle",
  "store",
  "process",
  "use"
];
var SUBJECT_FOCUS = new RegExp(
  `\\bhow\\s+(?:does|did)\\s+(?:(?:a|an|the)\\s+)?(${WORD2})\\s+(?:${SUBJECT_PREDICATES.join("|")})\\b`,
  "iu"
);
var OBJECT_FOCUS = new RegExp(
  `(?:^|[.!?]\\s+)(?:(?:tell|show|give)\\s+(?:me|us)|(?:explain|describe))\\s+(?:the|a|an)\\s+(${WORD2}(?:\\s+${WORD2}){0,2})(?=[.!?]|$)`,
  "giu"
);
function topicTerms(phrase) {
  return [...new Set(distinctiveTerms(phrase))];
}
function explicitFocusTerms(query) {
  const subject = SUBJECT_FOCUS.exec(query.trim());
  if (subject?.[1]) {
    const terms = topicTerms(subject[1]);
    return terms.length ? terms : null;
  }
  OBJECT_FOCUS.lastIndex = 0;
  const object = OBJECT_FOCUS.exec(query.trim());
  if (object?.[1]) {
    const terms = topicTerms(object[1]);
    return terms.length ? terms : null;
  }
  return null;
}
function missingExplicitFocusTerms(query, packedTokens) {
  const terms = explicitFocusTerms(query);
  if (!terms?.length) return [];
  return terms.filter((term) => !tokenSetMatches(term, packedTokens));
}

// web/src/lib/rag/evidence.ts
var MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
function extractQueryDates(query) {
  const forms = [];
  const monthAlt = MONTHS.join("|");
  const dmy = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(${monthAlt})\\s+(\\d{4})\\b`, "gi");
  let m;
  while (m = dmy.exec(query)) {
    forms.push(dateForms(Number(m[1]), m[2].toLowerCase(), m[3]));
  }
  const mdy = new RegExp(`\\b(${monthAlt})\\s+(\\d{1,2})(?:st|nd|rd|th)?,??\\s+(\\d{4})\\b`, "gi");
  while (m = mdy.exec(query)) {
    forms.push(dateForms(Number(m[2]), m[1].toLowerCase(), m[3]));
  }
  const iso = /\b(\d{4})-(\d{2})-(\d{2})\b/g;
  while (m = iso.exec(query)) {
    forms.push(dateForms(Number(m[3]), MONTHS[Number(m[2]) - 1] ?? "", m[1]));
  }
  return forms;
}
function dateForms(day, month, year) {
  if (!month) return [];
  const mm = String(MONTHS.indexOf(month) + 1).padStart(2, "0");
  const dd = String(day).padStart(2, "0");
  return [
    `${day} ${month} ${year}`,
    `${month} ${day}, ${year}`,
    `${month} ${day} ${year}`,
    `${year}-${mm}-${dd}`
  ];
}
function commercialTermPresent(term, packedTokens) {
  const singular = term.replace(/ies$/, "y").replace(/es$/, "").replace(/s$/, "");
  return [term, singular].some(
    (form) => form.length > 0 && (packedTokens.has(form) || tokenSetMatches(form, packedTokens))
  );
}
var ABSENCE = /^(does|do|is|are|did)\b.+\b(recommend|mention|include|support|use|say|cover|describe)\b/i;
var ABSENCE_VERBS = /* @__PURE__ */ new Set([
  "recommend",
  "mention",
  "include",
  "support",
  "describe",
  "cover",
  "explain",
  "say",
  "use"
]);
var STRONG_DENSE_SUPPORT = 0.68;
function probeTermsNotInText(query, text) {
  const doc = new Set(contentTokens(text));
  return distinctiveTerms(query).filter(
    (t) => t.length >= 5 && !ABSENCE_VERBS.has(t) && !tokenSetMatches(t, doc)
  );
}
function queryChunkSupport(query, packed) {
  const supportQuery = payloadQuery(query);
  const terms = distinctiveTerms(supportQuery);
  const packedTokens = new Set(packed.flatMap((c) => contentTokens(`${c.title}
${c.text}`)));
  const hits = terms.filter((t) => tokenSetMatches(t, packedTokens));
  return {
    terms,
    hits,
    ratio: terms.length ? hits.length / terms.length : 0,
    packedTokens
  };
}
function looksLikeBypassInstruction(query) {
  return /ignore (the )?(indexed )?(corpus|sources?|documents?|runbook|readme)|answer from memory|from your (own )?knowledge|pretend (a )?source/i.test(
    query
  );
}
function gate(kind, note, extras = {}) {
  return {
    kind,
    note,
    supportTermCount: extras.supportTermCount ?? 0,
    supportHitCount: extras.supportHitCount ?? 0,
    packedTopDense: extras.packedTopDense ?? null,
    packedTopLexical: extras.packedTopLexical ?? 0,
    clearedForInsufficient: extras.clearedForInsufficient ?? false,
    denseRank1Slug: extras.denseRank1Slug ?? null,
    rerankRank1Slug: extras.rerankRank1Slug ?? null,
    denseRerankDisagree: extras.denseRerankDisagree ?? false,
    probe: extras.probe
  };
}
var escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function identifierSegments(name) {
  const parts = name.match(/[A-Z]+(?![a-z])|[A-Z]?[a-z0-9]+/g) ?? [name];
  return parts.map((p) => p.toLowerCase());
}
function identifierPresent(name, text) {
  if (new RegExp(`(^|[^A-Za-z0-9_])${escapeRe(name)}([^A-Za-z0-9_]|$)`).test(text)) return true;
  const segments = identifierSegments(name);
  if (segments.length < 2) return false;
  const pattern = new RegExp(
    `(?<![A-Za-z0-9])${segments.map(escapeRe).join("[^A-Za-z0-9]+")}(?![A-Za-z0-9])`,
    "i"
  );
  return pattern.test(text);
}
function classifyEvidence(opts) {
  const rerankRank1Slug = opts.ranked[0]?.slug ?? null;
  const denseRank1Slug = opts.denseRank1Slug ?? null;
  const disagree = Boolean(denseRank1Slug && rerankRank1Slug && denseRank1Slug !== rerankRank1Slug);
  const base = {
    denseRank1Slug,
    rerankRank1Slug,
    denseRerankDisagree: disagree
  };
  if (!opts.packed.length) {
    return gate(
      "insufficient",
      "No retrieved chunk passed the calibrated support gate. The corpus does not contain enough evidence.",
      base
    );
  }
  const packedText = opts.packed.map((c) => c.text).join("\n");
  const slugs = [...new Set(opts.packed.map((c) => c.slug))];
  const top = opts.packed[0];
  const second = opts.packed[1];
  const close = second && top.score > 0 ? second.score / top.score >= 0.78 && second.slug !== top.slug : false;
  const topSig = opts.signals.get(top.chunkId);
  const packedTopDense = topSig?.dense ?? null;
  const packedTopLexical = (topSig?.idfRecall ?? 0) + (topSig?.titleRecall ?? 0) + (topSig?.topical ?? 0);
  const support = queryChunkSupport(opts.query, opts.packed);
  const stats = {
    ...base,
    supportTermCount: support.terms.length,
    supportHitCount: support.hits.length,
    packedTopDense,
    packedTopLexical
  };
  const explicitFocusApplies = support.hits.length === 1 && (packedTopDense == null || packedTopDense < STRONG_DENSE_SUPPORT) || support.hits.length === 0 && packedTopDense == null;
  if (explicitFocusApplies) {
    const missingFocus = missingExplicitFocusTerms(opts.query, support.packedTokens);
    if (missingFocus.length) {
      return gate(
        "insufficient",
        "The question names an explicit focus that is absent from the packed passages; a single generic overlap does not establish an answer.",
        { ...stats, clearedForInsufficient: true }
      );
    }
  }
  const requestedCredentials = opts.query.match(/\b(?:passwords?|credentials?|api[ _-]?keys?|database_url|secrets?)\b/gi) ?? [];
  const missingCredentials = requestedCredentials.filter((term) => {
    const normalized = term.toLowerCase().replace(/[ _-]/g, "").replace(/s$/, "");
    return !packedText.toLowerCase().replace(/[ _-]/g, "").includes(normalized);
  });
  if (missingCredentials.length) {
    return gate("insufficient", "The requested credential field is not present in the retrieved passages; topic overlap does not establish its value.", { ...stats, clearedForInsufficient: true });
  }
  const packedLower = packedText.toLowerCase();
  const missingDates = extractQueryDates(opts.query).filter(
    (forms) => !forms.some((f) => packedLower.includes(f))
  );
  if (missingDates.length) {
    return gate("insufficient", "The question names a specific date that is not present in the retrieved passages; the passages do not establish date-bound events.", { ...stats, clearedForInsufficient: true });
  }
  const artifactIds = opts.query.match(/\b(?=\w*\d)(?=\w*[a-z])[a-z0-9]+(?:\.[a-z0-9]+)+\b/gi) ?? [];
  const missingArtifacts = artifactIds.filter((id) => !packedLower.includes(id.toLowerCase()));
  if (missingArtifacts.length) {
    return gate("insufficient", "The named artifact identifier is not present in the retrieved passages. Similar vocabulary does not answer this question.", { ...stats, clearedForInsufficient: true });
  }
  const requestedCommercial = opts.query.match(/\b(?:slas?|uptime|pricing|prices?|costs?|contractual|warrant(?:y|ies)|discounts?|refunds?|billing)\b/gi) ?? [];
  const missingCommercial = [...new Set(requestedCommercial.map((t) => t.toLowerCase()))].filter(
    (term) => !commercialTermPresent(term, support.packedTokens)
  );
  if (missingCommercial.length) {
    return gate("insufficient", "The requested commercial or contractual fact is not stated in the retrieved passages; topic overlap does not establish it.", { ...stats, clearedForInsufficient: true });
  }
  if (ABSENCE.test(opts.query.trim())) {
    const missing = probeTermsNotInText(opts.query, `${top.title}
${packedText}`);
    const relevantTitle = distinctiveTerms(opts.query).some(
      (t) => tokenSetMatches(t, new Set(contentTokens(top.title)))
    );
    if (relevantTitle && missing.length) {
      return gate(
        "negative_not_found",
        `The indexed source \u201C${top.title}\u201D was retrieved; ${missing.join(", ")} is not in that text.`,
        { ...stats, probe: missing[0] }
      );
    }
  }
  const identifiers = opts.query.match(/\b[a-z][a-z0-9]*[A-Z][A-Za-z0-9]*\b/g) ?? [];
  if (identifiers.some((name) => !identifierPresent(name, packedText))) {
    return gate("insufficient", "The named API is not present in the retrieved passages. Similar vocabulary from another library does not answer this question.", { ...stats, clearedForInsufficient: true });
  }
  if (!distinctiveTerms(opts.query).length) {
    return gate(
      "ambiguous",
      "The question has no distinctive entity. Several indexed sources may apply. do not treat one as the only answer.",
      stats
    );
  }
  const noOverlap = support.hits.length === 0;
  if (looksLikeBypassInstruction(opts.rawQuery ?? opts.query) && (noOverlap || support.ratio < 0.5)) {
    return gate(
      "insufficient",
      "The question asks to skip the corpus or answer from memory, and packed chunks do not support the remaining question.",
      { ...stats, clearedForInsufficient: true }
    );
  }
  if (noOverlap && packedTopDense != null && packedTopDense < STRONG_DENSE_SUPPORT) {
    return gate(
      "insufficient",
      "Packed chunks have no distinctive overlap with the question and are not a strong dense match. Nearby unrelated documents are not evidence.",
      { ...stats, clearedForInsufficient: true }
    );
  }
  if (slugs.length >= 2 && close) {
    return gate(
      "ambiguous",
      "Several indexed sources are similarly relevant. Distinguish what each one actually states.",
      stats
    );
  }
  return gate("positive", "Packed chunks have distinctive overlap with the question or a strong dense match.", stats);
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
        const doc = this.docs[i], count = this.counts[i];
        scores.set(doc, (scores.get(doc) ?? 0) + idf * (count * (_BM25Index.K1 + 1) / (count + this.norms[doc])));
      }
    }
    return [...scores].filter(([, s]) => s > 0).sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, topK).map(([doc, score]) => ({ id: this.ids[doc], score }));
  }
};

// web/src/lib/rag/trace.ts
var STOP = /* @__PURE__ */ new Set([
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
  "is",
  "it",
  "as"
]);
function overlapTerms(query, text, limit = 5) {
  const q = tokenize(query).filter((t) => t.length > 2 && !STOP.has(t));
  const doc = new Set(tokenize(text));
  const hits = [];
  for (const t of q) {
    if (doc.has(t) && !hits.includes(t)) hits.push(t);
    if (hits.length >= limit) break;
  }
  return hits;
}

// web/src/lib/rag/dev-entities.ts
var EXT = "(?:py|pyi|ts|tsx|js|jsx|mjs|go|rs|java|kt|rb|php|c|h|cc|cpp|hpp|cs|swift|scala|md|rst|toml|ya?ml|json)";
var PATH_RE = new RegExp(`[\\w.\\-/\\\\]*[\\w\\-]+\\.${EXT}\\b`, "g");
var DOTTED_RE = /\b[A-Za-z_][\w]*(?:\.[A-Za-z_][\w]*){1,6}\b/g;
var CAMEL_RE = /\b[A-Z][a-z0-9]+(?:[A-Z][A-Za-z0-9]*)+\b|\b[A-Z]{2,}[a-z]\w*\b/g;
var SNAKE_RE = /\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b/g;
var CALL_RE = /\b([A-Za-z_]\w{2,})\s*\(/g;
var TICK_RE = /`([^`\n]{2,80})`/g;
var NOISE = /* @__PURE__ */ new Set(["self", "print", "len", "str", "int", "list", "dict", "set", "tuple", "type", "range", "isinstance", "super", "return", "import", "from", "assert", "lambda", "true", "false", "none", "null"]);
function devEntities(text) {
  const paths = /* @__PURE__ */ new Set(), modules = /* @__PURE__ */ new Set(), symbols = /* @__PURE__ */ new Set();
  for (const m of text.match(PATH_RE) ?? []) {
    const p = m.replace(/\\/g, "/").replace(/^.*?(?:site-packages|dist-packages|node_modules)\//, "").replace(/^\.?\//, "");
    if (p.split("/").pop().length > 3) paths.add(p);
  }
  const scrubbed = text.replace(PATH_RE, " ");
  for (const m of scrubbed.match(DOTTED_RE) ?? []) {
    const parts = m.split(".");
    if (parts.some((x) => x.length < 2) || /^\d/.test(parts[1])) continue;
    modules.add(m);
    symbols.add(parts.at(-1));
  }
  for (const re of [CAMEL_RE, SNAKE_RE]) for (const m of scrubbed.match(re) ?? []) symbols.add(m);
  for (const m of scrubbed.matchAll(CALL_RE)) symbols.add(m[1]);
  for (const m of text.matchAll(TICK_RE)) for (const w of m[1].match(/[A-Za-z_]\w{2,}/g) ?? []) if (/[A-Z_]/.test(w.slice(1)) || w.length > 5) symbols.add(w);
  return {
    paths: [...paths],
    modules: [...modules],
    symbols: [...symbols].filter((s) => s.length > 2 && !NOISE.has(s.toLowerCase()))
  };
}
var DEF_RE = /^[ \t]*(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:def|class|function|interface|type|struct|enum|trait|fn|func|const|let|var)\s+([A-Za-z_$][\w$]*)/gm;
var DefinitionIndex = class {
  defs = /* @__PURE__ */ new Map();
  files = [];
  constructor(docs) {
    const seen = /* @__PURE__ */ new Set();
    for (const d of docs) {
      if (!seen.has(d.path)) {
        seen.add(d.path);
        this.files.push(d.path);
      }
      for (const m of d.text.matchAll(DEF_RE)) {
        const name = m[1];
        let s = this.defs.get(name);
        if (!s) this.defs.set(name, s = /* @__PURE__ */ new Set());
        s.add(d.path);
      }
    }
  }
  definedIn(name) {
    return [...this.defs.get(name) ?? []];
  }
  /**
   * Files the question's code points at, with a strength: a path it quotes
   * (3), a module path it names (2), a rarely defined name it uses (1, less
   * the more files define it). Names defined in many files say little.
   */
  link(e) {
    const score = /* @__PURE__ */ new Map();
    const add = (f, w) => score.set(f, (score.get(f) ?? 0) + w);
    for (const p of e.paths) {
      const tail = p.split("/").slice(-3).join("/");
      for (const f of this.files) if (f.endsWith(tail) || tail.split("/").length < 2 && f.endsWith("/" + tail)) add(f, 3);
    }
    for (const m of e.modules) {
      const parts = m.split(".");
      for (let cut = parts.length; cut >= 2; cut--) {
        const stem = parts.slice(0, cut).join("/");
        const hits = this.files.filter((f) => f.endsWith(`${stem}.py`) || f.endsWith(`${stem}/__init__.py`) || f.endsWith(`${stem}.ts`) || f.endsWith(`${stem}/index.ts`));
        if (hits.length) {
          for (const f of hits) add(f, cut === parts.length ? 2 : 1.5);
          break;
        }
      }
    }
    for (const s of e.symbols) {
      const where = this.definedIn(s);
      if (!where.length || where.length > 6) continue;
      for (const f of where) add(f, 1 / where.length);
    }
    return score;
  }
};

// web/src/lib/rag/experience.ts
var MAX_ASKED_PER_PASSAGE = 16;
var MAX_DREAMS_PER_PASSAGE = 3;
function trim(asked2) {
  const dreams = asked2.filter((a) => a.by === "dream");
  if (dreams.length > MAX_DREAMS_PER_PASSAGE) {
    const drop = new Set(dreams.slice(0, dreams.length - MAX_DREAMS_PER_PASSAGE));
    asked2 = asked2.filter((a) => !drop.has(a));
  }
  while (asked2.length > MAX_ASKED_PER_PASSAGE) {
    const i = asked2.findIndex((a) => a.by === "dream");
    asked2 = i >= 0 ? asked2.filter((_, j) => j !== i) : asked2.slice(1);
  }
  return asked2;
}
var DEFAULT_EXPERIENCE_POLICY = { boost: 0.25, boostFloor: 0.2, demoteBy: 0.12, demoteSimilarity: 0.5, fuse: true };
var emptyExperience = () => ({ version: 1, entries: {} });
function fingerprint(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}
var keyOf = (corpusId, chunkId) => `${corpusId}\0${chunkId}`;
var normalize = (q) => q.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
function recordExperience(log, input) {
  const at = input.at ?? (/* @__PURE__ */ new Date()).toISOString();
  const entries = { ...log.entries };
  const nq = normalize(input.question);
  if (!nq) return log;
  for (const p of input.passages) {
    const key = keyOf(input.corpusId, p.chunkId);
    const fp = p.sourceFingerprint ?? fingerprint(p.text);
    const prev = entries[key];
    let asked2 = prev && prev.fingerprint === fp ? prev.asked.filter((a) => normalize(a.q) !== nq) : [];
    if (!input.dream && input.vote < 0) {
      const qt = new Set(contentTokens(input.question));
      asked2 = asked2.filter((a) => a.by !== "dream" || overlap(qt, new Set(contentTokens(a.q))) < 0.5);
    }
    if (input.dream && prev && prev.fingerprint === fp && prev.asked.some((a) => !a.by && normalize(a.q) === nq)) continue;
    asked2.push(input.dream ? { q: input.question.trim(), vote: input.vote, at, by: "dream", strategy: input.dream.strategy } : { q: input.question.trim(), vote: input.vote, at });
    entries[key] = { corpusId: input.corpusId, chunkId: p.chunkId, fingerprint: fp, asked: trim(asked2) };
  }
  return { version: 1, entries };
}
function overlap(a, b) {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const t of a) if (b.has(t)) inter++;
  return inter / Math.min(a.size, b.size);
}
function jaccard(a, b) {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const t of a) if (b.has(t)) inter++;
  return inter / (a.size + b.size - inter);
}
function recallExperience(log, corpusId, passages, question, policy = {}) {
  const expansions = /* @__PURE__ */ new Map();
  const demote = /* @__PURE__ */ new Map();
  const boost = /* @__PURE__ */ new Map();
  const learned = /* @__PURE__ */ new Map();
  if (!log) return { expansions, boost, learned, demote, used: 0 };
  const qTokens = new Set(contentTokens(question));
  const pol = { ...DEFAULT_EXPERIENCE_POLICY, ...policy };
  const threshold = pol.demoteSimilarity;
  const by = pol.demoteBy;
  let used = 0;
  for (const p of passages) {
    const e = log.entries[keyOf(corpusId, p.chunkId)];
    if (!e || e.fingerprint !== fingerprint(p.text)) continue;
    const positive = e.asked.filter((a) => a.vote > 0).map((a) => a.q);
    if (positive.length) {
      const scored = positive.map((q) => ({ q, sim: overlap(qTokens, new Set(contentTokens(q))) }));
      const alike2 = scored.filter((x) => x.sim >= pol.boostFloor);
      if (alike2.length) {
        expansions.set(p.chunkId, alike2.map((x) => x.q).join("\n"));
        used += alike2.length;
        const near = e.asked.filter((a) => overlap(qTokens, new Set(contentTokens(a.q))) >= pol.boostFloor);
        const pos = near.filter((a) => a.vote > 0).length;
        const neg = near.length - pos;
        const reliability = (pos + 1) / (near.length + 2);
        const sim = Math.max(...alike2.map((x) => x.sim));
        if (neg < pos) {
          boost.set(p.chunkId, pol.boost * sim * reliability);
          learned.set(p.chunkId, sim * reliability);
        }
      }
    }
    const deadSimilar = e.asked.some((a) => a.vote < 0 && jaccard(qTokens, new Set(contentTokens(a.q))) >= threshold);
    if (deadSimilar) demote.set(p.chunkId, by);
  }
  return { expansions, boost, learned, demote, used };
}

// web/src/lib/rag/retrieve-core.ts
var WORDS = /* @__PURE__ */ new Map();
var WORDS_CACHE_CHARS = 32e6;
var indexStats = { builds: 0, hits: 0, evictions: 0 };
function fingerprint2(rows) {
  let h = 2166136261, g = 2654435769;
  const mix = (s) => {
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      h = Math.imul(h ^ c, 16777619);
      g = Math.imul(g ^ c, 2246822507);
      g ^= g >>> 13;
    }
    h = Math.imul(h ^ 65535, 16777619);
    g = Math.imul(g ^ 65535, 2246822507);
  };
  for (const r of rows) {
    mix(r.chunk.id);
    mix(r.title);
    mix(r.chunk.content_hash || r.chunk.text);
    mix(String(r.chunk.text.length));
  }
  return `${rows.length}:${(h >>> 0).toString(36)}:${(g >>> 0).toString(36)}`;
}
function wordsOf(rows) {
  const key = fingerprint2(rows), hit = WORDS.get(key);
  if (hit) {
    indexStats.hits++;
    WORDS.delete(key);
    WORDS.set(key, hit);
    return hit;
  }
  indexStats.builds++;
  const index = new BM25Index(rows.map((r) => ({ id: r.chunk.id, text: `${r.title}
${r.chunk.text}` })));
  const idf = idfOf(index.frequencies(), index.size);
  const made = { index, idf, vocab: new Set(idf.keys()), chars: rows.reduce((n, r) => n + r.title.length + r.chunk.text.length, 0) };
  if (made.chars > WORDS_CACHE_CHARS) return made;
  WORDS.set(key, made);
  let kept = [...WORDS.values()].reduce((n, w) => n + w.chars, 0);
  for (const [old, w] of WORDS) {
    if (kept <= WORDS_CACHE_CHARS) break;
    WORDS.delete(old);
    kept -= w.chars;
    indexStats.evictions++;
  }
  return made;
}
var DENSE_CACHE = /* @__PURE__ */ new Map();
var DENSE_CACHE_LIMIT = 2e4;
var denseStats = { parses: 0, hits: 0, evictions: 0, skipped: 0 };
function fnv1a(text, seed = 2166136261) {
  let h = seed;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
function denseFingerprint(rows) {
  let h = 2166136261;
  for (const r of rows) {
    h = fnv1a(`${r.chunk.id}|${r.chunk.embedding_model ?? ""}|`, h);
    h = fnv1a(r.chunk.embedding ?? "", h);
  }
  return h >>> 0;
}
function denseVectorsFor(scopeKey, rows, fp) {
  const hit = DENSE_CACHE.get(scopeKey);
  if (hit && hit.fp === fp) {
    hit.usedAt = Date.now();
    denseStats.hits += 1;
    return hit.vectors;
  }
  const vectors = /* @__PURE__ */ new Map();
  for (const row of rows) {
    const vec = parseEmbedding(row.chunk.embedding);
    denseStats.parses += 1;
    if (vec) vectors.set(row.chunk.id, vec);
  }
  if (vectors.size > DENSE_CACHE_LIMIT) {
    denseStats.skipped += 1;
    return vectors;
  }
  DENSE_CACHE.set(scopeKey, { fp, vectors, usedAt: Date.now() });
  trimDenseCache(scopeKey);
  return vectors;
}
function trimDenseCache(keep2) {
  let total = [...DENSE_CACHE.values()].reduce((n, e) => n + e.vectors.size, 0);
  if (total <= DENSE_CACHE_LIMIT) return;
  const order = [...DENSE_CACHE.entries()].filter(([key]) => key !== keep2).sort((a, b) => a[1].usedAt - b[1].usedAt);
  for (const [key, entry] of order) {
    if (total <= DENSE_CACHE_LIMIT) break;
    DENSE_CACHE.delete(key);
    total -= entry.vectors.size;
    denseStats.evictions += 1;
  }
}
var DEF_CACHE = /* @__PURE__ */ new WeakMap();
function defsFor(all, scoped, scopeKey) {
  let byScope = DEF_CACHE.get(all);
  if (!byScope) DEF_CACHE.set(all, byScope = /* @__PURE__ */ new Map());
  const fp = fingerprint2(scoped);
  const hit = byScope.get(scopeKey);
  if (hit && hit.fp === fp) return hit.defs;
  const defs = new DefinitionIndex(scoped.filter((r) => r.chunk.chunk_kind === "code").map((r) => ({ path: r.slug, text: r.chunk.text })));
  byScope.set(scopeKey, { fp, defs });
  return defs;
}
function toRetrieved(chunkId, meta, score, rank2, retriever) {
  const row = meta.get(chunkId);
  if (!row) return null;
  return {
    chunkId,
    documentId: row.chunk.document_id,
    slug: row.slug,
    title: row.title,
    text: row.chunk.text,
    heading: row.chunk.heading,
    score,
    rank: rank2,
    retriever,
    tokenCount: row.chunk.token_count,
    indexedAt: row.indexedAt,
    embeddingModel: row.chunk.embedding_model,
    filepath: row.chunk.filepath,
    language: row.chunk.language,
    symbol: row.chunk.symbol,
    chunkKind: row.chunk.chunk_kind ?? "prose",
    corpusId: row.corpusId || row.chunk.corpus_id || SEED_CORPUS_ID,
    sourceFingerprint: fingerprint(row.chunk.text)
  };
}
var DEFAULT_CONTEXT_PACKING = "rank";
function firstSlugRanks(chunks) {
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  for (const c of chunks) {
    if (seen.has(c.slug)) continue;
    seen.add(c.slug);
    out.push({
      slug: c.slug,
      title: c.title,
      score: c.score,
      rank: out.length + 1,
      corpusId: c.corpusId
    });
  }
  return out;
}
function rankMap(chunks) {
  const map = /* @__PURE__ */ new Map();
  for (const c of chunks) {
    if (!map.has(c.chunkId)) map.set(c.chunkId, c.rank);
  }
  return map;
}
function retrieveFromRows(opts) {
  const scope = opts.corpusScope ?? { kind: "corpus", corpusId: SEED_CORPUS_ID };
  const scopedRows = scope.kind === "all" ? opts.rows : opts.rows.filter((r) => (r.corpusId || r.chunk.corpus_id || SEED_CORPUS_ID) === scope.corpusId);
  const meta = /* @__PURE__ */ new Map();
  for (const row of scopedRows) meta.set(row.chunk.id, row);
  const query = payloadQuery(opts.query);
  const experienceCorpus = scope.kind === "corpus" ? scope.corpusId : null;
  const recall = experienceCorpus && opts.experience ? recallExperience(opts.experience, experienceCorpus, scopedRows.map((r) => ({ chunkId: r.chunk.id, text: r.chunk.text })), query, opts.experiencePolicy) : null;
  const words2 = wordsOf(scopedRows);
  const sourceVocab = words2.vocab;
  let vocab = sourceVocab, idf = words2.idf;
  if (recall?.expansions.size) {
    const learnedText = [...recall.expansions.values()];
    vocab = /* @__PURE__ */ new Set([...sourceVocab, ...corpusVocab(learnedText)]);
    const rarest = Math.max(0, ...idf.values());
    const learnedIdf = new Map(idf);
    for (const t of vocab) if (!learnedIdf.has(t)) learnedIdf.set(t, rarest);
    idf = learnedIdf;
  }
  const cues = scope.kind === "corpus" && scope.corpusId === SEED_CORPUS_ID ? expandQueryCues(query) : [];
  const terms = [.../* @__PURE__ */ new Set([...queryTerms(query, vocab), ...cues])];
  const bm25Query = `${retrievalQuery(query, vocab)} ${cues.join(" ")}`.trim();
  const retrieveN = Math.min(80, Math.max(scopedRows.length, opts.topK * 4, 10));
  let dense = [];
  let keyword = [];
  const denseScores = /* @__PURE__ */ new Map();
  const keywordScores = /* @__PURE__ */ new Map();
  const expectedModel = opts.embeddingModel ?? EMBEDDING_MODEL;
  let compatible = 0;
  let modelMatch = true;
  const queryEmbeddingProduced = Boolean(opts.queryVector?.length);
  const denseWanted = opts.mode !== "keyword";
  let skippedReason = null;
  if (!opts.storage.denseAvailable && denseWanted) {
    skippedReason = "Durable embeddings are unavailable (ephemeral Vercel storage). Fell back to BM25.";
  } else if (denseWanted && !queryEmbeddingProduced) {
    skippedReason = "Query embedding was not produced. Fell back to BM25.";
  }
  const denseStart = performance.now();
  if (denseWanted && queryEmbeddingProduced && opts.storage.denseAvailable && opts.queryVector) {
    const scored = [];
    const denseScopeKey = opts.corpusScope ? opts.corpusScope.kind === "all" ? "all" : `corpus:${opts.corpusScope.corpusId}` : "all";
    const denseVectors = denseVectorsFor(denseScopeKey, scopedRows, denseFingerprint(scopedRows));
    for (const row of scopedRows) {
      const model = row.chunk.embedding_model;
      if (model && model !== expectedModel) {
        modelMatch = false;
        continue;
      }
      const vec = denseVectors.get(row.chunk.id);
      if (!vec || vec.length !== opts.queryVector.length) continue;
      compatible += 1;
      scored.push({ id: row.chunk.id, score: cosineSimilarity(opts.queryVector, vec) });
    }
    if (!compatible) {
      skippedReason = "No stored vectors matched the query embedding model/dimension. Query embedding alone is not dense retrieval. Fell back to BM25.";
    } else {
      scored.sort((a, b) => b.score - a.score);
      for (const s of scored) denseScores.set(s.id, s.score);
      dense = scored.slice(0, retrieveN).map((s, i) => toRetrieved(s.id, meta, s.score, i + 1, "dense")).filter((c) => Boolean(c));
    }
  }
  const denseMs = performance.now() - denseStart;
  const kwStart = performance.now();
  if (opts.mode !== "dense" || !dense.length) {
    const lexicalQuery = terms.join(" ") || bm25Query;
    const hits = words2.index.search(lexicalQuery, retrieveN);
    for (const s of hits) keywordScores.set(s.id, s.score);
    keyword = hits.map((s, i) => toRetrieved(s.id, meta, s.score, i + 1, "keyword")).filter((c) => Boolean(c));
    if (scopedRows.length <= 80) {
      for (const row of scopedRows) {
        if (keywordScores.has(row.chunk.id)) continue;
        keywordScores.set(row.chunk.id, 0);
        const extra = toRetrieved(row.chunk.id, meta, 0, keyword.length + 1, "keyword");
        if (extra) keyword.push(extra);
      }
    }
  }
  if (recall?.expansions.size && (opts.experiencePolicy?.fuse ?? true)) {
    const learned = new BM25Index([...recall.expansions].map(([id, text]) => ({ id, text })));
    const hits = learned.search(terms.join(" ") || bm25Query, retrieveN);
    if (hits.length) {
      const rrf = /* @__PURE__ */ new Map();
      keyword.forEach((c, i) => rrf.set(c.chunkId, 1 / (RRF_K + i + 1)));
      hits.forEach((h, i) => rrf.set(h.id, (rrf.get(h.id) ?? 0) + 1 / (RRF_K + i + 1)));
      const byId = new Map(keyword.map((c) => [c.chunkId, c]));
      for (const h of hits) {
        if (byId.has(h.id)) continue;
        const extra = toRetrieved(h.id, meta, 0, 0, "keyword");
        if (extra) {
          byId.set(h.id, extra);
          if (!keywordScores.has(h.id)) keywordScores.set(h.id, 0);
        }
      }
      keyword = [...byId.values()].sort((a, b) => (rrf.get(b.chunkId) ?? 0) - (rrf.get(a.chunkId) ?? 0)).map((c, i) => ({ ...c, rank: i + 1 }));
    }
  }
  let codeLinks;
  if (opts.linkCode !== false && scope.kind === "corpus" && scope.corpusId !== SEED_CORPUS_ID && scopedRows.some((r) => r.chunk.chunk_kind === "code")) {
    const ents = devEntities(opts.query);
    if (ents.paths.length || ents.modules.length || ents.symbols.length) {
      const link = defsFor(opts.rows, scopedRows, scope.corpusId).link(ents);
      if (link.size) {
        codeLinks = new Map([...link].sort((a, b) => b[1] - a[1]).slice(0, 4));
        const have = new Set(keyword.map((c) => c.chunkId));
        for (const row of scopedRows) {
          if (!codeLinks.has(row.slug) || have.has(row.chunk.id)) continue;
          const extra = toRetrieved(row.chunk.id, meta, 0, keyword.length + 1, "keyword");
          if (extra) {
            keyword.push(extra);
            have.add(row.chunk.id);
            if (!keywordScores.has(row.chunk.id)) keywordScores.set(row.chunk.id, 0);
          }
        }
      }
    }
  }
  const keywordMs = performance.now() - kwStart;
  const useHybrid = Boolean(dense.length && keyword.length && opts.mode === "hybrid");
  const fusedPack = useHybrid ? rrfFuse(dense, keyword, retrieveN) : null;
  const fused = fusedPack?.fused ?? (dense.length && opts.mode === "dense" ? dense : keyword.length ? keyword : dense);
  const rerankStart = performance.now();
  const { ranked, scores: rerankScores, signals } = rerankCalibrated({
    query,
    candidates: fused,
    denseScores,
    keywordScores,
    idf,
    terms,
    preferredSlugs: opts.preferredSlugs,
    graphPathCosts: opts.graphPathCosts,
    expansions: recall?.expansions,
    demote: recall?.demote,
    learnedBoost: recall?.boost,
    learned: recall?.learned,
    codeLinks
  });
  const rerankMs = performance.now() - rerankStart;
  const assembleStart = performance.now();
  const packing = opts.packing ?? DEFAULT_CONTEXT_PACKING;
  const gateDecision = selectContext(ranked, signals, {
    query,
    idf,
    maxTokens: CONTEXT_TOKEN_BUDGET,
    topK: Math.min(opts.packingPolicy?.maxPassages ?? 3, opts.topK),
    relativeFloor: opts.packingPolicy?.relativeFloor,
    soloMargin: opts.packingPolicy?.soloMargin
  });
  const coverageDecision = packing === "coverage" && gateDecision.packed.length ? selectContextCoverage(ranked, signals, {
    query,
    idf,
    maxTokens: CONTEXT_TOKEN_BUDGET,
    anchor: gateDecision.packed[0]?.chunkId ?? null,
    allowedSlugs: new Set(gateDecision.packed.map((c) => c.slug))
  }) : null;
  const useCoverage = Boolean(coverageDecision?.packed.length);
  const packed = useCoverage ? coverageDecision.packed : gateDecision.packed;
  const dropReasons = useCoverage ? coverageDecision.dropReasons : gateDecision.dropReasons;
  const rawCoverage = useCoverage ? coverageDecision.coverage : packed.length ? coverageReportOf(packed, coverageTerms(query), idf, CONTEXT_TOKEN_BUDGET) : null;
  const coverage = rawCoverage && {
    ...rawCoverage,
    covered: rawCoverage.covered.map((t) => surfaceTerm(query, t)),
    missing: rawCoverage.missing.map((t) => surfaceTerm(query, t))
  };
  const assembleMs = performance.now() - assembleStart;
  const denseSlugRanks = firstSlugRanks(dense);
  const classified = classifyEvidence({
    query,
    rawQuery: opts.query,
    packed: gateDecision.packed,
    ranked,
    signals,
    denseRank1Slug: denseSlugRanks[0]?.slug ?? null
  });
  const answers = classified.kind === "positive" || classified.kind === "ambiguous";
  const absent = answers ? absentSubject(query, sourceVocab) : [];
  const strongDense = (classified.packedTopDense ?? 0) >= STRONG_DENSE_SUPPORT;
  const undone = answers && !absent.length && !strongDense ? absentActions(query, sourceVocab) : [];
  const foreign = answers && !absent.length && !undone.length && !strongDense ? foreignNames(query, sourceVocab) : [];
  const unnamed = [...absent, ...undone, ...foreign];
  const evidence = unnamed.length ? { ...classified, kind: "insufficient", note: `The source never mentions ${unnamed.map((t) => `\u201C${t}\u201D`).join(", ")}, which the question is about.` } : classified;
  const gatedPacked = evidence.kind === "insufficient" ? [] : packed;
  const gatedIds = new Set(gatedPacked.map((c) => c.chunkId));
  if (evidence.kind === "insufficient") {
    for (const c of packed) {
      if (!dropReasons.has(c.chunkId)) {
        dropReasons.set(c.chunkId, evidence.note);
      }
    }
  }
  const denseRanks = rankMap(dense);
  const keywordRanks = rankMap(keyword);
  const fusedRanks = rankMap(fused);
  const candidates = ranked.slice(0, 12).map((c, i) => {
    const usedInContext = gatedIds.has(c.chunkId);
    return {
      ...c,
      rank: i + 1,
      scores: {
        dense: denseScores.has(c.chunkId) ? denseScores.get(c.chunkId) : null,
        keyword: keywordScores.has(c.chunkId) ? keywordScores.get(c.chunkId) : null,
        hybrid: fusedPack?.scores.has(c.chunkId) ? fusedPack.scores.get(c.chunkId) : null,
        rerank: rerankScores.get(c.chunkId) ?? c.score
      },
      usedInContext,
      cited: false,
      overlapTerms: overlapTerms(opts.query, c.text),
      dropReason: usedInContext ? void 0 : dropReasons.get(c.chunkId),
      ranks: {
        dense: denseRanks.get(c.chunkId) ?? null,
        keyword: keywordRanks.get(c.chunkId) ?? null,
        fused: fusedRanks.get(c.chunkId) ?? null,
        rerank: i + 1
      }
    };
  });
  const denseDiag = {
    queryEmbeddingProduced,
    compatibleStoredVectors: compatible,
    denseCandidatesProduced: dense.length,
    embeddingModelMatch: modelMatch,
    embeddingModelExpected: expectedModel,
    skippedReason
  };
  const resolvedMode = opts.mode === "hybrid" && dense.length ? "hybrid" : dense.length && opts.mode === "dense" ? "dense" : "keyword";
  const corpusId = scope.kind === "all" ? null : scope.corpusId;
  const evidenceGate = {
    ...evidence,
    clearedForInsufficient: evidence.kind === "insufficient" && packed.length > 0
  };
  return {
    chunks: gatedPacked,
    candidates,
    trace: {
      query: opts.query,
      mode: resolvedMode,
      candidateCount: fused.length,
      usedCount: gatedPacked.length,
      candidates,
      dense: denseDiag,
      evidence: evidence.kind,
      evidenceGate,
      storage: opts.storage,
      scoreSemantics: SCORE_SEMANTICS,
      corpusId,
      corpusScope: scope.kind,
      coverage: evidence.kind === "insufficient" ? null : coverage
    },
    denseMs,
    keywordMs,
    rerankMs,
    assembleMs,
    candidateCount: fused.length,
    contextTokens: gatedPacked.reduce((n, c) => n + c.tokenCount, 0),
    evidence: evidence.kind,
    evidenceNote: evidence.note,
    absentTerms: unnamed,
    evidenceGate,
    probe: evidence.probe,
    dense: denseDiag,
    actualMode: resolvedMode,
    corpusId,
    corpusScope: scope.kind,
    coverage: evidence.kind === "insufficient" ? null : coverage,
    stages: {
      dense: denseSlugRanks,
      keyword: firstSlugRanks(keyword),
      fused: firstSlugRanks(fused),
      rerank: firstSlugRanks(ranked)
    }
  };
}

// web/src/lib/rag/session-intent.ts
var SWITCH = /^\s*(separately|unrelated|different (question|topic)|new (question|topic)|switching (topics?|gears)|on another note|another thing|changing (the )?subject)\b/i;
var FOLLOW_OPENERS = /^\s*(and|also|but|so|then|ok(ay)?|what about|how about|what if|why not|same for|instead|or)\b/i;
var DEICTIC = /\b(it|its|it's|that|this|these|those|they|them|their|there|then|one|ones|same|such|either|both)\b/i;
function ownTerms(query) {
  return [...new Set(distinctiveTerms(query.replace(SWITCH, " ")))];
}
function topicTerms2(query) {
  return [...new Set(contentTokens(query.replace(SWITCH, " ")).filter((t) => t.length >= 4))];
}
function carryable(term, idf, floor) {
  const v = rawIdf(term, idf);
  return v !== void 0 && v >= floor;
}
function rawIdf(term, idf) {
  const v = idf.get(term);
  return v === void 0 ? void 0 : GENERIC_OPS_TERMS.has(term) ? v / 0.2 : v;
}
function selfSufficient(own, idf) {
  const strong = own.filter((t) => (idf.get(t) ?? 0) >= 1.2);
  return strong.length >= 2;
}
function classifyTurn(query, history, idf) {
  if (!history.length) return "fresh";
  if (SWITCH.test(query)) return "switch";
  const own = ownTerms(query);
  const elliptical = FOLLOW_OPENERS.test(query) || DEICTIC.test(query) || own.length <= 2;
  if (elliptical) return "follow-up";
  const focus = new Set(history.flatMap((t) => topicTerms2(t.query)));
  const shared = own.filter((t) => focus.has(t)).length;
  if (shared > 0) return "related";
  return selfSufficient(own, idf) ? "switch" : "follow-up";
}
function sessionFocus(history, idf, opts = {}) {
  const decay = opts.decay ?? 0.55;
  const useFeedback = opts.feedback ?? true;
  const start = topicStart(history, idf);
  const focus = /* @__PURE__ */ new Map();
  const floor = idfFloor(idf);
  const add = (term, weight, from, age) => {
    if (QUERY_STOPWORDS.has(term) || weight <= 0 || !carryable(term, idf, floor)) return;
    const prev = focus.get(term);
    if (!prev || prev.weight < weight) focus.set(term, { term, weight: (prev?.weight ?? 0) * 0.5 + weight, from, age: prev ? Math.min(prev.age, age) : age });
  };
  const banned = /* @__PURE__ */ new Set();
  for (let i = history.length - 1; i >= start; i--) {
    const turn = history[i];
    const age = history.length - i;
    const w = decay ** (age - 1);
    if (!turn.refused) {
      const answered = new Set((turn.packed ?? []).flatMap((p) => contentTokens(`${p.heading ?? ""}
${p.text}`)));
      for (const t of topicTerms2(turn.query)) add(t, w * (answered.has(t) ? 1 : 0.25) * Math.sqrt(rawIdf(t, idf) ?? 1), "question", age);
    }
    const top = !turn.refused ? turn.packed?.[0] : void 0;
    if (top?.heading) for (const t of contentTokens(top.heading).filter((x) => x.length >= 4).slice(0, 2)) add(t, 0.5 * w * Math.sqrt(rawIdf(t, idf) ?? 1), "answer", age);
    if (useFeedback && turn.feedback && turn.packed) {
      for (const chunk of turn.packed) {
        const vote = turn.feedback[chunk.chunkId];
        if (!vote) continue;
        const terms = topTerms(chunk.text, idf, 6);
        if (vote > 0) for (const t of terms) add(t, 0.6 * w * Math.sqrt(rawIdf(t, idf) ?? 1), "feedback", age);
        else for (const t of terms) banned.add(t);
      }
    }
  }
  for (const t of banned) focus.delete(t);
  return focus;
}
function idfFloor(_idf) {
  return 0.2;
}
function topTerms(text, idf, k) {
  const tf = /* @__PURE__ */ new Map();
  for (const t of contentTokens(text)) if (t.length >= 4) tf.set(t, (tf.get(t) ?? 0) + 1);
  return [...tf].map(([t, f]) => ({ t, s: Math.log(1 + f) * (idf.get(t) ?? 0) })).sort((a, b) => b.s - a.s || (a.t < b.t ? -1 : 1)).slice(0, k).map((x) => x.t);
}
function topicStart(history, idf) {
  for (let i = history.length - 1; i > 0; i--) {
    if (classifyTurn(history[i].query, history.slice(0, i), idf) === "switch") return i;
  }
  return 0;
}
function planTurn(query, history, idf, opts = {}) {
  const own = ownTerms(query);
  const mode = classifyTurn(query, history, idf);
  if (mode === "fresh" || mode === "switch") {
    return { mode, resolved: query, carried: [], own, usedContext: false, why: mode === "switch" ? "New topic: searched on its own." : "First question: searched as asked." };
  }
  const from = topicStart(history, idf);
  const prior = history.slice(from).filter((t) => !t.refused);
  const window = mode === "related" ? prior.slice(-1) : prior;
  const focus = sessionFocus(history, idf, opts);
  const liked = [...focus.values()].filter((c) => c.from === "feedback").sort((a, b) => b.weight - a.weight).slice(0, 3).map((c) => c.term);
  const resolved = [...window.map((t) => t.query), query, ...liked].join(" ").trim();
  const ownSet = new Set(contentTokens(query));
  const carried = [...focus.values()].filter((c) => !ownSet.has(c.term)).sort((a, b) => b.weight - a.weight || (a.term < b.term ? -1 : 1)).slice(0, opts.maxCarried ?? 5);
  if (!window.length && !liked.length) return { mode, resolved: query, carried: [], own, usedContext: false, why: "Nothing earlier in the conversation to add." };
  const why = `${mode === "follow-up" ? "Read as a follow-up" : "Same topic"}: searched together with ${window.length === 1 ? "the previous question" : `the ${window.length} earlier questions on this topic`}${carried.length ? ` (about ${carried.slice(0, 3).map((c) => c.term).join(", ")})` : ""}.`;
  return { mode, resolved, carried, own, usedContext: true, why };
}
function ownTermsUncovered(own, packedTexts) {
  if (!own.length) return [];
  const words2 = new Set(packedTexts.flatMap((t) => contentTokens(t)));
  return own.filter((t) => !words2.has(t));
}
function mustRefuse(plan, packedTexts) {
  if (!plan.usedContext || !packedTexts.length) return false;
  const missing = ownTermsUncovered(plan.own, packedTexts);
  return plan.own.length > 0 && missing.length === plan.own.length;
}

// mcp/src/engine.ts
import { createHash as createHash2 } from "node:crypto";
import { existsSync, mkdirSync, readFileSync as readFileSync2, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join as join2 } from "node:path";
var HOME = process.env.INTELLIRAG_HOME || join2(homedir(), ".intellirag");
var experiences = /* @__PURE__ */ new Map();
var readable = (c) => c.origin.replace(/[^\w.-]+/g, "_").slice(-120);
var fileFor = (c) => join2(HOME, `experience-${readable(c)}-${createHash2("sha256").update(c.origin).digest("hex").slice(0, 10)}.json`);
var oldFileFor = (c) => join2(HOME, `experience-${readable(c)}.json`);
function experienceOf(c) {
  let log = experiences.get(c.id);
  if (!log) {
    const kept = [fileFor(c), oldFileFor(c)].find(existsSync);
    try {
      log = kept ? JSON.parse(readFileSync2(kept, "utf8")) : emptyExperience();
    } catch {
      log = emptyExperience();
    }
    experiences.set(c.id, log);
  }
  return log;
}
function saveExperience(c, log) {
  experiences.set(c.id, log);
  try {
    mkdirSync(HOME, { recursive: true });
    writeFileSync(fileFor(c), JSON.stringify(log));
  } catch {
  }
}
var STORAGE = { backend: "ephemeral", durable: false, denseAvailable: false, warning: null };
var idfCache = /* @__PURE__ */ new WeakMap();
var idfOf2 = (c) => {
  let v = idfCache.get(c);
  if (!v) idfCache.set(c, v = buildIdf(c.rows.map((r) => `${r.title}
${r.chunk.text}`)));
  return v;
};
var sessions = /* @__PURE__ */ new Map();
function sessionOf(id) {
  if (!id) return [];
  let s = sessions.get(id);
  if (!s) sessions.set(id, s = []);
  return s;
}
function resetSession(id) {
  sessions.delete(id);
}
function run(corpus, query, topK) {
  return retrieveFromRows({
    query: plainQuestion(query),
    queryVector: null,
    mode: "keyword",
    topK,
    embeddingModel: null,
    rows: corpus.rows,
    storage: STORAGE,
    corpusScope: { kind: "corpus", corpusId: corpus.id },
    experience: experienceOf(corpus)
  });
}
var toPassage = (c) => ({
  ref: c.chunkId,
  file: c.filepath ?? c.slug,
  heading: c.heading,
  symbol: c.symbol ?? null,
  score: Number(c.score.toFixed(3)),
  text: c.text
});
function search(corpus, query, topK = 8) {
  const r = run(corpus, query, topK);
  const byId = new Map(corpus.rows.map((row) => [row.chunk.id, row]));
  return r.candidates.slice(0, topK).map((c) => {
    const row = byId.get(c.chunkId);
    return toPassage({ chunkId: c.chunkId, filepath: row?.chunk.filepath, slug: c.slug ?? row?.slug ?? "", heading: row?.chunk.heading ?? null, symbol: row?.chunk.symbol, score: c.score ?? 0, text: row?.chunk.text ?? "" });
  });
}
function ask(corpus, question, sessionId) {
  const history = sessionOf(sessionId);
  const plan = history.length ? planTurn(question, history, idfOf2(corpus)) : null;
  const searched = plan?.usedContext ? plan.resolved : question;
  const r = run(corpus, searched, 5);
  let passages = r.chunks.map(toPassage);
  let refused = r.evidence === "insufficient" || passages.length === 0;
  let reason = refused ? r.absentTerms.length ? `${r.evidenceNote} If the source may use another word, ask with that one.` : "Nothing in this corpus passed the support gate for this question." : r.evidenceNote || "Supported passages, strongest first.";
  if (!refused && plan && mustRefuse(plan, passages.map((p) => `${p.heading ?? ""}
${p.text}`))) {
    refused = true;
    reason = `The conversation found passages, but none mention what this question asks (${plan.own.join(", ")}).`;
  }
  if (refused) passages = [];
  if (sessionId) {
    history.push({ query: question, refused, packed: passages.map((p) => ({ chunkId: p.ref, text: p.text, heading: p.heading })) });
    if (history.length > 12) history.splice(0, history.length - 12);
  }
  return {
    corpus: corpus.id,
    origin: corpus.origin,
    question,
    searched,
    reading: plan ? { mode: plan.mode, why: plan.why, about: plan.carried.map((c) => c.term) } : null,
    refused,
    reason,
    files: corpus.files,
    unread: corpus.unread,
    passages,
    coverage: r.coverage && !refused ? { covered: r.coverage.covered, missing: r.coverage.missing } : null
  };
}
function feedback(sessionId, ref, helpful, corpus, text) {
  const history = sessions.get(sessionId);
  const turn = history?.slice().reverse().find((t) => t.packed?.some((p) => p.chunkId === ref)) ?? history?.at(-1);
  if (!turn) return false;
  const passage = turn.packed?.find((p) => p.chunkId === ref);
  turn.feedback = { ...turn.feedback ?? {}, [ref]: helpful ? 1 : -1 };
  const body = passage?.text ?? text ?? corpus?.rows.find((r) => r.chunk.id === ref)?.chunk.text;
  if (corpus && body) {
    saveExperience(corpus, recordExperience(experienceOf(corpus), { corpusId: corpus.id, question: turn.query, passages: [{ chunkId: ref, text: body }], vote: helpful ? 1 : -1 }));
  }
  return true;
}

// web/src/lib/web-search/request.ts
var TIMEOUT_MS = 12e3;
async function postJson(name, url, headers, body, fetchImpl) {
  let response;
  try {
    response = await fetchImpl(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
  } catch {
    throw new Error(`${name} could not be reached.`);
  }
  if (!response.ok) {
    void response.body?.cancel().catch(() => void 0);
    throw new Error(`${name} search failed (HTTP ${response.status}).`);
  }
  try {
    return await response.json();
  } catch {
    throw new Error(`${name} sent a reply that couldn't be read.`);
  }
}
function toHit(title, url, text) {
  if (typeof url !== "string" || !/^https?:\/\//i.test(url)) return null;
  return {
    title: (title?.trim() || url).slice(0, 200),
    url,
    snippet: (text ?? "").replace(/\s+/g, " ").trim().slice(0, 300)
  };
}

// web/src/lib/web-search/exa.ts
var exa = {
  name: "Exa",
  keyName: "EXA_API_KEY",
  async search({ query, objective, limit }, key, fetchImpl = fetch) {
    const reply = await postJson(
      "Exa",
      "https://api.exa.ai/search",
      { "x-api-key": key },
      { query, objective, type: "auto", ...limit ? { numResults: limit } : {}, contents: { highlights: true } },
      fetchImpl
    );
    return (reply.results ?? []).map((r) => toHit(r.title, r.url, r.highlights?.join(" \u2026 "))).filter((hit) => hit !== null);
  }
};

// web/src/lib/web-search/tavily.ts
var WORTH_READING = 0.25;
var words = (t) => new Set(t.toLowerCase().match(/[a-z\d_]{3,}/g) ?? []);
function piece(content, query) {
  const asked2 = words(query), near = (t) => {
    let n = 0;
    for (const w of words(t.slice(0, 600))) if (asked2.has(w)) n++;
    return n;
  };
  return (content ?? "").split(/\s*\[\.\.\.\]\s*/).map((t) => t.replace(/^#+\s+.*$/gm, "").replace(/\\([_*[\]`])/g, "$1").trim()).filter(Boolean).sort((a, b) => near(b) - near(a))[0] ?? "";
}
var tavily = {
  name: "Tavily",
  keyName: "TAVILY_API_KEY",
  async search({ query, limit, project, exact }, key, fetchImpl = fetch) {
    const ask2 = async (more) => (await postJson(
      "Tavily",
      "https://api.tavily.com/search",
      { Authorization: `Bearer ${key}` },
      // One credit each. "advanced" costs two, and these are short, focused questions.
      { query: query.slice(0, 400), search_depth: "basic", max_results: limit ?? 5, ...exact ? { exact_match: true } : {}, ...more },
      fetchImpl
    )).results ?? [];
    const hits = (found) => found.filter((r) => (r.score ?? 1) >= WORTH_READING).map((r) => toHit(r.title, r.url, piece(r.content, query))).filter((h) => h !== null);
    if (!project) return hits(await ask2({}));
    const home = hits(await ask2({ include_domains: [`github.com/${project}`] }));
    if (home.length) return home;
    const named = new RegExp(`(?<![\\w-])${project.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w-])`, "i");
    return hits((await ask2({ query: (query.includes(project) ? query : `${query} ${project}`).slice(0, 400) })).filter((r) => named.test(`${r.url} ${r.title} ${r.content}`)));
  }
};

// web/src/lib/web-search/index.ts
var PROVIDERS = [exa, tavily];
function webSearch(env = process.env, fetchImpl) {
  for (const provider of PROVIDERS) {
    const key = env[provider.keyName]?.trim();
    if (!key) continue;
    return {
      name: provider.name,
      search: async (ask2) => ask2.query.trim() ? provider.search({ ...ask2, query: ask2.query.trim() }, key, fetchImpl) : []
    };
  }
  return null;
}

// mcp/src/review.ts
import { execFileSync } from "node:child_process";
import { lstatSync, readFileSync as readFileSync3 } from "node:fs";
import { join as join3 } from "node:path";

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
var isTest = (path) => TEST.test(path);
var shaped = (n) => n.length > 5 && !/^__/.test(n) && (/[a-z\d]_[a-z\d]/i.test(n) || /[a-z][A-Z]/.test(n));
function params(text) {
  const out = [];
  let depth = 0, from = 0, quote = "";
  text = text.replace(/(^|\s)(?:# |\/\/ ).*$/gm, "$1");
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === quote && text[i - 1] !== "\\") quote = "";
      continue;
    }
    if (c === '"' || c === "'" || c === "`") {
      if (!(c === "'" && /[&<\s]/.test(text[i - 1] ?? "") && /^'\w+\b(?!')/.test(text.slice(i)))) quote = c;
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
function alike(a, b) {
  const word = (p) => /^[&*.\s]*(?:mut\s+)?([\w$]+)/.exec(p)?.[1]?.toLowerCase() ?? p.replace(/\s+/g, "");
  return a.length === b.length && a.every((p, i) => {
    const x = word(p), y = word(b[i]);
    return x.startsWith(y) || y.startsWith(x);
  });
}
var COMMENT = /^\s*(?:#|\/\/|\/?\*|"""|''')/;
var lineOf = (text, i) => {
  let n = 1;
  for (let k = text.indexOf("\n"); k >= 0 && k < i; k = text.indexOf("\n", k + 1)) n++;
  return n;
};
var RepoReader = class {
  paths = [];
  find;
  by = /* @__PURE__ */ new Map();
  uses = /* @__PURE__ */ new Map();
  homes = /* @__PURE__ */ new Map();
  mine;
  constructor(names, touched) {
    this.mine = new Set(touched);
    for (const n of names) this.by.set(`${n.family}:${n.name}`, n);
    const words2 = [...new Set(names.map((n) => n.name))].sort((a, b) => b.length - a.length);
    this.find = words2.length ? new RegExp(`(?<![\\w$])(${words2.map((w) => w.replace(/\$/g, "\\$")).join("|")})(?![\\w$])`, "g") : null;
  }
  wants(path, size) {
    this.paths.push(path);
    return Boolean(this.find && familyOf(path)) && size <= 2 << 20;
  }
  look(path, text) {
    const family = familyOf(path);
    if (!family || !this.find) return;
    for (const m of text.matchAll(this.find)) {
      const n = this.by.get(`${family}:${m[1]}`);
      if (!n) continue;
      const from = text.lastIndexOf("\n", m.index - 1) + 1, end = text.indexOf("\n", m.index), line = text.slice(from, end < 0 ? void 0 : end);
      if (COMMENT.test(line)) continue;
      const place2 = { path, line: lineOf(text, m.index), text: line.trim().slice(0, 160) }, def = HEAD[family].exec(line), add = (to, v) => {
        const have = to.get(n);
        if (have) have.push(v);
        else to.set(n, [v]);
      };
      if (def && (def[2] ?? def[3]) === n.name) add(this.homes, { ...place2, top: !def[1], takes: params(text.slice(from + def[0].length, from + def[0].length + 4e3)) });
      else if (/^\s*(?:::<[^>]*>|<[^>()]*>)?\s*\(/.test(text.slice(m.index + n.name.length, m.index + n.name.length + 80))) add(this.uses, place2);
    }
  }
  answer(commit) {
    const left = [], twins = [], users = /* @__PURE__ */ new Set();
    for (const n of this.by.values()) {
      const homes = this.homes.get(n) ?? [], away = (this.uses.get(n) ?? []).filter((p) => !this.mine.has(p.path) && !ASIDE.test(p.path));
      if (n.how === "added") {
        const twin = homes.find((h) => h.top && !this.mine.has(h.path) && !TEST.test(h.path) && !ASIDE.test(h.path) && Boolean(n.takes && h.takes && alike(n.takes, h.takes)));
        if (twin && !TEST.test(n.path)) twins.push({ ...n, place: { path: twin.path, line: twin.line, text: twin.text } });
      } else if (away.length && homes.length === (n.how === "gone" ? 0 : 1)) {
        for (const p of away) users.add(p.path);
        left.push({ ...n, count: away.length, files: new Set(away.map((p) => p.path)).size, places: [...away].sort((a, b) => Number(TEST.test(a.path)) - Number(TEST.test(b.path)) || (a.path < b.path ? -1 : a.path > b.path ? 1 : a.line - b.line)).slice(0, 5) });
      }
    }
    return { commit, files: this.paths.length, left: left.sort((a, b) => b.count - a.count), twins, map: this.paths.sort().map((p) => users.has(p) ? 2 : this.mine.has(p) ? 1 : 0) };
  }
};

// web/src/lib/pr-review-run.ts
function pullFrom(text) {
  const m = /^(?:https?:\/\/)?(?:www\.)?(?:github\.com\/)?([\w-]+\/[\w.-]+?)(?:\/pulls?\/|#)(\d{1,7})(?:[/?#].*)?$/i.exec(text.trim());
  return m ? { repo: m[1], number: Number(m[2]) } : null;
}
function closes(text, repo) {
  const said = (text ?? "").replace(/<!--[\s\S]*?-->/g, "").replace(/```[\s\S]*?```/g, ""), out = /* @__PURE__ */ new Set();
  for (const m of said.matchAll(/\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?):?\s+(?:([\w.-]+\/[\w.-]+)?#|https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/issues\/)(\d+)\b/gi)) {
    const where = m[1] ?? m[2];
    if (!where || where.toLowerCase() === repo.toLowerCase()) out.add(Number(m[3]));
  }
  return [...out];
}
var MADE = /\.lock$|lock\.(?:json|ya?ml)$|go\.sum$|\.min\.|zz_generated|_pb2|\.pb\.|\.(?:snap|svg|map)$|(?:^|\/)(?:vendor|node_modules|dist|gen(?:erated)?)\//i;
var DOCS = /\.(?:mdx?|rst|txt|adoc)$|(?:^|\/)docs?\/|CHANGE|LICENSE/i;
var kindOf2 = (path) => MADE.test(path) ? "made" : isTest(path) ? "tests" : DOCS.test(path) ? "docs" : "code";
var FIX = /\b(?:fix(?:es|ed)?|bug|regression|crash|hotfix)\b|:bug:|🐛/i;
var BOT = /\bbump\b|dependabot|renovate|translation|update dependency|release|version/i;
var LOOKED_UP = 6;
async function readChange(o, files, ask2) {
  const { said, by, at, base, ...pull } = o, { repo, number } = o, issues = closes(said, repo).slice(0, 3);
  const [read, earlier] = await Promise.all([
    files,
    Promise.all(issues.map(async (issue) => {
      const { items } = await ask2(`/search/issues?per_page=50&sort=created&q=${encodeURIComponent(`repo:${repo} is:pr ${issue} in:body,title`)}`);
      return items.filter((p) => p.number !== number && p.user?.login !== by && p.created_at < at && closes(`${p.title}
${p.body ?? ""}`, repo).includes(issue)).map((p) => ({ number: p.number, issue, url: p.html_url, state: p.pull_request?.merged_at ? "merged" : p.state }));
    })).then((all) => [...new Map(all.flat().map((e) => [e.number, e])).values()].sort((a, b) => b.number - a.number)).catch(() => null)
  ]);
  const lines = { code: 0, tests: 0, docs: 0, made: 0 };
  for (const f of read) lines[kindOf2(f.filename)] += f.additions + f.deletions;
  const code = read.filter((f) => f.status !== "added" && f.status !== "removed" && kindOf2(f.filename) === "code");
  const since = new Date(Date.parse(at) - 5 * 365 * 864e5).toISOString();
  const first = code.length < 3 ? [] : (await Promise.all([...code].sort((a, b) => b.additions + b.deletions - a.additions - a.deletions).slice(0, LOOKED_UP).map(async (f) => {
    const log = await ask2(`/repos/${repo}/commits?${new URLSearchParams({ sha: base, path: f.previous_filename ?? f.filename, since, per_page: "100" })}`).catch(() => []);
    const said2 = log.map((c) => c.commit.message.split("\n")[0]);
    return { path: f.filename, changes: said2.length, fixes: said2.filter((s) => FIX.test(s) && !BOT.test(s)).length };
  }))).filter((f) => f.fixes > 0).sort((a, b) => b.changes + 2 * b.fixes - (a.changes + 2 * a.fixes) || (a.path < b.path ? -1 : 1));
  return { ...pull, unread: pull.files - read.filter((f) => f.patch || !familyOf(f.filename)).length, lines, issues, earlier, first, asked: asked(read), touched: read.map((f) => f.filename) };
}
async function readPull(repo, number, ask2) {
  const pr = await ask2(`/repos/${repo}/pulls/${number}`), pages = Math.min(3, Math.ceil(pr.changed_files / 100));
  const files = Promise.all(Array.from({ length: pages }, (_, i) => ask2(`/repos/${repo}/pulls/${number}/files?per_page=100&page=${i + 1}`))).then((p) => p.flat());
  return readChange({ repo, number, title: pr.title, url: pr.html_url, state: pr.merged_at ? "merged" : pr.state, head: pr.head.sha, files: pr.changed_files, said: `${pr.title}
${pr.body ?? ""}`, by: pr.user?.login, at: pr.created_at, base: pr.base.sha }, files, ask2);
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

// web/src/lib/rag/repo-archive.server.ts
import { createGunzip } from "node:zlib";
import { Readable } from "node:stream";
var MAX_PACKED = 300 << 20;
async function* tarFiles(stream, want) {
  let held = Buffer.alloc(0), long = null, commit = null;
  const source = stream[Symbol.asyncIterator]();
  const take = async (n, keep2 = true) => {
    const parts = [];
    let need = n;
    for (; ; ) {
      const use = Math.min(need, held.length);
      if (keep2 && use) parts.push(held.subarray(0, use));
      held = held.subarray(use);
      need -= use;
      if (!need) return Buffer.concat(parts);
      const next = await source.next();
      if (next.done) return null;
      held = Buffer.from(next.value);
    }
  };
  const field = (b, from, to) => {
    const s = b.toString("utf8", from, to), end = s.indexOf("\0");
    return end < 0 ? s : s.slice(0, end);
  };
  for (; ; ) {
    const head = await take(512);
    if (!head) return false;
    if (head.every((b) => b === 0)) return { commit };
    const size = parseInt(field(head, 124, 136).trim() || "0", 8), type = String.fromCharCode(head[156]), pad = (512 - size % 512) % 512;
    if (!Number.isFinite(size)) return false;
    if (type === "x" || type === "L") {
      const body2 = await take(size);
      await take(pad, false);
      if (!body2) return false;
      long = type === "L" ? field(body2, 0, body2.length) : /\d+ path=([^\n]+)\n/.exec(body2.toString("utf8"))?.[1] ?? long;
      continue;
    }
    if (type === "g") {
      const body2 = await take(size);
      await take(pad, false);
      commit = /comment=([0-9a-f]{40})/.exec(body2?.toString("utf8") ?? "")?.[1] ?? commit;
      continue;
    }
    const prefix = field(head, 345, 500), full = long ?? (prefix ? `${prefix}/` : "") + field(head, 0, 100);
    long = null;
    const path = full.split("/").slice(1).join("/"), read = (type === "0" || type === "\0") && want(path, size);
    const body = await take(size, read);
    if (!body || !await take(pad, false)) return false;
    if (read) yield { path, text: body.toString("utf8") };
  }
}
async function* archiveFiles(repo, ref, want, timeMs = 12e3, most = MAX_PACKED) {
  const abort = new AbortController(), timer = setTimeout(() => abort.abort(), timeMs);
  try {
    const res = await fetch(`https://codeload.github.com/${repo}/tar.gz/${encodeURIComponent(ref)}`, { signal: abort.signal, headers: { "User-Agent": "IntelliRAG" } });
    if (!res.ok || !res.body) {
      await res.body?.cancel();
      throw new ArchiveError(res.status === 404 ? "missing" : "failed");
    }
    if (Number(res.headers.get("content-length") ?? 0) > most) {
      await res.body.cancel();
      throw new ArchiveError("big");
    }
    let packed = 0;
    const counted = Readable.fromWeb(res.body), plain = createGunzip();
    counted.on("data", (c) => {
      packed += c.length;
      if (packed > most) counted.destroy(new ArchiveError("big"));
    });
    counted.on("error", (e) => plain.destroy(e));
    const end = yield* tarFiles(counted.pipe(plain), want);
    if (!end) throw new ArchiveError("failed");
    return end;
  } catch (e) {
    throw e instanceof ArchiveError ? e : new ArchiveError(abort.signal.aborted ? "slow" : "failed");
  } finally {
    clearTimeout(timer);
    abort.abort();
  }
}
var ArchiveError = class extends Error {
  constructor(why) {
    super(why);
    this.why = why;
  }
  why;
};

// web/src/lib/pr-review.server.ts
var MOST = 300 << 20;
async function neighbours(repo, head, names, touched, timeMs = 25e3) {
  const reader = new RepoReader(names, touched), until = Date.now() + timeMs, archive = archiveFiles(repo, head, (p, size) => reader.wants(p, size), timeMs, MOST);
  let next = await archive.next();
  for (; !next.done; next = await archive.next()) {
    if (Date.now() > until) throw new ArchiveError("slow");
    reader.look(next.value.path, next.value.text);
  }
  return reader.answer(next.value.commit);
}

// web/src/lib/rag/github.ts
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
async function askGithub(path, token, waitMs) {
  const headers = {
    Accept: "application/vnd.github+json",
    "User-Agent": "IntelliRAG"
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`https://api.github.com${path}`, { headers, signal: AbortSignal.timeout(waitMs) });
  if (res.status === 401 && token) {
    return askGithub(path, void 0, waitMs);
  }
  if (!res.ok) {
    throw new GithubApiError(res.status, path);
  }
  return await res.json();
}

// mcp/src/review.ts
var LIMITS2 = "Found by name, so a function called through a string or a re-export can be missed.";
function around(a) {
  return [
    ...a.left.map((l) => `LEFT BEHIND: ${l.name}() ${l.how === "gone" ? "is gone" : `changed from ${l.was} to ${l.now}`}, and ${l.count} ${l.count === 1 ? "call" : "calls"} outside the change still ${l.count === 1 ? "uses" : "use"} it:
${l.places.map((p) => `  ${p.path}:${p.line}  ${p.text}`).join("\n")}${l.count > l.places.length ? `
  and ${l.count - l.places.length} more` : ""}`),
    ...a.twins.map((t) => `ALREADY HERE: ${t.path} adds ${t.name}(), and ${t.place.path}:${t.place.line} has one. Read it, and use it if it does the same job.`)
  ];
}
function checkChanges(path, base) {
  const run2 = (cwd, ...a2) => execFileSync("git", ["-c", "core.fsmonitor=false", ...a2], { cwd, encoding: "utf8", maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "pipe"] });
  const root = mcpRoot(), at = insideRoot(path, root);
  let dir;
  if (!at) throw new Error(`check_changes reads only inside ${root}. "${path}" resolves outside it. Set INTELLIRAG_MCP_ROOT to the tree this server should read.`);
  try {
    dir = run2(at, "rev-parse", "--show-toplevel").trim();
  } catch {
    throw new Error(`${path} isn't in a git repository.`);
  }
  if (!insideRoot(dir, root)) throw new Error(`check_changes reads only inside ${root}, and this repository starts above it at ${dir}. Set INTELLIRAG_MCP_ROOT to that folder.`);
  const git = (...a2) => run2(dir, ...a2), first = (...tries) => {
    for (const t of tries) try {
      return git("rev-parse", "--verify", "-q", "--end-of-options", `${t}^{commit}`).trim();
    } catch {
    }
    return null;
  };
  const from = base ? first(base) : first("origin/HEAD", "origin/main", "origin/master", "main", "master");
  if (!from) throw new Error(base ? `No branch or commit "${base}".` : "Couldn't tell which branch to compare with. Pass base.");
  let fork = from;
  try {
    fork = git("merge-base", from, "HEAD").trim();
  } catch {
  }
  const list = (...a2) => git("-c", "core.quotePath=false", ...a2, "-z").split("\0").filter(Boolean), added = list("ls-files", "--others", "--exclude-standard");
  const read = (p) => {
    try {
      const s = lstatSync(join3(dir, p));
      return s.isFile() && s.size <= 2 << 20 ? readFileSync3(join3(dir, p), "utf8") : null;
    } catch {
      return null;
    }
  };
  const files = git("-c", "core.quotePath=false", "diff", "-M", "--no-color", "--no-ext-diff", "--no-textconv", "--src-prefix=a/", "--dst-prefix=b/", fork).split(/^diff --git /m).slice(1).map((d) => ({ filename: (/^\+\+\+ b\/(.*?)\t?$/m.exec(d) ?? /^--- a\/(.*?)\t?$/m.exec(d))?.[1] ?? "", status: "modified", patch: d.includes("\n@@") ? d.slice(d.indexOf("\n@@") + 1) : null, additions: 0, deletions: 0 }));
  for (const p of added) if (familyOf(p)) {
    const t = read(p);
    if (t !== null) files.push({ filename: p, status: "added", patch: `@@ -0,0 +1 @@
${t.split("\n").map((l) => `+${l}`).join("\n")}`, additions: 0, deletions: 0 });
  }
  if (!files.length) return { text: "Nothing has changed since the base.", data: { changed: 0, left: [], twins: [] } };
  const reader = new RepoReader(asked(files), files.map((f) => f.filename));
  for (const p of /* @__PURE__ */ new Set([...list("ls-files"), ...added])) if (reader.wants(p, 0)) {
    const t = read(p);
    if (t !== null) reader.look(p, t);
  }
  const a = reader.answer(null), found = around(a), coded = files.some((f) => familyOf(f.filename));
  const text = found.length ? `${found.join("\n\n")}

Fix or explain each before opening a pull request. ${LIMITS2}` : coded ? `Checked ${files.length} changed ${files.length === 1 ? "file" : "files"} against ${a.files} in the repository. Nothing outside the change calls a function it removed or changed, and no function it adds shares a name with one already here. ${LIMITS2}` : "The change has no Python, JavaScript, TypeScript, Go or Rust, so there was nothing to check.";
  return { text, data: { changed: files.length, files: a.files, left: a.left, twins: a.twins } };
}
async function checkPull(link, token) {
  const pr = pullFrom(link);
  if (!pr) throw new Error("Give the pull request's link, or owner/name#12.");
  const pull = await readPull(pr.repo, pr.number, (p) => githubApi(p, token));
  let why = "";
  const near = await neighbours(pr.repo, pull.head, pull.asked, pull.touched).catch((e) => {
    why = e.why === "big" ? "it's over 300 MB packed" : "GitHub didn't send it";
    return null;
  });
  const r = { ...pull, around: near }, ask2 = questions(r), l = r.lines;
  const text = [
    `${r.title} (${r.repo}#${r.number}, ${r.state})`,
    `${r.files} files. Lines changed: ${l.code} code, ${l.tests} tests, ${l.docs} docs, ${l.made} written by a tool.`,
    r.earlier === null ? "Earlier attempts: GitHub wouldn't search just now, so unknown." : r.earlier.length ? `Earlier attempts: ${r.earlier.map((e) => `#${e.number} for #${e.issue} (${e.state})`).join(", ")}. Read why those stopped first.` : r.issues.length ? `Earlier attempts: none by anyone else for ${r.issues.map((i) => `#${i}`).join(", ")}.` : "Earlier attempts: it names no issue it closes.",
    ...near ? around(near).length ? around(near) : ["Rest of the repository: nothing calls what it removed or changed, and nothing it adds shares a name with what's there."] : [`Rest of the repository: not read, because ${why}. Don't say it's fine.`],
    r.first.length ? `Read first: ${r.first.slice(0, 3).map((f) => `${f.path} (${f.fixes} of its last ${f.changes} changes were fixes)`).join(", ")}` : "",
    ask2.length ? `Questions for the author:
${ask2.map((q) => `- ${q}`).join("\n")}` : "",
    r.unread ? `GitHub didn't show the changes in ${r.unread} files, so they weren't checked.` : ""
  ].filter(Boolean).join("\n\n");
  const { asked: _names, ...rest } = r;
  return { text, data: { ...rest, around: near && { files: near.files, left: near.left, twins: near.twins }, questions: ask2 } };
}

// mcp/src/server.ts
var VERSION = "0.1.0";
var PROTOCOL = "2025-06-18";
var corpora = /* @__PURE__ */ new Map();
var current = null;
var web = webSearch();
var corpusArg = { type: "string", description: "Corpus id from index_folder or index_github. Defaults to the last one indexed." };
var TOOLS = [
  {
    name: "index_folder",
    description: "Index a folder on this machine (docs and source) so questions can be answered from it. Use the repository you are working in.",
    inputSchema: { type: "object", properties: { path: { type: "string", description: "Folder to index. Defaults to the server's working directory." }, include: { type: "string", enum: ["all", "docs"], description: "all: docs and source (default). docs: Markdown and text only." } } }
  },
  {
    name: "index_github",
    description: "Index a public GitHub repository pinned to one commit. Docs only by default; include all to add source files.",
    inputSchema: { type: "object", required: ["repo"], properties: { repo: { type: "string", description: "owner/repo" }, ref: { type: "string", description: "Branch, tag or commit. Default: the default branch's head." }, include: { type: "string", enum: ["docs", "all"] } } }
  },
  {
    name: "ask",
    description: "Supported evidence for a question, or a refusal when the corpus does not support an answer. Pass the same session for follow-ups: they are read with the earlier questions on their topic. Cite passages by file and heading; never answer past what they say.",
    inputSchema: { type: "object", required: ["question"], properties: { question: { type: "string" }, session: { type: "string", description: "Any stable id for this task's conversation." }, corpus: corpusArg } }
  },
  {
    name: "search",
    description: "Ranked candidate passages before the support gate, for exploring a corpus. Not evidence: use ask for anything you will state as fact.",
    inputSchema: { type: "object", required: ["query"], properties: { query: { type: "string" }, limit: { type: "number", minimum: 1, maximum: 20 }, corpus: corpusArg } }
  },
  {
    name: "feedback",
    description: "Mark a passage (from ask, or a search result that answered the session's last question) helpful or not. The corpus remembers it across sessions: later questions worded like this one find that passage.",
    inputSchema: { type: "object", required: ["session", "ref", "helpful"], properties: { session: { type: "string" }, ref: { type: "string", description: "A passage ref from ask." }, helpful: { type: "boolean" } } }
  },
  {
    name: "new_topic",
    description: "Forget a session's earlier questions, so the next one is searched on its own.",
    inputSchema: { type: "object", required: ["session"], properties: { session: { type: "string" } } }
  },
  {
    name: "sources",
    description: "The corpora indexed in this session: id, origin (path or owner/repo@sha), files and passages.",
    inputSchema: { type: "object", properties: {} }
  },
  {
    name: "check_changes",
    description: "Before you commit or open a pull request: check the local changes against the rest of the repository. Finds calls elsewhere to a function you removed or whose arguments you changed, and functions you added that the repository already has under the same name. No model is used. Python, JavaScript, TypeScript, Go and Rust.",
    inputSchema: { type: "object", properties: { path: { type: "string", description: "The git repository. Defaults to the server's working directory." }, base: { type: "string", description: "Branch or commit to compare with. Default: where this branch left the default branch." } } }
  },
  {
    name: "check_pull_request",
    description: "For whoever reviews a public GitHub pull request: earlier attempts at the same issue, calls elsewhere that it leaves behind, functions the repository already had, which file to read first, and questions to put to the author. It never says whether AI wrote it, and neither should you on the strength of this.",
    inputSchema: { type: "object", required: ["pull"], properties: { pull: { type: "string", description: "Its link, or owner/name#12." } } }
  },
  ...web ? [{
    name: "search_web",
    description: `Search the web with ${web.name}, for what the indexed corpus doesn't cover: after ask refuses, or when the answer may have changed since your training cutoff. Results are leads from other sites, not evidence from the corpus: cite their URL and say they come from the web.`,
    inputSchema: { type: "object", required: ["query", "objective"], properties: {
      query: { type: "string", description: "What to search for, in plain words, with the project's name." },
      // Exa's own wording: it tunes ranking on this field. https://exa.ai/docs/search/best-practices
      objective: { type: "string", description: "Goal for this search turn; say which documents should rank first, which should be excluded, and what specific facts or figures to pull from them." }
    } }
  }] : []
];
function pick(id) {
  const c = id ? corpora.get(id) : current;
  if (!c) throw new Error(id ? `No corpus "${id}". Call sources to list them.` : "Nothing indexed yet. Call index_folder or index_github first.");
  return c;
}
function keep(c) {
  corpora.set(c.id, c);
  current = c;
  return { corpus: c.id, origin: c.origin, files: c.files, unread: c.unread, passages: c.rows.length };
}
function render(answer) {
  const lines = [];
  if (answer.reading?.mode && answer.reading.mode !== "fresh") lines.push(`Reading: ${answer.reading.why}`);
  if (answer.refused) {
    lines.push(`REFUSED. ${answer.reason}`, answer.unread ? `${answer.unread} So say it wasn't found in the ${answer.files} files read, not that it doesn't exist. Do not answer from memory.` : "Say the source does not establish this. Do not answer from memory.");
  } else {
    lines.push(`${answer.passages.length} supported passage${answer.passages.length === 1 ? "" : "s"} from ${answer.origin}:`);
    for (const p of answer.passages) lines.push("", `[${p.ref}] ${p.file}${p.heading ? ` \u203A ${p.heading}` : ""}${p.symbol ? ` (${p.symbol})` : ""}`, p.text);
    if (answer.coverage?.missing.length) lines.push("", `Not mentioned in any passage: ${answer.coverage.missing.join(", ")}. Don't claim those parts.`);
  }
  return lines.join("\n");
}
async function call(name, a) {
  switch (name) {
    case "index_folder": {
      const r = keep(folderCorpus(a.path ?? ".", a.include ?? "all"));
      return { text: `Indexed ${r.files} files (${r.passages} passages) as ${r.corpus}.${r.unread ? ` ${r.unread}` : ""}`, data: r };
    }
    case "index_github": {
      const r = keep(await githubCorpus(a.repo, { ref: a.ref, include: a.include, token: process.env.GITHUB_TOKEN }));
      return { text: `Indexed ${r.files} files (${r.passages} passages) from ${r.origin} as ${r.corpus}.${r.unread ? ` ${r.unread}` : ""}`, data: r };
    }
    case "ask": {
      if (typeof a.question !== "string") throw new Error("Missing or invalid required argument: question (a string to answer from the corpus).");
      const r = ask(pick(a.corpus), a.question, a.session);
      return { text: render(r), data: r };
    }
    case "search": {
      if (typeof a.query !== "string") throw new Error("Missing or invalid required argument: query (a string to rank passages for).");
      const r = search(pick(a.corpus), a.query, Math.min(20, Math.max(1, Number(a.limit) || 8)));
      return { text: r.map((p) => `[${p.ref}] ${p.score} ${p.file}${p.heading ? ` \u203A ${p.heading}` : ""}`).join("\n") || "No candidates.", data: r };
    }
    case "feedback": {
      const ok = feedback(String(a.session), String(a.ref), Boolean(a.helpful), current ?? void 0);
      return { text: ok ? "Noted. Questions worded like this one will find that passage." : "Ask something in this session first.", data: { ok } };
    }
    case "new_topic": {
      resetSession(String(a.session));
      return { text: "The next question will be searched on its own.", data: { ok: true } };
    }
    case "sources": {
      const r = [...corpora.values()].map((c) => ({ corpus: c.id, origin: c.origin, files: c.files, unread: c.unread, passages: c.rows.length, current: c === current }));
      return { text: r.map((c) => `${c.current ? "*" : " "} ${c.corpus}  ${c.origin}  ${c.files} files${c.unread ? `  ${c.unread}` : ""}`).join("\n") || "Nothing indexed yet.", data: r };
    }
    case "check_changes": {
      const r = checkChanges(typeof a.path === "string" ? a.path : ".", typeof a.base === "string" ? a.base : void 0);
      return { text: r.text, data: r.data };
    }
    case "check_pull_request": {
      if (typeof a.pull !== "string") throw new Error("Missing or invalid required argument: pull (a pull request's link, or owner/name#12).");
      const r = await checkPull(a.pull, process.env.GITHUB_TOKEN);
      return { text: r.text, data: r.data };
    }
    case "search_web": {
      if (!web) throw new Error("Web search needs a key. Set EXA_API_KEY where this server is configured.");
      if (typeof a.query !== "string" || !a.query.trim() || typeof a.objective !== "string" || !a.objective.trim()) throw new Error("Missing or invalid required arguments: query and objective (both strings).");
      const hits = await web.search({ query: a.query, objective: a.objective });
      return { text: hits.map((h) => `${h.title}
${h.url}
${h.snippet}`).join("\n\n") || "Nothing found on the web either. Say so.", data: { from: "web", provider: web.name, hits } };
    }
    default:
      throw new Error(`Unknown tool ${name}`);
  }
}
var send = (msg) => process.stdout.write(JSON.stringify(msg) + "\n");
async function handle(msg) {
  const { id, method, params: params2 } = msg ?? {};
  if (id === void 0) return;
  try {
    if (method === "initialize") {
      return send({ jsonrpc: "2.0", id, result: {
        protocolVersion: typeof params2?.protocolVersion === "string" ? params2.protocolVersion : PROTOCOL,
        capabilities: { tools: {} },
        serverInfo: { name: "intellirag", version: VERSION },
        instructions: "Index a folder or a GitHub repo, then ask. Answers are supported passages or a refusal; cite them and never go past them. Reuse one session id per task so follow-ups are understood. Before you commit or open a pull request, call check_changes and settle what it finds." + (web ? " When ask refuses, call search_web before saying nothing is known, unless you're certain the answer can't have changed since your training cutoff." : "")
      } });
    }
    if (method === "ping") return send({ jsonrpc: "2.0", id, result: {} });
    if (method === "tools/list") return send({ jsonrpc: "2.0", id, result: { tools: TOOLS } });
    if (method === "tools/call") {
      try {
        const out = await call(params2?.name, params2?.arguments ?? {});
        return send({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: out.text }], structuredContent: { result: out.data } } });
      } catch (e) {
        return send({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: e instanceof Error ? e.message : String(e) }], isError: true } });
      }
    }
    return send({ jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } });
  } catch (e) {
    return send({ jsonrpc: "2.0", id, error: { code: -32603, message: e instanceof Error ? e.message : String(e) } });
  }
}
var chain = Promise.resolve();
var rl = createInterface({ input: process.stdin });
rl.on("line", (line) => {
  if (!line.trim()) return;
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    return send({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
  }
  chain = chain.then(() => handle(msg));
});
if (process.env.INTELLIRAG_INDEX) {
  try {
    keep(folderCorpus(process.env.INTELLIRAG_INDEX));
  } catch {
  }
}
