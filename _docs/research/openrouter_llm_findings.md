# Using a local LLM for dependable software

[Paired model and engineering comparison](frontier_comparison.md) · Direct Astra made 25/25 correct decisions, engineered local Qwen 3.8 made 21/25. Only 17 direct Astra answers matched every field. The engineered Astra path matched all 25.

[Local and cloud costs, latency and reliability by task](llm_cost_and_reliability.md)

December 2026 · [Research questions](openrouter_llm.md) · [Evidence and spending](PLAN_openrouter_llm.md) · [Experiment](../../scripts/research/openrouter/experiment.mjs)

## Decision

Proceed with a local, bounded assistant for interpreting requests, preparing drafts and proposing plans. Qwen 3.8 27B on the 5090 is a credible starting point. Keep consequential actions behind deterministic checks and explicit approval of the exact proposed change. The research does not establish unattended reliability.

The old project already had a schema. Its planner embedded that schema in a prompt. In the [historical code review](PLAN_openrouter_llm.md#prior-work--what-the-local-ollama-project-actually-tested), we found no Ollama request using a schema-valued format field. Today that interface works locally. The clearest evidence is the rolling session experiment. All 100 model responses across five configurations conformed to the schema, yet five simulated submissions were wrong.

The final guided design passed all 44 simulated turns on both Qwen and NVIDIA, with 30 inference calls per model. Only 12 turns were new. On the main 20-turn session it used about 61% fewer input tokens than full history on both models.

## What to build

1. **Store the conversation and working state separately.** Keep ordered result IDs, selected objects, a versioned draft, unresolved edits and relevant assistant decisions. Keep the original order when a record disappears. Ask for a new choice when a reference no longer resolves.
2. **Ask for the smallest decision that preserves meaning.** For “move it to the second result,” extract the position and preserve the quantity. Let code resolve the position. Include a few examples covering omissions, corrections and ambiguous inputs.
3. **Validate before accepting a proposal.** Check completion, exact JSON, types, allowed IDs and cross-field invariants. Resolve references and check permissions against current authoritative data. Compute changes independently when possible. If a consequential value lacks evidence, ask for clarification.
4. **Keep approval separate.** Show the resulting change. Bind approval to the specific draft version, recheck it before execution and deduplicate repeated requests. An unresolved edit invalidates earlier approval. Do not retry a write merely because inference or transport timed out.
5. **Supply history according to the task.** Prefer structured state for factual references. Retrieve earlier words for questions about an explanation, promise or exact wording. The tests address short operational requests. They do not establish whether summaries preserve open-ended conversations.

## Evidence that influenced the decision

- [Planning](PLAN_openrouter_llm.md#matched-local-and-free-cloud-results) showed that changing how dependencies are represented can matter as much as changing models. Use named results and check every reference. Measure the executed path as well as the final answer.
- [Action selection](PLAN_openrouter_llm.md#tool-decisions-and-clarification) showed that shrinking lists of available actions did not stop invented arguments. A legal choice can still be wrong.
- [Rolling context](PLAN_openrouter_llm.md#rolling-context-and-compound-execution) showed that keeping only the last exchange can lose an unresolved edit. Explicit state reduced cumulative input about two-thirds but could carry an error forward.
- [Code-owned drafts](PLAN_openrouter_llm.md#code-owned-drafts) gave the best observed balance for this task after examples and tighter constraints were added. Leaving out the examples and constraints failed badly. There is no general rule that shorter prompts are better.

## Deployment boundaries

Prefer the local 27B model when the GPU is available. Use the existing media scheduler to coordinate admission if integrating with ComfyUI. Budget roughly 17 GB of measured Ollama residency at 16K context and allow for cold starts. Release the model between competing workloads. We verified release after batches. We did not benchmark simultaneous media generation or implement a shared scheduler.

NVIDIA's free endpoint is a useful comparison and a possible fallback for data eligible to leave the machine. Timeouts and rate limits matter. The [paid frontier comparison](PLAN_openrouter_llm.md#frontier-baseline-and-structured-reasoning) found a real advantage on fresh direct decisions (12/12 for both paid models versus 7/12 locally). Try Sol first for difficult references when cloud use is appropriate. Both paid models lost accuracy when the compact interface omitted needed context. Electricity was unmeasured. Token savings cannot establish dollar savings on these routes.

## Reproduce and interpret

The experiment is one Node file. Set TARGET and VARIANT near the top. With both provider variables unset, running the file executes offline assertions. The default report runs offline. Select LOCAL_38 and guided for the draft comparison. Use session for rolling context, guarded for checked state, and delta for extraction without examples. See the research log for older variants. Only synthetic records are used.

The strongest remaining evidence would come from actual task distributions in a read-only trial. Record correct outcomes, erroneous proposals, withheld actions, confirmations, corrections, latency and spend. Include a code-only baseline for commands that can be parsed reliably. Interpret the small fixture sets as engineering evidence. They do not establish a failure probability for production users.
