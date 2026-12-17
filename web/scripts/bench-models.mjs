/**
 * Helpers for benchmark-only models (never used by the product).
 *
 * The product's embedder verifies its model files and then turns off remote
 * downloads on the shared @huggingface/transformers env, so nothing it has
 * not hashed can be read (#168). A benchmark that loads a second model, such
 * as semantic-bench's cross-encoder, needs downloads for that one load only.
 */
export async function withRemoteModels(env, load) {
  const before = env.allowRemoteModels;
  env.allowRemoteModels = true;
  try {
    return await load();
  } finally {
    env.allowRemoteModels = before;
  }
}

/**
 * CI pipes the bench through `tee` into the job summary and the PR comment,
 * which hides its exit code. Print the failure where people read the results.
 */
export function reportBenchFailure(error, print = console.log) {
  const message = error instanceof Error ? error.message : String(error);
  print(`\n**Semantic bench failed:** ${message.split("\n")[0]}\n`);
  return 1;
}
