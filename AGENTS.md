# Delivery workflow

The user requests continuous GitHub progress: commit and push each small, successfully verified feature or fix before starting the next increment. Run checks appropriate to the change, keep commits focused, and verify production after deployment. Do not include secrets, temporary debug probes, or unrelated work.

Tests under `web/src/lib/rag` run with `npm run test:rag` from `web/` - that is `tsx --test`, which is what CI runs. They are `node:test` files and the rag library imports without file extensions, so `vitest` collects nothing from them and bare `node --test` cannot resolve their imports. Use the script rather than either of those.

Before choosing what to work on, read [docs/GOALS.md](docs/GOALS.md). When two choices look equal, or before doing something nobody asked for, read [docs/PRINCIPLES.md](docs/PRINCIPLES.md).
