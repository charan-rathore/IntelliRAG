"""The query and document sides must be embedded under the model's instructions.

nomic-embed-text-v1.5's model card asks for "search_query: " on queries and
"search_document: " on documents. Prefixing only the query side embeds the two
in different spaces, so similarity between a chunk and a question is computed
between mismatched instructions rather than between comparable vectors.
"""

from __future__ import annotations

import numpy as np
import pytest

from libs.rag.embeddings.config import EmbeddingConfig
from libs.rag.embeddings.embedder import Embedder
from libs.rag.embeddings.retriever import MultiModelRetriever


def test_nomic_config_carries_both_prefixes():
    cfg = EmbeddingConfig.for_nomic()
    assert cfg.query_prefix == "search_query: "
    assert cfg.document_prefix == "search_document: "


def test_default_config_is_not_one_sided():
    """The dataclass defaults are nomic-flavoured; both sides must agree."""
    cfg = EmbeddingConfig()
    assert cfg.query_prefix == "search_query: "
    assert cfg.document_prefix == "search_document: "


def test_embedder_applies_each_prefix_to_its_own_side(monkeypatch):
    """Capture the text actually handed to the backend, per call."""
    seen: list[list[str]] = []

    monkeypatch.setattr(Embedder, "_initialize", lambda self: None)
    monkeypatch.setattr(
        Embedder,
        "_embed_ollama",
        lambda self, texts, **_: (seen.append(list(texts)) or np.zeros((len(texts), 768), dtype=np.float32)),
    )

    embedder = Embedder(EmbeddingConfig.for_nomic())
    embedder.embed_documents(["a stored chunk"])
    embedder.embed_query("a user question")

    assert seen[0] == ["search_document: a stored chunk"], "documents must carry the document instruction"
    assert seen[1] == ["search_query: a user question"], "queries must carry the query instruction"


def test_unknown_model_gets_no_instructions():
    """A model we know nothing about must not inherit another model's prefixes."""
    cfg = EmbeddingConfig.for_model("text-embedding-3-small")
    assert cfg.query_prefix is None, "unknown model must not get nomic's query instruction"
    assert cfg.document_prefix is None, "unknown model must not get nomic's document instruction"


def test_known_models_keep_their_own_contract():
    assert EmbeddingConfig.for_model("nomic-embed-text").document_prefix == "search_document: "
    assert EmbeddingConfig.for_model("nomic-ai/nomic-embed-text-v1.5").document_prefix == "search_document: "
    mxbai = EmbeddingConfig.for_model("mxbai-embed-large")
    assert mxbai.query_prefix == "Represent this sentence for searching relevant passages: "
    assert mxbai.document_prefix is None, "mxbai documents are embedded bare"
    minilm = EmbeddingConfig.for_model("all-MiniLM-L6-v2")
    assert minilm.query_prefix is None and minilm.document_prefix is None


def test_multi_model_retriever_does_not_prefix_an_unknown_model():
    """The retriever is where the wrong config used to be built."""
    retriever = MultiModelRetriever([])  # no chunks, so no model is loaded
    cfg = retriever._get_retriever("text-embedding-3-small").config
    assert cfg.query_prefix is None
    assert cfg.document_prefix is None
