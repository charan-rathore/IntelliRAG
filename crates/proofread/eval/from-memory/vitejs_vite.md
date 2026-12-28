# How does Vite's dependency pre-bundling work?

The optimizer lives in `packages/vite/src/node/optimizer/index.ts`. `optimizeDeps()` is the entry point, and `discoverProjectDependencies()` calls `scanImports()` in `packages/vite/src/node/optimizer/scan.ts` to find bare imports. New ones found at runtime are handled by `createDepsOptimizer()` in `packages/vite/src/node/optimizer/optimizer.ts`.

Results are written to `node_modules/.vite/deps` with a `_metadata.json`. The cache key comes from `getDepHash()`, which mixes `getLockfileHash()` and `getConfigHash()`. Force a rebuild with `--force` or `optimizeDeps.force`.

Interop for CommonJS is decided by `needsInterop()`. Configure it with `optimizeDeps.include`, `optimizeDeps.exclude` and `optimizeDeps.warmupEntries`. Debug it with `DEBUG="vite:deps"`.

Tests are in `playground/optimize-deps/`. Run them with `pnpm run test-serve optimize-deps`.
