# Embedder bake-off on CoSQA

Benchmark: CoSQA dev split, 604 query/code pairs over 552 unique functions. Every arm embeds the whole function corpus and every query, then ranks by cosine similarity over L2-normalized vectors and reports where the paired function lands. 604 x 552 = 333k comparisons per arm. CPU only (torch CPU wheels, sentence-transformers), no fine-tuning, no reranking, no API key.

## Why this page exists

This is the measurement behind #252. That change stopped appending one family's prefixes to whichever model was configured, and gave each model its own documented convention instead.

The numbers below are the case for it. Handing a model another family's prefix costs up to 14.3 MRR points, and it costs most on exactly the models that document no prefix of their own. That is not a style preference. A retriever that appends "the usual" prefixes to whatever embedder is configured is a defect, and this page is what shows the size of it.

It is worth keeping the two claims apart, because only one of them survives the data: the fix is correct, and the prefixes are not a retrieval win. What the fix repairs is a contract violation; what it does not do is make retrieval better. Both halves are measured here.

## Setup

Sixteen models ranked, plus msmarco-MiniLM-L6-cos-v5 measured the same way because its result is the point of one of the findings below. One further model is excluded at the end because it was loaded wrong. Three arms per model where the model documents a convention:

- **none**: raw text, no prefixes.
- **correct**: the prefixes the model's own documentation asks for.
- **wrong**: a different family's convention (nomic's `search_document:` / `search_query:` for everyone except nomic, where the wrong arm is e5's `passage:` / `query:`).

## The table

Ranked by the best MRR@10 each model reached, with the arm that got there. Read it with the caveats at the end of the page: CoSQA queries are short single-function descriptions, which flatters small models and is the case where a prefix has least to work with.

| # | model | params | best MRR@10 | arm | R@1 | R@5 | R@10 | clock |
|---|---|---|---|---|---|---|---|---|
| 1 | mixedbread-ai/mxbai-embed-large-v1 | 335M | **81.29** | none | 71.03 | 94.87 | 97.52 | 700s |
| 2 | BAAI/bge-large-en-v1.5 | 335M | 80.89 | none | 70.53 | 94.87 | 97.19 | 131s |
| 3 | BAAI/bge-base-en-v1.5 | 109M | 80.75 | correct | 70.70 | 94.70 | 97.52 | 46s |
| 4 | Alibaba-NLP/gte-large-en-v1.5 | 335M | 80.47 | none | 69.37 | 94.54 | 97.19 | 206s |
| 5 | thenlper/gte-base | 109M | 79.98 | none | 69.21 | 95.03 | 98.18 | 231s |
| 6 | sentence-transformers/all-MiniLM-L12-v2 | 33M | 78.86 | none | 67.05 | 93.71 | 96.52 | 9s |
| 7 | intfloat/e5-large-v2 | 335M | 78.74 | none | 67.22 | 94.54 | 97.35 | 124s |
| 8 | sentence-transformers/all-MiniLM-L6-v2 | 22.7M | 78.56 | none | 66.89 | 93.71 | 96.85 | 9s |
| 9 | intfloat/e5-base-v2 | 109M | 77.23 | correct | 65.07 | 93.21 | 96.69 | 44s |
| 10 | BAAI/bge-small-en-v1.5 | 33M | 76.86 | none | 64.74 | 92.22 | 97.35 | 11s |
| 11 | intfloat/e5-small-v2 | 33M | 74.85 | correct | 63.41 | 90.73 | 95.20 | 11s |
| 12 | BAAI/bge-m3 (dense only) | 568M | 74.87 | none | 63.74 | 88.58 | 95.03 | 130s |
| 13 | intfloat/multilingual-e5-small | 118M | 74.62 | correct | 61.92 | 91.39 | 95.70 | 11s |
| 14 | nomic-ai/nomic-embed-text-v1.5 | 137M | 70.42 | none | 58.11 | 87.91 | 92.88 | 51s |
| 15 | paraphrase-multilingual-mpnet-base-v2 | 278M | 54.59 | none | 40.56 | 72.52 | 82.28 | 36s |
| 16 | paraphrase-multilingual-MiniLM-L12-v2 | 118M | 49.97 | none | 37.75 | 66.89 | 75.99 | 10s |
| - | msmarco-MiniLM-L6-cos-v5 | 22.7M | 28.60 | none | 22.02 | 36.75 | 47.02 | 6s |

## What the full table says

**Quality is expensive at the top and flat in the middle.** mxbai-large wins at 81.29 but needs 700 CPU seconds per corpus pass, fifteen times bge-base, for 0.54 MRR over it. bge-base at 80.75 in 46 seconds is the efficient frontier. Everything from rank 3 to rank 8 sits inside one MRR point, 80.75 down to 78.56, while parameters span 22.7M to 335M.

**The best value pick is not the smallest model, it is the smallest good one.** all-MiniLM-L12-v2 reaches 78.86 in 9 seconds at 33M parameters: 1.9 points behind bge-base, ahead of e5-large and nomic, with no prefix handling at all.

**A task-tuned model can be the worst model in the room.** msmarco-MiniLM-L6-cos-v5 is trained for passage retrieval and scores 28.60 on code search, fifty points below the general-purpose model of the same size. "Retrieval-tuned" is not a synonym for "better here".

**Multilingual costs 25 to 30 points on English code.** The best multilingual row, multilingual-e5-small at 74.62, is 6 points behind bge-base; the two paraphrase-multilingual models are 25 to 30 behind. If the corpus is English, a multilingual default is a large silent regression.

**Documented prefixes lose more often than they win.** Of the models measured both ways, three gain: e5-base (+1.52), bge-base (+0.31) and e5-small (+0.20), and only e5-base's gain is worth the word. The rest lose, including nomic with its own prefixes (-0.59), bge-large (-0.14), bge-small (-1.53), mxbai (-0.97) and e5-large (-1.21), where the same family that gains at base size loses at large. The prefix is a contract the model was trained with, not a quality lever, and its value has to be measured per model rather than assumed from the family.

**Wrong prefixes cost up to 14 MRR points**, worst on the models that document none (bge-small -14.31, gte-large -9.97, bge-base -9.89, MiniLM -5.76 and -5.72, multilingual -7.56) and mildest where a model tolerates a loose contract (e5-base -0.85, nomic -0.66).

## Does the model need a prefix at all

| model | none | correct prefix | delta |
|---|---|---|---|
| e5-base-v2 | 75.71 | 77.23 | **+1.52** |
| bge-base-en-v1.5 | 80.44 | 80.75 | +0.31 |
| e5-small-v2 | 74.65 | 74.85 | +0.20 |
| bge-large-en-v1.5 | 80.89 | 80.75 | -0.14 |
| nomic-embed-text-v1.5 | 70.42 | 69.83 | -0.59 |
| e5-large-v2 | 78.74 | 77.53 | **-1.21** |
| bge-small-en-v1.5 | 76.86 | 75.33 | **-1.53** |

mxbai-embed-large-v1 also loses with its documented prefix, by 0.97. gte-base and gte-large document no prefix, and are measured without one.

## What a wrong prefix costs

| model | correct | wrong | cost |
|---|---|---|---|
| bge-small-en-v1.5 | 75.33 | 61.02 | **-14.31** |
| bge-base-en-v1.5 | 80.75 | 70.86 | **-9.89** |
| paraphrase-multilingual-MiniLM | (no prefix) 49.97 | 42.41 | -7.56 |
| all-MiniLM-L12-v2 | (no prefix) 78.86 | 73.10 | -5.76 |
| all-MiniLM-L6-v2 | (no prefix) 78.56 | 72.84 | -5.72 |
| bge-large-en-v1.5 | 80.75 | 75.26 | -5.49 |
| gte-base | (no prefix) 79.98 | 76.28 | -3.70 |
| e5-small-v2 | 74.85 | 71.71 | -3.14 |
| e5-base-v2 | 77.23 | 76.38 | -0.85 |

e5-large-v2 runs 78.74 with no prefix, 77.53 with its own and 74.09 with another family's. gte-large loses 9.97 to the wrong arm, mxbai 0.97 and nomic 0.66.

This is the column nobody publishes. Handing a model another family's prefix costs up to 14 MRR points, and it costs most on exactly the models that document no prefix of their own (MiniLM, multilingual) or that document an instruction rather than a tag (bge). A router that appends "the usual" prefixes to whatever model is configured is a real defect, not a stylistic one.

## A second corpus: repo QA

Everything above is code search, one task. The same harness was run on a different one: IntelliRAG's own repo-support set, 15 answerable questions over 92 chunks of the `p-queue` README, its LICENSE and the `node-redis` README, each case carrying the exact evidence quotes it should retrieve. Repo QA rather than code search, same metrics family.

| model | recall@5 | recall@10 | MRR | clock |
|---|---|---|---|---|
| all-MiniLM-L12-v2 | **80.0** | 86.7 | **59.7** | 2.1s |
| thenlper/gte-base | 73.3 | 80.0 | 58.2 | 102.3s |
| bge-base-en-v1.5 | 66.7 | 86.7 | 59.1 | 12.6s |

All three sit inside 1.5 MRR of each other, and the order is not the order above. The model that wins code search is last here on recall@5, and the model that is last on code search wins here, while the clock runs from 2.1 to 102.3 seconds.

The ranking does not transfer. That is the finding, and it is worth more than any single winner on this page: a default chosen on one corpus is a guess about the next one.

## What to ship, and the trade-off

Default to **all-MiniLM-L12-v2**. It is never bad: 78.86 on code search, 1.9 MRR behind the best pick there, ahead of every other model tested on repo QA (recall@5 80.0, MRR 59.7), and 2 to 9 seconds per pass on either corpus. A default that is never last is worth more than one that is sometimes first.

Take **bge-base-en-v1.5** when code search is the dominant workload and 1.9 MRR justifies roughly five times the compute: 80.75 in 46 seconds, within 0.14 of bge-large. It is the pick for that task and it is last on recall@5 on the other one.

Take **thenlper/gte-base** only if routing prefixes per model is something the system would rather not do operationally: 79.98 with no prefix at all, one point back on code search, and it tolerates a wrong prefix better than bge does.

Whatever is configured, the prefix must come from that model's own card.

### The default we ship today

`nomic-ai/nomic-embed-text-v1.5` is the default embedder, and in this table it is fourteenth of sixteen at 70.42 MRR@10: ten points behind bge-base, behind all-MiniLM-L12 despite having four times its parameters, and ahead only of the two paraphrase-multilingual models.

That is a follow-up, not part of this page's change. Changing the default is a separate decision, and it should be made on more than one dataset. It is written down here so the position is on the record rather than discovered later.

## Caveats

- CoSQA queries are short natural-language descriptions of a single function, which flatters lexical and small-model behaviour and is the case where a prefix has least to work with. Longer documents or multi-sentence queries could reorder the top few rows.
- Single dataset, single metric family. MRR@10 rewards the top of the ranking; R@5 differences are much smaller across the top models (93 to 95 for everything above rank 9).
- CPU wall clock is a proxy for cost, not a production latency measurement.
- The repo-QA numbers come from 15 cases over 92 chunks, which is a wide error bar. That result is a direction, not a ranking, and nobody should quote it as one. What is defensible is the larger claim it supports: sixteen embedders measured on two corpora, and the ranking did not transfer between them.
- bge-m3 is measured in dense mode only. Its sparse and multi-vector modes are a different benchmark.

## Rows deliberately excluded

- **jinaai/jina-embeddings-v2-base-en**: measured R@1 0.5, MRR@10 1.05, which is not a model-quality result. That model needs `trust_remote_code` and its own pooling and normalisation; loaded through plain SentenceTransformer it produces unusable vectors. Reporting it as a bad model would be wrong, so it is excluded until it is loaded the way its card says. The same caution applies to any model whose card asks for custom code: a low score is a loading bug until proven otherwise.
