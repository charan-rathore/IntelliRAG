# How does FastAPI resolve dependencies?

Each path function is analysed once by `get_dependant()` in `fastapi/dependencies/utils.py`, which returns a `Dependant` (defined in `fastapi/dependencies/models.py`). At request time `solve_dependencies()` walks that tree and calls each dependency, reusing results through `dependency_cache`.

Parameters are classified by `analyze_param()`, and request bodies are read by `request_body_to_args()`. Generator dependencies are wrapped by `solve_generator()` using `contextmanager_in_threadpool()` from `fastapi/concurrency.py`.

The route itself is `APIRoute` in `fastapi/routing.py`; its handler is built by `get_request_handler()`, and the response is validated by `serialize_response()`. To override a dependency in tests, set `app.dependency_overrides`. The provider is stored as `dependency_overrides_provider`.

Tests for this are in `tests/test_dependency_cache.py` and `tests/test_dependency_overrides.py`. Format with `scripts/format.sh` and run `scripts/test.sh`.
