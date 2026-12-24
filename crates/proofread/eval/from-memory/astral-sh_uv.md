# Where is dependency resolution implemented in uv?

The resolver is its own crate, `crates/uv-resolver/`. The main loop is in `crates/uv-resolver/src/resolver/mod.rs`, in `ResolverState::solve()`, which drives PubGrub through `pubgrub`'s `State`. Package identity is `PubGrubPackage`, and priorities are kept by `PubGrubPriorities`.

Candidate versions are chosen by `CandidateSelector` in `crates/uv-resolver/src/candidate_selector.rs`. Universal resolution forks on markers using `ResolverMarkers` and `ForkState`. The lockfile format is in `crates/uv-resolver/src/lock/mod.rs`, with `Lock::from_resolution()`.

Preferences from an existing lock come from `crates/uv-resolver/src/preferences.rs`. The CLI definitions are in `crates/uv-cli/src/lib.rs`, and `uv lock` starts in `crates/uv/src/commands/project/lock.rs` at `do_safe_lock()`. You can change the strategy with `--resolution` (`lowest-direct`) and set `UV_EXCLUDE_NEWER` or `UV_RESOLUTION_MODE`.

Snapshot tests are in `crates/uv/tests/it/lock.rs`. Run them with `cargo nextest run`.
