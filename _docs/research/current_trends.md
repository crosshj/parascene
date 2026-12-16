# Local LLM Landscape — December 2026

Qwen dominates the local LLM community, although newer releases are not universally considered improvements. Gemma remains competitive in general-purpose use and creative writing.

## Leading Models

| Model              | Strengths                                    | RTX 5090 (32GB)      |
| ------------------ | -------------------------------------------- | -------------------- |
| Qwen3.8-27B        | Coding, reasoning, reliability               | Excellent            |
| Qwen4-35B-A3B      | Fast inference, agentic tasks                | Requires compromises |
| Qwen3.8-Flash-Next | Advanced reasoning and agents                | Too large            |
| Gemma 4 26B-A4B    | Fast general-purpose assistant               | Excellent            |
| Gemma 4 31B        | Writing, conversation, comprehension         | Good                 |
| Inkling 2 Mini     | Novel architecture, extremely fast inference | Good                 |
| GPT-OSS-20B        | Efficient reasoning                          | Comfortable          |
| Qwen3.6-35B-A3B    | Mature, fast, versatile                      | Excellent            |
| GLM-5.3-Flash      | Advanced coding and reasoning                | Too large            |

## Standouts

- Most dependable: Qwen3.8-27B
- Hottest new release: Qwen4-35B-A3B
- Most interesting architecture: Inkling 2 Mini
- Best conversational experience: Gemma 4
- Most desirable larger model: Qwen3.8-Flash-Next

## Architectural Trends

- Mixture-of-experts (MoE) architectures increasingly dominate.
- Total parameter count is becoming less indicative of inference speed.
- Recurrent transformer layers allow greater computational depth without proportionally increasing weight memory.
- Separating knowledge storage from active computation enables new offloading strategies.
- Tool calling, structured output, and agentic reliability are increasingly important differentiators.

## Models to Evaluate on an RTX 5090

1. Qwen3.8-27B (Q6_K)
2. Gemma 4 26B-A4B
3. Gemma 4 31B
4. Inkling 2 Mini (NVFP4 Basalt)
5. Qwen4-35B-A3B (quantized with offloading)

For agent development, prioritize structured output reliability,
tool calling accuracy, instruction adherence, context utilization,
and inference speed over conventional intelligence benchmarks.

## Caveat

These recommendations reflect reported community sentiment and
published model information rather than controlled head-to-head
testing. Community assessments of newer models remain divided.
