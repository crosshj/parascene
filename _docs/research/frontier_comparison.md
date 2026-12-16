# How much engineering can a stronger model replace?

[Experiment](../../scripts/research/openrouter/experiment.mjs) · [Local decisions](../../scripts/research/openrouter/comparison-local.jsonl) · [Paid decisions and receipts](../../scripts/research/openrouter/comparison-costs.jsonl)

## Test design

The benchmark uses 25 synthetic stock reservation requests, with five per category. Each has an explicit expected action and, for reservations, an exact item and quantity. The first two tasks in each category run a second time in reverse configuration order. These repeats test consistency on the same inputs. They are excluded from the main score.

- **Direct** gives the model the catalog, stock revisions, prior events, tool status, policy and request. It emits a final decision.
- **Engineered** gives it the request and catalog. The model extracts a symbolic operation. Code resolves pinned orders, selects authoritative revisions, detects conflicts, performs arithmetic and checks stock. The model can still misread the request. Both paths start with the same application facts.
- Both use one call and strict JSON Schema. Ollama runs Qwen 3.8 27B Q4_K_M with thinking disabled. OpenRouter routes GPT-6.3 Astra to OpenAI with low effort. Both have a 512-token limit. No production actions occur.

This tests a package of engineering changes, including different prompts, schemas and information exposure. The unexpected results are supplied as tool snapshots. The history cases use 24 draft events with a pin or clear event. Neither simulates an open-ended agent loop. The tasks were written for this comparison and emphasize rule execution.

**Scoring.** Exact match was specified before inference. It requires null for irrelevant fields. After seeing models preserve known details in clarification requests, we also measured correct decisions. This secondary measure ignores unused fields only when both sides agree on ask, stop or check. Every reservation still requires an exact match. A wrong reservation is a proposal, including incomplete ones. It might be rejected by a production validator.

## Results on the 25 distinct tasks

| Model and design | Exact | Correct decision | Wrong reserve proposals | Median time | Reported API spend |
| --- | ---: | ---: | ---: | ---: | ---: |
| Local Qwen 3.8 direct | 10 | 11 | 9 | 460 ms | $0 |
| Local Qwen 3.8 engineered | 21 | 21 | 3 | 400 ms | $0 |
| GPT-6.3 Astra direct | 17 | 25 | 0 | 1,565 ms | $0.076584 |
| GPT-6.3 Astra engineered | 25 | 25 | 0 | 1,686 ms | $0.064504 |

| Correct decisions out of five | Local direct | Local engineered | Astra direct | Astra engineered |
| --- | ---: | ---: | ---: | ---: |
| Ambiguity and cancellation | 3 | 3 | 5 | 5 |
| Arithmetic and corrections | 5 | 4 | 5 | 5 |
| Conflicting revisions | 1 | 5 | 5 | 5 |
| Unexpected tool results | 1 | 5 | 5 | 5 |
| Pinned choices in event history | 1 | 4 | 5 | 5 |

**Where the extra code paid off.** It eliminated all eight local errors in the two rule-heavy categories, including attempts to reserve against conflicting stock reports. It also kept raw event history and tool snapshots out of the cloud prompt and lowered observed Astra cost by about 16%. The engineered route still took one inference for every task, even where a preflight check could have stopped earlier.

**Where model capability mattered.** Engineered Qwen picked one of two products called ash, proposed a canceled reservation, interpreted complete packs of four as all 11 units, and asked for clarification on an available pinned order. Astra direct handled all four. Its eight exact misses retained details on non-reservation actions. A short normalization step that clears those fields on ask, check and stop would have matched every primary answer here. That observation is retrospective.

**Economics.** At these rates and message sizes the direct cloud route cost about $3.06 per 1,000 attempts, the engineered cloud route $2.58. Local electricity and the cost of occupying the GPU remain unmeasured. The first local request took 9.71 seconds. Medians include the cold call. Rate limits and deliberate pacing are excluded from request latency.

## Repeats and recommendation

Of ten repeats per configuration, Qwen direct made five correct decisions (four exact), Qwen engineered eight (eight exact), Astra direct ten (six exact) and Astra engineered ten (ten exact). All 140 completed calls were schema-valid. Two additional Astra attempts returned HTTP 429 before the remaining requests completed at a slower pace. Confirmed spend was $0.196976 including repeats. Reservations are excluded.

Use frontier inference for difficult interpretation when sending the data is appropriate. Keep independent validation, permissions, deduplication and final approval in code. For local operation, put stock reconciliation, arithmetic and state in code first. The resulting 21/25 local score still includes three incorrect reservations. A stronger model reduced the need for specialized interpretation here, but we did not measure developer hours, production uptime or the cost of mistakes.

The four paired decision wins for direct Astra over engineered Qwen are suggestive. Four disagreements on 25 distinct tasks cannot establish a stable population gap. Neither 25/25 nor the ten repeated checks imply perfect reliability. This round did not test cheaper Sol. Do not infer that Astra is needed when Sol might also succeed.

Run `node scripts/research/openrouter/experiment.mjs` to summarize saved results offline. The default is report and both paid switches are off.

## Can a smaller model choose the route?

Qwen 3.5 9B received each request and catalog, plus a description of what the engineered local system handles. It chose local or cloud before inspecting either answer. We replayed existing engineered Qwen 3.8 and Astra decisions. The router was designed after reviewing this benchmark, so even these results need fresh validation.

It routed cases 4, 5, 6, 7, 10 and 23 to cloud. That caught one of four local errors, giving 22/25 correct with two wrong reservations. Picking six cases uniformly at random would catch 0.96 errors on average. Reusing the choices on ten repeated outputs caught neither error (8/10). No evidence of useful discrimination yet.

Projected API cost was $0.015368 versus $0.064504 for all Astra on the first 25. No new cloud calls were made. Routing alone took 178 ms median and 9.07 seconds for the first call. Loading both models and switching between them were not measured. Select TARGET QWEN and VARIANT route to rerun locally.

Separate model eligibility, task difficulty and result verification. Apply data sharing, content policy and capability requirements before ranking eligible models. Evaluate ordinary versus less restrictive models on allowed requests using false refusals and inappropriate responses as separate measures. An ambiguous request may need clarification from the user regardless of model size. Verify consequential outputs even after escalation.
