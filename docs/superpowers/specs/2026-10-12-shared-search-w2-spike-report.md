# Shared search W2 spike: in-browser query embedding

Measured 2026-12-25. Spec: `2026-10-12-shared-search-library-design.md`, section "W2 spike". Plan:
`../plans/2026-10-12-shared-search-library.md`, Task 9.

**Decision: reject both candidates.** Each fails the download gate. EmbeddingGemma q4 passes
the latency and quality gates on WebGPU but downloads 222.3 MB. The q4f16 file the spec named
does not run on WebGPU, and with its tokenizer and runtime it is about 201.1 MB, so it misses
the gate even before that. The static model is fast but downloads
535.7 MB and misses the first-query gate on WebGPU. W1 plus W1.5 stays as the website's search.

## Problem

The ⌘K palette on the website ranks about 25 records per language with `tieredMatch`,
LLM-written expansions (W1) and offline semantic neighbours over a fixed vocabulary (W1.5). A
query outside that vocabulary, such as "kubernetes" or "深色模式", finds nothing, because no
model runs at query time. The spike asks whether embedding the query in the visitor's browser,
after an explicit click, is worth the download.

## Method

- Corpus: the 51 palette records `scripts/palette-sources.ts` builds (29 `en`, 22 `zh`; posts
  exist only in `en`), each with its committed expansions. Document text is the W1.5 text: title,
  keywords and expansion terms joined with `. `. EmbeddingGemma gets its document prefix
  `title: <title> | text: <text>` and the query prefix `task: search result | query: `.
- Document vectors: transformers.js 4.3.2 in Node (onnxruntime-node 1.30.0, CPU), from the same
  ONNX file the browser loads. Vectors are truncated to the first 256 dimensions, renormalised,
  and quantised to int8 with one scale per vector, as the spec proposes for shipping.
- Query vectors: transformers.js 4.3.2 in the browser (onnxruntime-web 1.31.0-dev), Playwright
  Chromium 156 in new-headless mode on an Apple M4 Pro. The WebGPU adapter reported
  `apple metal-3` with `shader-f16`. WASM was run separately as the fallback.
- Hit counts use the browser's query vectors. A query's hits are the labelled records in the
  top 5 of the `en` palette plus those in the top 5 of the `zh` palette, so a record labelled once
  counts in each language it exists in. Labels are written without the language segment, as in
  `scripts/search-eval-queries.ts`.
- Three rankings per candidate:
  - **vec**: cosine order alone.
  - **append**: the baseline list, then vector results not already in it, which is how
    `fuseRankings` treats W1.5 neighbours today.
  - **rrf**: reciprocal rank fusion (k = 60) of the baseline list and the vector list.
- Latency: five page loads per WebGPU candidate (three for WASM) in one browser context. The first
  load downloads the model, later ones read the Cache API. "First" is the first query after the
  model has loaded, p50 across loads. "Warm" is p50 over every later query of every load.
- Download: the sum of `content-length` of every response from outside the local test server
  (local `blob:` URLs excluded): model, tokenizer, configs and the ORT WASM binary from jsDelivr.
  MB here is 10^6 bytes, the unit the gate is read in.
- The benchmark code was thrown away and never committed.

### Query set

The 20 in-vocabulary terms and their labels are the ones W1.5 calibrated its floor on, in
`scripts/search-eval-queries.ts`. The 10 out-of-vocabulary queries had no labels. The executing
agent labelled them for this spike, with the owner's approval of 2026-12-25. **These 10 rows are
agent-labelled and need the owner's review:**

| Query            | Agent-labelled relevant records (language segment dropped)                       |
| ---------------- | -------------------------------------------------------------------------------- |
| `database`       | `experience/5`, `skill/fastapi`, `skill/express` (the `資料庫` labels)           |
| `kubernetes`     | `skill/docker`, `skill/terraform`                                                |
| `加密貨幣`       | `project/hashgreen-dex`, `project/hashgreen-swap`, `project/hoogii-wallet`       |
| `dark mode`      | `post/deconstruct-personal-website/theming`                                      |
| `深色模式`       | `post/deconstruct-personal-website/theming`                                      |
| `端對端測試`     | `experience/6`, `experience/7`, `project/opencgt` (the records using Playwright) |
| `e2e`            | `experience/6`, `experience/7`, `project/opencgt`                                |
| `cryptocurrency` | `project/hashgreen-dex`, `project/hashgreen-swap`, `project/hoogii-wallet`       |
| `rust`           | none: a control, nothing on the site is about Rust                               |
| `伺服器端`       | `skill/express`, `skill/fastapi`, `skill/nodejs`, `skill/nextjs`                 |

With top 5 per language, the out-of-vocabulary set can reach at most 44 hits.

## Numbers

### Download and latency

| Candidate                                  | Backend |  Download | Cold load | Cached load | First query p50 | Warm query p50 |
| ------------------------------------------ | ------- | --------: | --------: | ----------: | --------------: | -------------: |
| EmbeddingGemma 300m q4f16                  | WebGPU  | ~201.1 MB |         — |           — |          fails¹ |         fails¹ |
| EmbeddingGemma 300m q4                     | WebGPU  |  222.3 MB |    12.4 s |       1.5 s |          161 ms |        19.3 ms |
| EmbeddingGemma 300m q4 (no-gather file)²   | WASM    |  220.2 MB |    10.4 s |       0.9 s |        1,145 ms |         571 ms |
| potion-multilingual-128M (model2vec), fp32 | WebGPU  |  535.7 MB |    31.1 s |      19.5 s |          676 ms |         1.5 ms |
| potion-multilingual-128M (model2vec), fp32 | WASM    |  535.7 MB |    26.0 s |      19.4 s |           13 ms |         0.2 ms |

1. The q4f16 session loads, then the first run fails in
   `/model/layers.24/final_norm_layernorm/LayerNorm`: "Failed to create a WebGPU compute pipeline:
   [Invalid ShaderModule "LayerNorm"]". The model card also says EmbeddingGemma activations do not
   support fp16 and recommends fp32, q8 or q4. Its ~201.1 MB is computed, not measured: weights
   and graph 176.1 MB (175.4 + 0.7, from the Hugging Face file listing), plus the tokenizer
   (20.3 MB), ORT binary (4.7 MB) and configs (0.02 MB) the q4 run fetched. In Node, where it
   does run, it scored 30 out-of-vocabulary hits with Node query vectors, against 27 for q4; that
   was never reproduced in a browser. The spec's "about 175 MB" counted the weights only.
2. The default q4 file uses `GatherBlockQuantized`, which the WASM backend lacks ("Could not
   find an implementation"). The repo's `model_no_gather_q4` file runs.

EmbeddingGemma q4's 222.3 MB is the weights (196.7 MB data, 0.5 MB graph), the tokenizer
(20.3 MB), the ORT WASM binary (4.7 MB) and 0.02 MB of configs. Weights and runtime alone come to
201.9 MB, so the build is over the gate before the tokenizer is counted. potion is a 512.4 MB fp32 embedding table plus an 18.6 MB tokenizer.

Browser query vectors match Node's: minimum cosine 0.998 for EmbeddingGemma q4 on WebGPU, 0.970
on WASM, and 1.000 for potion.

### Hits on the 30-query set

Top-5 hits summed over `en` and `zh`. The baseline is W1 plus W1.5 (`searchRecords` with the
committed `search-neighbours.json`).

| Ranking                        | Out-of-vocabulary (max 44) | In-vocabulary | Queries the baseline answers that lose hits |
| ------------------------------ | -------------------------: | ------------: | ------------------------------------------- |
| Baseline                       |                          0 |            46 | —                                           |
| EmbeddingGemma q4, vec         |                         29 |            48 | `資料庫`, `backend`                         |
| EmbeddingGemma q4, append      |                         29 |            47 | none                                        |
| EmbeddingGemma q4, rrf         |                         29 |            47 | none                                        |
| EmbeddingGemma q4 WASM, append |                         28 |            47 | none                                        |
| potion, vec                    |                         22 |            40 | `backend`, `後端`, `實習生`                 |
| potion, append                 |                         22 |            46 | none                                        |
| potion, rrf                    |                         22 |            46 | none                                        |

Per out-of-vocabulary query (EmbeddingGemma q4 on WebGPU / potion, append):

| Query            | Baseline | EmbeddingGemma q4 | potion |
| ---------------- | -------: | ----------------: | -----: |
| `database`       |        0 |                 2 |      2 |
| `kubernetes`     |        0 |                 4 |      4 |
| `加密貨幣`       |        0 |                 4 |      2 |
| `dark mode`      |        0 |                 1 |      1 |
| `深色模式`       |        0 |                 1 |      1 |
| `端對端測試`     |        0 |                 5 |      4 |
| `e2e`            |        0 |                 2 |      3 |
| `cryptocurrency` |        0 |                 6 |      3 |
| `rust`           |        0 |                 0 |      0 |
| `伺服器端`       |        0 |                 4 |      2 |

The scores are low and close together. EmbeddingGemma's best `en` match for the `rust` control
scores 0.30 (`skill/vite`), while correct out-of-vocabulary matches in the `en` top 3 score 0.27
to 0.43. Without a floor every query fills the palette with five results, nonsense included, and
a floor above 0.30 that silences `rust` would also drop `skill/express` for `database` (0.28),
`project/hoogii-wallet` for `加密貨幣` (0.29) and the theming post for `深色模式` (0.27).

## Gates

| Gate                                                  | EmbeddingGemma q4f16 | EmbeddingGemma q4 | potion-multilingual-128M |
| ----------------------------------------------------- | -------------------- | ----------------- | ------------------------ |
| Download ≤ 200 MB                                     | **fail** (~201.1)    | **fail** (222.3)  | **fail** (535.7)         |
| First query after load ≤ 300 ms p50, WebGPU           | **fail** (no run)    | pass (161 ms)     | **fail** (676 ms)        |
| Warm query ≤ 50 ms p50, WebGPU                        | **fail** (no run)    | pass (19.3 ms)    | pass (1.5 ms)            |
| More out-of-vocabulary top-5 hits than the baseline   | not measured³        | pass (29 vs 0)    | pass (22 vs 0)           |
| No regression on a query the baseline answers (fused) | not measured³        | pass              | pass                     |
| **Decision**                                          | **reject**           | **reject**        | **reject**               |

3. In the browser. The Node-vector counts for q4f16 are in footnote 1.

The no-regression gate holds only for the fused rankings. Vector order alone loses hits on
queries the baseline already answers, so an adoption would have to keep W1 plus W1.5 first.

## Conclusion

Offline lookups were enough for now. An in-browser model adds 22 to 29 out-of-vocabulary hits
out of 44 on this corpus, but the only candidate fast enough on WebGPU is 23 MB over the
download budget, the smaller q4f16 build does not run there, and its scores need a floor this corpus cannot set cleanly.

Worth revisiting, each in its own spec and plan:

- q4 cannot pass the gate: its weights and runtime alone are 201.9 MB, and the tokenizer adds
  20.3 MB on top.
- q4f16 is the only EmbeddingGemma build near the gate, at about 201.1 MB. It needs a fix for
  the WebGPU LayerNorm failure (or fp32 activations at its size), and then a trimmed tokenizer
  to get under 200 MB.
- potion's table is fp32 and 256 dimensions wide. An int8 copy would be about 128 MB, about
  152 MB with its tokenizer and runtime, under the gate. Its WASM first query (13 ms) is far faster than
  its WebGPU one, so WASM would be the backend, which the gate as written does not cover, and a
  cached load of 19 s would need fixing first. It also finds fewer hits than EmbeddingGemma
  (22 against 29).
- Adding the out-of-vocabulary words to the W1.5 vocabulary costs nothing at run time and fixes
  these 10 queries, though not the next 10.
