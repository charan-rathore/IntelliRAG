# How does pytest rewrite assertions, and where would I start reading?

Assertion rewriting lives in `src/_pytest/assertion/rewrite.py`. The import hook is `AssertionRewritingHook`, which implements `find_spec` and `exec_module`, and the AST work is done by `AssertionRewriter`. Its `visit_Assert()` method turns an `assert` into code that keeps the intermediate values.

The hook is installed from `src/_pytest/assertion/__init__.py` by `install_importhook()`. Plugins can opt in with `pytest.register_assert_rewrite()`. The readable diffs come from `src/_pytest/assertion/util.py`, mostly `assertrepr_compare()` and `_compare_eq_any()`.

Rewritten files are cached as `.pyc` files, named using `PYTEST_TAG`. You can turn it all off with `--assert=plain`. Truncation of long diffs is in `src/_pytest/assertion/truncate.py`, controlled by `DEFAULT_MAX_LINES`, and you can configure it with `truncation_limit_lines`.

The tests are in `testing/test_assertrewrite.py`. Run them with `tox -e py312 -- testing/test_assertrewrite.py`.
