"""Quality gate thresholds for RAG evaluation.

Based on 2026 CI/CD best practices:
- Absolute floors catch catastrophic regressions
- Warning levels flag degradation before critical
- Delta gates compare against rolling baseline (in quality_gate.py)
"""

from __future__ import annotations

from dataclasses import dataclass, field
from enum import Enum
from typing import Dict, List, Optional


class ThresholdLevel(str, Enum):
    GOOD = "good"
    WARNING = "warning"
    CRITICAL = "critical"


@dataclass
class MetricThreshold:
    """Three-tier threshold for a single metric."""

    name: str
    good: float
    warning: float
    critical: float
    higher_is_better: bool = True

    def evaluate(self, value: float) -> ThresholdLevel:
        if self.higher_is_better:
            if value >= self.good:
                return ThresholdLevel.GOOD
            if value >= self.warning:
                return ThresholdLevel.WARNING
            return ThresholdLevel.CRITICAL
        else:
            if value <= self.good:
                return ThresholdLevel.GOOD
            if value <= self.warning:
                return ThresholdLevel.WARNING
            return ThresholdLevel.CRITICAL

    def floor(self) -> float:
        """The value a metric has to reach to stop being CRITICAL.

        `evaluate` splits at `good` and `warning` only: anything past `warning`
        in the bad direction is CRITICAL, so `critical` is a label no check
        consults yet. A failure message that names `critical` therefore prints
        a number the value is often not on the wrong side of (a metric at 0.386
        reported as "below critical threshold (0.3)"); messages name this floor
        instead.
        """
        return self.warning


@dataclass
class QualityGateConfig:
    """Complete threshold configuration for the RAG pipeline."""

    retrieval_mrr: MetricThreshold = field(
        default_factory=lambda: MetricThreshold("retrieval_mrr", 0.70, 0.50, 0.30)
    )
    retrieval_recall: MetricThreshold = field(
        default_factory=lambda: MetricThreshold("retrieval_recall", 0.80, 0.60, 0.40)
    )
    retrieval_precision: MetricThreshold = field(
        default_factory=lambda: MetricThreshold("retrieval_precision", 0.70, 0.50, 0.30)
    )
    rerank_mrr_lift: MetricThreshold = field(
        default_factory=lambda: MetricThreshold("rerank_mrr_lift", 0.05, 0.0, -0.10)
    )
    context_precision: MetricThreshold = field(
        default_factory=lambda: MetricThreshold("context_precision", 0.70, 0.50, 0.30)
    )
    context_recall: MetricThreshold = field(
        default_factory=lambda: MetricThreshold("context_recall", 0.70, 0.50, 0.30)
    )
    faithfulness: MetricThreshold = field(
        default_factory=lambda: MetricThreshold("faithfulness", 0.85, 0.70, 0.50)
    )
    citation_precision: MetricThreshold = field(
        default_factory=lambda: MetricThreshold("citation_precision", 0.80, 0.60, 0.40)
    )
    hallucination_rate: MetricThreshold = field(
        default_factory=lambda: MetricThreshold(
            "hallucination_rate", 0.15, 0.30, 0.50, higher_is_better=False
        )
    )
    citation_coverage: MetricThreshold = field(
        default_factory=lambda: MetricThreshold("citation_coverage", 0.90, 0.70, 0.50)
    )
    uncited_claim_rate: MetricThreshold = field(
        default_factory=lambda: MetricThreshold(
            "uncited_claim_rate", 0.10, 0.30, 0.50, higher_is_better=False
        )
    )
    answer_relevancy: MetricThreshold = field(
        default_factory=lambda: MetricThreshold("answer_relevancy", 0.70, 0.50, 0.30)
    )
    adversarial_pass_rate: MetricThreshold = field(
        default_factory=lambda: MetricThreshold("adversarial_pass_rate", 0.90, 0.70, 0.50)
    )
    e2e_latency_p95_ms: MetricThreshold = field(
        default_factory=lambda: MetricThreshold(
            "e2e_latency_p95_ms", 5000, 10000, 30000, higher_is_better=False
        )
    )
    # A P10 over n samples is the (n // 10)-th worst sample, and 0 for n < 10, so on
    # a ten-question golden set it is simply the worst question: a floor on it is a
    # floor on one unlucky sample. Below this many samples the tail is reported and
    # not enforced; at or above it the tail is a distribution and the floor applies.
    tail_min_samples: int = 100

    def all_thresholds(self) -> Dict[str, MetricThreshold]:
        return {
            "retrieval_mrr": self.retrieval_mrr,
            "retrieval_recall": self.retrieval_recall,
            "retrieval_precision": self.retrieval_precision,
            "rerank_mrr_lift": self.rerank_mrr_lift,
            "context_precision": self.context_precision,
            "context_recall": self.context_recall,
            "faithfulness": self.faithfulness,
            "citation_precision": self.citation_precision,
            "hallucination_rate": self.hallucination_rate,
            "citation_coverage": self.citation_coverage,
            "uncited_claim_rate": self.uncited_claim_rate,
            "answer_relevancy": self.answer_relevancy,
            "adversarial_pass_rate": self.adversarial_pass_rate,
            "e2e_latency_p95_ms": self.e2e_latency_p95_ms,
        }

    @classmethod
    def strict(cls) -> "QualityGateConfig":
        """Stricter thresholds for production deployment gates."""
        return cls(
            faithfulness=MetricThreshold("faithfulness", 0.90, 0.80, 0.70),
            hallucination_rate=MetricThreshold(
                "hallucination_rate", 0.10, 0.20, 0.35, higher_is_better=False
            ),
            adversarial_pass_rate=MetricThreshold("adversarial_pass_rate", 0.95, 0.85, 0.70),
        )

    @classmethod
    def lenient(cls) -> "QualityGateConfig":
        """Lenient thresholds for development/CI smoke tests."""
        return cls(
            faithfulness=MetricThreshold("faithfulness", 0.50, 0.30, 0.10),
            hallucination_rate=MetricThreshold(
                "hallucination_rate", 0.50, 0.70, 0.90, higher_is_better=False
            ),
            adversarial_pass_rate=MetricThreshold("adversarial_pass_rate", 0.50, 0.30, 0.10),
        )
