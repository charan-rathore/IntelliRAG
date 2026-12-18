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
