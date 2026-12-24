import { contentToken, contentTokens, tokenize } from "./text";

/**
 * Okapi BM25 over an inverted index, and the one place a set of passages is
 * split into words. A query touches only the passages holding one of its terms.
 *
 * Every (term, passage, count) is three numbers in flat arrays, grouped by
 * term, instead of a Map per passage: the same scores, in far less memory
 * and without giving the garbage collector anything to walk.
 */
export class BM25Index {
  private static readonly K1 = 1.5;
  private static readonly B = 0.75;
  /** Passages given, including empty ones: what document frequency is out of. */
  readonly size: number;
  private readonly ids: string[] = [];
  /** Per passage: k1 * (1 - b + b * length / average length). */
  private readonly norms: Float64Array;
  private readonly terms = new Map<string, number>();
  /** Postings of term t are at starts[t] up to starts[t + 1]. */
  private readonly starts: Uint32Array;
  private readonly docs: Uint32Array;
  private readonly counts: Uint32Array;

  constructor(chunks: ReadonlyArray<{ id: string; text: string }>) {
    this.size = chunks.length;
    const lengths: number[] = [], df: number[] = [], lastDoc: number[] = [], lastAt: number[] = [];
    // In reading order first: which term, which passage, how often.
    const seenTerm: number[] = [], seenDoc: number[] = [], seenCount: number[] = [];
    // Text repeats its words, so each spelling is looked up, stemmed and numbered once. -1 is a word that says nothing.
    const spelled = new Map<string, number>();
    let total = 0;
    for (const chunk of chunks) {
      const doc = this.ids.length;
      let length = 0;
      for (const token of tokenize(chunk.text)) {
        let t = spelled.get(token);
        if (t === undefined) {
          const word = contentToken(token);
          t = word === null ? -1 : this.terms.get(word);
          if (t === undefined) { t = this.terms.size; this.terms.set(word!, t); df.push(0); lastDoc.push(-1); lastAt.push(0); }
          spelled.set(token, t);
        }
        if (t < 0) continue;
        length++;
        if (lastDoc[t] === doc) { seenCount[lastAt[t]!]!++; continue; }
        lastDoc[t] = doc; lastAt[t] = seenTerm.length; df[t]!++;
        seenTerm.push(t); seenDoc.push(doc); seenCount.push(1);
      }
      if (length) { this.ids.push(chunk.id); lengths.push(length); total += length; }
    }
    // Then grouped by term, passages still in order.
    this.starts = new Uint32Array(df.length + 1);
    for (let t = 0; t < df.length; t++) this.starts[t + 1] = this.starts[t]! + df[t]!;
    const next = this.starts.slice();
    this.docs = new Uint32Array(seenTerm.length); this.counts = new Uint32Array(seenTerm.length);
    for (let i = 0; i < seenTerm.length; i++) { const at = next[seenTerm[i]!]!++; this.docs[at] = seenDoc[i]!; this.counts[at] = seenCount[i]!; }
    const average = total / Math.max(1, lengths.length);
    this.norms = Float64Array.from(lengths, (n) => BM25Index.K1 * (1 - BM25Index.B + (BM25Index.B * n) / average));
  }

  /** Every term with the number of passages it is in, in the order first met. */
  *frequencies(): Generator<[term: string, passages: number]> {
    for (const [term, t] of this.terms) yield [term, this.starts[t + 1]! - this.starts[t]!];
  }

  search(query: string, topK: number): Array<{ id: string; score: number }> {
    const n = this.ids.length, scores = new Map<number, number>();
    for (const term of contentTokens(query)) {
      const t = this.terms.get(term);
      if (t === undefined) continue;
      const from = this.starts[t]!, to = this.starts[t + 1]!, df = to - from;
      const idf = Math.log(1 + (n - df + 0.5) / (df + 0.5));
      for (let i = from; i < to; i++) {
        const doc = this.docs[i]!, count = this.counts[i]!;
        scores.set(doc, (scores.get(doc) ?? 0) + idf * ((count * (BM25Index.K1 + 1)) / (count + this.norms[doc]!)));
      }
    }
    // Equal scores keep the order the passages came in.
    return [...scores].filter(([, s]) => s > 0).sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, topK).map(([doc, score]) => ({ id: this.ids[doc]!, score }));
  }
}
