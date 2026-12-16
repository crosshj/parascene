# Local and cloud inference costs by task

[Paired model and engineering comparison](frontier_comparison.md) · Direct Astra made 25/25 correct decisions, engineered local Qwen 3.8 made 21/25. Only 17 direct Astra answers matched every field. The engineered Astra path matched all 25.

December 2026 · RTX 5090 with 32 GB VRAM · [Experiment](../../scripts/research/openrouter/experiment.mjs) · [Research log](PLAN_openrouter_llm.md) · [Paid receipts](../../scripts/research/openrouter/frontier-costs.jsonl)

## What the money buys

**Use local Qwen 3.8 27B for repeated work when the GPU is available. Try GPT-6.2 Sol first for difficult decisions with the relevant records in view, or when ComfyUI needs the GPU.** On 12 such decisions, Sol cost 1.29 cents total and got all 12 right. Qwen 3.8 27B got 7 and then 10 right. GPT-6.3 Astra cost 4.38 cents for the same 12 and matched Sol. These are small synthetic trials. We have little evidence for routinely paying the Astra premium.

Cloud also buys independence from local GPU availability and model switching. It adds network time, provider availability risk and a data-sharing decision. A warm 5090 was faster than either paid route. For a single request arriving while the model is unloaded, cloud was much faster in these tests.

## Same 32 requests, three models

These are 12 requests presented two ways plus four arithmetic plans presented two ways. The repeated tasks are correlated. Every route used strict schemas, a 512-token ceiling and the same prompts within a column. Qwen 3.8 27B used Ollama Q4_K_M with thinking off. The two paid OpenAI routes used OpenRouter with low reasoning effort, no fallback. Each cell shows correct decisions and median elapsed time per request including transport. Scores require the expected action and arguments or a correct executable dependency graph.

| Model | Direct with records | Compact intent | Nested references | Short labels |
| --- | ---: | ---: | ---: | ---: |
| Qwen 3.8 27B, timed repeat | 10/12 · 511 ms | 9/12 · 409 ms | 2/4 · 871 ms | 4/4 · 738 ms |
| Qwen 3.8 27B, earlier run | 7/12 | 8/12 | 4/4 | 3/4 |
| GPT-6.2 Sol | 12/12 · 979 ms | 9/12 · 1,182 ms | 4/4 · 1,538 ms | 3/4 · 1,417 ms |
| GPT-6.3 Astra | 12/12 · 1,545 ms | 9/12 · 1,709 ms | 4/4 · 2,024 ms | 4/4 · 1,800 ms |

**Direct** decisions saw the records and could request clarification. On the timed repeat Qwen 3.8 proposed two wrong changes involving missing or invalid quantities. **Compact** extraction withheld the list and its resolver could not express relative references such as “the one after K7.” Both paid models missed the same three cases. Improving the interface is the first fix there. **Planning** tested dependencies without a worked example. The one extra Astra success over Sol was a graph check on a four-case subset.

| Same 32 requests | Correct | Median | Sum of request times | Inference credits used | USD per 1,000 correct results |
| --- | ---: | ---: | ---: | ---: | ---: |
| Qwen 3.8 27B, timed repeat | 25/32 | 511 ms | 31.50 s including load | 0 | Local operating cost unknown |
| GPT-6.2 Sol | 28/32 | 1,157 ms | 38.11 s | $0.028706 | $1.03 |
| GPT-6.3 Astra | 29/32 | 1,718 ms | 57.96 s | $0.106632 | $3.68 |

Times are client observations, not GPU compute time. Sums exclude pauses between calls. Each paid model ran once. Local variation across repeated samples was larger than the difference between the two paid scores. This is a routing starting point, not a stable ranking.

## Cloud credits and task economics

Amounts are USD deducted for OpenRouter inference as reported in usage metadata. They exclude credit purchase fees and any Parascene markup. There is no conversion to Parascene user credits here. The two models had different reported token counts even with matched messages.

| Baseline route | USD per million input / output tokens at test | Reported input / output | Reasoning included in output |
| --- | ---: | ---: | ---: |
| GPT-6.2 Sol | $2 / $10 | 9,473 / 976 | 0 |
| GPT-6.3 Astra | $8 / $40 | 7,949 / 1,076 | 69 |

For an estimate multiply each token count by its rate and divide by a million. Use actual receipts for accounting, including discounts, retries and unsuccessful calls. Divide all spend by correct outcomes. A reusable workflow can involve multiple inferences per outcome.

| Task | Sol per 1,000 attempts | Sol per 1,000 successes | Astra per 1,000 attempts | Astra per 1,000 successes |
| --- | ---: | ---: | ---: | ---: |
| Direct | $1.07 | $1.07 | $3.65 | $3.65 |
| Compact | $0.61 | $0.81 | $2.47 | $3.29 |
| Nested plan | $1.17 | $1.17 | $4.39 | $4.39 |
| Short labels | $0.98 | $1.30 | $3.92 | $3.92 |

These are extrapolations at the measured mix and success rates. They cannot price a long conversation. A cheap wrong write may cost substantially more than inference. The ledger includes 64 baseline receipts and nine high-effort receipts. Including the earlier Gemma connectivity call, confirmed spend before the paired comparison was **$0.1605428**. The new comparison added $0.196976, bringing confirmed spend to **$0.3575188**. One interrupted high-effort Sol request has a $0.0256 reservation and no receipt. The reservation is excluded from spend. Paid execution is disabled.

## The 5090 resource budget

| Ollama model | Reported disk | Observed model VRAM | Measured startup and release |
| --- | ---: | ---: | --- |
| Qwen 3.5 9B Q4_K_M | 6.55 GB | 6.15 GB | Initial 15 s request timed out, cause unknown |
| Qwen 3.6 27B Q4_K_M | 17.77 GB | 16.98 GB | Load 8.83–21.15 s, release about 1–2 s |
| Qwen 3.8 27B Q4_K_M | 17.74 GB | 16.96 GB | Load 8.29–14.65 s, release about 1–2 s |

Decimal GB, model residency reported by Ollama. The 27B measurements used 16,384 context. The latest Qwen 3.8 repeat took 14.77 s for the first answer, including 13.70 s of loading. The remaining 31 requests took 16.73 s total, median 510 ms. Verified removal from Ollama took 1.18 s. Memory figures exclude other processes. Installed weights consume storage even while unloaded.

**For ComfyUI**, batch local calls while warm and release before heavy media work. Route eligible urgent requests to Sol if waiting would delay a media job. We did not measure simultaneous throughput, ComfyUI reload cost, lost generation revenue or wall power. To estimate electricity, multiply incremental wall watts by occupied seconds and the local USD/kWh rate, then divide by 3,600,000. Add idle residency, displaced work and hardware costs as applicable. No defensible dollar break-even is available yet.

## Reliability depends on the task

These earlier suites used different prompts and worked examples. Compare within each column. Nested plans show the number correct in each 12-task run. Sentence verification counts accepted correct numbers, with unresolved cases included in the denominator. Four of 16 had no stated number.

| Model | Initial extraction | Nested plans | Verified numbers | Guided drafts |
| --- | ---: | ---: | ---: | ---: |
| Local Qwen 3.5 9B | 25/32 | 6/12 | 9/16 | Untested |
| Local Qwen 3.6 27B | 32/32 | 11/12, 9/12 | 10/16 | Untested |
| Local Qwen 3.8 27B | 29/32 | 12/12 twice | 12/16 | 11/11 workflows |
| Free NVIDIA Nemotron 3.5 Super VL | 30/32 | 12/12 | 10/16 | 11/11 workflows |

Guided drafts used code-owned state and exact approval commands. Only three of the 11 workflows were unseen. In a different 20-turn test using full history, Qwen 3.8 completed 4/5 workflows perfectly and NVIDIA 3/5. Keeping only draft state cut input tokens by about 67% but NVIDIA submitted three incorrect drafts. Paid models have no comparable rolling-workflow scores.

Free NVIDIA was useful for testing. Median nested planning time was 872 ms versus 316 ms on Qwen 3.5, 411 ms on the Qwen 3.6 rerun and 385–410 ms on Qwen 3.8. NVIDIA also encountered timeouts and HTTP 502 errors. Free Liquid and GLM encountered rate limits. Meta had repeated token exhaustion under conflicting instructions. These incomplete batches preclude an uptime estimate. The initial Gemma call established connectivity only.

## Can reasoning coexist with strict JSON?

Yes. Qwen 3.8 returned thinking separately from the final structured data. In eight selected hard cases at 512 tokens, thinking off produced 8/8 structured and 3/8 correct. Thinking on produced 7/8 structured and 3/8 correct, with one truncation. At 2,048 tokens, 7/7 recovered answers were structured and 6/7 correct. The eighth result was lost during restart. These cases were selected partly because Qwen had struggled with them.

For the same five completed Astra comparisons, low and high effort both passed 5/5. High effort raised median time from 1.57 to 2.22 s and spend from $0.018416 to $0.020736. Sol passed 4/4 at both settings, with median time rising from 1.08 to 1.38 s and spend from $0.004258 to $0.004468. Only five of nine high-effort calls reported positive reasoning tokens. Start low, check completion and validate the decision independently.

## Reproduction

Use the [single-file benchmark](../../scripts/research/openrouter/experiment.mjs) with the local target and frontier variant for the timed 32-case repeat. Its local output gives case, score, elapsed milliseconds and load milliseconds. The [research log](PLAN_openrouter_llm.md) records the earlier configurations. The [paid ledger](../../scripts/research/openrouter/frontier-costs.jsonl) pairs reservations with results by key. Sum cost fields only. Never count a reservation as an additional charge.
