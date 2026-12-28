"""The gate enforces means at any size, and a tail only when the sample size supports one.

A P10 over ten samples is the single worst sample, so a tail floor there is a floor on
one question. These tests pin the rule rather than today's golden-set size: ten samples
report the tail without enforcing it, a set large enough to have a distribution enforces
it, and the mean is enforced either way.
"""

from libs.rag.evaluation.metrics import DistributionStats
from libs.rag.evaluation.quality_gate import GateVerdict, QualityGate
from libs.rag.evaluation.thresholds import QualityGateConfig


def stats(name: str, count: int, mean: float, p10: float) -> DistributionStats:
    return DistributionStats(
        name=name,
        count=count,
        mean=mean,
        min=p10,
        max=mean,
        p10=p10,
        p50=mean,
        p90=mean,
        p95=mean,
        std=0.0,
    )


def test_ten_question_set_does_not_enforce_a_tail_floor():
    gate = QualityGate()
    result = gate.evaluate(
        metrics={"citation_precision": 0.85},
        distributions={"citation_precision": stats("citation_precision", 10, 0.85, 0.0)},
        check_deltas=False,
    )

    assert result.verdict == GateVerdict.PASS
    check = next(c for c in result.checks if c.metric == "citation_precision")
    assert check.p10 == 0.0
    assert check.p10_enforced is False
    assert "P10=0.000 (diagnostic)" in result.to_summary()


def test_a_tail_floor_still_applies_once_the_set_is_large_enough():
    gate = QualityGate()
    result = gate.evaluate(
        metrics={"citation_precision": 0.85},
        distributions={
            "citation_precision": stats(
                "citation_precision", QualityGateConfig().tail_min_samples, 0.85, 0.0
            )
        },
        check_deltas=False,
    )

    assert result.verdict == GateVerdict.FAIL
    check = next(c for c in result.checks if c.metric == "citation_precision")
    assert check.p10_enforced is True
    assert any("citation_precision" in failure for failure in result.failures)


def test_the_mean_is_enforced_at_any_sample_size():
    gate = QualityGate()
    result = gate.evaluate(
        metrics={"citation_precision": 0.30},
        distributions={"citation_precision": stats("citation_precision", 10, 0.30, 0.30)},
        check_deltas=False,
    )

    assert result.verdict == GateVerdict.FAIL
    check = next(c for c in result.checks if c.metric == "citation_precision")
    assert check.p10_enforced is False
    assert any("citation_precision" in failure for failure in result.failures)


def test_a_perfect_run_passes_when_the_dataset_caps_the_score():
    # Five slots, one or two relevant chunks: a perfect retriever scores 0.30.
    # The nightly failed on exactly this number.
    result = QualityGate().evaluate(
        metrics={"retrieval_precision": 0.30},
        best_possible={"retrieval_precision": 0.30},
        check_deltas=False,
    )

    assert result.verdict == GateVerdict.PASS
    assert result.checks[0].value == 0.30, "the raw score is still what gets reported"
    assert "best possible=0.300" in result.to_summary()


def test_a_poor_run_still_fails_when_the_dataset_caps_the_score():
    result = QualityGate().evaluate(
        metrics={"retrieval_precision": 0.10},
        best_possible={"retrieval_precision": 0.30},
        check_deltas=False,
    )

    assert result.verdict == GateVerdict.FAIL
    assert "raw 0.1000 of a possible 0.3000" in result.failures[0]


def test_a_cap_is_ignored_where_it_makes_no_sense():
    gate = QualityGate()
    lower_is_better = gate.evaluate(
        metrics={"hallucination_rate": 0.8},
        best_possible={"hallucination_rate": 0.9},
        check_deltas=False,
    )
    zero = gate.evaluate(
        metrics={"retrieval_precision": 0.0},
        best_possible={"retrieval_precision": 0.0},
        check_deltas=False,
    )

    assert lower_is_better.verdict == GateVerdict.FAIL
    assert zero.verdict == GateVerdict.FAIL
