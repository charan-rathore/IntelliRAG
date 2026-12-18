# Embedder bake-off on CoSQA

Benchmark: CoSQA dev split, 604 query/code pairs over 552 unique functions. Every arm embeds the whole function corpus and every query, then ranks by cosine similarity over L2-normalized vectors and reports where the paired function lands. 604 x 552 = 333k comparisons per arm. CPU only (torch CPU wheels, sentence-transformers), no fine-tuning, no reranking, no API key.

## Why this page exists

This is the measurement behind #252. That change stopped appending one family's prefixes to whichever model was configured, and gave each model its own documented convention instead.

The numbers below are the case for it. Handing a model another family's prefix costs up to 14.3 MRR points, and it costs most on exactly the models that document no prefix of their own. That is not a style preference. A retriever that appends "the usual" prefixes to whatever embedder is configured is a defect, and this page is what shows the size of it.

It is worth keeping the two claims apart, because only one of them survives the data: the fix is correct, and the prefixes are not a retrieval win. What the fix repairs is a contract violation; what it does not do is make retrieval better. Both halves are measured here.

Three arms per model where the model documents a convention:
- **none**: raw text, no prefixes.
- **correct**: the prefixes the model's own documentation asks for.
- **wrong**: a different family's convention (nomic's `search_document:` / `search_query:` for everyone except nomic, where the wrong arm is e5's `passage:` / `query:`).

Ranked by the best MRR@10 each model reached. Read it with the caveats at the end of the page: CoSQA queries are short single-function descriptions, which flatters small models and is the case where a prefix has least to work with.

| # | model | params | best MRR@10 | arm that wins | R@1 | R@5 | R@10 | wall clock |
|---|---|---|---|---|---|---|---|---|
| 1 | BAAI/bge-large-en-v1.5 | 335M | **80.89** | none | 70.53 | 94.87 | 97.19 | 131s |
| 2 | BAAI/bge-base-en-v1.5 | 109M | 80.75 | correct | 70.70 | 94.70 | 97.52 | 46s |
| 3 | sentence-transformers/all-MiniLM-L6-v2 | 22.7M | 78.56 | none | 66.89 | 93.71 | 96.85 | 9s |
| 4 | intfloat/e5-base-v2 | 109M | 77.23 | correct | 65.07 | 93.21 | 96.69 | 44s |
| 5 | BAAI/bge-small-en-v1.5 | 33M | 76.86 | none | 64.74 | 92.22 | 97.35 | 11s |
| 6 | intfloat/e5-small-v2 | 33M | 74.85 | correct | 63.41 | 90.73 | 95.20 | 11s |
| 7 | nomic-ai/nomic-embed-text-v1.5 | 137M | 70.42 | none | 58.11 | 87.91 | 92.88 | 51s |
| 8 | paraphrase-multilingual-MiniLM-L12-v2 | 118M | 49.97 | none | 37.75 | 66.89 | 75.99 | 10s |

`mxbai-embed-large-v1` was still loading when this was written; its row is pending.

## Does the model need a prefix at all

| model | none | correct prefix | delta |
|---|---|---|---|
| e5-base-v2 | 75.71 | 77.23 | **+1.52** |
| e5-small-v2 | 74.65 | 74.85 | +0.20 |
| bge-base-en-v1.5 | 80.44 | 80.75 | +0.31 |
| bge-large-en-v1.5 | 80.89 | 80.75 | -0.14 |
| bge-small-en-v1.5 | 76.86 | 75.33 | **-1.53** |
| nomic-embed-text-v1.5 | 70.42 | 69.83 | -0.59 |

Only the e5 family gets a real gain, and only at base size. bge's documented query instruction is a wash at base, a small loss at small, and a small loss at large. nomic's own prefixes lose points on its own model. On this corpus the prefix is not a quality lever; it is a contract the model was trained with, and honouring it should be described that way.

## What a wrong prefix costs

| model | correct | wrong | cost |
|---|---|---|---|
| bge-small-en-v1.5 | 75.33 | 61.02 | **-14.31** |
| bge-base-en-v1.5 | 80.75 | 70.86 | **-9.89** |
| all-MiniLM-L6-v2 | (no prefix) 78.56 | 72.84 | -5.72 |
| paraphrase-multilingual-MiniLM | (no prefix) 49.97 | 42.41 | -7.56 |
| e5-base-v2 | 77.23 | 76.38 | -0.85 |
| e5-small-v2 | 74.85 | 71.71 | -3.14 |
| bge-large-en-v1.5 | 80.75 | 75.26 | -5.49 |

This is the column nobody publishes. Handing a model another family's prefix costs up to 14 MRR points, and it costs most on exactly the models that document no prefix of their own (MiniLM, multilingual) or that document an instruction rather than a tag (bge). A router that appends "the usual" prefixes to whatever model is configured is a real defect, not a stylistic one.

## What to ship, and the trade-off

- **bge-base-en-v1.5** is the pick: 80.75 MRR@10, within 0.14 of bge-large while being a third of the parameters and a third of the wall clock (46s vs 131s for this corpus). Paying 3x for +0.14 MRR is not a trade worth making at query time.
- **all-MiniLM-L6-v2** is the value pick and the honest fallback: 78.56 MRR@10 at 22.7M parameters and 9s, only 2.2 points behind bge-base and ahead of bge-small. If the retriever already falls back to it for unknown models, that fallback is not a weak default.
- **e5-base-v2** is the only model where the documented prefix earns its keep (+1.52), which makes it the one case where prefix handling is a quality decision rather than a contract one.
- **multilingual-MiniLM** costs 30 MRR points against English-only models. If the corpus is English, shipping a multilingual embedder is a large silent regression; if it is not English, the multilingual row is the wrong model class and needs its own benchmark on non-English pairs.

### The default we ship today

`nomic-ai/nomic-embed-text-v1.5` is the default embedder, and on this benchmark it is the weakest English model in the table: 70.42 MRR@10, ten points behind bge-base and below all-MiniLM at a sixth of the parameters.

That is a follow-up, not part of this page's change. Changing the default is a separate decision, and it should be made on more than one dataset. It is written down here so the number is on the record rather than discovered later.

## Caveats

- CoSQA queries are short natural-language descriptions of a single function, which flatters lexical and small-model behaviour and is the case where a prefix has least to work with. Longer documents or multi-sentence queries could reorder the top few rows.
- Single dataset, single metric family. MRR@10 rewards the top of the ranking; R@5 differences are much smaller across the top five models (92 to 95).
- CPU wall clock is a proxy for cost, not a production latency measurement.
