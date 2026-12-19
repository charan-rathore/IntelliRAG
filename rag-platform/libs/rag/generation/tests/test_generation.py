"""Tests for LLM generation layer."""

from __future__ import annotations

import pytest

from libs.rag.context.config import ContextAssemblyConfig
from libs.rag.context.models import AssembledContext, AssemblyStats, ContextChunk
from libs.rag.context.service import ContextAssemblyService
from libs.rag.evaluation.faithfulness import FaithfulnessEvaluator
from libs.rag.evaluation.generation_benchmark import GenerationBenchmark
from libs.rag.evaluation.models import EvaluationDataset, EvaluationSample
from libs.rag.generation.citations import extract_claims, parse_citations
from libs.rag.generation.config import GenerationConfig
from libs.rag.generation.ollama import MockLLMClient
from libs.rag.generation.prompts import build_messages, build_system_prompt
from libs.rag.generation.service import GenerationService
from libs.rag.retrieval.models import RetrievedChunk


CHUNKS = [
    RetrievedChunk(
        chunk_id="c1",
        text="Resource fragmentation on cluster nodes causes pod scheduling failures.",
        score=0.9,
        rank=1,
        retriever="hybrid",
        metadata={"document_id": "k8s"},
    ),
    RetrievedChunk(
        chunk_id="c2",
        text="Individual nodes had fragmented CPU and memory allocations.",
        score=0.85,
        rank=2,
        retriever="hybrid",
        metadata={"document_id": "k8s"},
    ),
]


def _assembled_context(query: str = "What causes pod scheduling failures?") -> AssembledContext:
    service = ContextAssemblyService(ContextAssemblyConfig(strategy="top_k", max_chunks=2))
    return service.assemble(query, CHUNKS)


class TestPrompts:
    def test_citation_aware_system_prompt(self):
        cfg = GenerationConfig(prompt_style="citation_aware")
        prompt = build_system_prompt(cfg)
        assert "Source" in prompt
        assert "cite" in prompt.lower()

    def test_build_messages_includes_context(self):
        ctx = _assembled_context()
        messages = build_messages(ctx, GenerationConfig())
        assert len(messages) == 2
        assert ctx.query in messages[1]["content"]
        assert "[Source 1]" in messages[1]["content"]


class TestCitations:
    def test_parse_citations(self):
        ctx = _assembled_context()
        answer = (
            "Pod failures are caused by resource fragmentation [Source 1]. "
            "Nodes had fragmented allocations [Source 2]."
        )
        citations = parse_citations(answer, ctx)
        assert len(citations) == 2
        assert citations[0].chunk_id == "c1"
        assert citations[1].chunk_id == "c2"

    def test_extract_claims(self):
        answer = (
            "Resource fragmentation causes failures [Source 1]. "
            "Nodes had fragmented CPU [Source 2]."
        )
        claims = extract_claims(answer)
        assert len(claims) == 2

    def test_extract_claims_handles_refusal(self):
        claims = extract_claims("I cannot answer based on the provided sources.")
        assert claims == []

    def test_trailing_citation_stays_with_claim(self):
        from libs.rag.generation.citations import citations_for_claim

        ctx = _assembled_context()
        answer = (
            "Resource fragmentation on cluster nodes causes pod scheduling failures. "
            "[Source 1]"
        )
        claims = extract_claims(answer)
        assert len(claims) == 1
        linked = citations_for_claim(answer, claims[0], ctx)
        assert len(linked) == 1
        assert linked[0].source_index == 1

    def test_normalize_bare_numeric_citations(self):
        from libs.rag.generation.citations import normalize_answer_citations, parse_citations

        ctx = _assembled_context()
        raw = (
            "Resource fragmentation caused the failures [1]. "
            "Nodes had fragmented allocations [1].\n\n"
            "[1] # Kubernetes Pod Scheduling Failures"
        )
        cleaned = normalize_answer_citations(raw)
        assert "[Source 1]" in cleaned
        assert "# Kubernetes" not in cleaned
        citations = parse_citations(cleaned, ctx)
        assert len(citations) >= 1


class TestGenerationService:
    def test_generate_with_mock_llm(self):
        mock = MockLLMClient()
        service = GenerationService(
            config=GenerationConfig(),
            llm_client=mock,
        )
        ctx = _assembled_context()
        result = service.generate(ctx)

        assert result.answer
        assert result.has_citations
        assert len(result.citations) >= 1
        assert result.model == "mock-llm"
        assert result.latency_ms >= 0

    def test_refusal_on_empty_context(self):
        service = GenerationService(llm_client=MockLLMClient())
        empty_ctx = AssembledContext(
            query="test",
            chunks=[],
            context_text="",
            citations={},
            stats=AssemblyStats(),
            strategy="top_k",
        )
        result = service.generate(empty_ctx)
        assert result.refused
        assert not result.has_citations

    def test_mock_refuses_off_topic_context_echo(self):
        """Mock must not dump unrelated source text for meta questions."""
        from libs.rag.generation.service import REFUSAL_PHRASE

        mock = MockLLMClient()
        service = GenerationService(llm_client=mock)
        ctx = _assembled_context("what are the things can i ask here about?")
        result = service.generate(ctx)
        assert result.refused or REFUSAL_PHRASE.lower() in result.answer.lower()
        assert "Kubernetes Pod Scheduling Failures" not in result.answer


class TestFaithfulness:
    def test_faithful_answer_scores_high(self):
        mock = MockLLMClient()
        service = GenerationService(llm_client=mock)
        ctx = _assembled_context()
        generation = service.generate(ctx)

        evaluator = FaithfulnessEvaluator(use_llm_judge=False)
        result = evaluator.evaluate(generation, ctx)

        assert result.faithfulness >= 0.5
        assert result.citation_coverage > 0.0
        assert result.total_claims >= 1

    def test_refusal_scores_perfect_faithfulness(self):
        evaluator = FaithfulnessEvaluator()
        from libs.rag.generation.models import GenerationResult, GenerationStats

        gen = GenerationResult(
            query="test",
            answer="I cannot answer based on the provided sources.",
            citations=[],
            model="mock",
            stats=GenerationStats(),
            refused=True,
        )
        ctx = _assembled_context()
        result = evaluator.evaluate(gen, ctx)
        assert result.faithfulness == 1.0
        assert result.refused


class TestGenerationBenchmark:
    def test_benchmark_with_mock_pipeline(self):
        mock = MockLLMClient()
        service = GenerationService(llm_client=mock)
        evaluator = FaithfulnessEvaluator()
        benchmark = GenerationBenchmark(service, evaluator)

        dataset = EvaluationDataset(
            name="test",
            samples=[
                EvaluationSample(
                    question="What causes pod scheduling failures?",
                    ground_truth="Resource fragmentation on nodes.",
                    reference_context=["resource fragmentation"],
                ),
            ],
        )

        def context_fn(question: str) -> AssembledContext:
            return _assembled_context(question)

        result = benchmark.run(dataset, context_fn)
        assert result.num_queries == 1
        assert result.avg_faithfulness > 0.0
        assert result.citation_rate > 0.0

    def test_uncited_rate_is_pooled_not_a_mean_of_per_answer_rates(self):
        """The gate scores the same number the report prints.

        One answer with a single uncited claim and one with nine cited claims:
        the mean of the two per-answer rates is 0.5, the pooled count is 1 in 10.
        The report prints "1 of 10 claims carried no citation", so the gated
        value has to be the pooled one or the number and the sentence disagree.
        """
        from libs.rag.evaluation.generation_benchmark import (
            GenerationBenchmark,
            GenerationEvalResult,
        )
        from libs.rag.generation.config import GenerationConfig

        def answer(total_claims: int, uncited_claims: int) -> GenerationEvalResult:
            return GenerationEvalResult(
                question="q",
                faithfulness=1.0,
                citation_precision=1.0,
                citation_recall=1.0,
                hallucination_rate=0.0,
                citation_coverage=1.0,
                answer_relevancy=1.0,
                refused=False,
                has_citations=True,
                generation_latency_ms=0,
                eval_latency_ms=0,
                uncited_claim_rate=uncited_claims / total_claims,
                total_claims=total_claims,
                uncited_claims=uncited_claims,
                ragas_faithfulness=None,
                ragas_answer_relevancy=None,
            )

        benchmark = GenerationBenchmark.__new__(GenerationBenchmark)
        result = benchmark._aggregate(
            "fixture",
            GenerationConfig(model="fixture"),
            [answer(1, 1), answer(9, 0)],
        )

        assert result.uncited_claims == 1
        assert result.total_claims == 10
        assert result.avg_uncited_claim_rate == pytest.approx(0.1)
        assert result.avg_uncited_claim_rate != pytest.approx(0.5)


class TestCitationIntegrity:
    """Fabricated citations must not resolve or survive in the answer text."""

    @staticmethod
    def _ctx(ranks=(1, 2)) -> AssembledContext:
        from libs.rag.context.models import ContextChunk, AssemblyStats

        chunks = [
            ContextChunk(
                chunk_id=f"c{r}",
                text=f"chunk text {r}",
                score=0.9,
                rank=r,
                token_count=10,
                citation_label=f"[Source {r}]",
            )
            for r in ranks
        ]
        return AssembledContext(
            query="q",
            chunks=chunks,
            context_text="",
            citations={},
            stats=AssemblyStats(),
            strategy="top_k",
        )

    def test_out_of_range_citation_dropped_and_marker_stripped(self):
        from libs.rag.generation.citations import strip_unresolved_citations

        ctx = self._ctx(ranks=(1, 2))
        answer = "The docs cover this fully [Source 9]."
        citations = parse_citations(answer, ctx)
        assert citations == [], "out-of-range citation must not resolve"
        cleaned = strip_unresolved_citations(answer, {c.source_index for c in citations})
        assert "[Source 9]" not in cleaned
        assert cleaned == "The docs cover this fully."

    def test_no_positional_fallback_for_nonstandard_ranks(self):
        ctx = self._ctx(ranks=(10, 11))
        answer = "Something grounded [Source 1]."
        citations = parse_citations(answer, ctx)
        assert citations == [], "[Source 1] must not bind positionally to rank-10 chunk"

    def test_service_does_not_fabricate_source_one(self):
        class CitationFreeClient:
            def generate(self, messages, cfg):
                return {
                    "content": "Resource fragmentation caused the scheduling failures.",
                    "model": "stub",
                    "prompt_tokens": 10,
                    "completion_tokens": 8,
                    "total_tokens": 18,
                }

        service = GenerationService(llm_client=CitationFreeClient())
        result = service.generate(_assembled_context())
        assert result.citations == [], "uncited answer must not gain a fabricated [Source 1]"
        assert "[Source" not in result.answer
        assert result.stats.citations_found == 0

    def test_service_keeps_resolved_citations(self):
        service = GenerationService(llm_client=MockLLMClient())
        result = service.generate(_assembled_context())
        assert result.citations, "real citations still resolve"
        assert all("[Source" in result.answer for _ in [0])


class TestOpenRouterClient:
    """OpenRouter provider shares the web platform's config and env key."""

    def test_default_config_matches_web_platform(self):
        cfg = GenerationConfig.for_openrouter()
        assert cfg.provider == "openrouter"
        assert cfg.model == "google/gemini-3.7-flash"
        assert cfg.base_url == "https://openrouter.ai/api/v1"

    def test_service_selects_openrouter_only_when_configured(self):
        from libs.rag.generation.ollama import OllamaClient
        from libs.rag.generation.openrouter import OpenRouterClient

        assert isinstance(GenerationService(GenerationConfig()).llm_client, OllamaClient)
        assert isinstance(
            GenerationService(GenerationConfig.for_openrouter()).llm_client,
            OpenRouterClient,
        )

    def test_missing_key_is_an_explicit_error(self, monkeypatch):
        from libs.rag.generation.openrouter import OpenRouterClient

        monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
        client = OpenRouterClient()
        assert not client.is_available()
        with pytest.raises(RuntimeError, match="OPENROUTER_API_KEY"):
            client.generate([{"role": "user", "content": "hi"}], None)

    def test_generate_maps_openai_response(self, monkeypatch):
        from libs.rag.generation import openrouter

        calls = {}

        class FakeResponse:
            status_code = 200

            def json(self):
                return {
                    "model": "google/gemini-3.7-flash",
                    "choices": [{"message": {"content": " grounded answer [Source 1]"}}],
                    "usage": {"prompt_tokens": 120, "completion_tokens": 9, "total_tokens": 129},
                }

        class FakeHttpxClient:
            def __init__(self, base_url, timeout):
                calls["base_url"] = base_url

            def post(self, path, json=None, headers=None):
                calls["path"] = path
                calls["json"] = json
                calls["headers"] = headers
                return FakeResponse()

        monkeypatch.setenv("OPENROUTER_API_KEY", "sk-or-test")
        monkeypatch.setattr(openrouter, "httpx", type("m", (), {"Client": FakeHttpxClient}), raising=False)
        import httpx as real_httpx

        monkeypatch.setattr(real_httpx, "Client", FakeHttpxClient)
        client = openrouter.OpenRouterClient()
        assert client.is_available()
        out = client.generate([{"role": "user", "content": "q"}], None)
        assert out["content"] == " grounded answer [Source 1]"
        assert out["prompt_tokens"] == 120
        assert out["completion_tokens"] == 9
        assert out["total_tokens"] == 129
        assert calls["path"] == "/chat/completions"
        assert calls["headers"]["Authorization"] == "Bearer sk-or-test"
        assert calls["json"]["model"] == "google/gemini-3.7-flash"
        assert calls["json"]["stream"] is False
