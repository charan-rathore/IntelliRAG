/**
 * Weighted reciprocal rank fusion for the semantic bench (bench-only; the
 * product's rrfFuse weighs dense and keyword equally).
 *
 * Why: on BEIR FiQA the product's equal-weight hybrid scored below dense
 * alone (nDCG@10 0.360 vs 0.397, #228). BM25 pulls lexically similar but
 * off-topic passages up when the dense ranking is already the better one.
 * The weight is chosen per collection on its dev (else train) judgements,
 * never on the test judgements it is reported on.
 */
export function weightedRrf(denseIds, keywordIds, denseWeight, k, topK) {
  return fuse(denseIds, keywordIds, denseWeight, 1, k, topK);
}

/**
 * Per-query fusion with no tuning: BM25 counts as much as its top results
 * agree with dense's. If at least half of BM25's top `depth` are also in
 * dense's top `depth`, it counts fully (plain RRF); with no overlap the
 * ranking is dense's. Rule fixed before any run (#235): weight = min(1, 2·overlap).
 *
 * Why: one global dense weight fixes FiQA (BM25 weak, lists disagree) but
 * costs NFCorpus (BM25 finds passages dense misses). Agreement is a signal
 * a product has at query time, without relevance judgements.
 */
export function agreementWeight(denseIds, keywordIds, depth = 20) {
  const top = new Set(denseIds.slice(0, depth));
  const kw = keywordIds.slice(0, depth);
  if (kw.length === 0) return 0;
  const shared = kw.filter((id) => top.has(id)).length;
  return Math.min(1, (2 * shared) / depth);
}

export function agreementRrf(denseIds, keywordIds, k, topK, depth = 20) {
  return fuse(denseIds, keywordIds, 1, agreementWeight(denseIds, keywordIds, depth), k, topK);
}

function fuse(denseIds, keywordIds, denseWeight, keywordWeight, k, topK) {
  const score = new Map();
  const order = new Map();
  denseIds.forEach((id, i) => {
    score.set(id, (score.get(id) ?? 0) + denseWeight / (k + i + 1));
    if (!order.has(id)) order.set(id, order.size);
  });
  keywordIds.forEach((id, i) => {
    if (keywordWeight <= 0 && !score.has(id)) return;
    score.set(id, (score.get(id) ?? 0) + keywordWeight / (k + i + 1));
    if (!order.has(id)) order.set(id, order.size);
  });
  return [...score.keys()]
    .sort((a, b) => score.get(b) - score.get(a) || order.get(a) - order.get(b))
    .slice(0, topK);
}

/** The weight with the best tuning score; ties go to the one closest to 1 (the product default). */
export function chooseWeight(weights, scoreOf) {
  let best = null;
  for (const weight of weights) {
    const score = scoreOf(weight);
    const better = !best || score > best.score + 1e-12 || (Math.abs(score - best.score) <= 1e-12 && Math.abs(weight - 1) < Math.abs(best.weight - 1));
    if (better) best = { weight, score };
  }
  return best;
}
