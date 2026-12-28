"""Quality gate evaluation with absolute floors and baseline delta checks."""

from __future__ import annotations

from dataclasses import dataclass, field
from enum import Enum
from typing import Dict, List, Optional

from .baseline import BaselineMetrics, BaselineStore, DeltaResult
from .metrics import DistributionStats
from .thresholds import MetricThreshold, QualityGateConfig, ThresholdLevel


class GateVerdict(str, Enum):
    PASS = "pass"
    WARNING = "warning"
    FAIL = "fail"


def failure_text(
    name: str,
    value: float,
    threshold: MetricThreshold,
    p10: Optional[float] = None,
) -> str:
    """Say which number failed and against which floor.

    The floor is the one the verdict used (threshold.floor()), in the metric's
    own direction: a lower-is-better metric fails above it, not below.
    """
    side = "below" if threshold.higher_is_better else "above"
    passing_side = "above" if threshold.higher_is_better else "below"
    floor = threshold.floor()
    if p10 is None:
        return f"{name}={value:.4f} {side} the {floor:.2f} failure floor"
    return (
        f"{name} tail P10={p10:.4f} {side} the {floor:.2f} failure floor; "
        f"mean {value:.4f} is {passing_side} it"
    )


@dataclass
class GateCheck:
    """Result of a single metric gate check."""

    metric: str
    value: float
    threshold: MetricThreshold
    level: ThresholdLevel
    verdict: GateVerdict
    message: str
    p10: Optional[float] = None
    p10_enforced: bool = False
    # The highest score this dataset allows, when that is below 1.
    best_possible: Optional[float] = None

    def to_dict(self) -> dict:
        return {
            "metric": self.metric,
            "value": round(self.value, 4),
            "level": self.level.value,
            "verdict": self.verdict.value,
            "message": self.message,
            "p10": round(self.p10, 4) if self.p10 is not None else None,
            "p10_enforced": self.p10_enforced,
            "best_possible": (
                round(self.best_possible, 4) if self.best_possible is not None else None
            ),
        }


@dataclass
class QualityGateResult:
    """Complete quality gate evaluation."""

    verdict: GateVerdict
    checks: List[GateCheck] = field(default_factory=list)
    delta_checks: List[DeltaResult] = field(default_factory=list)
    failures: List[str] = field(default_factory=list)
    warnings: List[str] = field(default_factory=list)
    notes: List[str] = field(default_factory=list)

    @property
    def passed(self) -> bool:
        return self.verdict == GateVerdict.PASS

    def to_summary(self) -> str:
        lines = [
            f"Quality Gate: {self.verdict.value.upper()}",
            f"Checks: {len(self.checks)} | Failures: {len(self.failures)} | Warnings: {len(self.warnings)}",
            "-" * 60,
        ]
        for check in self.checks:
            marker = {"pass": "✓", "warning": "!", "fail": "✗"}.get(check.verdict.value, "?")
            p10_str = ""
            if check.p10 is not None:
                p10_str = f" P10={check.p10:.3f}"
                if not check.p10_enforced:
                    p10_str += " (diagnostic)"
            if check.best_possible is not None:
                p10_str += f" best possible={check.best_possible:.3f}"
            lines.append(
                f"  [{marker}] {check.metric}: {check.value:.4f} "
                f"({check.level.value}){p10_str}"
            )
        if self.notes:
            lines.append("")
            for note in self.notes:
                lines.append(f"  {note}")
        if self.failures:
            lines.append("\nFailures:")
            for f in self.failures:
                lines.append(f"  - {f}")
        if self.warnings:
            lines.append("\nWarnings:")
            for w in self.warnings:
                lines.append(f"  - {w}")
        if self.delta_checks:
            lines.append("\nBaseline Deltas:")
            for d in self.delta_checks:
                sig = "*" if d.significant else ""
                lines.append(
                    f"  {d.metric}: {d.current:.4f} vs {d.baseline:.4f} "
                    f"({d.direction}{sig})"
                )
        return "\n".join(lines)


class QualityGate:
    """Evaluate metrics against thresholds and baselines."""

    def __init__(
        self,
        config: Optional[QualityGateConfig] = None,
        baseline_store: Optional[BaselineStore] = None,
    ) -> None:
        self.config = config or QualityGateConfig()
        self.baseline_store = baseline_store

    def evaluate(
        self,
        metrics: Dict[str, float],
        distributions: Optional[Dict[str, DistributionStats]] = None,
        baseline: Optional[BaselineMetrics] = None,
        per_sample: Optional[Dict[str, List[float]]] = None,
        check_deltas: bool = True,
        best_possible: Optional[Dict[str, float]] = None,
    ) -> QualityGateResult:
        """Run all gate checks against current metrics.

        `best_possible` holds the score a perfect system would get on this dataset,
        for metrics where that is below 1. Such a metric is judged as a share of
        what was possible: asking for five chunks when only one is relevant caps
        precision at 0.20, and a 0.50 floor on the raw number fails everybody.
        """
        checks: List[GateCheck] = []
        failures: List[str] = []
        warnings: List[str] = []

        for name, threshold in self.config.all_thresholds().items():
            value = metrics.get(name)
            if value is None:
                continue

            ceiling = (best_possible or {}).get(name)
            if ceiling is not None and not (threshold.higher_is_better and 0 < ceiling < 1):
                ceiling = None

            def judged(score: float, ceiling: Optional[float] = ceiling) -> float:
                return score if ceiling is None else min(score / ceiling, 1.0)

            level = threshold.evaluate(judged(value))
            mean_critical = level == ThresholdLevel.CRITICAL
            p10 = None
            p10_enforced = False
            if distributions and name in distributions:
                stats = distributions[name]
                p10 = stats.p10
                # A tail needs enough samples to be a distribution: over ten samples a
                # P10 is the single worst one, and failing the gate on it fails the gate
                # on one unlucky question. Report it, do not enforce it, until the
                # golden set is large enough for the floor to mean something.
                p10_enforced = stats.count >= self.config.tail_min_samples
                if p10 is not None and p10_enforced:
                    p10_level = threshold.evaluate(judged(p10))
                    if p10_level == ThresholdLevel.CRITICAL:
                        level = ThresholdLevel.CRITICAL
                        warnings.append(
                            f"{name} P10={p10:.3f} below critical floor"
                        )

            if level == ThresholdLevel.CRITICAL:
                verdict = GateVerdict.FAIL
                # Say which number failed: the mean, or only the worst-10% tail.
                if mean_critical:
                    text = failure_text(name, judged(value), threshold)
                    if ceiling is not None:
                        text += f" (raw {value:.4f} of a possible {ceiling:.4f})"
                    failures.append(text)
                else:
                    failures.append(
                        failure_text(name, judged(value), threshold, judged(p10))
                    )
            elif level == ThresholdLevel.WARNING:
                verdict = GateVerdict.WARNING
                warnings.append(
                    f"{name}={judged(value):.4f} in warning zone "
                    f"({threshold.warning}-{threshold.good})"
                )
            else:
                verdict = GateVerdict.PASS

            checks.append(
                GateCheck(
                    metric=name,
                    value=value,
                    threshold=threshold,
                    level=level,
                    verdict=verdict,
                    message=f"{name}={value:.4f} → {level.value}",
                    p10=p10,
                    p10_enforced=p10_enforced,
                    best_possible=ceiling,
                )
            )

        delta_checks: List[DeltaResult] = []
        if check_deltas and baseline is not None:
            delta_checks = BaselineStore(".").compare(
                metrics, baseline, per_sample, None
            )
            for delta in delta_checks:
                if delta.significant and delta.direction == "degraded":
                    warnings.append(
                        f"Significant degradation in {delta.metric}: "
                        f"{delta.current:.4f} vs baseline {delta.baseline:.4f}"
                    )

        overall = GateVerdict.PASS
        if failures:
            overall = GateVerdict.FAIL
        elif warnings:
            overall = GateVerdict.WARNING

        return QualityGateResult(
            verdict=overall,
            checks=checks,
            delta_checks=delta_checks,
            failures=failures,
            warnings=warnings,
        )
