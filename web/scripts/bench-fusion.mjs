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
  const score = new Map();
  const order = new Map();
  denseIds.forEach((id, i) => {
    score.set(id, (score.get(id) ?? 0) + denseWeight / (k + i + 1));
    if (!order.has(id)) order.set(id, order.size);
  });
  keywordIds.forEach((id, i) => {
    score.set(id, (score.get(id) ?? 0) + 1 / (k + i + 1));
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
