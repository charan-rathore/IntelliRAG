import type { Review } from "./pr-review-run";

/** What /review said about one of our own pull requests on 28 December 2026. Kept, so the page has something to show before anyone types. */
const MAP = "00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000110000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000100011101100000000000000000000000000100000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000011100000000000000000000000000000000000000000000000000000000000000000000000100000000010001010000";
const SAID = {
 "repo": "charan-rathore/IntelliRAG",
 "number": 297,
 "title": "Leave out issues already being fixed, and give the page a gutter, a branch and brackets",
 "url": "https://github.com/charan-rathore/IntelliRAG/pull/297",
 "state": "merged",
 "head": "995bcd4646305c3bd352d10647232144aea0a750",
 "files": 16,
 "unread": 0,
 "lines": {
  "code": 423,
  "tests": 54,
  "docs": 24,
  "made": 0
 },
 "issues": [],
 "earlier": [],
 "first": [
  {
   "path": "web/src/lib/rag/issue-scout.server.ts",
   "changes": 3,
   "fixes": 2
  },
  {
   "path": "web/src/routes/issues.tsx",
   "changes": 5,
   "fixes": 1
  },
  {
   "path": "web/src/lib/rag/issue-scout.ts",
   "changes": 2,
   "fixes": 1
  }
 ],
 "asked": [],
 "touched": [
  "eval/issue-finder/README.md",
  "eval/issue-finder/open-fixes.mts",
  "web/src/components/landing/hero.tsx",
  "web/src/components/landing/landing.tsx",
  "web/src/components/landing/proof.tsx",
  "web/src/components/landing/squares/blocks.tsx",
  "web/src/components/landing/squares/scenes.ts",
  "web/src/components/landing/squares/spine.tsx",
  "web/src/landing.css",
  "web/src/lib/rag/issue-scout.server.ts",
  "web/src/lib/rag/issue-scout.test.ts",
  "web/src/lib/rag/issue-scout.ts",
  "web/src/routes/__root.tsx",
  "web/src/routes/issues.tsx",
  "web/src/squares.css",
  "web/src/theme-dark.css"
 ],
 "around": {
  "commit": "995bcd4646305c3bd352d10647232144aea0a750",
  "files": 1064,
  "left": [],
  "twins": [
   {
    "name": "isCodePath",
    "family": "js",
    "how": "added",
    "path": "web/src/lib/rag/issue-scout.ts",
    "takes": [
     "path: string"
    ],
    "place": {
     "path": "web/src/lib/rag/github.ts",
     "line": 139,
     "text": "export function isCodePath(path: string): boolean {"
    }
   }
  ]
 }
} as Omit<Review, "around"> & { around: Omit<NonNullable<Review["around"]>, "map"> };
export const REVIEW_EXAMPLE: Review = { ...SAID, around: { ...SAID.around, map: [...MAP].map(Number) as Array<0 | 1 | 2> } };
