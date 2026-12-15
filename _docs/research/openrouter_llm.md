I want to research LLM's to determine how reliable they are for integration with my app.

I have done quite a bit with ollama locally on my 5090, but I was never able to get to what I considered as something that was reliable.

The thought is maybe that this is just a limitation of my local implementation.

I'd like to probe that some. I have OpenRouter capabilities.
you can use node with env=.env and access OPENROUTER_API_KEY from environment
but don't read my .env file

I'm going to need you to be smart about this and come up with a plan to address what you think I want to address based on the conversation below.

You'll also need to take care that you put your experiments and their results in the right place.

## From ChatGPT conversation, for reference

# **LLM Integration, Composability, and AI Systems Architecture**

## **1. Fundamental objective**

The immediate objective is to integrate LLM-powered agent sessions into Parascene. These should resemble its existing chat sessions but have access to the functionality already present throughout the application.

The larger objective is not simply to provide another conversational AI interface. It is to make natural language an alternative means of interacting with Parascene itself, including discovery, media generation, transformation, organization, publishing, community participation, and platform knowledge.

This raises a broader engineering question: **how can probabilistic language models become reliable, economical, composable components within conventional software systems?**

## **2. Existing architectural boundaries**

Parascene already has two inference services intended to be largely interchangeable:

| Service              | Responsibility                                                   |
| -------------------- | ---------------------------------------------------------------- |
| `parascene-provider` | Cloud inference through Replicate, including normalization       |
| `parascene-blue`     | Local inference through ComfyUI                                  |
| Parascene            | Application functionality, user management, credits and sessions |

The desired architecture preserves this interchangeability. Neither inference service necessarily needs to understand Parascene's business logic or agent orchestration.

An outstanding concern with Blue is local resource management. ComfyUI already manages model residency, VRAM allocation and offloading for image, video and audio generation. Ideally, LLM inference would participate in that same resource-management infrastructure rather than compete with it through an independently managed inference engine.

## **3. Reliability as a prerequisite for composability**

This is arguably the most important concern in the entire discussion.

Previous experimentation with Ollama encountered substantial difficulties obtaining consistently valid, machine-readable responses. Prompt engineering, deterministic sampling, fixed seeds, native tool calling and various orchestration strategies did not produce sufficient confidence in the interface.

This effectively prevented further integration of LLMs into software products.

There is a critical distinction between four kinds of reliability:

| Reliability | Meaning                                            |
| ----------- | -------------------------------------------------- |
| Syntactic   | Output is valid JSON                               |
| Structural  | Output conforms to a specified schema              |
| Semantic    | Output contains correct and meaningful values      |
| Behavioral  | The model consistently makes appropriate decisions |

An LLM making an imperfect decision is fundamentally different from a software dependency violating its interface contract.

Inference-level constrained decoding potentially resolves much of the syntactic and structural problem by restricting which tokens the model can generate, rather than merely instructing it to produce valid JSON.

Ollama supports schema-based structured generation through its `format` parameter. A review of previous conversations found that this had been discussed, but did not establish that it had actually been exercised in the earlier implementations.

Cloud providers offer similar mechanisms, sometimes with explicit schema-adherence guarantees. However, support varies across models, inference engines, endpoints and aggregators.

**The concern is not whether an LLM can occasionally produce valid structured output. It is whether software can depend on that output contract without elaborate recovery machinery.**

This becomes increasingly important when composing multiple inference operations.

**Probability of completing a 20-step workflow**

95% individual step reliability

**35.85%**

99% individual step reliability

**81.79%**

99.9% individual step reliability

**98.02%**

99.99% individual step reliability

**99.80%**

Illustrative calculation assuming independent failures and no recovery.

Paying for failed inference, malformed responses, unnecessary retries and repetitive agent loops makes this both an engineering and an economic problem.

## **4. Local versus cloud inference**

There is an unresolved tension between two approaches:

- Establish confidence locally before spending money on cloud inference.
- Establish a reliable cloud reference implementation before spending additional engineering time attempting to reproduce it locally.

Cloud infrastructure is not inherently more deterministic. Its potential advantages include stronger models, more mature inference engines and better implementations of structured output and tool calling.

Conversely, local inference provides greater control over the model version, inference engine, quantization, sampling and execution environment.

The important comparison is not simply local versus cloud. It is the reliability of specific combinations of models, inference engines, API contracts and execution parameters.

The discussion repeatedly returned to the need for empirical evidence rather than assurances that a particular approach will _probably_ work.

## **5. Inference providers and abstraction leakage**

Replicate provides a relatively limited selection of frontier LLMs compared with LLM-focused aggregators.

More importantly, the documented interfaces of the eight Replicate models currently selected for Parascene were reported not to expose strict schema-constrained generation, despite some underlying models potentially supporting it.

A separate `openai/gpt-5-structured` endpoint was identified as a possible exception.

This illustrates an important architectural problem: **an inference provider's abstraction can conceal capabilities essential to reliable software integration.**

OpenRouter emerged as a potential alternative because of its broader model selection, standardized API, structured output, tool calling and usage accounting.

Nevertheless, a normalized API does not necessarily mean normalized behavior. An aggregator may expose identical parameters across providers without guaranteeing identical semantics or reliability.

Provider interchangeability therefore requires behavioral conformance, not merely compatible request and response structures.

## **6. Tool granularity**

A central question is whether agents should receive many narrowly scoped tools or a smaller number of powerful tools.

For example:

**Fine-grained tools**

```
search_creations
get_creation
get_creator
get_likes
get_comments
get_tags
```

**Consolidated tools**

```
search_creations
get_creations
search_creators
get_creator_profile
```

Fine-grained tools provide composability but require the LLM to orchestrate more operations. Highly consolidated tools reduce orchestration but may introduce complicated argument structures and ambiguous responsibilities.

Existing research and industry guidance discussed in the conversation suggest that moderate, task-oriented granularity can outperform either extreme. However, the optimal granularity remains dependent on the model and workload.

A useful conceptual distinction emerged:

**Tools should potentially be atomic with respect to user intent rather than atomic with respect to implementation.**

A single coherent tool may encapsulate numerous deterministic application operations.

## **7. Ephemeral tool definitions**

The discussion progressed beyond choosing an optimal permanent tool registry toward questioning whether tool definitions should be permanent at all.

Underlying application capabilities could remain stable while the interfaces presented to the LLM are dynamically constructed for individual tasks.

| Approach               | Behavior                                                |
| ---------------------- | ------------------------------------------------------- |
| Static tools           | Every invocation receives predetermined definitions     |
| Dynamic selection      | Relevant tools are selected from a larger registry      |
| Dynamic specialization | Tools have task-specific parameters and constraints     |
| Dynamic composition    | Existing capabilities are combined into temporary tools |

For example, a general-purpose tool:

```
search_creations(query, filters, sort, limit)
```

Could be specialized for a particular task:

```
find_my_popular_dragon_creations(limit)
```

The latter already encapsulates the user identity, subject matter and sorting criteria.

This reduces the number of decisions the LLM must make and potentially eliminates entire classes of invalid arguments.

Dynamic schemas could also constrain permissible values to actual application state, such as available creation IDs, supported models or permitted workflow transitions.

The concept resembles a **runtime tool compiler**, producing a task-specific interface over permanent application capabilities.

Its potential benefits must be weighed against the cost, latency, reliability and cache implications of constructing that interface.

## **8. Context dependency and one-shot inference**

Another major concern is whether conventional conversational context management is unnecessarily expensive and indiscriminate.

Many application-oriented requests may not require previous conversational history at all.

| Request                     | Required historical context                 |
| --------------------------- | ------------------------------------------- |
| How do credits work?        | None                                        |
| Find images of dragons      | None                                        |
| Generate a cathedral        | None                                        |
| How many credits do I have? | User identity                               |
| Make it darker              | Previous creation and generation parameters |
| Show me the second one      | Previous search results                     |
| Why did you recommend that? | Previous assistant response                 |
| Continue our story          | Accumulated narrative state                 |

Even context-dependent requests frequently need structured application state rather than previous conversational prose.

This raises the possibility that conversational sessions should maintain several distinct representations of their history:

- Complete human-readable transcript.
- Previous user intentions and questions.
- Application working state.
- Decisions, constraints and preferences.
- Retrieved knowledge and relevant historical answers.

The complete transcript could remain available without necessarily being included in every inference.

## **9. The value of previous assistant responses**

A particularly specific hypothesis is that previous assistant responses may represent a disproportionate amount of context consumption relative to their usefulness.

In many situations, knowing what the user previously asked—and perhaps that an answer was supplied—might provide sufficient continuity.

Consider a hypothetical 20-turn conversation averaging 100 tokens per question and 500 tokens per answer.

**Cumulative conversational input consumption**

Full conversation history

**116,000**

Previous user questions only

**21,000**

Current question + working state

**8,000**

One-shot requests

**2,000**

Illustrative token calculation excluding system prompts, tools, caching and context-selection overhead.

Previous assistant responses may also propagate erroneous assumptions, irrelevant information and unnecessary complexity into subsequent inference.

Research discussed in the conversation suggests that removing previous assistant responses can sometimes preserve or even improve response quality.

However, determining when those responses are dispensable introduces its own engineering problem. The cost of context selection and the consequences of omitting relevant information could outweigh the savings.

Prompt caching further complicates the economics.

## **10. Context engineering and tool engineering as a unified problem**

Ephemeral context and ephemeral tool definitions are closely related ideas.

Rather than treating an LLM session as a continuously expanding conversation with a fixed set of capabilities, each inference could receive a deliberately constructed execution environment.

The underlying philosophy is to transform a problem into something the model can reliably solve, rather than expecting the model to independently resolve every aspect of the original problem.

## **11. Economics and usage attribution**

Because Parascene charges users through a credit system, LLM inference must be financially attributable to individual users and sessions.

The relevant concerns include actual inference cost, pre-execution estimates, spending limits, reasoning-token consumption, caching, retries, agent loops and unsuccessful operations.

OpenRouter's reported usage metadata and session identifiers appear compatible with this requirement, although Parascene would still need authoritative internal accounting.

An especially important distinction is between **cost per inference and cost per successfully completed task.**

A cheaper model that requires numerous retries or produces unreliable tool calls may be considerably more expensive in practice than a stronger model that succeeds immediately.

## **12. Thinking levels as system-wide computational budgets**

The conventional interpretation of a thinking-level control is that it changes the reasoning effort allocated to a model.

However, there is no architectural necessity for this control to operate exclusively at the model level.

| Dimension    | Potential low effort | Potential high effort             |
| ------------ | -------------------- | --------------------------------- |
| Context      | Minimal              | Extensive retrieval               |
| Tools        | Small selection      | Dynamic discovery and composition |
| Inference    | Single call          | Multiple calls                    |
| Reasoning    | Limited              | Extended                          |
| Verification | Basic                | Independent checks                |
| Recovery     | Limited              | Iterative                         |
| Routing      | Economical model     | More capable model                |

A thinking level could represent the computational budget of the entire compound AI system rather than a single inference parameter.

It is also possible that commercial AI products already conceal considerable orchestration differences behind apparently simple thinking-level controls. The conversation did not establish whether this is actually occurring in ChatGPT.

## **13. The distinction between an LLM and an AI system**

A broader thesis runs throughout the discussion: much of what users experience as advances in AI may result from improvements surrounding the underlying language model.

What is colloquially called a model may actually represent a combination of these layers.

This makes comparisons between AI products difficult because improvements attributed to model intelligence may partially arise from better context retrieval, tool interfaces, verification, inference strategies or orchestration.

Established research areas corresponding to this thesis include:

| Research area              | Relevance                                                       |
| -------------------------- | --------------------------------------------------------------- |
| Compound AI systems        | Intelligence arising from interconnected components             |
| Context engineering        | Deliberate construction of inference inputs                     |
| Harness engineering        | Optimization of the model's execution environment               |
| Agent-computer interfaces  | Improving performance through better tool interfaces            |
| Constrained decoding       | Enforcing deterministic output contracts                        |
| Dynamic tool synthesis     | Constructing capabilities and interfaces at runtime             |
| Test-time compute          | Increasing performance through additional inference computation |
| Language model programming | Composing probabilistic operations into software                |

The broader thesis has substantial precedent. The optimal combination of these techniques remains an open engineering problem.

## **14. Brute force versus engineered intelligence**

There is some skepticism that the industry may continue relying heavily on brute-force approaches despite advances in these surrounding disciplines.

Two broad strategies are apparent:

**Scaling the reasoner**

Larger models

Longer contexts

More reasoning tokens

More inference computation

**Engineering the problem**

Relevant context

Specialized interfaces

Constrained decisions

Externalized state

These approaches are not mutually exclusive, but their relative effectiveness and economics are of considerable interest.

If sophisticated production systems still routinely supply entire conversational histories, that might suggest that context relevance remains an inadequately solved problem—or that brute-force information retention is economically and operationally superior to selective retrieval.

Either interpretation would be revealing.

## **15. Observability and epistemic limitations**

There is an inherent irony in investigating these questions through ChatGPT, which is itself a sophisticated compound AI system.

The system may already employ many of the mechanisms being discussed, yet its actual execution environment is not independently inspectable through ordinary conversation.

The assistant reported having access to apparently verbatim messages from throughout this conversation. However, that does not establish whether the history was complete, selectively retrieved, reconstructed, cached or otherwise processed.

Nor can the assistant's own testimony conclusively establish whether its descriptions are accurate, mistaken or constrained.

**Self-reporting is not observability.**

The absence of transparent execution traces makes it difficult to separate the behavior of the underlying model from that of the surrounding system.

For AI application development, observability therefore has significance beyond conventional debugging. It enables empirical investigation of which components actually contribute to intelligence, reliability, latency and cost.

## **16. Empiricism and unresolved questions**

A recurring theme throughout the conversation is dissatisfaction with plausible architectural explanations that lack experimental confirmation.

The principal unresolved questions are:

| Question               | What remains unknown                                                          |
| ---------------------- | ----------------------------------------------------------------------------- |
| Interface reliability  | Whether strict schemas sufficiently resolve the original integration problems |
| Local versus cloud     | How much reliability differs under equivalent constraints                     |
| Aggregator reliability | Whether normalized APIs preserve underlying guarantees                        |
| Tool granularity       | Which interface complexity produces the best outcomes                         |
| Ephemeral tools        | Whether specialization justifies its construction overhead                    |
| Context dependency     | What proportion of requests genuinely require history                         |
| Assistant responses    | How often previous answers contribute meaningful information                  |
| Context selection      | Whether selective context outperforms cumulative history                      |
| Thinking effort        | Which forms of additional computation actually improve outcomes               |
| System intelligence    | How much performance derives from the model versus its harness                |
| Economics              | Which configurations minimize cost per successful task                        |

The conversation identified existing research, published provider capabilities and several proposed experimental approaches, but did not execute benchmarks against Parascene's actual workloads. Provider guarantees and research findings should not be mistaken for demonstrated application-level reliability.

## **Central thesis**

The overarching concern is not how to make an LLM appear intelligent in conversation. It is how to make intelligence a dependable and economically viable component of a larger software system.

The emerging architectural philosophy is that the model should receive no more context than it needs, make no more decisions than necessary, operate through appropriately scoped interfaces, and produce outputs that deterministic software can safely consume.

Whether this philosophy materially outperforms conventional approaches remains an empirical question.

**The fundamental inquiry is whether intelligence is best increased by expanding the capabilities of the reasoner or by engineering the environment in which reasoning occurs.**
