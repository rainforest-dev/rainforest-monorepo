---
title: 'Should the Search Box Run a Model? Measuring In-Browser Query Embedding'
pubDate: 2026-12-25
description: 'A measured spike: what in-browser query embedding adds to a small site search that already has offline semantic neighbours, and what it costs.'
author: rainforest
tags:
  - ai
  - web-gpu
  - search
draft: true
---

Outline only. The numbers are in
`docs/superpowers/specs/2026-10-12-shared-search-w2-spike-report.md`.

This file sits outside `src/data/blog` on purpose. The blog schema has no `draft` field, so
`draft: true` is a marker, not a filter: moving the file into the collection publishes it.

## The search box today

- ⌘K ranks about 25 records per language: tiered string match, LLM-written keyword expansions,
  and offline semantic neighbours over a fixed vocabulary.
- Every model runs on the dev machine. The browser only reads two JSON files.
- The gap: a word outside the vocabulary ("kubernetes", "深色模式") finds nothing.

## The question

- Embed the query in the visitor's browser, after a click, and compare it with document vectors
  built offline from the same ONNX file.
- Gates set before measuring: download ≤ 200 MB, first query ≤ 300 ms, warm query ≤ 50 ms, more
  out-of-vocabulary hits and no regressions.

## Method

- 30 queries, zh and en, 10 of them outside the vocabulary, with hand-labelled answers.
- Two candidates: EmbeddingGemma 300m (q4 ONNX) and a multilingual model2vec static model.
- Playwright Chromium, new-headless, WebGPU on Apple Silicon, WASM as the fallback.

## What the numbers said

- EmbeddingGemma q4: 161 ms first query, 19 ms warm, 29 of 44 out-of-vocabulary hits. 222.3 MB.
- The smaller q4f16 file fails on WebGPU, and the model card says why: no fp16 activations.
  It would miss the budget by about 1 MB anyway once the tokenizer is counted.
- The static model: sub-millisecond on WASM, but 536 MB and a 19-second load even from cache.
- Vector order alone regresses known queries; appending to the existing ranking does not.
- Scores are close together, so a floor that hides nonsense also hides real answers.

## Conclusion

- Rejected on download size. Offline lookups were enough.
- What would change the answer: a q4f16 build that runs on WebGPU, plus a trimmed tokenizer.
  q4 cannot get there: its weights and runtime alone are 201.9 MB.

## Notes for the post

- Lead with the three-line table, not the method.
- Show the `rust` control: five confident-looking wrong answers.
