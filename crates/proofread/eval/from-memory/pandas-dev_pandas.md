# Where is groupby implemented in pandas?

`DataFrame.groupby()` in `pandas/core/frame.py` returns a `DataFrameGroupBy`, defined in `pandas/core/groupby/generic.py`. Shared behaviour is in `pandas/core/groupby/groupby.py`, in `GroupBy` and `BaseGroupBy`.

Keys are turned into groupings by `get_grouper()` in `pandas/core/groupby/grouper.py`. The split itself is `BaseGrouper` in `pandas/core/groupby/ops.py`, and fast aggregations are Cython kernels in `pandas/_libs/groupby.pyx`, such as `group_sum`, `group_mean` and `group_nunique_fast`. `WrappedCythonOp` picks the right one.

Numba versions live in `pandas/core/_numba/kernels/`. String aggregations are mapped through `reconstruct_func()` in `pandas/core/apply.py`. Whether NA keys are kept is `dropna`, and categories depend on `observed`.

Tests are in `pandas/tests/groupby/test_groupby.py`; benchmarks in `asv_bench/benchmarks/groupby.py`.
