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
