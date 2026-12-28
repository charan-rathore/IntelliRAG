# How do runes work inside Svelte 5?

The compiler turns `$state` into calls to the client runtime. Transformation happens in `packages/svelte/src/compiler/phases/3-transform/`, after analysis in `packages/svelte/src/compiler/phases/2-analyze/index.js`.

At runtime signals are created by `source()` in `packages/svelte/src/internal/client/reactivity/sources.js`, deriveds in `packages/svelte/src/internal/client/reactivity/deriveds.js`, and effects in `packages/svelte/src/internal/client/reactivity/effects.js`. The scheduler is in `packages/svelte/src/internal/client/runtime.js`: `get()`, `untrack()`, `flush_sync()`, and dirty checking in `is_dirty()`.

Deep reactivity uses `proxy()` from `packages/svelte/src/internal/client/proxy.js`. Flags such as `DERIVED`, `MAYBE_DIRTY` and `BRANCH_EFFECT` are in `packages/svelte/src/internal/client/constants.js`. Batching is handled by `BatchScheduler`.

Runtime tests are in `packages/svelte/tests/runtime-runes/`, run with `pnpm test runtime-runes`. Type-check with `pnpm check` and lint with `pnpm lint`.
