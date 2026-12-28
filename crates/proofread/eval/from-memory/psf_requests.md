# How do retries and connection pooling work in requests?

`Session` in `src/requests/sessions.py` mounts an `HTTPAdapter` for `https://` and `http://`. The adapter, in `src/requests/adapters.py`, builds a urllib3 `PoolManager` in `init_poolmanager()`. Sizes come from `DEFAULT_POOLSIZE`, and `DEFAULT_RETRIES` is 0, so nothing is retried unless you pass a `Retry` as `max_retries`.

`HTTPAdapter.send()` picks the connection with `get_connection_with_tls_context()`, checks the certificate settings in `cert_verify()`, and turns the result into a `Response` with `build_response()`. Redirects are handled in `SessionRedirectMixin.resolve_redirects()`; the limit is `DEFAULT_REDIRECT_LIMIT`. Stale connections are cleaned up by `prune_idle_connections()`.

Per-request timeouts are validated in `src/requests/adapters.py` and become a `TimeoutSauce`. Tests live in `tests/test_adapters.py` and `tests/test_requests.py`.
