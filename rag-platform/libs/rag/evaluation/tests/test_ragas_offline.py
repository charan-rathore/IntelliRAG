"""The evaluator must fall back fast, with finite scores, when no LLM is reachable.

Regression: with no Ollama server (CI), each benchmark test spent 3-4 minutes
in per-sample retries inside ragas.evaluate and then failed on NaN scores.
"""
import socket
import time

from libs.rag.evaluation import ragas_wrapper
from libs.rag.evaluation.ragas_wrapper import (
    RagasConfig,
    RagasEvaluator,
    _finite_scores,
    _metric_value,
    _ollama_reachable,
)


def _closed_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def test_probe_fails_fast_on_a_closed_port():
    start = time.monotonic()
    assert _ollama_reachable(f"http://127.0.0.1:{_closed_port()}") is False
    assert time.monotonic() - start < 3


def test_probe_rejects_garbage_urls():
    assert _ollama_reachable("not a url") is False


def test_retrieval_falls_back_quickly_without_ollama():
    evaluator = RagasEvaluator(RagasConfig.for_ollama(base_url=f"http://127.0.0.1:{_closed_port()}"))
    evaluator._ragas_available = True  # exercise the LLM path even where ragas isn't installed
    start = time.monotonic()
    scores = evaluator.evaluate_retrieval(
        questions=["What is CPU?"],
        contexts=[["CPU is specified in cores."]],
        ground_truths=["CPU is the processor, specified in cores."],
    )
    assert time.monotonic() - start < 5
    assert _finite_scores(scores, ["context_precision", "context_recall"])
    assert 0 <= scores["context_precision"] <= 1
    assert 0 <= scores["context_recall"] <= 1


def test_metric_value_handles_per_sample_lists_and_nan():
    assert _metric_value(0.5) == 0.5
    assert _metric_value([1.0, 0.0, float("nan")]) == 0.5
    nan = _metric_value([float("nan"), None])
    assert nan != nan  # still NaN, so the caller falls back
    assert not _finite_scores({"a": float("nan")}, ["a"])
    assert not _finite_scores({}, ["a"])
    assert _finite_scores({"a": 0.2}, ["a"])


def test_nan_results_from_ragas_trigger_the_fallback(monkeypatch):
    evaluator = RagasEvaluator(RagasConfig())
    evaluator._ragas_available = True
    monkeypatch.setattr(evaluator, "_initialize_llm", lambda: None)

    class FakeResult(dict):
        pass

    import sys
    import types

    fake_ragas = types.ModuleType("ragas")
    fake_ragas.evaluate = lambda *a, **k: FakeResult(context_precision=[float("nan")], context_recall=[float("nan")])
    fake_metrics = types.ModuleType("ragas.metrics")
    fake_metrics.context_precision = object()
    fake_metrics.context_recall = object()
    fake_datasets = types.ModuleType("datasets")
    fake_datasets.Dataset = types.SimpleNamespace(from_dict=lambda d: d)
    monkeypatch.setitem(sys.modules, "ragas", fake_ragas)
    monkeypatch.setitem(sys.modules, "ragas.metrics", fake_metrics)
    monkeypatch.setitem(sys.modules, "datasets", fake_datasets)

    scores = evaluator.evaluate_retrieval(["q"], [["CPU cores"]], ["CPU cores"])
    assert _finite_scores(scores, ["context_precision", "context_recall"])
