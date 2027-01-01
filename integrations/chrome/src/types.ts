import type { Remark } from "../../../web/src/lib/second-look";
import type { Queue } from "../../../web/src/lib/queue";

/** What the page may ask the background for. Keys never travel this way. */
export type Ask =
  | { kind: "issue"; repo: string; number: number }
  | { kind: "pull"; repo: string; number: number; mine: boolean }
  | { kind: "queue"; repo: string }
  | { kind: "settings" };

export type Line = { text: string; href?: string; tone?: "yes" | "no" | "so" };
/** Everything the panel shows: questions, a short answer to each, and what it rests on. */
export type Card = { title: string; rows: Array<{ ask: string; answer: string; tone: "yes" | "no" | "so"; lines: Line[] }>; more?: { text: string; href: string } };
export type Reply = { ok: true; card: Card; queue?: Queue } | { ok: false; why: string; settings?: boolean };
export type { Remark };
