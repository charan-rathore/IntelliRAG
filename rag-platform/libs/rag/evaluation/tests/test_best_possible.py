"""What a perfect system would score, so a gate never asks for more than that."""

import json
from pathlib import Path

import pytest

from libs.rag.evaluation.faithfulness import answer_relevancy
from libs.rag.evaluation.retrieval_benchmark import best_precision_at_k, precision_at_k
from libs.rag.evaluation.thresholds import QualityGateConfig

GOLDEN = Path(__file__).resolve().parents[4] / "data/eval/golden_dataset.json"


@pytest.mark.parametrize(
    "relevant, k, best",
    [({"a"}, 5, 0.2), ({"a", "b"}, 5, 0.4), (set("abcdefg"), 5, 1.0), (set(), 5, 0.0), ({"a"}, 0, 0.0)],
)
def test_best_precision_is_what_a_perfect_ranking_scores(relevant, k, best):
    assert best_precision_at_k(relevant, k) == pytest.approx(best)
    assert precision_at_k(sorted(relevant) + ["x"] * k, relevant, k) == pytest.approx(best)


def test_the_golden_answers_themselves_sit_below_the_raw_relevancy_floor():
    # The reason answer_relevancy is judged against them: a floor of 0.50 on word
    # overlap rejects the answers this project wrote down as correct.
    samples = json.loads(GOLDEN.read_text())["samples"]
    scores = [answer_relevancy(s["question"], s["ground_truth"]) for s in samples]

    assert sum(scores) / len(scores) < QualityGateConfig().answer_relevancy.floor()
