# Assistant LLM shortlist · December 16, 2026

Start with six choices. Keep NVIDIA explicitly best-effort, with no automatic paid substitution. Use GLM Flash for low-cost chat, DeepSeek 1214 as the inexpensive default, Sol for difficult decisions, Carbon for creative work and Astra for the premium option. If a seventh choice is useful, Claude Opus 5.5 at low effort has strong adoption and passed on retry. Keep existing saved model labels. No production settings changed.

## Evidence outside our tests

- [Arena text](https://arena.ai/leaderboard/chat/text) put Astra Max first and Carbon High second on Dec 15. [Creative writing](https://arena.ai/leaderboard/chat/text/creative-writing) flipped the lead to Carbon, with Astra third. Our effort settings differ.
- [Artificial Analysis](https://artificialanalysis.ai/changelog) put Fable 5.2 a point ahead of Astra in its Intelligence Index. Astra cost substantially less per task there. Both are viable at the top end.
- [OpenRouter weekly volume](https://openrouter.ai/rankings?view=week) through Dec 15 put DeepSeek 1017 first and the new 1214 fourth. Opus ranked sixth. Muse Ember free ranked second but was absent from our [catalog](https://openrouter.ai/api/v1/models) snapshot. Volume reflects automated use and price too.
- [Qwen4 community interest](https://www.reddit.com/r/LocalLLaMA/comments/1ye58hn/release_qwen4_35b_a3b_gsqrco/) included over 1,100 votes for a quantization release. That supports testing it again, especially locally. The hosted 35B model missed both ticket assignments here.

## Live screen

20 candidates, 19 listed, 18 accepting images per catalog. One request per supported task with strict JSON and a 512-token ceiling. Text checks cover two corrected ticket assignments, story length, sentence count, banned vocabulary and exact ending punctuation. Vision checks cover color order, spatial relation and counting on a synthetic diagram. Truncated calls got one reduced-effort retest (Google minimal, Anthropic low, others none). Providers can change. HTTP 400 means the retry was rejected. HTTP 429 means rate limited. Times are single observations, including transport. Arrows show retries. Costs include retries.

| Model | Text /6 · seconds | Image /3 · seconds | USD |
|---|---|---|---:|
| NVIDIA Nemotron 3.5 Super VL free | limit 5.89 → 3 1.39 | limit 6.23 → 2 0.88 | 0 |
| GLM 5.3 free | HTTP 429 | text only | 0 |
| qwen/qwen4-35b-a3b | limit · 3.48 → 4 · 0.87 | 3 · 2.17 | 0.000260496 |
| qwen/qwen3.8-flash-next | HTTP 429 | 3 · 11.46 | 0.0002215 |
| deepseek/deepseek-v4.1-flash-1017 | limit · 4.48 → 4 · 1.10 | 3 · 2.97 | 0.000295035 |
| deepseek/deepseek-v4.1-flash-1214 | 6 · 2.15 | 3 · 1.23 | 0.000224904 |
| openai/gpt-6-luna | 6 · 4.91 | 3 · 3.07 | 0.0002253 |
| minimax/minimax-m3.1-flash | limit · 3.69 → HTTP 400 | 2 · 0.71 | 0.000300371 |
| xiaomi/mimo-v2.6-flash | 4 · 4.62 | 1 · 3.07 | 0.00006426 |
| z-ai/glm-5.3-flash | 6 · 1.33 | 3 · 1.31 | 0.000142408 |
| moonshotai/kimi-k3.1-pro | 3 · 1.56 | 3 · 1.21 | 0.0008266 |
| google/gemini-3.8-flash | limit · 5.32 → 5 · 1.72 | 3 · 3.11 | 0.00399075 |
| google/gemini-4-hydrogen | limit · 4.45 → limit · 5.69 | 3 · 2.46 | 0.0120075 |
| openai/gpt-6.2-sol | 6 · 5.02 | 3 · 1.43 | 0.003462 |
| anthropic/claude-opus-5.5 | limit · 9.32 → 6 · 6.37 | 3 · 1.64 | 0.025088 |
| google/gemini-4-carbon | 6 · 11.47 | 3 · 8.90 | 0.018132 |
| anthropic/claude-fable-5.2 | limit · 11.21 → 6 · 3.57 | 3 · 3.79 | 0.034656 |
| openai/gpt-6.3-astra | 6 · 3.13 | 3 · 2.60 | 0.007664 |
| meta/muse-wonder | limit · 4.40 → HTTP 400 | limit · 4.03 → HTTP 400 | 0.021600 |

The scores measure adherence, not literary quality. Sol's dryer displaying a deceased brother's birthday was the most distinctive detail I read. Astra used a similar ending. GLM Flash told a coherent story at a fraction of the cost. Luna also passed both tasks but overlaps the cheaper options. Sol gets the harder-work slot based on [earlier trials](llm_cost_and_reliability.md). No single sample establishes reliability, real-photo performance or a winner among perfect scores. Before rollout, repeat with varied corrections, photos and blind writing comparisons.

## Spend and reproduction

New confirmed spend **$0.129161124**. Combined with the earlier $0.3575188, **$0.486679924** confirmed. The earlier interrupted Sol call remains separate with $0.0256 reserved. Rejected requests without receipts count as zero reported. No free calls in the ledger.

[Paid ledger and answers](../../scripts/research/openrouter/lineup-costs.jsonl) · [Benchmark](../../scripts/research/openrouter/lineup-test.mjs) · [Public route check](../../scripts/research/openrouter/lineup.mjs) · [Route snapshot](../../scripts/research/openrouter/lineup-routes.json)

Run node scripts/research/openrouter/lineup-test.mjs for the offline report. The live modes use an injected OpenRouter key and skip previous paid attempts. The $0.30 guard estimates 2,048 input tokens per request. Snapshot usd1000 estimates 1,000 requests of 2,000 input and 500 output tokens each at the same endpoint's listed rates, excluding extra fees. Listings alone do not guarantee service.

## Integration check

The implemented picker includes Opus as the seventh option. [Agent settings](../../server/services/agent/settings.js) own the versioned system prompt, completed-turn window and output limit. New sessions snapshot the prompt. Existing sessions retain theirs. Each request carries model, effort, system, ordered messages, current images and maxOutputTokens. The provider translates that contract to OpenRouter chat, drops hidden reasoning, checks completion status and returns text, token usage and USD cost when available. Ordinary chat is plain text. Future actions should use strict schemas and app-side validation before execution.

The local HTTP check used a synthetic provider registration and live OpenRouter. All seven defaults returned a response. Six exactly followed the instruction to return GREEN after a correction. GLM Flash missed exact match. Only the pass flag was retained. The 512-token test cap differs from the app's 8192 cap. [Paid receipts](../../scripts/research/openrouter/provider-costs.jsonl) total $0.00565528, bringing confirmed research spend to $0.492335204. [Smoke test](../../scripts/research/openrouter/provider-smoke.mjs) defaults to offline catalog comparison.

Provider jobs run in the single VPS process. Replies expire after 20 minutes. A restart loses pending replies but durable reservations prevent a duplicate charge on replay. Drain pending work before replacing the container. The SQL function in server/db/schemas/supabase_19_agent.sql must be updated on the target database for accurate provider and prompt-version metadata. Routing uses the model ID independently of that metadata.
