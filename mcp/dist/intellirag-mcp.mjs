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
    const line2 = lines[i] ?? "";
    const trimmed = line2.trim();
    if (/^(import|from|package|using|#include|export \* from|export \{)/.test(trimmed) || /^\/\/|^#\s|^\/\*/.test(trimmed) || trimmed === "") {
      header.push(line2);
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
  for (const line2 of lines) {
    if (re.test(line2) && hasContent) flush();
    bufChars += line2.length + (buf.length ? 1 : 0);
    hasContent ||= line2.trim().length > 0;
    buf.push(line2);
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
function overlapTail(text, count2) {
  let start = Math.max(0, text.length - count2);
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
    const line2 = lines[i] ?? "";
    const indentWidth = line2.charCodeAt(0) === 32 ? /^ */.exec(line2)[0].length : 0;
    if (fenceRun === null && indentWidth < line2.length) {
      while (listIndents.length && indentWidth < listIndents[listIndents.length - 1]) listIndents.pop();
      const fc = line2.charAt(indentWidth);
      if (fc === "-" || fc === "*" || fc === "+" || fc >= "0" && fc <= "9") {
        const listMarker = /^( *)([-*+]|\d{1,9}[.)])( {1,4}|\t)/.exec(line2);
        if (listMarker) {
          const padding = listMarker[3] === "	" ? 4 : listMarker[3].length;
          listIndents.push(indentWidth + listMarker[2].length + padding);
        }
      }
    }
    const firstNonWs = line2.charAt(indentWidth);
    const fenceMatch = firstNonWs === "`" || firstNonWs === "~" ? /^(`{3,}|~{3,})/.exec(line2.trim()) : null;
    if (fenceMatch) {
      const run2 = fenceMatch[1];
      const rest = line2.trim().slice(run2.length);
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
    const header = line2;
    const separator = lines[i + 1] ?? "";
    const activeListIndent = listIndents[listIndents.length - 1];
    if (/^\t/.test(line2) || indentWidth >= 4 && (activeListIndent === void 0 || indentWidth > activeListIndent)) continue;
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
  const rowMatchesFragment = (row, line2) => line2.length >= 20 ? row.includes(line2) : line2.length >= 6 && (row.includes(` ${line2} `) || row.startsWith(`${line2} `) || row.endsWith(` ${line2}`));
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
  for (const line2 of lines) {
    const fence = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line2);
    if (headingFence) {
      if (fence && fence[1][0] === headingFence[0] && fence[1].length >= headingFence.length && !fence[2].trim()) headingFence = null;
    } else if (fence && (fence[1][0] !== "`" || !fence[2].includes("`"))) {
      headingFence = fence[1];
    } else {
      const heading = /^(#{1,4})\s+(.+)$/.exec(line2);
      if (heading) sourceHeadings.push({ offset: lineOffset, level: heading[1].length, title: heading[2].trim() });
    }
    lineOffset += line2.length + 1;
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
        const line2 = lines2[li];
        const at = text.indexOf(line2, cursor);
        if (at !== -1) cursor = at + line2.length;
        const absStart = textStartAbs + (at === -1 ? 0 : at);
        const idx = tableSpans.findIndex(([s, e]) => absStart >= s && absStart < e);
        lineSpanIdx[li] = idx === -1 ? null : idx;
      }
    }
    const missingHeaders = Array.from(
      new Set(
        lines2.map((line2, li) => {
          const rowKey = line2.charCodeAt(0) <= 32 && line2.length ? line2.trimStart() : line2;
          const exact = tableHeadersByRow.get(rowKey);
          if (exact !== void 0) return exact;
          const spanIdx = lineSpanIdx ? lineSpanIdx[li] : null;
          if (standaloneLines.has(line2) && spanIdx === null) return void 0;
          const candidates = spanIdx === null ? longRows : longRows.filter((row) => rowSpanIdx.get(row) === spanIdx);
          return candidates.find((row) => rowMatchesFragment(row, line2)) ? tableHeadersByRow.get(candidates.find((row) => rowMatchesFragment(row, line2))) ?? void 0 : void 0;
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
  for (const line2 of body.split("\n")) {
    const run2 = /^ {0,3}(`{3,}|~{3,})/.exec(line2)?.[1];
    if (run2) {
      if (!fence) fence = run2;
      else if (run2[0] === fence[0] && run2.length >= fence.length && line2.trim() === run2) fence = null;
    }
    const h = fence || run2 ? null : /^ {0,3}(#{1,6})\s+(.+?)\s*#*$/.exec(line2);
    if (h) {
      const level = h[1].length;
      while (stack.length && stack.at(-1).level >= level) stack.pop();
      stack.push({ level, title: h[2].trim() });
      parts.push({ level, title: h[2].trim(), path: stack.map((x) => x.title).join(" > "), lines: [line2] });
    } else parts.at(-1).lines.push(line2);
  }
  if (parts.length < 13) return null;
  const out = [];
  let held3 = null;
  for (const p of parts) {
    const text = p.lines.join("\n").trim();
    if (!text) continue;
    if (held3 && (p.level <= 2 || estimateTokens(held3.text) + estimateTokens(text) > chunkSize)) {
      out.push(held3);
      held3 = null;
    }
    held3 = held3 ? { text: `${held3.text}

${text}`, heading: p.path } : { text, heading: p.path || null };
    if (estimateTokens(held3.text) >= MIN_SECTION_TOKENS) {
      out.push(held3);
      held3 = null;
    }
  }
  if (held3) out.push(held3);
  return out;
}
function clausesOf(body, chunkSize) {
  if (estimateTokens(body) > chunkSize * 1.15 || /^ {0,3}(`{3}|~{3})/m.test(body)) return null;
  const parts = body.split(/\n(?=## )/).map((t) => t.trim()).filter(Boolean);
  if (parts.filter((t) => t.startsWith("## ")).length < 3) return null;
  const title = /^#\s+(.+)$/m.exec(parts[0])?.[1]?.trim() ?? null;
  return parts.map((text) => {
    const own2 = /^##\s+(.+)$/m.exec(text)?.[1]?.trim() ?? null;
    return { text, heading: own2 ? title ? `${title} > ${own2}` : own2 : title };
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
  const has = (folder) => known2[folder] ??= paths.some((p) => p.startsWith(folder)), known2 = /* @__PURE__ */ Object.create(null);
  const at = new Map(paths.map((p) => [p, place(p, has)])), roots = /* @__PURE__ */ new Map();
  for (const [path, p] of at) if (p.version !== null) {
    const r = roots.get(p.root) ?? /* @__PURE__ */ new Map();
    roots.set(p.root, r);
    r.set(p.folder, [...r.get(p.folder) ?? [], path]);
  }
  const gone = /* @__PURE__ */ new Set(), last = /* @__PURE__ */ new Set(), older = [];
  for (const [root, folders] of roots) {
    const seen2 = /* @__PURE__ */ new Set();
    for (const p of at.values()) if (p.version === null && p.page.startsWith(root === "/" ? "" : root)) seen2.add(root === "/" ? p.page : p.page.slice(root.length));
    const sorted = [...folders].sort((a, b) => newer(at.get(a[1][0]).order, at.get(b[1][0]).order));
    sorted.forEach(([folder, files], i) => {
      const p = at.get(files[0]), same = files.filter((f) => seen2.has(at.get(f).page)).length;
      if (same >= 3 && same * 2 >= files.length) {
        files.forEach((f) => gone.add(f));
        older.push({ version: p.version, folder, pages: files.length });
      } else if (i > 0 || same || p.order[0] < 0 || /(?:^|\/)(?:versioned|archived)_docs\//i.test(folder) && has("docs/")) files.forEach((f) => last.add(f));
      for (const f of files) seen2.add(at.get(f).page);
    });
  }
  return { now: paths.filter((p) => !gone.has(p)), last, older };
}

// web/src/lib/repo-tree.ts
var MOST_FOLDERS = 12;
var inOrder = (e) => e.type === "tree" ? `${e.path}/` : e.path;
var rank = (name, repo) => /^(?:docs?|documentation|website|site)$/i.test(name) ? 0 : repo.toLowerCase().startsWith(name.toLowerCase()) ? 1 : /^(?:third[-_]?party|vendor|external|deps|tests?|testdata|x-pack)$/i.test(name) ? 3 : 2;
var DOCS = /^(?:docs?|documentation|website|site|guides?|manual|\.github)$/i;
async function wholeTree(first, repo, list2, docsOnly = false) {
  if (!first.truncated) return { tree: first.tree, missing: [] };
  const root = await list2("HEAD", false), last = first.tree.at(-1)?.path ?? "";
  if (!root) return { tree: first.tree, missing: ["part of it"] };
  const reached = last.includes("/") ? `${last.split("/")[0]}/` : last;
  const later = root.tree.filter((e) => inOrder(e) >= reached), folders = later.filter((e) => e.type === "tree" && e.sha);
  const asked2 = folders.filter((e) => !docsOnly || DOCS.test(e.path)).sort((a, b) => rank(a.path, repo.split("/")[1]) - rank(b.path, repo.split("/")[1])).slice(0, MOST_FOLDERS);
  const inside = await Promise.all(asked2.map((f) => list2(f.sha, true).catch(() => null)));
  const seen2 = new Map(first.tree.map((e) => [e.path, e]));
  for (const e of later) seen2.set(e.path, e);
  asked2.forEach((f, i) => inside[i]?.tree.forEach((e) => {
    const path = `${f.path}/${e.path}`;
    seen2.set(path, { ...e, path });
  }));
  const whole = new Set(asked2.filter((_, i) => inside[i] && !inside[i].truncated).map((f) => f.path));
  return { tree: [...seen2.values()], missing: folders.filter((f) => !whole.has(f.path)).map((f) => f.path) };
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
var folderOf = (p) => p.slice(0, p.lastIndexOf("/") + 1);
function fairShare(paths, limit) {
  if (paths.length <= limit) return paths;
  const seen2 = /* @__PURE__ */ new Map();
  const turn2 = new Map(paths.map((p) => {
    const n = seen2.get(folderOf(p)) ?? 0;
    seen2.set(folderOf(p), n + 1);
    return [p, n];
  }));
  const kept2 = new Set([...paths].sort((a, b) => turn2.get(a) - turn2.get(b)).slice(0, limit));
  return paths.filter((p) => kept2.has(p));
}
function mostlyIn(unread) {
  const count2 = /* @__PURE__ */ new Map();
  for (const p of unread) count2.set(folderOf(p) || "the top folder", (count2.get(folderOf(p) || "the top folder") ?? 0) + 1);
  return [...count2].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([folder]) => folder.replace(/\/$/, "")).join(", ");
}
function readFolder(root, include = "all", left = {}) {
  const tree = realpathSync(root), found = /* @__PURE__ */ new Map();
  const walk = (dir) => {
    let names;
    try {
      names = readdirSync(dir).sort();
    } catch {
      return;
    }
    for (const name of names) {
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
      found.set(relative(tree, full).split(sep).join("/"), full);
    }
  };
  walk(root);
  const all = [...found.keys()], wanted = fairShare(all, LIMITS.files);
  const out = [];
  let total = 0, at = 0;
  for (; at < wanted.length && total < LIMITS.totalBytes; at++) {
    const text = readFileSync(found.get(wanted[at]), "utf8");
    if (text.includes("\0")) continue;
    total += text.length;
    out.push({ path: wanted[at], text });
  }
  const read2 = new Set(wanted.slice(0, at)), unread = all.filter((p) => !read2.has(p));
  if (unread.length) left.stopped = `${many(unread.length, "file")} past the size of one index, mostly in ${mostlyIn(unread)}`;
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
  const list2 = (ref, deep2) => get(`${GH}/repos/${repo}/git/trees/${ref === "HEAD" ? sha : ref}${deep2 ? "?recursive=1" : ""}`);
  const tree = await wholeTree(await list2(sha, true), repo, (ref, deep2) => list2(ref, deep2).catch(() => null));
  const include = opts.include ?? "docs";
  const kept2 = tree.tree.filter((n) => {
    if (n.type !== "blob" || n.path.split("/").some((p) => SKIP_DIRS.has(p))) return false;
    const k = kindOf(n.path);
    return !!k && (include === "all" || k.kind === "prose");
  });
  const small = kept2.filter((n) => (n.size ?? 0) <= LIMITS.bytesPerFile).map((n) => n.path), prose = (p) => kindOf(p)?.kind === "prose";
  const { now, older } = currentDocs(small.filter(prose)), current2 = new Set(now);
  const fits = readFirst(small.filter((p) => !prose(p) || current2.has(p)));
  const wanted = fairShare(fits, include === "all" ? 800 : 300);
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
  const unread = unreadNote({ over: fits.length - wanted.length, big: kept2.length - small.length, older: older.map((o) => o.version), failed: wanted.length - files.length, unlisted: tree.missing });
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
var BACK = /(?:(?:[ \t]*[,.!?;\n-][,.!?;\s-]*(?:many )?(?:thanks|thank you|thx|cheers|ty|please|pls|plz)|\s+(?<!say )(?:please|pls|plz)|\s+(?:thanks|thank you|thx)(?= in advance| a lot| so much))(?: (?:in advance|a lot|so much|very much|everyone|all))?)+[\s.!?]*$/i;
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
  const weight2 = new Map(terms.map((t, i) => [t, rawW[i] / wSum]));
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
    for (const t of u.terms) if (!covered2.has(t)) g += weight2.get(t) ?? 0;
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
    for (const t of covered2) c += weight2.get(t) ?? 0;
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
  const ratio = covered.reduce((s, t) => s + (weight2.get(t) ?? 0), 0);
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
    const words3 = sentence.match(/[A-Za-z][\w.-]*[\w]|[A-Za-z]/g) ?? [];
    const long = words3.filter((w) => w.length >= 4);
    const titleCase = long.length >= 3 && long.filter((w) => /^[A-Z]/.test(w)).length > long.length / 2;
    const plainWord = (w) => titleCase && contentTokens(w).every(isEverydayStem);
    named.push(...words3.filter((w, i) => i > 0 && /^[A-Z][a-z]{2,}/.test(w) && !plainWord(w) || /[a-z][A-Z]/.test(w) || /[.\d]/.test(w.slice(1))));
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
  const base3 = contentTokens(query);
  const extra = expandTypos(base3, vocab);
  return [.../* @__PURE__ */ new Set([...base3, ...extra])];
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
function phraseOf(query, text, words3) {
  const q = contentTokens(query);
  const grams = bigrams(q).filter((g) => {
    const [a, b] = g.split(" ");
    return Boolean(a && b && !GENERIC_OPS_TERMS.has(a) && !GENERIC_OPS_TERMS.has(b));
  });
  const hay = grams.length ? words3.join(" ") : "";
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
    const base3 = byId.get(id);
    return { ...base3, score, rank: rank2 + 1, retriever: "hybrid" };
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
    const seen2 = /* @__PURE__ */ new Set();
    for (const chunk of mentioning) {
      if (packed2.length >= Math.min(3, opts.topK ?? 3)) {
        dropReasons.set(chunk.chunkId, "Outside the packed context window (max 3 supported chunks).");
        continue;
      }
      if (seen2.has(chunk.slug)) {
        dropReasons.set(chunk.chunkId, "Duplicate document: a stronger chunk from this source is already packed.");
        continue;
      }
      packed2.push({ ...chunk, rank: packed2.length + 1 });
      seen2.add(chunk.slug);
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
  const weight2 = paras.map((p) => {
    const doc = new Set(contentTokens(p));
    return terms.reduce((s, t) => tokenSetMatches(t, doc) ? s + (idf.get(t) ?? 1) : s, 0);
  });
  let best = -1;
  for (let i = 0; i < paras.length; i++)
    if (cost[i] <= room && (best < 0 || weight2[i] > weight2[best])) best = i;
  if (best < 0 || weight2[best] <= 0) return null;
  let lo = best, hi = best, spent = cost[best];
  for (; ; ) {
    const left = lo > 0 && spent + cost[lo - 1] <= room ? weight2[lo - 1] : -1;
    const right = hi < paras.length - 1 && spent + cost[hi + 1] <= room ? weight2[hi + 1] : -1;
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
function absentThings(question, known2) {
  const out = [];
  for (const [, a, b] of question.matchAll(THING)) {
    const words3 = b && !JOINS.test(b) ? [a, b] : [a];
    if (words3.every((w) => !known2(w))) out.push(words3.join(" "));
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
  const known2 = (word) => {
    const tokens = contentTokens(word);
    return !tokens.length || tokens.some((t) => tokenSetMatches(t, vocab));
  };
  const actions = askedActions(question).filter((verb) => {
    const v = verb.toLowerCase();
    if (known2(v)) return false;
    return !SAME.some((group) => group.includes(v) && group.some(known2));
  });
  return [.../* @__PURE__ */ new Set([...actions, ...absentThings(question, known2)])];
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
function dateForms(day2, month, year) {
  if (!month) return [];
  const mm = String(MONTHS.indexOf(month) + 1).padStart(2, "0");
  const dd = String(day2).padStart(2, "0");
  return [
    `${day2} ${month} ${year}`,
    `${month} ${day2}, ${year}`,
    `${month} ${day2} ${year}`,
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
  const base3 = {
    denseRank1Slug,
    rerankRank1Slug,
    denseRerankDisagree: disagree
  };
  if (!opts.packed.length) {
    return gate(
      "insufficient",
      "No retrieved chunk passed the calibrated support gate. The corpus does not contain enough evidence.",
      base3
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
    ...base3,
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
        const doc = this.docs[i], count2 = this.counts[i];
        scores.set(doc, (scores.get(doc) ?? 0) + idf * (count2 * (_BM25Index.K1 + 1) / (count2 + this.norms[doc])));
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
var CAMEL_RE = /\b[A-Z][a-z0-9]+[A-Z][A-Za-z0-9]*\b|\b[A-Z]{2,}[a-z]\w*\b/g;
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
    const seen2 = /* @__PURE__ */ new Set();
    for (const d of docs) {
      if (!seen2.has(d.path)) {
        seen2.add(d.path);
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
    const key2 = keyOf(input.corpusId, p.chunkId);
    const fp = p.sourceFingerprint ?? fingerprint(p.text);
    const prev = entries[key2];
    let asked2 = prev && prev.fingerprint === fp ? prev.asked.filter((a) => normalize(a.q) !== nq) : [];
    if (!input.dream && input.vote < 0) {
      const qt = new Set(contentTokens(input.question));
      asked2 = asked2.filter((a) => a.by !== "dream" || overlap(qt, new Set(contentTokens(a.q))) < 0.5);
    }
    if (input.dream && prev && prev.fingerprint === fp && prev.asked.some((a) => !a.by && normalize(a.q) === nq)) continue;
    asked2.push(input.dream ? { q: input.question.trim(), vote: input.vote, at, by: "dream", strategy: input.dream.strategy } : { q: input.question.trim(), vote: input.vote, at });
    entries[key2] = { corpusId: input.corpusId, chunkId: p.chunkId, fingerprint: fp, asked: trim(asked2) };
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
  const key2 = fingerprint2(rows), hit = WORDS.get(key2);
  if (hit) {
    indexStats.hits++;
    WORDS.delete(key2);
    WORDS.set(key2, hit);
    return hit;
  }
  indexStats.builds++;
  const index = new BM25Index(rows.map((r) => ({ id: r.chunk.id, text: `${r.title}
${r.chunk.text}` })));
  const idf = idfOf(index.frequencies(), index.size);
  const made = { index, idf, vocab: new Set(idf.keys()), chars: rows.reduce((n, r) => n + r.title.length + r.chunk.text.length, 0) };
  if (made.chars > WORDS_CACHE_CHARS) return made;
  WORDS.set(key2, made);
  let kept2 = [...WORDS.values()].reduce((n, w) => n + w.chars, 0);
  for (const [old, w] of WORDS) {
    if (kept2 <= WORDS_CACHE_CHARS) break;
    WORDS.delete(old);
    kept2 -= w.chars;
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
  const order = [...DENSE_CACHE.entries()].filter(([key2]) => key2 !== keep2).sort((a, b) => a[1].usedAt - b[1].usedAt);
  for (const [key2, entry] of order) {
    if (total <= DENSE_CACHE_LIMIT) break;
    DENSE_CACHE.delete(key2);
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
  const seen2 = /* @__PURE__ */ new Set();
  const out = [];
  for (const c of chunks) {
    if (seen2.has(c.slug)) continue;
    seen2.add(c.slug);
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
  const words3 = wordsOf(scopedRows);
  const sourceVocab = words3.vocab;
  let vocab = sourceVocab, idf = words3.idf;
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
    const hits = words3.index.search(lexicalQuery, retrieveN);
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
function selfSufficient(own2, idf) {
  const strong = own2.filter((t) => (idf.get(t) ?? 0) >= 1.2);
  return strong.length >= 2;
}
function classifyTurn(query, history, idf) {
  if (!history.length) return "fresh";
  if (SWITCH.test(query)) return "switch";
  const own2 = ownTerms(query);
  const elliptical = FOLLOW_OPENERS.test(query) || DEICTIC.test(query) || own2.length <= 2;
  if (elliptical) return "follow-up";
  const focus = new Set(history.flatMap((t) => topicTerms2(t.query)));
  const shared = own2.filter((t) => focus.has(t)).length;
  if (shared > 0) return "related";
  return selfSufficient(own2, idf) ? "switch" : "follow-up";
}
function sessionFocus(history, idf, opts = {}) {
  const decay = opts.decay ?? 0.55;
  const useFeedback = opts.feedback ?? true;
  const start = topicStart(history, idf);
  const focus = /* @__PURE__ */ new Map();
  const floor = idfFloor(idf);
  const add = (term, weight2, from, age) => {
    if (QUERY_STOPWORDS.has(term) || weight2 <= 0 || !carryable(term, idf, floor)) return;
    const prev = focus.get(term);
    if (!prev || prev.weight < weight2) focus.set(term, { term, weight: (prev?.weight ?? 0) * 0.5 + weight2, from, age: prev ? Math.min(prev.age, age) : age });
  };
  const banned = /* @__PURE__ */ new Set();
  for (let i = history.length - 1; i >= start; i--) {
    const turn2 = history[i];
    const age = history.length - i;
    const w = decay ** (age - 1);
    if (!turn2.refused) {
      const answered = new Set((turn2.packed ?? []).flatMap((p) => contentTokens(`${p.heading ?? ""}
${p.text}`)));
      for (const t of topicTerms2(turn2.query)) add(t, w * (answered.has(t) ? 1 : 0.25) * Math.sqrt(rawIdf(t, idf) ?? 1), "question", age);
    }
    const top = !turn2.refused ? turn2.packed?.[0] : void 0;
    if (top?.heading) for (const t of contentTokens(top.heading).filter((x) => x.length >= 4).slice(0, 2)) add(t, 0.5 * w * Math.sqrt(rawIdf(t, idf) ?? 1), "answer", age);
    if (useFeedback && turn2.feedback && turn2.packed) {
      for (const chunk of turn2.packed) {
        const vote = turn2.feedback[chunk.chunkId];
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
  const own2 = ownTerms(query);
  const mode = classifyTurn(query, history, idf);
  if (mode === "fresh" || mode === "switch") {
    return { mode, resolved: query, carried: [], own: own2, usedContext: false, why: mode === "switch" ? "New topic: searched on its own." : "First question: searched as asked." };
  }
  const from = topicStart(history, idf);
  const prior = history.slice(from).filter((t) => !t.refused);
  const window2 = mode === "related" ? prior.slice(-1) : prior;
  const focus = sessionFocus(history, idf, opts);
  const liked = [...focus.values()].filter((c) => c.from === "feedback").sort((a, b) => b.weight - a.weight).slice(0, 3).map((c) => c.term);
  const resolved = [...window2.map((t) => t.query), query, ...liked].join(" ").trim();
  const ownSet = new Set(contentTokens(query));
  const carried = [...focus.values()].filter((c) => !ownSet.has(c.term)).sort((a, b) => b.weight - a.weight || (a.term < b.term ? -1 : 1)).slice(0, opts.maxCarried ?? 5);
  if (!window2.length && !liked.length) return { mode, resolved: query, carried: [], own: own2, usedContext: false, why: "Nothing earlier in the conversation to add." };
  const why = `${mode === "follow-up" ? "Read as a follow-up" : "Same topic"}: searched together with ${window2.length === 1 ? "the previous question" : `the ${window2.length} earlier questions on this topic`}${carried.length ? ` (about ${carried.slice(0, 3).map((c) => c.term).join(", ")})` : ""}.`;
  return { mode, resolved, carried, own: own2, usedContext: true, why };
}
function ownTermsUncovered(own2, packedTexts) {
  if (!own2.length) return [];
  const words3 = new Set(packedTexts.flatMap((t) => contentTokens(t)));
  return own2.filter((t) => !words3.has(t));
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
    const kept2 = [fileFor(c), oldFileFor(c)].find(existsSync);
    try {
      log = kept2 ? JSON.parse(readFileSync2(kept2, "utf8")) : emptyExperience();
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
var TEST = /(?:^|\/)(?:tests?|__tests__|spec|e2e|e2e_test|testdata|fixtures)\/|(?:^|\/)test_[^/]*$|(?:[._-](?:test|spec)|_tests?)\.\w+$/i;
var withoutTests = /* @__PURE__ */ new WeakMap();
function codeOf(c) {
  let v = withoutTests.get(c);
  if (!v) withoutTests.set(c, v = { ...c, rows: c.rows.filter((r) => !TEST.test(r.chunk.filepath ?? r.title)) });
  return v;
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
  const read2 = /\b(?:tests?|tested|testing|specs?)\b/i.test(question) ? corpus : codeOf(corpus);
  const alone = run(read2, searched, 5), enough = alone.evidence !== "insufficient" && alone.chunks.length > 0;
  const r = enough || read2.rows.length === corpus.rows.length ? alone : run(corpus, searched, 5);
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
  const turn2 = history?.slice().reverse().find((t) => t.packed?.some((p) => p.chunkId === ref)) ?? history?.at(-1);
  if (!turn2) return false;
  const passage = turn2.packed?.find((p) => p.chunkId === ref);
  turn2.feedback = { ...turn2.feedback ?? {}, [ref]: helpful ? 1 : -1 };
  const body = passage?.text ?? text ?? corpus?.rows.find((r) => r.chunk.id === ref)?.chunk.text;
  if (corpus && body) {
    saveExperience(corpus, recordExperience(experienceOf(corpus), { corpusId: corpus.id, question: turn2.query, passages: [{ chunkId: ref, text: body }], vote: helpful ? 1 : -1 }));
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
  async search({ query, objective, limit }, key2, fetchImpl = fetch) {
    const reply = await postJson(
      "Exa",
      "https://api.exa.ai/search",
      { "x-api-key": key2 },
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
  async search({ query, limit, project, exact }, key2, fetchImpl = fetch) {
    const ask2 = async (more) => (await postJson(
      "Tavily",
      "https://api.tavily.com/search",
      { Authorization: `Bearer ${key2}` },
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
    const key2 = env[provider.keyName]?.trim();
    if (!key2) continue;
    return {
      name: provider.name,
      search: async (ask2) => ask2.query.trim() ? provider.search({ ...ask2, query: ask2.query.trim() }, key2, fetchImpl) : []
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
var TEST2 = /(?:^|\/)(?:tests?|testing|__tests__|spec|e2e|fixtures?|testdata)\/|(?:^|\/)(?:test_|conftest)|[._-](?:test|spec)\.|_test\.\w+$/i;
var ASIDE = /(?:^|\/)(?:examples?|samples?|vendor|third_party|node_modules|dist|build|benchmarks?|scripts|docs?|_vendor|gen|generated)\/|zz_generated|_pb2|\.pb\./i;
var isAside = (path) => ASIDE.test(path);
var isTest = (path) => TEST2.test(path);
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
function needs(list2, family) {
  const given = list2.filter((p) => !(family === "py" && /^(?:self|cls|\*|\/)$/.test(p)) && !(family === "rs" && /^&?(?:'\w+\s+)?(?:mut\s+)?self\b/.test(p)));
  const loose = family === "py" ? /^\*|=/ : family === "js" ? /^\.\.\.|=|^\w+\?/ : family === "go" ? /\.\.\./ : /$^/;
  const optional = (p) => loose.test(family === "js" ? p.replace(/=>/g, "") : p);
  return { all: given.length, must: given.filter((p) => !optional(p)).length, open: given.some((p) => /^\*|\.\.\./.test(p)) };
}
function breaks(was, now, family) {
  const a = needs(was, family), b = needs(now, family);
  return b.must > a.must || !b.open && b.all < a.must;
}
function asked(files) {
  const before = /* @__PURE__ */ new Map(), after = /* @__PURE__ */ new Map(), key2 = (d) => `${d.family}:${d.name}`, twice = /* @__PURE__ */ new Set();
  for (const f of files) {
    const family = familyOf(f.filename);
    if (!family || !f.patch || TEST2.test(f.filename) || ASIDE.test(f.filename)) continue;
    for (const hunk of f.patch.split(/^@@.*$/m).slice(1)) {
      const lines = hunk.split("\n").slice(1).filter((l) => !l.startsWith("\\")).map((l) => ({ mark: l[0] === "+" || l[0] === "-" ? l[0] : " ", text: l.slice(1) }));
      for (const d of definitions(lines.filter((l) => l.mark !== "+"), family, f.filename)) {
        if (before.has(key2(d))) twice.add(key2(d));
        before.set(key2(d), d);
      }
      for (const d of definitions(lines.filter((l) => l.mark !== "-"), family, f.filename)) {
        if (after.has(key2(d))) twice.add(key2(d));
        after.set(key2(d), d);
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
    const words3 = [...new Set(names.map((n) => n.name))].sort((a, b) => b.length - a.length);
    this.find = words3.length ? new RegExp(`(?<![\\w$])(${words3.map((w) => w.replace(/\$/g, "\\$")).join("|")})(?![\\w$])`, "g") : null;
  }
  wants(path, size) {
    this.paths.push(path);
    return Boolean(this.find && familyOf(path)) && size <= 2 << 20;
  }
  look(path, text) {
    const family = familyOf(path);
    if (!family || !this.find) return;
    let seen2 = 0;
    for (const m of text.matchAll(this.find)) {
      if (++seen2 > 2e3) break;
      const n = this.by.get(`${family}:${m[1]}`);
      if (!n) continue;
      const from = text.lastIndexOf("\n", m.index - 1) + 1, end = text.indexOf("\n", m.index), line2 = text.slice(from, end < 0 ? void 0 : end);
      if (line2.length > 2e3 || /\S\s{80,}\S/.test(line2) || COMMENT.test(line2)) continue;
      const place2 = { path, line: lineOf(text, m.index), text: line2.trim().slice(0, 160) }, def = HEAD[family].exec(line2), add = (to, v) => {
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
        const twin = homes.find((h) => h.top && !this.mine.has(h.path) && !TEST2.test(h.path) && !ASIDE.test(h.path) && Boolean(n.takes && h.takes && alike(n.takes, h.takes)));
        if (twin && !TEST2.test(n.path)) twins.push({ ...n, place: { path: twin.path, line: twin.line, text: twin.text } });
      } else if (away.length && homes.length === (n.how === "gone" ? 0 : 1)) {
        for (const p of away) users.add(p.path);
        left.push({ ...n, count: away.length, files: new Set(away.map((p) => p.path)).size, places: [...away].sort((a, b) => Number(TEST2.test(a.path)) - Number(TEST2.test(b.path)) || (a.path < b.path ? -1 : a.path > b.path ? 1 : a.line - b.line)).slice(0, 5) });
      }
    }
    return { commit, files: this.paths.length, left: left.sort((a, b) => b.count - a.count), twins, map: this.paths.sort().map((p) => users.has(p) ? 2 : this.mine.has(p) ? 1 : 0) };
  }
};

// web/src/lib/calm.ts
var LINE = 3e3;
var RUN = 200;
function calm(text) {
  let t = text.replace(/\r\n?/g, "\n").replace(/[\u2028\u2029]/g, " ");
  t = t.replace(/([^\S\n]|[^\w\s])\1{200,}/g, (run2) => run2.slice(0, RUN));
  t = t.replace(/\w{400,}/g, (word) => word.slice(0, 400));
  return t.length <= LINE ? t : t.split("\n").map((l) => l.length > LINE ? l.slice(0, LINE) : l).join("\n");
}
function calmPost(text) {
  if (!text) return "";
  let gap = 0, notes = 0, fences = 0;
  const few = calm(text).replace(/<!--|```/g, (mark) => (mark === "```" ? ++fences > 400 : ++notes > 100) ? "" : mark);
  return few.split("\n").filter((l) => (gap = l.trim() ? 0 : gap + 1) < 4).join("\n");
}

// web/src/lib/pr-review-run.ts
function pullFrom(text) {
  const m = /^(?:https?:\/\/)?(?:www\.)?(?:github\.com\/)?([\w-]+\/[\w.-]+?)(?:\/pulls?\/|#)(\d{1,7})(?:[/?#].*)?$/i.exec(text.trim());
  return m ? { repo: m[1], number: Number(m[2]) } : null;
}
function closes(text, repo) {
  const said2 = calmPost(text).replace(/<!--[\s\S]*?-->/g, "").replace(/```[\s\S]*?```/g, ""), out = /* @__PURE__ */ new Set();
  for (const m of said2.matchAll(/\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?):?\s+(?:([\w.-]+\/[\w.-]+)?#|https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/issues\/)(\d+)\b/gi)) {
    const where = m[1] ?? m[2];
    if (!where || where.toLowerCase() === repo.toLowerCase()) out.add(Number(m[3]));
  }
  return [...out];
}
var MADE = /\.lock$|lock\.(?:json|ya?ml)$|go\.sum$|\.min\.|zz_generated|_pb2|\.pb\.|\.(?:snap|svg|map)$|(?:^|\/)(?:vendor|node_modules|dist|gen(?:erated)?)\//i;
var DOCS2 = /\.(?:mdx?|rst|txt|adoc)$|(?:^|\/)docs?\/|CHANGE|LICENSE/i;
var kindOf2 = (path) => MADE.test(path) ? "made" : isTest(path) ? "tests" : DOCS2.test(path) ? "docs" : "code";
var FIX = /\b(?:fix(?:es|ed)?|bug|regression|crash|hotfix)\b|:bug:|🐛/i;
var BOT = /\bbump\b|dependabot|renovate|translation|update dependency|release|version/i;
var LOOKED_UP = 6;
async function readChange(o, files, ask2) {
  const { said: said2, by, at, base: base3, ...pull } = o, { repo, number } = o, issues = closes(said2, repo).slice(0, 3);
  const [read2, earlier] = await Promise.all([
    files,
    Promise.all(issues.map(async (issue) => {
      const { items } = await ask2(`/search/issues?per_page=50&sort=created&q=${encodeURIComponent(`repo:${repo} is:pr ${issue} in:body,title`)}`);
      return items.filter((p) => p.number !== number && p.user?.login !== by && p.created_at < at && closes(`${p.title}
${p.body ?? ""}`, repo).includes(issue)).map((p) => ({ number: p.number, issue, url: p.html_url, state: p.pull_request?.merged_at ? "merged" : p.state }));
    })).then((all) => [...new Map(all.flat().map((e) => [e.number, e])).values()].sort((a, b) => b.number - a.number)).catch(() => null)
  ]);
  const lines = { code: 0, tests: 0, docs: 0, made: 0 };
  for (const f of read2) lines[kindOf2(f.filename)] += f.additions + f.deletions;
  const code = read2.filter((f) => f.status !== "added" && f.status !== "removed" && kindOf2(f.filename) === "code");
  const since = new Date(Date.parse(at) - 5 * 365 * 864e5).toISOString();
  const first = code.length < 3 ? [] : (await Promise.all([...code].sort((a, b) => b.additions + b.deletions - a.additions - a.deletions).slice(0, LOOKED_UP).map(async (f) => {
    const log = await ask2(`/repos/${repo}/commits?${new URLSearchParams({ sha: base3, path: f.previous_filename ?? f.filename, since, per_page: "100" })}`).catch(() => []);
    const said3 = log.map((c) => c.commit.message.split("\n")[0]);
    return { path: f.filename, changes: said3.length, fixes: said3.filter((s) => FIX.test(s) && !BOT.test(s)).length };
  }))).filter((f) => f.fixes > 0).sort((a, b) => b.changes + 2 * b.fixes - (a.changes + 2 * a.fixes) || (a.path < b.path ? -1 : 1));
  return { ...pull, unread: pull.files - read2.filter((f) => f.patch || !familyOf(f.filename)).length, lines, issues, earlier, first, asked: asked(read2), touched: read2.map((f) => f.filename) };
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

// web/src/lib/pr-review-text.ts
var LIMITS2 = "Found by name, so a function called through a string or a re-export can be missed.";
function around(a) {
  return [
    ...a.left.map((l) => `LEFT BEHIND: ${l.name}() ${l.how === "gone" ? "is gone" : `changed from ${l.was} to ${l.now}`}, and ${l.count} ${l.count === 1 ? "call" : "calls"} outside the change still ${l.count === 1 ? "uses" : "use"} it:
${l.places.map((p) => `  ${p.path}:${p.line}  ${p.text}`).join("\n")}${l.count > l.places.length ? `
  and ${l.count - l.places.length} more` : ""}`),
    ...a.twins.map((t) => `ALREADY HERE: ${t.path} adds ${t.name}(), and ${t.place.path}:${t.place.line} has one. Read it, and use it if it does the same job.`)
  ];
}
function reviewText(r, why = "") {
  const near = r.around, ask2 = questions(r), l = r.lines;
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
  return { text, ask: ask2 };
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

// web/src/lib/rag/repo-archive.server.ts
import { createGunzip } from "node:zlib";
import { Readable } from "node:stream";

// web/src/lib/limits.server.ts
function gate2(most, line2 = 24) {
  let going2 = 0;
  const waiting = [];
  const leave = () => {
    let left = false;
    return () => {
      if (left) return;
      left = true;
      const next = waiting.shift();
      if (next) next(true);
      else going2--;
    };
  };
  return async (waitMs) => {
    if (going2 < most) {
      going2++;
      return leave();
    }
    if (waiting.length >= line2) return null;
    const ok = await new Promise((done) => {
      const timer = setTimeout(() => {
        const at = waiting.indexOf(mine);
        if (at >= 0) waiting.splice(at, 1);
        done(false);
      }, waitMs), mine = (go) => {
        clearTimeout(timer);
        done(go);
      };
      waiting.push(mine);
    });
    return ok ? leave() : null;
  };
}

// web/src/lib/rag/repo-archive.server.ts
var MAX_PACKED = 300 << 20;
var turn = gate2(6);
async function* tarFiles(stream, want) {
  let held3 = Buffer.alloc(0), long = null, commit = null;
  const source = stream[Symbol.asyncIterator]();
  const take = async (n, keep2 = true) => {
    const parts = [];
    let need = n;
    for (; ; ) {
      const use = Math.min(need, held3.length);
      if (keep2 && use) parts.push(held3.subarray(0, use));
      held3 = held3.subarray(use);
      need -= use;
      if (!need) return Buffer.concat(parts);
      const next = await source.next();
      if (next.done) return null;
      held3 = Buffer.from(next.value);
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
    const path = full.split("/").slice(1).join("/"), read2 = (type === "0" || type === "\0") && want(path, size);
    const body = await take(size, read2);
    if (!body || !await take(pad, false)) return false;
    if (read2) yield { path, text: body.toString("utf8") };
  }
}
async function* archiveFiles(repo, ref, want, timeMs = 12e3, most = MAX_PACKED) {
  const leave = await turn(Math.min(8e3, timeMs));
  if (!leave) throw new ArchiveError("busy");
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
    const counted = Readable.fromWeb(res.body), plain3 = createGunzip();
    counted.on("data", (c) => {
      packed += c.length;
      if (packed > most) counted.destroy(new ArchiveError("big"));
    });
    counted.on("error", (e) => plain3.destroy(e));
    const end = yield* tarFiles(counted.pipe(plain3), want);
    if (!end) throw new ArchiveError("failed");
    return end;
  } catch (e) {
    throw e instanceof ArchiveError ? e : new ArchiveError(abort.signal.aborted ? "slow" : "failed");
  } finally {
    clearTimeout(timer);
    abort.abort();
    leave();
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
  try {
    let next = await archive.next();
    for (; !next.done; next = await archive.next()) {
      if (Date.now() > until) throw new ArchiveError("slow");
      reader.look(next.value.path, next.value.text);
    }
    return reader.answer(next.value.commit);
  } finally {
    await archive.return({ commit: null });
  }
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
  const ask2 = numbers.filter(Number.isSafeInteger).slice(0, 25);
  if (!ask2.length) return [];
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    signal: AbortSignal.timeout(waitMs),
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", "User-Agent": "IntelliRAG" },
    body: JSON.stringify({ query: `query($o:String!,$r:String!){repository(owner:$o,name:$r){${ask2.map((n) => `i${n}:issue(number:${n}){comments(last:100){nodes{body createdAt authorAssociation author{login}}}}`).join(" ")}}}`, variables: { o: owner, r: repo } })
  });
  if (!res.ok) throw new GithubApiError(res.status, "/graphql");
  const said2 = await res.json();
  return ask2.flatMap((n) => {
    const t = said2.data?.repository?.[`i${n}`];
    return t ? [[n, t.comments.nodes.map((c) => ({ body: c.body, created_at: c.createdAt, author_association: c.authorAssociation, user: c.author }))]] : [];
  });
}
var seen = /* @__PURE__ */ new Map();
var held = 0;
var HOLD = 48e6;
function remember(key2, mark, body, size) {
  held -= seen.get(key2)?.size ?? 0;
  seen.delete(key2);
  if (size > HOLD / 8) return;
  seen.set(key2, { mark, body, size });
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
  const key2 = token && typeof window === "undefined" ? `${token} ${path}` : null, was = key2 ? seen.get(key2) : void 0;
  if (was) headers["If-None-Match"] = was.mark;
  const res = await fetch(`https://api.github.com${path}`, { headers, signal: AbortSignal.timeout(waitMs) });
  if (res.status === 401 && token) {
    return askNow(path, void 0, waitMs);
  }
  if (res.status === 304 && was) {
    seen.delete(key2);
    seen.set(key2, was);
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
  const mark = key2 ? res.headers.get("etag") : null;
  if (!mark) return await res.json();
  const text = await res.text(), body = JSON.parse(text);
  remember(key2, mark, structuredClone(body), text.length * 2);
  return body;
}

// web/src/lib/jev.ts
var JEV_URL = "https://api.typesafe.ai/v1/systemone";
var JEV_MODEL = "jev-1.16.0";
function jevFrom(env) {
  const key2 = (env.JEV_API_KEY ?? env.TYPESAFE_API_KEY)?.trim() || void 0, url = env.JEV_URL?.trim() || void 0, model = env.JEV_MODEL?.trim() || void 0;
  return key2 || url ? { key: key2, url, model } : null;
}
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

// web/src/lib/explain.ts
var base = (path) => path.split("/").at(-1);
var list = (names) => names.map((n) => `\`${n}\``).join(names.length > 2 ? ", " : " or ");
function namesIn(r) {
  const code = r.touched.filter((p) => !/\.(?:md|mdx|rst|txt|lock|snap)$|(?:^|\/)(?:tests?|__tests__|docs?)\/|[._]test\.|\.spec\./i.test(p));
  return [.../* @__PURE__ */ new Set([...r.asked.map((a) => a.name), ...(code.length ? code : r.touched).map(base)])];
}
function asks(r) {
  const names = namesIn(r).slice(0, 3), tried = (r.earlier ?? []).filter((e) => e.state !== "merged");
  return [
    { id: "broke", ask: "What went wrong, and who runs into it?", hint: "One case somebody could try. What they did, and what they got." },
    { id: "why", ask: "Why did it happen?", hint: names.length ? `Say what the old code did. Name it, like ${list(names)}.` : "Say what the old version did." },
    { id: "know", ask: "How do you know it's fixed?", hint: r.lines.tests ? `You changed ${r.lines.tests} lines of tests. What did they say before the fix, and after?` : "There's no test in it. What did you run, and what did it print?" },
    ...tried.length ? [{ id: "again", ask: `What's different from ${tried.slice(0, 2).map((e) => `#${e.number}`).join(" and ")}?`, hint: "Somebody tried this before and it wasn't merged. Read why first." }] : []
  ];
}
var words2 = (t) => t.trim().split(/\s+/).filter(Boolean).length;
var RAN = /`[^`]+`|\b(?:npm|pnpm|yarn|npx|bun|pytest|python3?|go test|cargo|make|tox|gradle|mvn|dotnet|ruby|rspec|vitest|jest|node)\b|\b(?:pass(?:es|ed)?|fail(?:s|ed)?|printed|prints|returns?|exit(?:s|ed)?|error)\b/i;
function stillAsks(id, text, r) {
  if (words2(text) < 6) return "Too short to help. A sentence or two is enough.";
  if (id === "why") {
    const names = namesIn(r), said2 = text.toLowerCase();
    if (names.length && !names.some((n) => said2.includes(n.toLowerCase()) || said2.includes(n.replace(/\.\w+$/, "").toLowerCase()))) return `It could be about any change. Name the code it's about, like ${list(names.slice(0, 2))}.`;
  }
  if (id === "know" && !RAN.test(text)) return "Say what you ran and what it said.";
  return null;
}
var DEEPER = {
  broke: { fits: "It gives a concrete case: what somebody did and what they got.", hollow: "It only says something was broken, wrong or could be better.", say: "It doesn't say what somebody would see. Give one case they could try." },
  why: { fits: "It explains how the old code led to the problem.", hollow: "It says what was changed, not why the old code went wrong.", say: "That says what you changed. What did the old code do that caused it?" },
  know: { fits: "It says what was run or tried and what happened.", hollow: "It claims it works without saying what was run or seen.", say: "Say what you ran and what it said, before and after." },
  again: { fits: "It names a difference from the earlier attempt.", hollow: "It doesn't mention the earlier attempt or what's different.", say: "Say what the earlier attempt did, and what you do instead." }
};
async function understood(all, said2, r, files, jev) {
  const first = all.map((q) => ({ ...q, still: said2[q.id]?.trim() ? stillAsks(q.id, said2[q.id], r) : q.hint })), left = first.filter((q) => q.still === null);
  if (!jev || !left.length) return first;
  const change = files.map((f) => `${f.filename}
${f.patch ?? ""}`).join("\n").slice(0, 24e3);
  const got = await decide(jev, { change }, Object.fromEntries(left.map((q) => [q.id, {
    type: "choice",
    instructions: { question: "Which describes this answer, given by the person who made the change?", asked: q.ask, answer: said2[q.id].slice(0, 2e3) },
    criteria: { fits: DEEPER[q.id].fits, hollow: DEEPER[q.id].hollow, elsewhere: "It describes something the change doesn't do." }
  }]))).catch(() => ({}));
  return first.map((q) => {
    const a = got[q.id];
    if (q.still !== null || a?.type !== "choice" || a.choice === "fits" || (a.probabilities[a.choice] ?? 0) < 0.75) return q;
    return { ...q, still: a.choice === "hollow" ? DEEPER[q.id].say : "That doesn't seem to match the change. Read the diff again, then say it in your words." };
  });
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
var COMMENT2 = /^\s*(?:\/\/|#(?!!|\[|include|define|if|endif|pragma)|\*|\/\*)(.*)$/;
var DIRECTIVE = /^(?:eslint|prettier|ts-|@ts|noqa|type:|pylint|mypy|pragma|nolint|go:|\+build|clippy|SPDX|copyright|TODO|FIXME|region|endregion|v8 ignore|istanbul|noinspection|@)/i;
var CATCHES = /^\s*(?:\}?\s*catch\b.*\{?|except\b.*:)\s*(?:#.*|\/\/.*)?$/;
var MOST2 = { comment: 14, hides: 8, unrelated: 10, rule: 8 };
var YES = 0.7;
function toAsk(files, said2, rules = []) {
  const code = files.filter((f) => familyOf(f.filename) && !isAside(f.filename)), { lines, hunks } = addedIn(code), out = [];
  const near = (i, n) => lines.slice(i, i + n).filter((l) => l.path === lines[i].path && l.hunk === lines[i].hunk).map((l) => l.text).join("\n");
  const put = (kind, at, text, say, q) => {
    if (out.filter((o) => o.kind === kind).length < MOST2[kind]) out.push({ kind, path: at.path, line: at.line, text: text.trim().slice(0, 160), say, q });
  };
  lines.forEach((l, i) => {
    const words3 = COMMENT2.exec(l.text)?.[1]?.slice(0, 2e3).trim().replace(/\*\/$/, "").trimEnd();
    const before = lines[i - 1], next = lines[i + 1], alone = (o) => !o || o.path !== l.path || Math.abs(o.line - l.line) > 1 || !COMMENT2.test(o.text);
    if (words3 && !DIRECTIVE.test(words3) && words3.split(/\s+/).length > 1 && words3.length < 90 && alone(before) && alone(next) && next?.line === l.line + 1 && next.path === l.path && next.text.trim())
      put("comment", l, l.text, "The comment says what the next line already says. Say why, or drop it.", {
        type: "noul",
        instructions: { question: "Does the comment only repeat what the code under it says, without giving a reason, a limit or anything a reader couldn't see from the code?", comment: words3, code: near(i + 1, 4) },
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
var RULE = /\b(?:must|should|shall|always|never|avoid|prefer|do not|don't|please (?:use|avoid|keep|don't)|required?|instead of)\b/i;
var ABOUT_CODE = /\b(?:comments?|docstrings?|types?|typed|imports?|exceptions?|errors?|names?|naming|variables?|functions?|class(?:es)?|tests?|assert\w*|lines?|indent\w*|quotes?|style|format\w*|logging|print|dependenc(?:y|ies)|public API|backwards?|deprecat\w*|refactor\w*|unrelated|one (?:change|thing|fix))\b/i;
function codeRules(guides) {
  const out = [];
  for (const g of guides) {
    let fenced = false;
    g.text.split("\n").forEach((raw, i) => {
      if (/^\s*(?:```|~~~)/.test(raw)) {
        fenced = !fenced;
        return;
      }
      const text = raw.replace(/^\s*(?:[-*+>]|\d+[.)])\s+/, "").replace(/[*`_]/g, "").trim();
      if (!fenced && text.length > 25 && text.length < 260 && !/^#|^\||https?:\/\/\S+$/.test(text) && RULE.test(text) && ABOUT_CODE.test(text)) out.push({ text, path: g.path, line: i + 1 });
    });
  }
  return out.slice(0, MOST2.rule);
}

// mcp/src/review.ts
function clashes(git, from) {
  let mine = "HEAD";
  try {
    mine = git("-c", "user.name=intellirag", "-c", "user.email=intellirag@localhost", "stash", "create").trim() || "HEAD";
  } catch {
  }
  try {
    git("merge-tree", "--write-tree", "--name-only", "--no-messages", "-z", from, mine);
    return [];
  } catch (e) {
    const x = e;
    return x.status === 1 && x.stdout ? x.stdout.split("\0").slice(1).filter(Boolean) : null;
  }
}
var remark = (r) => `${r.path}:${r.line}  ${r.text ? `${r.text}
    ` : ""}${r.say}${r.likely === void 0 ? "" : ` (${Math.round(r.likely * 100)}% likely)`}`;
var NAME = { secret: "A KEY", conflict: "CONFLICT MARKER", leftover: "LEFT IN" };
function changeIn(path, base3) {
  const run2 = (cwd, ...a) => execFileSync("git", ["-c", "core.fsmonitor=false", ...a], { cwd, encoding: "utf8", maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "pipe"] });
  const root = mcpRoot(), at = insideRoot(path, root);
  let dir;
  if (!at) throw new Error(`check_changes reads only inside ${root}. "${path}" resolves outside it. Set INTELLIRAG_MCP_ROOT to the tree this server should read.`);
  try {
    dir = run2(at, "rev-parse", "--show-toplevel").trim();
  } catch {
    throw new Error(`${path} isn't in a git repository.`);
  }
  if (!insideRoot(dir, root)) throw new Error(`check_changes reads only inside ${root}, and this repository starts above it at ${dir}. Set INTELLIRAG_MCP_ROOT to that folder.`);
  const git = (...a) => run2(dir, ...a), first = (...tries) => {
    for (const t of tries) try {
      return git("rev-parse", "--verify", "-q", "--end-of-options", `${t}^{commit}`).trim();
    } catch {
    }
    return null;
  };
  const from = base3 ? first(base3) : first("origin/HEAD", "origin/main", "origin/master", "main", "master");
  if (!from) throw new Error(base3 ? `No branch or commit "${base3}".` : "Couldn't tell which branch to compare with. Pass base.");
  let fork = from;
  try {
    fork = git("merge-base", from, "HEAD").trim();
  } catch {
  }
  const list2 = (...a) => git("-c", "core.quotePath=false", ...a, "-z").split("\0").filter(Boolean), added = list2("ls-files", "--others", "--exclude-standard");
  const read2 = (p) => {
    try {
      const s = lstatSync(join3(dir, p));
      return s.isFile() && s.size <= 2 << 20 ? readFileSync3(join3(dir, p), "utf8") : null;
    } catch {
      return null;
    }
  };
  const files = git("-c", "core.quotePath=false", "diff", "-M", "--no-color", "--no-ext-diff", "--no-textconv", "--src-prefix=a/", "--dst-prefix=b/", fork).split(/^diff --git /m).slice(1).map((d) => ({ filename: (/^\+\+\+ b\/(.*?)\t?$/m.exec(d) ?? /^--- a\/(.*?)\t?$/m.exec(d))?.[1] ?? "", status: "modified", patch: d.includes("\n@@") ? d.slice(d.indexOf("\n@@") + 1) : null, additions: 0, deletions: 0 }));
  for (const p of added) if (familyOf(p)) {
    const t = read2(p);
    if (t !== null) files.push({ filename: p, status: "added", patch: `@@ -0,0 +1 @@
${t.split("\n").map((l) => `+${l}`).join("\n")}`, additions: 0, deletions: 0 });
  }
  return { git, from, fork, files, list: list2, added, read: read2 };
}
async function checkChanges(path, base3, about = "") {
  const { git, from, fork, files, list: list2, added, read: read2 } = changeIn(path, base3);
  if (!files.length) return { text: "Nothing has changed since the base.", data: { changed: 0, left: [], twins: [] } };
  const reader = new RepoReader(asked(files), files.map((f) => f.filename));
  for (const p of /* @__PURE__ */ new Set([...list2("ls-files"), ...added])) if (reader.wants(p, 0)) {
    const t = read2(p);
    if (t !== null) reader.look(p, t);
  }
  const a = reader.answer(null), sure = certain(files), clash = clashes(git, from), coded = files.some((f) => familyOf(f.filename));
  const found = [
    ...clash?.length ? [`WON'T MERGE: ${clash.join(", ")} changed on both sides. Bring the main branch in and settle it first. (Compared with the copy of it here, so fetch if it's old.)`] : [],
    ...sure.map((r) => `${NAME[r.kind]}: ${remark(r)}`),
    ...around(a)
  ];
  const jev = jevFrom(process.env), said2 = [about, git("log", "--format=%B", `${fork}..HEAD`)].join("\n").trim();
  let look = [], more = "";
  if (jev) try {
    const guides = list2("ls-files").filter((p) => /^(?:\.github\/|docs\/)?(?:contributing|styleguide|style_guide)\.(?:md|rst|txt)$/i.test(p)).slice(0, 2).flatMap((p) => {
      const text2 = read2(p);
      return text2 ? [{ path: p, text: text2 }] : [];
    });
    const r = await secondLook(jev, files, said2, codeRules(guides));
    look = r.remarks;
    more = look.length ? `A second look, by ${jev.model ?? JEV_MODEL}. These are guesses with a place to check, so read each one before you change anything:
${look.map((x) => `- ${remark(x)}`).join("\n")}` : `A second look by ${jev.model ?? JEV_MODEL} asked ${r.asked} ${r.asked === 1 ? "question" : "questions"} about comments, swallowed errors, unrelated edits and the project's own rules. Nothing stood out.`;
  } catch (e) {
    more = `The second look didn't happen. ${e instanceof JevError ? e.message : "Something went wrong."} The rest of this doesn't depend on it.`;
  }
  const text = [found.length ? `${found.join("\n\n")}

Fix or explain each before opening a pull request. ${LIMITS2}` : coded ? `Checked ${files.length} changed ${files.length === 1 ? "file" : "files"} against ${a.files} in the repository. Nothing outside the change calls a function it removed or changed, and no function it adds shares a name with one already here.${clash ? " It merges cleanly with the main branch as it is here." : ""} ${LIMITS2}` : "The change has no Python, JavaScript, TypeScript, Go or Rust, so there was nothing to check.", more].filter(Boolean).join("\n\n");
  return { text, data: { changed: files.length, files: a.files, left: a.left, twins: a.twins, conflicts: clash, sure, look } };
}
async function explainChange(path, base3, said2) {
  const { files } = changeIn(path, base3);
  if (!files.length) return { text: "Nothing has changed since the base, so there's nothing to explain yet.", data: { ready: false } };
  const lines = { code: 0, tests: 0, docs: 0, made: 0 };
  for (const f of files) lines[kindOf2(f.filename)] += (f.patch ?? "").split("\n").filter((l) => /^[+-](?![+-]{2})/.test(l)).length;
  const r = { asked: asked(files), touched: files.map((f) => f.filename), lines, earlier: null }, all = asks(r);
  const open = await understood(all, said2, r, files, jevFrom(process.env)), ready = open.every((o) => o.still === null);
  const text = [
    ...open.map((o) => `${o.still === null ? "OK" : said2[o.id]?.trim() ? "NOT YET" : "ASK"}: ${o.ask}
  ${o.still ?? said2[o.id].trim()}`),
    ready ? "Every answer points at this change. Use their words as the pull request's description. Don't rewrite them." : "Put these to the person who will send it, in this order, and wait. Don't answer for them, and don't suggest an answer: a maintainer will ask them the same things. If they don't know, open the code with them at the line it's about and ask what they see."
  ].join("\n\n");
  return { text, data: { ready, questions: open } };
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
  const r = { ...pull, around: near }, { text, ask: ask2 } = reviewText(r, why);
  const { asked: _names, ...rest } = r;
  return { text, data: { ...rest, around: near && { files: near.files, left: near.left, twins: near.twins }, questions: ask2 } };
}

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
var ago = (days) => days === 0 ? "today" : days === 1 ? "yesterday" : days < 60 ? `${days} days ago` : days < 730 ? `${Math.round(days / 30)} months ago` : `${Math.floor(days / 365)} years ago`;
function whoHasIt(claims2) {
  const last = claims2[0];
  if (!last) return null;
  const who = last.by ?? "Someone", more = claims2.length > 1 ? ` ${claims2.length} people have asked in all.` : "";
  if (last.days === null) return { held: true, say: "Someone in the thread said they're working on it." };
  if (last.given && isLive(last)) return { held: true, say: last.offered ? `A maintainer offered this to ${who} ${ago(last.days)}. If they don't answer, ask in the thread if you can have it.` : `The project gave this to ${who} ${ago(last.days)}.` };
  return isLive(last) ? { held: true, say: `${who} asked to take this and last wrote here ${ago(last.days)}.${more}` } : { held: false, say: `${who} asked to take this and last wrote here ${ago(last.days)}.${more} Ask in the thread if it's free before you start.` };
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
var MACHINE = /^(?:\W|\d)*(?:(?:system|environment|env|platform|version|package|debug)\s?(?:info(?:rmation)?|details|report)?|versions?|your environment|(?:output of )?`?(?:pip (?:freeze|list)|npm (?:ls|list)|conda (?:list|info)|[\w.]*show_versions).*|dependenc(?:y|ies)|operating system|os)\W*$/i;
var isMachine = (code) => /^\s*\{[\s\S]*\}\s*$/.test(code) && (code.match(/"(?:\w*_)?version"\s*:/g) ?? []).length >= 3;
var typed = (code) => typedIn(code) || beforeError(code);
var beforeError = (code) => {
  const head = code.split(/^Traceback \(most recent call last\)/m);
  return head.length > 1 && /^(?:import|from)\s+\w/m.test(head[0]) ? beforePrinted(head[0]) : "";
};
var PYTHON = /^(?:[@#"')\]}]|(?:import|from|def|class|if|elif|else|for|while|with|try|except|finally|return|raise|assert|async|await|print|del|global|nonlocal|pass|break|continue|yield|match|case)\b|\(.*\)\.\w+\(|(?!(?:tensor|array)\()[A-Za-z_][\w.]*(?:\(|\[|\s*:[^=\n]+=)|[A-Za-z_][\w.[\]'"]*(?:\s*,\s*\*?[A-Za-z_][\w.]*)*\s*(?:[-+*/%|&^@]|\/\/|\*\*|<<|>>)?=(?!=))/;
var VALUE = /^(?:[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)+|[\w.()[\]'"]+(?:\s*(?:\*\*|\/\/|[+*/%@]|[<>=!]=|[<>]|\s-\s)\s*[\w.()[\]'"]+)+)(?:\s+#.*)?$/;
var beforePrinted = (script) => {
  const lines = script.trimEnd().split("\n");
  const isCode = (l) => PYTHON.test(l) || VALUE.test(l);
  while (lines.length && !isCode(lines.at(-1).trim())) lines.pop();
  return lines.join("\n").trim();
};
var typedIn = (code) => code.split("\n").filter((l) => /^(?:>>>|\.\.\.)(?: |$)/.test(l)).map((l) => l.slice(4)).join("\n").trim();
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
    const under2 = [...body.slice(0, m.index).matchAll(/^\s{0,3}(?:#{1,6}\s+|\*\*)([^\n]+)/gm)].pop()?.[1] ?? "";
    const printed = isProgramOutput(code) || !m[1].trim() && /^(?:\W|\d)*(?:observed|actual|current|output|logs?|stack ?trace|error|what happen)/i.test(under2) || !m[1].trim() && /\b(?:output|prints?|printed|result|logs?)\b[^\n]*:\W*$/i.test(before);
    const first = Boolean(stepsText?.includes(code));
    const machine = !first && (isMachine(code) || MACHINE.test(under2));
    const quoted = FROM_FILE.test(code.split("\n")[0]) || !first && EXPLAINS.test(under2);
    return { code, printed, quoted, first, machine };
  }).filter((b) => b.code && !b.machine);
  const outputs = blocks.filter((b) => b.printed && !b.quoted).map((b) => b.code);
  const codeBlocks = blocks.map((b) => b.printed && typed(b.code) ? { ...b, code: typed(b.code), printed: false } : b).filter((b) => !b.printed && !b.quoted).sort((a, b) => Number(b.first) - Number(a.first)).map((b) => b.code);
  const steps = stepsText ? stepsText.replace(/```[\s\S]*?(?:```|$)/g, "").split("\n").map((l) => l.match(/^\s*(?:\d+[.)]|[-*])\s+(.+)/)?.[1]?.trim()).filter((s) => Boolean(s)) : [];
  const words3 = stepsText?.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() ?? "";
  const told = !steps.length && !stepsText?.includes("```") && words3.length >= 20 && !/^_?no response_?$/i.test(words3) ? words3 : null;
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
function shippedFix(issue) {
  const bodies = issue.commentBodies ?? [];
  for (let i = bodies.length - 1; i >= 0; i--) {
    const body = bodies[i].replace(/```[\s\S]*?```/g, " ").replace(/^>.*$/gm, " ");
    if (STILL_BROKEN.test(body)) return null;
    if (!issue.byMaintainer?.[i]) continue;
    const said2 = body.replace(/\n(?!\s*\n)/g, " ").split(/(?<=[.!?:])\s+|\n+/).find((s) => SHIPPED.test(s) && !NOT_YET.test(s));
    if (said2) {
      const quote2 = said2.trim().replace(/\s+/g, " ");
      return quote2.length > 280 ? `${quote2.slice(0, 279).trimEnd()}\u2026` : quote2;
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
function saidGone(issue) {
  const bodies = issue.commentBodies ?? [];
  for (let i = bodies.length - 1; i >= 0; i--) {
    const body = bodies[i].replace(/```[\s\S]*?```/g, " ").replace(/^>.*$/gm, " ").replace(/\[([^\]\n]+)\]\([^)\s]*\)/g, "$1").replace(/https:\/\/github\.com\/\S+\/commit\//g, "").replace(/[\u2018\u2019]/g, "'");
    if (STILL_BROKEN.test(body) || /(?<!not )\b(?:can|able to) reproduce\b/i.test(body)) return null;
    const said2 = body.replace(/\n(?!\s*\n)/g, " ").split(/(?<=[.!?])\s+|\n+/).find((s) => CHECKED.test(s) && !/\b(?:if|until|unless|should|would|whether|broken?|breaks?|regress\w*|stopped|errors?)\b|\?\s*$/i.test(s));
    if (said2) {
      const quote2 = said2.trim().replace(/\s+/g, " ");
      return quote2.length > 240 ? `${quote2.slice(0, 239).trimEnd()}\u2026` : quote2;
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
function goingAway(issue) {
  const bodies = issue.commentBodies ?? [];
  for (let i = bodies.length - 1; i >= 0; i--) {
    if (!issue.byMaintainer?.[i]) continue;
    const body = bodies[i].replace(/```[\s\S]*?```/g, " ").replace(/^>.*$/gm, " ");
    if (WANTED.test(body)) return null;
    const said2 = body.replace(/\n(?!\s*\n)/g, " ").split(/(?<=[.!?:])\s+|\n+/).find((s) => GONE.test(s) && !NOT_GONE.test(s));
    if (said2) {
      const quote2 = said2.trim().replace(/\s+/g, " ");
      return quote2.length > 280 ? `${quote2.slice(0, 279).trimEnd()}\u2026` : quote2;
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
  return quote2.length > 200 ? `${quote2.slice(0, 199).trimEnd()}\u2026` : quote2;
}
var LATER = /\b(?:start|begin|do this|work on this|pick this up|land this)\b[^.\n]{0,30}\b(?:after|once|when)\b[^.\n]{0,50}\b(?:merges?|merged|lands?|landed)\b|\bwait (?:for|until) [^.\n]{0,40}\b(?:to )?(?:lands?|landed|merges?|merged)\b|\b(?:blocked|waiting) (?:by|on) (?:PR )?#\d+|\bwill be (?:fixed|resolved|solved|closed|done|gone) (?:when|once|after|by|in|with)\b[^.\n]{0,40}#\d+/i;
function waitsFor(issue, open) {
  const text = (issue.body ?? "").replace(/```[\s\S]*?```/g, " ").replace(/<!--[\s\S]*?-->/g, " ");
  for (const block of text.split(/\n\s*\n|\n(?=\s*[-*] )/)) {
    const said2 = block.replace(/\s+/g, " ").split(/(?<=[.!?])\s+(?=[A-Z#])/).find((t) => LATER.test(t));
    if (!said2) continue;
    const on = [...(/#\d/.test(said2) ? said2 : block).matchAll(/#(\d+)\b/g)].map((m) => Number(m[1])).find((n) => n !== issue.number && open.has(n));
    if (on) return `It has to wait for #${on}, which is still open. The issue says: \u201C${said2.replace(/^[\s*-]+/, "").trim().slice(0, 240)}\u201D`;
  }
  return null;
}
var UMBRELLA = /^\W*(?:epic|umbrella|tracking(?: issue)?)\s*[\]):|–-]|^\W*(?:tracking|meta)[ -]issue\b|^\W*\[meta\]|[([]\s*(?:epic|umbrella|tracking issue)\s*[)\]]\s*$/i;
var SCOPE = /^\w+(?:\([^)]*\))?!?:\s*/;
var INDEX = /^\W*(?:start here(?=\s*(?:[:|–—(-]|with\b|$))|(?:list of |a list of )?good first (?:issues|contributions|tasks)|(?:contributor|contribution) (?:guide|index|board|roadmap)|roadmap)(?![\w'])/i;
var UMBRELLA_LABEL = /^(?:[\w-]+[/:]\s*)?(?:epic|umbrella|(?:tracking|meta)(?:[ -]issue)?)(?:\s*\/.*)?$/i;
var ROBOT = /^dependency dashboard\b|\bCVE-\d{4}-\d+|\bvulnerabilit(?:y|ies) (?:detected|found|report)|\bsecurity (?:alert|scan)\b/i;
function notOneTask(issue) {
  const title = issue.title.replace(SCOPE, "");
  if (UMBRELLA.test(title) || UMBRELLA.test(issue.title) || INDEX.test(title) || issue.labels.some((l) => UMBRELLA_LABEL.test(l))) return "It collects smaller issues rather than being one. Open it to find a piece nobody has taken.";
  return /\[bot\]$/.test(issue.author) && ROBOT.test(issue.title) ? "A scanner filed this, not a person. Maintainers usually handle these themselves." : null;
}
function issueKind(issue) {
  const said2 = TITLE_KIND.find(([re]) => re.test(issue.title))?.[1];
  if (said2) return said2;
  if (issue.labels.some((l) => BUG_LABEL.test(l))) return "bug";
  if (issue.labels.some((l) => FEATURE_LABEL.test(l))) return "feature";
  if (/\b(bug|crash(?:es|ed)?|regression|throws|fails?|broken|incorrect|wrong)\b/i.test(issue.title)) return "bug";
  return issue.labels.some((l) => DOCS_LABEL.test(l)) ? "docs" : "unclear";
}
var plainTitle = (title) => TITLE_KIND.reduce((t, [re]) => t.replace(re, ""), title).trim() || title;
var TRY_TITLE = /^(?:\w+(?:\([^)]*\))?:\s*)?(?:try|test|verify|run|check)\b.*\b(?:real|live|physical)\s+(?:[\w.-]+\s+){0,4}?(?:sessions?|machines?|devices?|computers?|phones?|exports?|accounts?|clusters?|hardware|tool calls?)\b/i;
var NO_CODE = /\bno code (?:changes? )?(?:is |are )?(?:needed|required|necessary)\b/i;
var asksToTry = (issue) => TRY_TITLE.test(issue.title) || NO_CODE.test((issue.body ?? "").slice(0, 3e3));
function issueFeatures(issue, now) {
  const labels = issue.labels.join(" ");
  const text = `${issue.title}
${issue.body ?? ""}`;
  const comments = (issue.commentBodies ?? []).join("\n");
  const repro = extractRepro(issue.body);
  const reproQuality = 1 - repro.missing.length / 4;
  const day2 = 864e5;
  const kind = asksToTry(issue) ? "try" : issueKind(issue);
  const thread = (issue.commentBodies ?? []).map((body, i) => ({ body, author: issue.commentAuthors?.[i], at: issue.commentDates?.[i], maintainer: issue.byMaintainer?.[i] }));
  const claims2 = claimsOn(thread, now), taker = whoHasIt(claims2);
  return {
    kind,
    isBug: kind === "bug",
    friendlyLabel: FRIENDLY_LABEL.test(labels),
    blocked: BLOCKED_LABEL.test(labels),
    claimed: issue.assignees.length > 0 || Boolean(taker?.held),
    taker: taker?.say ?? null,
    askers: claims2.length,
    reporterHas: reporterHasIt(issue.body),
    reporterOffers: offersFix(issue.body) || thread.some((c) => c.author === issue.author && offersFix(c.body)),
    likelyHasFix: LINKED_FIX.test(comments) || LINKED_FIX.test(text),
    shipped: shippedFix(issue),
    checked: saidGone(issue),
    going: goingAway(issue),
    ageDays: Math.max(0, Math.round((now.getTime() - Date.parse(issue.createdAt)) / day2)),
    idleDays: Math.max(0, Math.round((now.getTime() - Date.parse(issue.updatedAt)) / day2)),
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
var SAME2 = [["docs", "doc", "documentation"], ["perf", "performance", "slow", "speed"], ["tests", "test", "testing"], ["types", "typing", "typed"], ["a11y", "accessibility"], ["i18n", "translation", "localization"], ["ci", "build"], ["windows", "win32"], ["macos", "mac", "osx"]];
function rankIssues(issues, profile, repoLanguages, now = /* @__PURE__ */ new Date(), first = false, likes = "") {
  const personLang = normalise(profile?.languages ?? {});
  const repoLang = normalise(repoLanguages);
  const languageFit = Object.keys(repoLang).reduce((s, l) => s + Math.min(repoLang[l], personLang[l] ?? 0), 0);
  const topRepoLang = Object.entries(repoLang).sort((a, b) => b[1] - a[1])[0]?.[0];
  const history = profile?.mergedPrTitles ?? [];
  const historyIndex = history.length ? new BM25Index(history.map((t, i) => ({ id: String(i), text: t }))) : null;
  const newcomer = first || profile !== null && profile.mergedPrCount < 3;
  const experience = Math.min(1, (profile?.mergedPrCount ?? 0) / 20);
  const liked = [...new Set(contentTokens(likes))].slice(0, 12), means = (w) => SAME2.find((s) => s.some((x) => contentTokens(x).includes(w)))?.flatMap((x) => contentTokens(x)) ?? [w];
  const scored = issues.map((issue) => {
    const f = issueFeatures(issue, now);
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
      const beginner = issue.labels.some((l) => BEGINNER_LABEL.test(l));
      score += (newcomer && beginner ? 1.6 : 0.8) * (1 - experience);
      reasons.push({ sign: "+", text: `Labelled ${issue.labels.find((l) => BEGINNER_LABEL.test(l)) ?? issue.labels.find((l) => FRIENDLY_LABEL.test(l))}, so maintainers expect outside help.`, about: "work" });
    }
    if (newcomer && issue.labels.some((l) => HARD_LABEL.test(l))) {
      score -= 2;
      reasons.push({ sign: "-", text: `Labelled ${issue.labels.find((l) => HARD_LABEL.test(l))}; not one to start with.`, about: "work" });
    }
    const reproduces = f.kind === "bug" || f.kind === "unclear";
    score += 1.2 * (reproduces ? f.reproQuality : 0.5);
    if (reproduces && f.reproQuality >= 0.75) reasons.push({ sign: "+", text: "The report already has enough to reproduce it.", about: "work" });
    else if (reproduces && f.repro.missing.length) reasons.push({ sign: "-", text: `The report is missing ${f.repro.missing[0]}.`, about: "work" });
    if (liked.length) {
      const named = new Set(contentTokens(`${issue.title} ${issue.labels.join(" ")}`)), spoken = new Set(contentTokens((issue.body ?? "").slice(0, 4e3)));
      if (!/\b(?:types|typing|typed)\b|\btype[- ](?:hint|annotation|check|stub)|mypy|pyright/i.test(`${issue.title} ${issue.labels.join(" ")}`)) {
        named.delete("type");
      }
      const strong = liked.filter((w) => means(w).some((x) => named.has(x))), weak = liked.filter((w) => !strong.includes(w) && spoken.has(w));
      score += Math.min(4, 3 * strong.length + 0.7 * weak.length);
      const own2 = (w) => likes.split(/[^\w#+.-]+/).find((x) => contentTokens(x).includes(w)) ?? w;
      if (strong.length || weak.length) reasons.push({ sign: "+", text: `You asked for ${(strong.length ? strong : weak).slice(0, 3).map((w) => `\u201C${own2(w)}\u201D`).join(" and ")}, and ${strong.length ? "its title or labels say so" : "the report mentions it"}.`, about: "fit" });
    }
    if (profile) {
      score += 1.5 * languageFit;
      if (topRepoLang && (personLang[topRepoLang] ?? 0) > 0.05) {
        reasons.push({ sign: "+", text: `Most of this repo is ${topRepoLang}, which you write regularly.`, about: "fit" });
      } else if (topRepoLang) {
        reasons.push({ sign: "-", text: `Most of this repo is ${topRepoLang}, which isn't in your recent work.`, about: "fit" });
      }
      if (historyIndex) {
        const hits = historyIndex.search(`${issue.title} ${issue.labels.join(" ")}`, 1);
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
    if (issue.comments >= 1 && issue.comments <= 8) score += 0.3;
    if (issue.comments > 20) {
      score -= 0.5;
      reasons.push({ sign: "-", text: `${issue.comments} comments: likely contested or design-heavy.`, about: "work" });
    }
    if (f.reporterOffers && !f.reporterHas && !issue.openFix) {
      score -= 0.8;
      reasons.push({ sign: "-", text: "The reporter says they can send the fix themselves; ask in the thread before you start.", about: "free" });
    }
    let pickable = true;
    const blockers = [];
    if (f.claimed) {
      pickable = false;
      blockers.push({ sign: "-", text: issue.assignees.length ? `Assigned to ${issue.assignees.join(", ")}.` : f.taker, about: "free" });
    } else if (f.taker) {
      score -= 0.3 * Math.min(4, f.askers) + (f.askers > 2 ? 0.8 : 0);
      reasons.push({ sign: "-", text: f.taker, about: "free" });
    }
    if (REPORTING.test(issue.title)) {
      score -= 2;
      reasons.push({ sign: "-", text: "It's about how a security report is handled, which only the maintainers can change.", about: "work" });
    }
    if (issue.openFix) {
      pickable = false;
      blockers.push({ sign: "-", text: issue.openFix.count > 1 ? `${issue.openFix.count} pull requests are already open for it, the newest #${issue.openFix.number}. Testing one of those helps more than another fix.` : `Pull request #${issue.openFix.number} is already open for it. Reviewing or testing that one helps more than a second fix.`, about: "free" });
    } else if (f.shipped) {
      pickable = false;
      blockers.push({ sign: "-", text: `A maintainer says it's already fixed: \u201C${f.shipped}\u201D Testing that on your machine and saying what you see is the help it needs.`, about: "free" });
    } else if (f.going) {
      pickable = false;
      blockers.push({ sign: "-", text: `A maintainer says this is going away or isn't wanted: \u201C${f.going}\u201D Ask in the thread if there is still something to do.`, about: "free" });
    } else if (f.likelyHasFix) {
      pickable = false;
      blockers.push({ sign: "-", text: "The thread points at a pull request that may already fix it.", about: "free" });
    }
    if (f.checked && !f.shipped && !issue.openFix) {
      score -= 2;
      blockers.push({ sign: "-", text: `Somebody in the thread checked and says it's gone: \u201C${f.checked}\u201D Run it yourself first. If they're right, saying so in the thread is the help it needs.`, about: "free" });
    }
    if (f.reporterHas && !issue.openFix && !f.shipped) {
      const quiet = f.idleDays > CLAIM_DAYS;
      if (quiet) score -= 0.8;
      else pickable = false;
      blockers.push({ sign: "-", text: quiet ? `The person who reported it said \u201C${f.reporterHas}\u201D, and it's been quiet for ${f.idleDays} days. Ask in the thread if it's free.` : `The person who reported it is already on it: \u201C${f.reporterHas}\u201D Offer to test their fix instead.`, about: "free" });
    }
    if (issue.tried?.length && !issue.openFix) {
      const people = new Set(issue.tried.map((a) => a.by)).size, last = issue.tried.slice(0, 3).map((a) => `#${a.number}`);
      score -= people > 1 ? 1 : 0.5;
      blockers.push({ sign: "-", text: `${people > 1 ? `${people} people have` : "Someone has"} tried this and it wasn't merged. Before you start, read why ${last.length > 1 ? `${last.slice(0, -1).join(", ")} and ${last.at(-1)} were` : `${last[0]} was`} closed.`, about: "free" });
    }
    if (issue.landed?.length && !issue.openFix) {
      const [l] = issue.landed;
      reasons.push({ sign: "+", text: `#${l.number} by ${l.by} did part of this and was merged${issue.landed.length > 1 ? `, and so were ${issue.landed.length - 1} more` : ""}. See what is left, and send one small piece like that one.`, about: "free" });
    }
    if (issue.mentionedBy && !issue.openFix) {
      score -= 0.6;
      reasons.push({ sign: "-", text: `Pull request #${issue.mentionedBy.number} names this issue without saying it fixes it. Read that one first.`, about: "free" });
    }
    if (issue.askFirst) {
      score -= 1;
      reasons.push({ sign: "-", text: issue.askFirst, about: "free" });
    }
    const many2 = notOneTask(issue);
    if (many2) {
      pickable = false;
      blockers.push({ sign: "-", text: many2, about: "free" });
    }
    if (issue.waits) {
      pickable = false;
      blockers.push({ sign: "-", text: issue.waits, about: "free" });
    }
    if (issue.barred) {
      pickable = false;
      blockers.push({ sign: "-", text: issue.barred, about: "free" });
    }
    if (f.kind === "question") {
      pickable = false;
      blockers.push({ sign: "-", text: "It's a question. Answering it in the thread helps; there's no fix to write yet.", about: "free" });
    }
    if (f.blocked) {
      pickable = false;
      blockers.push({ sign: "-", text: `Labelled ${issue.labels.find((l) => BLOCKED_LABEL.test(l))}.`, about: "free" });
    }
    return { issue, features: f, score: Math.round(score * 100) / 100, reasons: [...blockers, ...reasons], pickable };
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
function locateFiles(issue, files, limit = 5, project = "") {
  const title = plainTitle(issue.title), text = `${title}
${(issue.body ?? "").replace(TICKED, "")}`;
  const leads = /* @__PURE__ */ new Map(), aboutPages = issueKind({ title: issue.title, labels: issue.labels ?? [] }) === "docs";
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
      const base3 = f.split("/").pop().replace(/\.\w+$/, "").toLowerCase().replace(/[-_]/g, "");
      return base3 === sym.replace(/[-_]/g, "") && !isTestPath(f);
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
      const base3 = hit.id.split("/").pop().replace(/\.\w+$/, "");
      const baseTerms = contentTokens(base3.replace(/[_.-]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2"));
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
  const base3 = NAMELESS.test(own2) ? folder : own2;
  const byName = tests.filter((t) => {
    const tb = t.split("/").pop().toLowerCase();
    return tb.includes(base3) && base3.length >= 3;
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
  const quote2 = rest.length > 500 ? `${rest.slice(0, 499).trimEnd()}\u2026` : rest;
  if (!link) return `The reporter says how in their own words: \u201C${quote2}\u201D`;
  return `The reporter made an example that shows it: ${link}
Open it and look for what the issue describes.${quote2.length >= 20 ? ` They add: \u201C${quote2}\u201D` : ""}`;
}
function wholeLines(code, max) {
  if (code.length <= max) return code;
  const cut = code.slice(0, max), at = cut.lastIndexOf("\n");
  return `${at > 0 ? cut.slice(0, at) : cut}
\u2026the rest is in the issue`;
}
function buildGuide(scored, leads, files, testCommand2) {
  const { issue, features } = scored;
  const r = features.repro;
  const steps = [];
  const primary = leads[0];
  const testFile = primary ? suggestTestFile(primary.path, files) : null;
  if (issue.askFirst) steps.push({ title: "Ask for it first", detail: `${issue.askFirst} Comment with what's wrong, the change you'd make and the test you'd add, ask to be assigned, and wait for a yes.`, evidence: "repo" });
  if (features.kind === "try") return [
    ...steps,
    { title: "Check you have what it needs", detail: `The title says it: \u201C${issue.title.replace(SCOPE, "")}\u201D. If you don't have that, pick another one.`, evidence: "issue" },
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
    { title: "Send it", detail: `Open a PR that says "Fixes #${issue.number}" and shows the page before and after.`, evidence: "issue" }
  ];
  const wanted = issue.labels.find((l) => FRIENDLY_LABEL.test(l));
  if (features.kind === "feature" && !issue.askFirst) steps.push(wanted ? { title: "Say how you'd do it", detail: `It's labelled ${wanted}, so help is welcome. Describe your approach in the thread first, in two or three sentences.`, evidence: "issue" } : { title: "Ask before you build", detail: "No label says the maintainers want this, so read the thread. If nobody has agreed yet, say in the thread what you'd add and how it would be used, and wait for a yes.", evidence: "missing" });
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
      detail: `Do only what was agreed in the thread, run the full suite, and open a PR that says "Closes #${issue.number}" with an example of the feature in use.`,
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
    detail: `Make the smallest change that turns your test green, run the full suite, and open a PR that says "Fixes #${issue.number}" and shows the test failing before and passing after.`,
    evidence: "issue"
  });
  return steps;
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
function criticalBecause(issue, kind = issueKind(issue)) {
  if (kind === "feature" || kind === "docs" || kind === "question" || kind === "try") return null;
  const urgent = issue.labels.find((l) => URGENT_LABEL.test(l) || SECURITY_LABEL.test(l));
  const title = plain(issue.title);
  const at = harmIn(title);
  if (at >= 0) {
    const [says, harm] = HARM[at], said2 = `the title says \u201C${says.exec(title)[0]}\u201D: it ${harm}.`;
    return { short: harm, because: urgent ? `Labelled ${urgent}, and ${said2}` : said2.replace(/^t/, "T") };
  }
  if (urgent) return { short: `labelled ${urgent}`, because: `Maintainers labelled it ${urgent}.` };
  const back = issue.labels.find((l) => REGRESSION_LABEL.test(l));
  return back ? { short: "worked before and stopped working", because: `Labelled ${back}: it worked before and stopped working.` } : null;
}
var TOP_LABEL = /\b(?:critical|blocker|showstopper|urgent|p?0|s0|security|vulnerability)\b/i;
function weight(issue) {
  const harm = harmIn(plain(issue.title));
  const labels = issue.labels.filter((l) => URGENT_LABEL.test(l) || SECURITY_LABEL.test(l));
  return (labels.some((l) => TOP_LABEL.test(l)) ? 10 : labels.length ? 3.5 : 0) + (harm < 0 ? 0 : HARM.length - harm);
}
var MAP_SIZE = 300;
function issueMap(scored) {
  const newest = scored.length > MAP_SIZE ? [...scored].sort((a, b) => b.issue.updatedAt.localeCompare(a.issue.updatedAt)).slice(0, MAP_SIZE) : [...scored];
  const talk = (i) => (i.reactions ?? 0) * 2 + i.comments;
  return newest.map((s) => ({ s, critical: criticalBecause(s.issue, s.features.kind) })).sort((a, b) => Number(Boolean(b.critical)) - Number(Boolean(a.critical)) || (a.critical && b.critical ? weight(b.s.issue) - weight(a.s.issue) : 0) || talk(b.s.issue) - talk(a.s.issue) || b.s.issue.number - a.s.issue.number).map(({ s: { issue, features, pickable, reasons }, critical }) => ({
    number: issue.number,
    title: issue.title,
    url: issue.url,
    kind: features.kind,
    labels: issue.labels.slice(0, 3),
    comments: issue.comments,
    reactions: issue.reactions ?? 0,
    updatedAt: issue.updatedAt,
    critical,
    wanted: worthOf(issue, features.kind).short,
    held: pickable ? null : reasons[0]?.text ?? null,
    unread: pickable && issue.comments > 0 && issue.commentBodies === void 0
  }));
}

// web/src/lib/rag/issue-worth.ts
var count = (n, one, many2 = `${one}s`) => `${n} ${n === 1 ? one : many2}`;
var day = 864e5;
var ago2 = (days) => days < 1 ? "today" : days === 1 ? "yesterday" : days < 60 ? `${days} days ago` : days < 730 ? `${Math.round(days / 30)} months ago` : `${Math.floor(days / 365)} years ago`;
function worthOf(issue, kind, now = /* @__PURE__ */ new Date()) {
  const critical = criticalBecause(issue, kind), matters = [];
  let short = null;
  const say = (text, few) => {
    matters.push(text);
    short ??= few;
  };
  if (critical) say(critical.because, critical.short);
  if (issue.milestone) say(`Maintainers planned it for ${issue.milestone}, so somebody is waiting for it.`, `planned for ${issue.milestone}`);
  const people = issue.reactions ?? 0;
  if (people > 1) say(`${people} people reacted to it.`, `${people} people reacted`);
  const wrote = new Set((issue.commentAuthors ?? []).filter((a, i) => a !== issue.author && a !== "ghost" && !/\[bot\]$/.test(a) && !issue.byMaintainer?.[i]));
  if (wrote.size > 1) say(`${count(wrote.size, "person", "people")} besides the reporter wrote in the thread.`, `${wrote.size} others wrote in`);
  const last = issue.byMaintainer?.lastIndexOf(true) ?? -1, who = issue.commentAuthors?.[last], at = issue.commentDates?.[last];
  if (last >= 0 && who && who !== issue.author) say(`${who}, who can merge here, answered ${at ? ago2(Math.max(0, Math.floor((now.getTime() - Date.parse(at)) / day))) : "in the thread"}. Read what they want before you start.`, "a maintainer answered");
  if (!matters.length) matters.push(issue.commentBodies === void 0 && issue.comments > 0 ? "Its thread wasn't read, so we can't say who else needs it." : "Nobody but the reporter has asked for it yet. Fine to learn on, but it may wait longer for a review.");
  return { matters, short };
}
function freeOf(p) {
  const said2 = p.reasons.filter((r) => r.about === "free").map((r) => r.text);
  if (!p.pickable) return { answer: "Not right now", why: said2 };
  return said2.length ? { answer: "Ask first", why: said2 } : { answer: "Yes", why: ["No open pull request, nobody assigned, and nobody in the thread has asked for it."] };
}

// web/src/lib/rag/jev-fit.ts
var known = (p) => Boolean(p.likes.trim() || p.languages.length || p.merged.length);
async function fitOf(jev, issue, person) {
  const questions2 = {
    clear: { type: "noul", instructions: "Could a newcomer start on this today with what the issue says, without asking anybody a question first?", criteria: { true: "It says what's wrong or wanted, how to see it, and what should happen instead.", false: "Something they'd need is missing, still being argued about, or left for the maintainers to decide." } },
    size: { type: "choice", instructions: "How much of the project would the smallest good fix touch?", criteria: { small: "One place, a few lines and a test.", medium: "A few files that belong together.", large: "Many files, a new design, or a change other people depend on." } },
    ...known(person) ? { suits: { type: "noul", instructions: "Is this issue close to what `person` has done or says they'd like to do?", criteria: { true: "The same kind of problem, tool or part of a project.", false: "Nothing about them points to it." } } } : {}
  };
  const got = await decide(jev, { issue: { title: issue.title, labels: issue.labels.slice(0, 8), body: (issue.body ?? "").slice(0, 6e3) }, ...known(person) ? { person: { would_like: person.likes.slice(0, 80), languages: person.languages.slice(0, 5), merged_pull_requests: person.merged.slice(0, 12) } } : {} }, questions2);
  const p = (k) => {
    const a = got[k];
    return a?.type === "noul" ? a.noul : null;
  }, size = got.size;
  return { clear: p("clear"), suits: p("suits"), size: size?.type === "choice" ? size.choice : null };
}
var worthOfFit = (f) => (f.suits ?? 0.5) + (f.clear ?? 0.5) + ({ small: 0.3, medium: 0.15, large: 0 }[f.size ?? "medium"] ?? 0);
var pct = (n) => `${Math.round(n * 100)}%`;
function fitSays(f) {
  return [
    f.suits === null ? "" : `${pct(f.suits)} likely to be close to what you do.`,
    f.clear === null ? "" : `${pct(f.clear)} likely to say enough to start today.`,
    f.size ? { small: "Looks like one place and a few lines.", medium: "Looks like a few files.", large: "Looks big. Fine to learn on, slow to get merged." }[f.size] : ""
  ].filter(Boolean);
}

// web/src/lib/rag/scout-text.ts
var under = (title, lines) => lines.length ? `${title}
${lines.map((l) => `  - ${l}`).join("\n")}` : "";
function scoutText(r) {
  const about = (p, a) => p.reasons.filter((x) => x.about === a).map((x) => x.text);
  const text = [
    `${r.repo}: read ${r.considered} open issues. ${r.alreadyBeingFixed} already have a pull request open.`,
    r.welcome ? `How it treats pull requests from outside: ${r.welcome.say}` : "",
    ...r.picks.map((p) => [`${p.pickable ? "FREE" : "NOT FREE"}: #${p.number} ${p.title}
${p.url}`, under("Can they take it?", freeOf(p).why), under("Does it matter?", p.matters), under("Does it suit them?", about(p, "fit")), under("Second opinion from a decision model, a guess", p.fit ? fitSays(p.fit) : []), under("What the work is like", about(p, "work")), under("Where its error stops", p.stop ? [`In ${p.stop.name}, another project: ${p.stop.file}, line ${p.stop.line}. The bug may be there, or this project may be calling it wrong. Check before changing anything here.`] : []), under("Files to open first", p.leads.map((l) => `${l.path} (${l.why})`))].filter(Boolean).join("\n")),
    ...r.notes.filter((n) => !/files are suggested by name only/.test(n)),
    "Let the person choose. Then help them reproduce it and read the code themselves before anybody writes a fix."
  ].filter(Boolean).join("\n\n");
  return text;
}

// web/src/lib/project-facts.ts
var NOT_ITS_OWN = /(?:^|\/)(?:node_modules|bower_components|vendor(?:ed)?|(?:3rd|third)[-_]?part(?:y|ies)|external[\w-]*|extern|deps|submodules|subprojects|dist|build|out|target|testdata|fixtures?|__\w+__|tests?|prototypes?|scripts|tools|test[-_]?suite|specs?|examples?|samples?|demos?|benchmarks?|docs?|website|site|public|static|templates?)\//i;
var base2 = (p) => p.slice(p.lastIndexOf("/") + 1);
var deep = (p) => p.split("/").length - 1;
var LANGS = { py: "Python", pyx: "Cython", ts: "TypeScript", tsx: "TypeScript", mts: "TypeScript", js: "JavaScript", jsx: "JavaScript", mjs: "JavaScript", cjs: "JavaScript", go: "Go", rs: "Rust", c: "C", cc: "C++", cpp: "C++", cxx: "C++", hpp: "C++", hh: "C++", java: "Java", kt: "Kotlin", kts: "Kotlin", rb: "Ruby", php: "PHP", cs: "C#", fs: "F#", swift: "Swift", m: "Objective-C", mm: "Objective-C++", ex: "Elixir", exs: "Elixir", erl: "Erlang", hs: "Haskell", ml: "OCaml", scala: "Scala", clj: "Clojure", lua: "Lua", sh: "Shell", bash: "Shell", zsh: "Shell", fish: "Shell", pl: "Perl", r: "R", jl: "Julia", dart: "Dart", zig: "Zig", nim: "Nim", vue: "Vue", svelte: "Svelte", sc: "SuperCollider", scd: "SuperCollider", css: "CSS", scss: "CSS", html: "HTML", ps1: "PowerShell", cu: "CUDA", metal: "Metal", sol: "Solidity" };
function languages(tree) {
  const qt = tree.some((f) => /\.(?:qrc|ui|qml|pro)$/.test(f.path)), words3 = /(?:^|\/)(?:translations?|ts|i18n|lang(?:uages?)?|locales?)\/(?:.*\/)?[^/]*\.ts$|[_-][a-z]{2,3}(?:[_-][A-Z]{2})?\.ts$/;
  const count2 = (skip) => {
    const by = /* @__PURE__ */ new Map();
    let headers = 0, files = 0;
    for (const f of tree) {
      const ext = /\.(\w+)$/.exec(f.path)?.[1]?.toLowerCase() ?? "";
      if (qt && words3.test(f.path) || skip.test(f.path) || /\.min\.|\.d\.ts$|\bgenerated\b|lock\./i.test(f.path) || (f.size ?? 0) > 1e6) continue;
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
var HOME2 = { Python: /^(?:pyproject\.toml|setup\.(?:py|cfg)|requirements\.txt)$/i, TypeScript: /^package\.json$/i, JavaScript: /^package\.json$/i, Vue: /^package\.json$/i, Svelte: /^package\.json$/i, Go: /^go\.mod$/i, Rust: /^cargo\.toml$/i, "C++": /^(?:cmakelists\.txt|meson\.build|configure\.\w+|conanfile.*|vcpkg\.json)$/i, C: /^(?:cmakelists\.txt|meson\.build|configure\.\w+)$/i, Java: /^(?:pom\.xml|build\.gradle(?:\.kts)?|gradle\.properties)$/i, Kotlin: /^(?:build\.gradle(?:\.kts)?|gradle\.properties|pom\.xml)$/i, Ruby: /\.gemspec$/i, PHP: /^composer\.json$/i, "C#": /\.csproj$|^directory\.build\.props$/i, "F#": /\.fsproj$/i, Swift: /\.podspec$|^package\.swift$/i, Elixir: /^mix\.exs$/i };
var speaks = (p, f) => !deep(f.path) || !/(?:package|composer)\.json$|(?:pyproject|cargo)\.toml$|go\.mod$|pom\.xml$|setup\.py$|cmakelists\.txt$|build\.gradle(?:\.kts)?$/i.test(f.path) || /^(?:src|lib|core|code|source|python|js)\//i.test(f.path) || !!p.repo && f.path.toLowerCase().includes(p.repo.split("/")[1].toLowerCase().replace(/[-_.]?(?:js|py|rs|go)$/, ""));
function inOrder2(p) {
  const main = languages(p.tree).shares.slice(0, 1).map((s) => HOME2[s.name]).filter((r) => !!r), worth = (f) => deep(f.path) * 2 - +main.some((r) => r.test(base2(f.path)));
  return p.files.filter((f) => speaks(p, f)).sort((a, b) => worth(a) - worth(b));
}
var quote = (text) => ({ heading: null, text });
var NUMBER2 = String.raw`v?\d+(?:\.\d+)+(?:[-+.]?[a-z][\w.-]*)?`;
var VERSIONED = [
  [/^package\.json$|^composer\.json$/i, new RegExp(`^(?: {1,4}|\\t)"version"\\s*:\\s*"(${NUMBER2})"`, "m")],
  [/^pyproject\.toml$/i, new RegExp(`^\\[(?:project|tool\\.poetry)\\][^[]*?^version\\s*=\\s*["'](${NUMBER2})["']`, "m")],
  [/^setup\.(?:py|cfg)$/i, new RegExp(`^\\s*version\\s*=\\s*["']?(${NUMBER2})["']?`, "m")],
  [/^cargo\.toml$/i, new RegExp(`^\\[(?:workspace\\.)?package\\](?:(?!^\\[)[\\s\\S])*?^version\\s*=\\s*"(${NUMBER2})"`, "m")],
  [/^cmakelists\.txt$/i, new RegExp(`^\\s*project\\s*\\([^)]*?\\bVERSION\\s+"?(${NUMBER2})`, "im")],
  [/^meson\.build$/i, new RegExp(`^project\\s*\\([^)]*?\\bversion\\s*:\\s*'(${NUMBER2})'`, "m")],
  [/^configure\.(?:ac|in)$/i, new RegExp(`AC_INIT\\s*\\([^,]+,\\s*\\[?\\s*(${NUMBER2})`)],
  [/^gradle\.properties$/i, new RegExp(`^\\s*(?:version|versionName|VERSION_NAME|pluginVersion|projectVersion|modVersion|mod_version|libVersion)\\s*[=:]\\s*(${NUMBER2})`, "m")],
  [/^build\.gradle(?:\.kts)?$/i, new RegExp(`^\\s*(?:project\\.)?version(?:Name)?\\s*=?\\s*["'](${NUMBER2})["']`, "m")],
  [/\.gemspec$|\.podspec$/i, new RegExp(`\\.version\\s*=\\s*["'](${NUMBER2})["']`)],
  [/\.(?:nimble|cabal|rockspec)$/i, new RegExp(`^version\\s*[:=]\\s*["']?(${NUMBER2})`, "im")],
  [/^mix\.exs$/i, new RegExp(`(?:@version\\s+|\\bversion:\\s*)"(${NUMBER2})"`)],
  [/^directory\.build\.props$|\.(?:cs|fs)proj$/i, new RegExp(`<(?:Package|Assembly)?Version(?:Prefix)?>\\s*(${NUMBER2})\\s*<`)],
  [/^(?:_?version|__version__|__about__|__init__)\.py$/i, new RegExp(`^_*version_*\\s*(?::\\s*\\w+\\s*)?=\\s*["'](${NUMBER2})["']`, "im")],
  [/^version\.rb$/i, new RegExp(`\\bVERSION\\s*=\\s*["'](${NUMBER2})["']`)],
  [/^version\.(?:go|ts|js|h|hpp)$/i, new RegExp(`\\bversion\\w*\\b\\W{1,12}(${NUMBER2})`, "i")],
  [/^[\w-]*version[\w-]*(?:\.(?:txt|cmake|properties|props|in|json))?$/i, new RegExp(`^(?:[\\w."' ]*(?:version|[=:])[\\w."' ]*[=: ]\\s*)?["']?(${NUMBER2})["']?`, "im")]
];
var TESTS = /(?:^|[\s;&|(])((?:[A-Z_]+=\S+\s+)*(?:(?:uv run|poetry run|pipenv run|hatch run|bundle exec|python3? -m|npx|vendor\/bin\/|php|\.\/)\s*)*(?:pytest(?=\s*$|\s+[-."']|\s+\S*[/.:])|tox\b|nox\b|unittest|npm (?:run )?test|npm t\b|pnpm (?:run )?test|yarn (?:run )?test|bun (?:run )?test|cargo (?:nextest run|test)|go test|gradlew? (?::?\w+[: ])*(?:test|check)|mvnw? .*\b(?:test|verify)|dotnet test|rake (?:test|spec)|rspec|composer (?:run )?test|phpunit|ctest|meson test|mix test|swift test|xcodebuild .*\btest|busted|bats|make (?:\w+-)?(?:test|check)|just test)(?![\w-]*:)(?:[ \t][^\n]*)?)/;
var BUILDS = /(?:^|[\s;&|(])((?:[A-Z_]+=\S+\s+)*(?:(?:uv|poetry|python3? -m|\.\/)\s*)?(?:cmake\b(?! --version)|cargo build|go build|npm run build|pnpm (?:run )?build|yarn (?:run )?build|gradlew? (?:\w+ )*(?:build|assemble\w*|buildPlugin)|mvnw? .*\b(?:package|install)|dotnet build|meson (?:setup|compile)|ninja\b|bazel build|configure\b|swift build|msbuild|python setup\.py|gem build|make(?=(?: +-(?!C (?:docs?|website|site)\b)\S+(?: [\w./$()][\w./$()-]*)??)*(?: +[A-Z_]+=\S+)*(?: *$| *[|&;>\\]| +(?:all|build(?!\S*(?:image|docs?))|compile|binar|dist\b|bin\b|world\b)))\b)[^\n]*)/;
var COMPILED = /^(?:Go|Rust|C|C\+\+|Java|Kotlin|C#|Swift|Zig|Haskell|OCaml)$/;
function commandOf(p, what) {
  const is = what === "test" ? TESTS : BUILDS, found = [];
  for (const f of inOrder2(p)) {
    const name = base2(f.path), lines = f.text.split("\n");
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
var ASKS3 = [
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
function sentences(f, rank2, onlyAbout) {
  const out = [], rows = f.text.split("\n");
  let heading = "", lead = "", code = false, held3 = [];
  const flush = () => {
    if (!held3.length) return;
    let all = "";
    const at = [];
    for (const h of held3) {
      const t = (all ? " " : "") + h.t;
      for (let i = 0; i < t.length; i++) at.push(h.n);
      all += t;
    }
    let from = 0;
    const item = held3[0].item;
    if (!item) lead = /:[*_\s]*$/.test(all) && NOT.test(all) ? all : "";
    for (const m of [...all.matchAll(/(?<!\b(?:e\.g|i\.e|etc|vs|no|St|Dr))[.!?:](?:["'`*)\]]{0,3})(?=\s+(?:["'`*([_]{0,3}[A-Z0-9]))/g)].map((x) => x.index + x[0].length).concat(all.length)) {
      const t = all.slice(from, m).trim();
      if (/\w{2}/.test(t)) out.push({ text: t, line: at[from + (all.slice(from, m).length - all.slice(from, m).trimStart().length)] ?? held3[0].n, path: f.path, heading, rank: rank2, code: false, ...item && lead ? { lead } : {} });
      from = m;
    }
    held3 = [];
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
      if (l.trim() && about()) out.push({ text: l.trim(), line: i + 1, path: f.path, heading, rank: rank2, code: true });
      return;
    }
    const under2 = /^([=\-~^"'*+#])\1{3,}\s*$/.test(rows[i + 1] ?? "") && /^\S.{1,90}$/.test(l);
    const h = /^\s{0,3}#{1,6}\s+(.+?)\s*#*$/.exec(l)?.[1] ?? /^={1,5} (.+)$/.exec(l)?.[1] ?? (under2 ? l.trim() : void 0);
    if (h) {
      flush();
      heading = h;
      lead = "";
      if (NOT.test(h) && /\b(?:AI|LLMs?)\b/.test(h)) out.push({ text: h, line: i + 1, path: f.path, heading, rank: rank2, code: false });
      return;
    }
    if (!l.trim() || /^([=\-~^"'*+#])\1{3,}\s*$/.test(l.trim()) || /^\s*(?:\.\. |:\w+: |\[[^\]]+\]:\s|\|\s*$)/.test(l)) {
      flush();
      return;
    }
    if (!about()) return;
    const item = /^\s*(?:[-*+]|\d+[.)]|#\.)\s+(?:\[[ xX]\]\s*)?(.*)$/.exec(l) ?? /^\s*>\s?(?:\[!\w+\]\s*)?(.*)$/.exec(l);
    if (/^\s*(?:[-*+]|\d+[.)]|#\.)\s+/.test(l)) flush();
    held3.push({ t: (item?.[1] ?? l).trim(), n: i + 1, item: held3.length ? held3[0].item : /^\s*(?:[-*+]|\d+[.)]|#\.)\s+/.test(l) });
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
var CLOSES2 = /\b(?:(?:will|may|are|is|be|get|gets) (?:be )?(?:automatically |immediately )?(?:closed|rejected)\b|automatically closed|closed (?:automatically|without review|immediately))/i;
var STEP = /\b(?:link\w*|reference\w*|associated)\b[^.]{0,60}\bissues?\b|\b(?:assigned|vouch\w*|approved issue|accepted issue|triaged|label(?:l?ed)?)\b|\bwithout (?:an? |prior |any )?(?:\w+ )?(?:issue|approval|discussion)\b|\bno (?:previous|prior) discussion\b|\bissue you can't work on\b|\bfrom (?:anyone|anybody|everyone|everybody) else\b/i;
var CARRIES = /\bissues? (?:must|needs? to|has to|have to) (?:already )?(?:be open and )?(?:carry|have|bear) (?:an? |the )?[`"“]([^`"”]{2,40})[`"”] label\b/i;
function gateOf(docs) {
  const files = docs.filter((f) => GUIDE.test(f.path) || PR_TEMPLATE.test(f.path) || /^readme/i.test(f.path) || AGENTS.test(f.path));
  const says = files.flatMap((f) => sentences(f, GUIDE.test(f.path) ? f.path.split("/").length : 9, /^readme/i.test(f.path))).filter((s) => !s.code && s.text.length < 420 && !THEIRS.test(s.heading));
  const pick2 = (kind, hits) => {
    const s = [...hits].sort((a, b) => a.rank - b.rank || a.line - b.line)[0];
    if (!s) return null;
    const at = says.indexOf(s), why = kind === "step" && !CARRIES.test(tidy(s.text)) ? says.slice(Math.max(0, at - 3), at).filter((b) => b.path === s.path && s.line - b.line < 7 && /\b(?:must|unless|only)\b/i.test(b.text) && /\bissues?\b|\bpull requests?\b|\bPRs?\b/i.test(b.text)).at(-1) : void 0;
    return { kind, text: tidy(why ? `${why.text} ${s.text}` : s.text), path: s.path, lines: why && why.line !== s.line ? [why.line, s.line] : [s.line] };
  };
  return pick2("shut", says.filter((s) => !s.lead && SHUT.test(tidy(s.text)) && /\b(?:we|we're|project|repo|repository|pull requests are)\b/i.test(s.text) && !/\b(?:if|unless|until|when|issues?|branch|backports?)\b|^\W*see\b/i.test(tidy(s.text)))) ?? pick2("step", says.filter((s) => {
    const t = tidy(s.text);
    return CLOSES2.test(t) && STEP.test(t) && /\b(?:pull requests?|prs?)\b/i.test(t) && !/^\||\b(?:stale|inactiv\w*|abandon\w*|no response|days?|weeks?|AI|LLMs?|is merged|gets merged)\b/i.test(t);
  })) ?? pick2("step", says.filter((s) => {
    const t = tidy(s.text);
    return CARRIES.test(t) && /\b(?:linked issue|pull requests?|prs?|accept a contribution)\b/i.test(t);
  }));
}
var LABELS = String.raw`((?:[\w:*./-]+|and|or|,|\s)+?)`;
var CLOSED_WITH = new RegExp(String.raw`\bissues? (?:that (?:has|have|is|are) |labell?ed |tagged )?(?:with |marked )?(?:an? |the |any )${LABELS}\s*labels?\b`, "i");
var MUST_HAVE = new RegExp(String.raw`\bissues? (?:must|needs? to|has to|have to) (?:already )?(?:carry|have|bear|be given) (?:an? |the )?${LABELS}\s*label\b`, "i");
var LINKED_TO = /\b(?:linked to|link(?:s|ing)? to|reference[sd]?|referencing|without|against)\s+(?:an? |the )(?:(?:linked|existing|open) )?(?!(?:linked|existing|open|related|corresponding|associated|github)\b)([\w:.-]+) issues?\b/i;
var labelNames = (m) => (m?.[1] ?? "").split(/\s*(?:,|\bor\b|\band\b)\s*/i).map((n) => n.trim().toLowerCase()).filter((n) => n.length > 1 && !/\s/.test(n));
function labelRule(gate3) {
  if (gate3?.kind !== "step") return { closes: [], needs: [] };
  const carries = CARRIES.exec(gate3.text)?.[1]?.trim().toLowerCase();
  if (carries) return { closes: [], needs: [carries], ...CLOSES2.test(gate3.text) ? {} : { asks: true } };
  const text = gate3.text.replace(/["'“”`]/g, ""), sentences2 = text.split(/(?<=\.)\s+/);
  const unlinked = sentences2.find((s) => CLOSES2.test(s) && /\b(?:not|(?:are|is|do|does|have|has)n'?t|without|unless)\b/i.test(s) && LINKED_TO.test(s)), needs2 = [...labelNames(MUST_HAVE.exec(text)), ...labelNames(unlinked ? LINKED_TO.exec(unlinked) : null)];
  const closing = sentences2.find((s) => CLOSES2.test(s) && !/\b(?:without|missing|lacks?|don't|doesn't|not)\b/i.test(s));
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
  return said2 ? `The project's own issue form says so: \u201C${said2.replace(/^\s*[-*]\s*(?:\[[xX]\]\s*)?/, "").trim()}\u201D` : void 0;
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
  const plain3 = says.map((s) => ({ s, t: tidy(s.text).replace(/\*\*/g, "").replace(/[\u2018\u2019]/g, "'") }));
  const label = plain3.map(({ t }) => WITHOUT.exec(t.replace(/`/g, ""))?.[1]).find(Boolean)?.trim().toLowerCase() ?? null;
  const rules = [];
  for (const is of [WITHOUT, ...BEFORE]) {
    if (is === BEFORE[1] && label) continue;
    const hit = plain3.find(({ t }) => is.test(t.replace(/`/g, "")) && !FREE.test(t));
    if (hit && !rules.some((r) => r.line === hit.s.line)) rules.push({ text: hit.t.replace(/`/g, ""), path: hit.s.path, line: hit.s.line });
  }
  return { rules, label, free: !label && plain3.some(({ t }) => FREE.test(t)) };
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
    const gate3 = gateOf([...all.values()]);
    if (gate3) return { quotes: [{ heading: null, text: gate3.text }], path: gate3.path, lines: gate3.lines, note: gate3.kind === "shut" ? "So an issue is the way to help here, not a pull request" : "Do that first, even for a small fix" };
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

// web/src/lib/elsewhere.ts
var INSTALLED = { cv2: "opencv-python", pil: "pillow", yaml: "pyyaml", sklearn: "scikit-learn", skimage: "scikit-image", bs4: "beautifulsoup4", dateutil: "python-dateutil", attr: "attrs", openssl: "pyopenssl", crypto: "pycryptodome", jwt: "pyjwt", dotenv: "python-dotenv", serial: "pyserial", git: "gitpython", fitz: "pymupdf", usb: "pyusb", websocket: "websocket-client", pkg_resources: "setuptools", docx: "python-docx", discord: "discord.py", telegram: "python-telegram-bot", zmq: "pyzmq", mpl_toolkits: "matplotlib", _pytest: "pytest" };
var PY = /File "([^"\n]+)", line (\d+)/g;
var JS = /\bat (?:async (?!.*\())?(?:[^\n(]*\()?((?:file:\/\/)?[^\s()]+?\.[cm]?[jt]sx?):(\d+)(?::\d+)?\)?/g;
var GO = /([^\s()]+\.go):(\d+)/g;
var BUILT_IN = /\/lib\/(?:python\d[\d.]*|\w+\/lib\/python[\d.]+)\/(?!(?:site|dist)-packages)|\/python\d+\/lib\/(?!site-packages)|^<|^node:|(?:^|\/)internal\/|\/(?:go|libexec)\/src\/(?!.*pkg\/mod)/i;
function frame(raw, line2, from) {
  const path = raw.replace(/\\/g, "/").replace(/^file:\/\//, ""), at = { path, line: Number(line2) };
  if (from === "pypi") {
    const m2 = /^.*(?:site|dist)-packages\/(([^/]+?)(?:\.py)?(?:\/.*)?)$/.exec(path);
    return { ...at, name: m2?.[2] ?? null, inside: m2?.[1] ?? path };
  }
  if (from === "npm") {
    const m2 = /^.*node_modules\/(((?:@[^/]+\/)?[^/.][^/]*)\/.+)$/.exec(path);
    return { ...at, name: m2?.[2] ?? null, inside: m2?.[1] ?? path };
  }
  const m = /^.*pkg\/mod\/((github\.com\/[^/]+\/[^/@]+)[^@]*@[^/]+\/(.+))$/.exec(path);
  return { ...at, name: m?.[2] ?? null, inside: m?.[3] ?? path };
}
var plain2 = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
function isOurs(name, repo, files, folders) {
  const [owner = "", short = ""] = repo.split("/").map(plain2), bare2 = name.replace(/^@[^/]+\//, ""), scope = /^@([^/]+)/.exec(name)?.[1], is = plain2(bare2);
  return is === short || name.toLowerCase() === `github.com/${repo}`.toLowerCase() || is === `${short}js` || is === `py${short}` || is === `${short}py` || !!scope && (plain2(scope) === owner || plain2(scope) === short) || [name, bare2, bare2.replace(/-/g, "_")].some((n) => folders.has(n) || files.has(`${n}.py`) || files.has(`src/${n}.py`));
}
var held2 = /* @__PURE__ */ new WeakMap();
function packagesIn(list2) {
  let h = held2.get(list2);
  if (!h) {
    h = { files: new Set(list2), folders: /* @__PURE__ */ new Set() };
    for (const f of list2) {
      const m = /^(.*?)([^/]+)\/(?:__init__\.py|package\.json)$/.exec(f);
      if (m && !/(?:^|\/)(?:_?vendor(?:ed)?|third_party|node_modules|extern(?:al)?|tests?|fixtures?|examples?|playground)\//i.test(m[1])) h.folders.add(m[2]);
    }
    held2.set(list2, h);
  }
  return h;
}
function errorIn(trace, from, body) {
  const said2 = from === "pypi" ? /^(?!\s)(?:E\s+)?([\w.]*(?:Error|Exception|Warning|Exit|Interrupt|Failure|Timeout)\b(?::[^\n]*)?)/m.exec(body.slice(body.indexOf(trace) + trace.length))?.[1] : [...body.slice(0, body.indexOf(trace)).matchAll(from === "go" ? /^(panic: [^\n]+|fatal error: [^\n]+)/gm : /\b(\w*Error(?: \[\w+\])?: [^\n]+)/g)].at(-1)?.[1];
  return said2 && !/^Error: (?:Process completed|Command failed)/.test(said2) ? said2.trim().slice(0, 300) : null;
}
function stopsIn(body, repo, list2) {
  const text = body ?? "", { files, folders } = packagesIn(list2);
  for (const [re, from] of [[PY, "pypi"], [JS, "npm"], [GO, "go"]]) {
    const found = [...text.matchAll(re)];
    if (found.length < 2) continue;
    const all = found.map((m) => frame(m[1], m[2], from));
    if (from === "pypi") all.reverse();
    const own2 = (f) => f.name ? isOurs(f.name, repo, files, folders) : false, seen2 = all.filter((f) => f.name || !BUILT_IN.test(f.path)), at = seen2[0];
    if (!at?.name || own2(at)) return null;
    const name = from === "pypi" ? INSTALLED[at.name.toLowerCase()] ?? at.name : at.name;
    return { name: from === "go" ? name.split("/").pop() : name, from, file: at.inside, line: at.line, ours: seen2.find(own2)?.inside ?? null, error: errorIn((from === "pypi" ? found.at(-1) : found[0])[0], from, text), ...from === "go" && { repo: name.replace("github.com/", "") } };
  }
  return null;
}
var key = (l) => `${l.repo}#${l.number}`.toLowerCase();
function pointsTo(text, repo) {
  const said2 = text.replace(/```[\s\S]*?```|<!--[\s\S]*?-->|^>.*$/gm, " "), out = /* @__PURE__ */ new Map();
  for (const m of said2.matchAll(/github\.com\/([\w.-]+\/[\w.-]+)\/(?:issues|pull)\/(\d+)|(?<![\w/.-])([\w-]+\/[\w.-]+)#(\d+)\b/g)) {
    const to = m[1] ?? m[3], number = Number(m[2] ?? m[4]);
    if (to.toLowerCase() !== repo.toLowerCase()) out.set(key({ repo: to, number }), { repo: to, number });
  }
  return [...out.values()];
}

// web/src/lib/rag/welcome.ts
var INSIDE = /^(?:OWNER|MEMBER|COLLABORATOR)$/;
var outsider = (p) => !!p.author_association && !INSIDE.test(p.author_association) && p.user?.type !== "Bot" && !/\[bot\]$/.test(p.user?.login ?? "[bot]");
var ENOUGH = 5;
var CROWDED = 50;
var wait = (hours) => hours < 1 ? "an hour" : hours < 36 ? `${Math.round(hours)} hour${Math.round(hours) === 1 ? "" : "s"}` : `${Math.round(hours / 24)} days`;
function welcomeOf(closed, waiting) {
  const outside = closed.filter(outsider);
  if (!closed.length) return null;
  const merged = outside.filter((p) => p.merged_at);
  const took = merged.map((p) => (Date.parse(p.merged_at) - Date.parse(p.created_at)) / 36e5).sort((a, b) => a - b);
  const hours = took.length ? took[Math.floor((took.length - 1) / 2)] : null, share2 = outside.length ? merged.length / outside.length : 0;
  const mood = outside.length < ENOUGH ? "few" : !merged.length ? "shut" : share2 >= 0.5 && hours <= 24 * 7 ? "good" : "slow";
  const people = new Set(merged.map((p) => p.user?.login)).size;
  const queue = waiting >= CROWDED ? ` ${waiting >= 100 ? "Over 100" : waiting} are waiting now, so yours may too.` : "";
  const say = mood === "few" ? `${outside.length ? `Only ${outside.length}` : "None"} of the last ${closed.length} pull requests closed here came from outside, so ask in the issue before you put in much work.` : mood === "shut" ? `None of the last ${outside.length} pull requests from outside was merged. Ask first if they take them.` : `${merged.length} of the last ${outside.length} pull requests from outside were merged${people > 1 ? `, from ${people} people` : ""}, half of them within ${wait(hours)}.${queue}`;
  return { outside: outside.length, merged: merged.length, people, hours: hours === null ? null : Math.round(hours * 10) / 10, waiting, mood, say, record: null };
}
var DAY = 864e5;
var stretches = (now) => [[75, 31], [120, 76]].map(([from, to]) => [from, to].map((d) => new Date(now - d * DAY).toISOString().slice(0, 10)).join(".."));
function recordOf(opened, team, sampled) {
  const judged = opened.filter((p) => outsider(p) && !team.has(p.user.login.toLowerCase()) && !(p.state === "open" && p.draft));
  if (judged.length < 10) return null;
  const merged = judged.filter((p) => p.merged_at), waiting = judged.filter((p) => p.state === "open").length, closed = judged.length - merged.length - waiting;
  const by = /* @__PURE__ */ new Map();
  for (const p of judged) by.set(p.user.login, (by.get(p.user.login) ?? 0) + 1);
  const once = judged.filter((p) => by.get(p.user.login) < 3);
  const took = merged.map((p) => (Date.parse(p.merged_at) - Date.parse(p.created_at)) / 36e5).sort((a, b) => a - b);
  const hours = took.length ? took[Math.floor((took.length - 1) / 2)] : null, share2 = merged.length / judged.length;
  const rest = [waiting && `${waiting} ${waiting === 1 ? "is" : "are"} still waiting`, closed && `${closed} ${closed === 1 ? "was" : "were"} closed`].filter(Boolean).join(" and ");
  const say = merged.length ? `${merged.length} of ${judged.length} pull requests from outside, opened one to four months ago, were merged${took.length >= 5 ? `, half of them within ${wait(hours)}` : ""}.${rest ? ` ${rest[0].toUpperCase()}${rest.slice(1)}.` : ""}` : `None of the ${judged.length} pull requests from outside opened one to four months ago was merged.${rest ? ` ${rest}.` : ""} Ask first if they take them.`;
  return {
    outside: judged.length,
    merged: merged.length,
    people: new Set(merged.map((p) => p.user.login)).size,
    hours: hours === null ? null : Math.round(hours * 10) / 10,
    waiting,
    mood: !merged.length ? "shut" : share2 >= 0.5 && hours <= 24 * 7 ? "good" : "slow",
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
  const share2 = w.merged / w.outside;
  return share2 > 0.56 ? "Mostly, yes." : share2 >= 0.44 ? "About half the time." : share2 > 0.26 ? "Sometimes." : share2 >= 0.14 ? "About one in five." : "Rarely.";
}

// web/src/lib/rag/issue-scout-run.ts
var PAGES = 3;
var COMMENT_FETCH = 8;
var MAX_TREE_FILES = 2e4;
var HALF = "GitHub stopped answering part way, so only the most recently active issues were read.";
var NAME2 = /^[A-Za-z0-9](?:[A-Za-z0-9._-]{0,98})$/;
function parseRepoInput(input) {
  const name = repoFrom(input);
  if (!name) return null;
  const [owner, repo] = name.split("/"), issue = /\/(?:issues|pull)\/(\d{1,9})(?:\D|$)/.exec(input)?.[1];
  return { owner, repo, ...issue ? { issue: Number(issue) } : {} };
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
  const found = ways.filter(([is]) => is).map(([, code, run2]) => ({ run: run2, n: files.filter((f) => code.test(f)).length }));
  return found.reverse().sort((x, y) => y.n - x.n)[0]?.run ?? null;
}
async function fetchProfile(login, token) {
  if (!NAME2.test(login)) throw new Error("Not a valid GitHub username.");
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
  const base3 = `/repos/${owner}/${repo}`, found = /* @__PURE__ */ new Map();
  const add = (list2) => {
    for (const i of list2) if (!found.has(i.number)) found.set(i.number, { ...i, body: calmPost(i.body) });
  };
  for (let page = 1; page <= PAGES; page += 1) {
    const list2 = await githubApi(`${base3}/issues?state=open&per_page=100&sort=updated&page=${page}`, token).catch((e) => {
      if (page === 1) throw e;
      return null;
    });
    if (!list2) {
      notes.push(HALF);
      break;
    }
    add(list2);
    if (list2.length < 100) return [...found.values()];
  }
  const [labels, prs] = await Promise.all([
    githubApi(`${base3}/labels?per_page=100`, token).catch(() => []),
    githubApi(`${base3}/pulls?state=open&per_page=100&sort=created&direction=desc`, token).catch(() => [])
  ]);
  add(prs.map((p) => ({ ...p, pull_request: {} })));
  const friendly = labels.map((l) => l.name).filter((n) => FRIENDLY_LABEL.test(n)).slice(0, 3);
  for (const list2 of await Promise.all(friendly.map((l) => githubApi(`${base3}/issues?state=open&per_page=50&sort=updated&labels=${encodeURIComponent(l)}`, token).catch(() => [])))) add(list2);
  return [...found.values()];
}
async function readRecord(owner, repo, token) {
  const [team, ...pages] = await Promise.all([
    githubApi(`/repos/${owner}/${repo}/assignees?per_page=100`, token),
    ...stretches(Date.now()).map((when) => githubApi(`/search/issues?per_page=100&sort=created&order=desc&q=${encodeURIComponent(`repo:${owner}/${repo} is:pr created:${when}`)}`, token))
  ]);
  return recordOf(pages.flatMap((p) => p.items.map((i) => ({ ...i, merged_at: i.pull_request?.merged_at ?? null }))), new Set(team.map((t) => t.login.toLowerCase())), pages.some((p) => p.total_count > p.items.length));
}
async function readThread(owner, repo, issue, token) {
  const last = Math.max(1, Math.ceil(issue.comments / 100));
  const read2 = (page) => githubApi(`/repos/${owner}/${repo}/issues/${issue.number}/comments?per_page=100${page > 1 ? `&page=${page}` : ""}`, token);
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
  const guides = read2.filter((f) => f !== null), gate3 = gateOf(guides), claiming = claimingOf(guides);
  if (claiming.rules.length) notes.unshift(`How this project wants it done. ${claiming.rules[0].path} says: ${claiming.rules.slice(0, 3).filter((r) => r.text !== gate3?.text).map((r) => `"${r.text}"`).join(" ")}`);
  else if (claiming.free) notes.unshift("You don't need permission to start here, its contributing guide says so. Leave a comment that you're on it, so nobody does it twice.");
  if (gate3) notes.unshift(`${gate3.kind === "shut" ? "This project isn't taking pull requests from outside" : "Read this before you pick one, or your pull request may be closed"}. ${gate3.path} says: "${gate3.text.replace(/[*`]/g, "")}"`);
  const ai = ruleOf(guides, void 0, "ai");
  if (ai.quotes.length && ai.path && ai.quotes[0].text !== gate3?.text) {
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
  const listed = notesFile ? testCommandIn([{ path: "CONTRIBUTING.md", text: await readText(notesFile) }], guess) : null;
  const testCommand2 = said2 ?? listed ?? guess;
  const tracker = shut2 ? trackerIn([...readme ? [await readText(readme)] : [], ...guides.map((g) => g.text)], `${owner}/${repo}`) : null;
  return { tracker, branch, rawIssues, repoLanguages, files, gate: gate3, claiming, testCommand: testCommand2, welcome, notes, tried: triedOn(Array.isArray(closed) ? closed : []), threads: /* @__PURE__ */ new Map() };
}
function fromShelf(shelf, owner, repo, token, prepare) {
  const key2 = `${owner}/${repo}`.toLowerCase(), was = shelf?.get(key2);
  if (was && Date.now() - was.at < SHELF_MS) return was.read;
  const read2 = readProject(owner, repo, token, prepare);
  if (shelf) {
    shelf.delete(key2);
    shelf.set(key2, { at: Date.now(), read: read2 });
    const drop = () => {
      if (shelf.get(key2)?.read === read2) shelf.delete(key2);
    };
    read2.then((r) => {
      if (r.notes.includes(HALF)) drop();
    }, drop);
    for (const old of shelf.keys()) {
      if (shelf.size <= SHELF_SIZE) break;
      shelf.delete(old);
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
  const { tracker, branch, repoLanguages, files, gate: gate3, claiming, testCommand: testCommand2, welcome, tried, threads } = project, small = project.rawIssues.length < 100, rawIssues = [...project.rawIssues], notes = [...project.notes];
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
  const open = rawIssues.filter((i) => !i.pull_request).map(toScoutIssue), rule = labelRule(gate3), known2 = [...new Set(open.flatMap((i) => i.labels))];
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
  const readAll = async (list2) => {
    await readTogether(owner, repo, list2.map((s) => s.issue), threads, small, token);
    await Promise.all(list2.map(readComments));
  };
  await readAll(front);
  const rank2 = () => {
    const all2 = rankIssues(issues, profile, repoLanguages, void 0, input.first, input.likes ?? "");
    return one ? all2.filter((s) => s.issue.number === one.number) : all2;
  };
  let ranked = rank2();
  while (!spent) {
    const unchecked = ranked.filter((s) => !unreadable.has(s.issue.number)).slice(0, limit).filter(isUnread);
    if (!unchecked.length) break;
    await readAll(unchecked);
    ranked = rank2();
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
      const again = rank2();
      ranked = taken && !one ? again.filter((s) => !isUnread(s) && !unreadable.has(s.issue.number)).slice(0, limit) : ranked.map((s) => again.find((a) => a.issue.number === s.issue.number) ?? s);
    }
  }
  const fits = /* @__PURE__ */ new Map();
  if (input.jev && ranked.length) {
    const person = { likes: input.likes ?? "", languages: profile ? Object.entries(profile.languages).sort((a, b) => b[1] - a[1]).map(([l]) => l) : [], merged: profile?.mergedPrTitles ?? [] };
    let why = "";
    await Promise.all(ranked.map((s) => fitOf(input.jev, s.issue, person).then((f) => {
      fits.set(s.issue.number, f);
    }, (e) => {
      why = e instanceof JevError ? e.message : "It didn't answer.";
    })));
    if (!fits.size) notes.push(`No second opinion this time. ${why} The order below is ours.`);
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
        namedTest: leads[0] ? suggestTestFile(leads[0].path, files) : null,
        guide: buildGuide(s, leads, files, testCommand2),
        missing: ["feature", "docs", "try"].includes(s.features.kind) ? [] : s.features.repro.missing,
        stop: stopsIn(s.issue.body, `${owner}/${repo}`, files),
        links: pointsTo(s.issue.body ?? "", `${owner}/${repo}`).slice(0, 3),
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

// mcp/src/issues.ts
async function findIssue(input) {
  const r = await scoutRepository({ ...input, limit: 5, token: process.env.GITHUB_TOKEN?.trim() || void 0, jev: jevFrom(process.env) }, { last: true, fromCode: async () => null });
  const text = scoutText(r);
  return { text, data: { repo: r.repo, welcome: r.welcome, testCommand: r.testCommand, picks: r.picks.map(({ guide: _g, ...p }) => p), notes: r.notes } };
}

// web/src/lib/rag/outsiders.ts
var MOST_PROJECTS = 3;
var GUIDES = ["CONTRIBUTING.md", ".github/CONTRIBUTING.md", "docs/CONTRIBUTING.md", "CONTRIBUTING.rst", "CONTRIBUTING_GUIDELINES.md"];
var kept = /* @__PURE__ */ new Map();
var KEEP_MS = 6 * 36e5;
var KEEP = 200;
function treatmentOf(repo, token) {
  const key2 = repo.toLowerCase(), was = kept.get(key2);
  if (was && Date.now() - was.at < KEEP_MS) return was.read;
  const read2 = readTreatment(repo, token);
  kept.delete(key2);
  kept.set(key2, { at: Date.now(), read: read2 });
  read2.catch(() => {
    if (kept.get(key2)?.read === read2) kept.delete(key2);
  });
  for (const old of kept.keys()) {
    if (kept.size <= KEEP) break;
    kept.delete(old);
  }
  return read2;
}
async function readTreatment(repo, token) {
  const [owner, name] = repo.split("/");
  const about = await githubApi(`/repos/${owner}/${name}`, token);
  if (about.private !== false || about.visibility && about.visibility !== "public") throw new GithubApiError(404, repo);
  const [record, ...texts] = await Promise.all([about.archived ? null : readRecord(owner, name, token), ...GUIDES.map((p) => fileText(owner, name, "HEAD", p))]);
  let welcome = record;
  if (welcome && welcome.merged / welcome.outside < 0.1) {
    const commits = await githubApi(`/repos/${owner}/${name}/commits?per_page=100`, token).catch(() => []);
    welcome = landedByHand(welcome, commits.map((c) => c.commit.message));
  }
  const docs = GUIDES.flatMap((path, i) => texts[i] ? [{ path, text: calm(texts[i]) }] : []);
  return { repo: about.full_name ?? repo, archived: about.archived === true, welcome, gate: gateOf(docs), claiming: claimingOf(docs), guide: docs[0]?.path ?? null };
}
function ifNobodyAnswers(t) {
  const rule = t.gate ?? t.claiming.rules[0], from = (path) => `${path} says: "${rule.text.replace(/[*`]/g, "")}"`, r = t.welcome?.record;
  if (t.archived) return "Nobody can merge a change here any more. Look for the project that replaced it.";
  if (t.gate?.kind === "shut") return `Don't send one. ${from(t.gate.path)}`;
  if (rule) return `Read its rule before going ahead without an answer. ${from(rule.path)}`;
  const mostly = r && r.waiting > r.judged / 2, silent = !r ? "" : mostly ? `Silence is the usual thing here, not a no: ${r.waiting} of ${r.judged} are still waiting. ` : r.waiting >= r.judged / 5 ? `Silence here isn't a no: ${r.waiting} of ${r.judged} are still waiting. ` : `Few are left waiting here (${r.waiting} of ${r.judged}), so one more short comment is worth it. `;
  const allowed = t.claiming.free ? "Its guide says you don't need permission." : t.guide ? `We found no rule in ${t.guide} that you have to be assigned first.` : "We found no contributing guide, so no rule that you have to be assigned first.";
  return `${silent}${allowed} If nobody else has a pull request open for the issue, a small one that names it is fair.${mostly ? " Expect it to wait too." : ""}`;
}
var share = (t) => {
  const r = t.welcome?.record;
  if (!r) return -1;
  const n = r.newcomers;
  return n.judged >= 10 ? n.merged / n.judged : r.merged / r.judged;
};
async function outsiders(asked2, token) {
  const repos = [...new Map(asked2.map((a) => repoFrom(a)).filter((r) => r !== null).map((r) => [r.toLowerCase(), r])).values()].slice(0, MOST_PROJECTS);
  const read2 = await Promise.all(repos.map((r) => treatmentOf(r, token).catch((e) => {
    if (repos.length === 1) throw e;
    return { repo: r, failed: e instanceof GithubApiError && e.status === 404 ? "GitHub has nothing public at that address." : "GitHub didn't answer for this one. Try it again in a minute." };
  })));
  const good = read2.filter((t) => !("failed" in t)).sort((a, b) => share(b) - share(a)), bad = read2.filter((t) => "failed" in t);
  const one = (t) => {
    const w = t.welcome, n = w?.record?.newcomers;
    return [`${t.repo}: ${t.archived ? "Archived." : answerOf(w)}`, w ? `  - ${w.say}` : t.archived ? "" : "  - Too few pull requests from outside in the last four months to count.", n && n.judged >= 5 && n.judged < w.record.judged ? `  - From people who sent only one or two: ${n.merged} of ${n.judged} merged.` : "", `  - If they asked and nobody answered: ${ifNobodyAnswers(t)}`, `  - https://tryintellirag.vercel.app/${t.repo}`].filter(Boolean).join("\n");
  };
  const text = [good.length > 1 ? "The one that merges most from people new to it comes first." : "", ...good.map(one), ...bad.map((b) => `${b.repo}: ${b.failed}`), good.some((t) => t.welcome?.record) ? "Counted from what was opened, so the ones nobody answered are in it. These shares moved 10 points on average in four months across 28 projects, so a small gap between two projects means nothing." : "", "It says how a project has treated others. It doesn't promise anything about theirs."].filter(Boolean).join("\n\n");
  return { text, data: { projects: good.map((t) => ({ repo: t.repo, archived: t.archived, answer: answerOf(t.welcome), record: t.welcome?.record ?? null, medianHours: t.welcome?.hours ?? null, ifNobodyAnswers: ifNobodyAnswers(t) })), failed: bad.map((b) => b.repo) } };
}

// mcp/src/server.ts
var VERSION2 = "0.1.0";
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
    description: "Before you commit or open a pull request: check the local changes against the rest of the repository. Finds calls elsewhere to a function you removed or whose arguments you changed, and functions you added that the repository already has under the same name. Also says if it would conflict with the main branch, and points at leftovers such as '... rest of the code' or a pasted key. No model is used unless JEV_API_KEY is set, which adds a second look at comments, swallowed errors, unrelated edits and the project's own rules. Python, JavaScript, TypeScript, Go and Rust.",
    inputSchema: { type: "object", properties: { about: { type: "string", description: "What the change is for, in the person's words. Helps find edits that don't belong." }, path: { type: "string", description: "The git repository. Defaults to the server's working directory." }, base: { type: "string", description: "Branch or commit to compare with. Default: where this branch left the default branch." } } }
  },
  {
    name: "explain_change",
    description: "Before opening a pull request: the questions a maintainer will ask about the local change, for the PERSON to answer. Call it without answers, put the questions to them, and pass back exactly what they wrote. It says which answers don't explain the change yet. Never write or improve an answer yourself: the point is that they understand what they're sending.",
    inputSchema: { type: "object", properties: { broke: { type: "string", description: "Their answer to what went wrong." }, why: { type: "string", description: "Their answer to why it happened." }, know: { type: "string", description: "Their answer to how they know it's fixed." }, path: { type: "string" }, base: { type: "string" } } }
  },
  {
    name: "find_issue",
    description: "Open issues in a public GitHub project that nobody is working on, for somebody who wants to contribute: who already tried, how much each one matters and why, which files to open and how the project treats outsiders. Pass one issue's link to ask about that one.",
    inputSchema: { type: "object", required: ["repo"], properties: { repo: { type: "string", description: "owner/name, or an issue's link." }, likes: { type: "string", description: "What they'd like to work on, in a few words: typing, docs, windows." }, user: { type: "string", description: "Their GitHub username, to rank by what they've done before." }, first: { type: "boolean", description: "True for a first contribution." } } }
  },
  {
    name: "will_it_land",
    description: "Whether a public GitHub project merges work from strangers, for one to three projects side by side, counted from every pull request sent one to four months ago. Also says what to do when somebody commented on an issue or sent a pull request and nobody answered. Don't guess these from memory.",
    inputSchema: { type: "object", required: ["repos"], properties: { repos: { type: "array", minItems: 1, maxItems: MOST_PROJECTS, items: { type: "string" }, description: "Each as owner/name or a GitHub link." } } }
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
      const r = await checkChanges(typeof a.path === "string" ? a.path : ".", typeof a.base === "string" ? a.base : void 0, typeof a.about === "string" ? a.about : "");
      return { text: r.text, data: r.data };
    }
    case "explain_change": {
      const one = (k) => typeof a[k] === "string" ? a[k].slice(0, 4e3) : "";
      const r = await explainChange(one("path") || ".", one("base") || void 0, { broke: one("broke"), why: one("why"), know: one("know") });
      return { text: r.text, data: r.data };
    }
    case "find_issue": {
      if (typeof a.repo !== "string") throw new Error("Missing or invalid required argument: repo (owner/name, or an issue's link).");
      const r = await findIssue({ repo: a.repo, likes: typeof a.likes === "string" ? a.likes : void 0, user: typeof a.user === "string" ? a.user : void 0, first: a.first === true });
      return { text: r.text, data: r.data };
    }
    case "will_it_land": {
      const asked2 = (Array.isArray(a.repos) ? a.repos : [a.repos]).filter((r2) => typeof r2 === "string" && repoFrom(r2) !== null);
      if (!asked2.length || asked2.length > MOST_PROJECTS) throw new Error("Missing or invalid required argument: repos (one to three projects, each as owner/name).");
      const r = await outsiders(asked2, process.env.GITHUB_TOKEN);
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
        serverInfo: { name: "intellirag", version: VERSION2 },
        instructions: "Index a folder or a GitHub repo, then ask. Answers are supported passages or a refusal; cite them and never go past them. Reuse one session id per task so follow-ups are understood. Before you commit or open a pull request, call check_changes and settle what it finds, then explain_change: the person who sends it answers those questions, not you." + (web ? " When ask refuses, call search_web before saying nothing is known, unless you're certain the answer can't have changed since your training cutoff." : "")
      } });
    }
    if (method === "ping") return send({ jsonrpc: "2.0", id, result: {} });
    if (method === "tools/list") return send({ jsonrpc: "2.0", id, result: { tools: TOOLS } });
    if (method === "tools/call") {
      try {
        const out = await call(params2?.name, params2?.arguments ?? {});
        return send({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: out.text }], ...process.env.INTELLIRAG_DATA ? { structuredContent: { result: out.data } } : {} } });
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
rl.on("line", (line2) => {
  if (!line2.trim()) return;
  let msg;
  try {
    msg = JSON.parse(line2);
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
