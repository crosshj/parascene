# Agent sessions implementation plan

**First playable milestone** — On beta, oceanman can send a real prompt, leave the page, return on another device, read the completed reply and ask a follow-up that uses the first exchange. Stop works during inference. Chat stays unchanged. Ship this with one verified text model before expanding the catalog.

The real [web transport](../../client/providers/assistant/httpTransport.js) uses the [Agent API](../../server/routes/agent.js). The [preview transport](../../client/providers/assistant/localTransport.js) is a test double only. The checklist includes live acceptance checks and future work. Local implementation and deployment are tracked separately below.

## Deployment and verification

1. The single repeatable [Supabase script](../../server/db/schemas/supabase_19_agent.sql) covers schema, RPCs, private storage and Realtime permissions. It was applied by the operator. Do not add a separate worker database or QStash job.
2. Deploy the provider first. Its existing authenticated GET and POST handlers dispatch /api/llm, prediction status and cancel. The existing provider API key and Replicate token remain in use. The provider container mounts a persistent prediction-handle volume. Preserve it across updates.
3. The app and worker load the active server's existing auth_token from prsn_servers by exact server_url (trailing slash optional). The default is https://provider.parascene.com/api. AGENT_PROVIDER_URL can select another explicitly trusted registration. Never paste tokens into client settings. The environment header partitions prediction handles and is not a credential.
4. Deploy the app and worker together on beta. The web image also runs as parascene-agent on beta and parascene-prod-agent on production. Check Docker health and heartbeat. The picker and send validation share the built-in catalog in shared/agentModels.js. GET /api/agent/models exposes that catalog for other clients. Provider capabilities are an independent diagnostic and never block opening a session. The optional AGENT_USER_ID pins oceanman's account ID. The initial limit is 100 accepted prompts per rolling day per environment (AGENT_DAILY_LIMIT), four outstanding requests per account and two simultaneous jobs per worker.
5. Verify first send, Stop, a second prompt using another model, lost socket recovery, image input and unread badges on beta. Verify the Chat inbox stays unchanged. Check the notification bell after leaving a session for at least four seconds. The notification persists while the app is closed. Native push delivery and credit debiting are outside the current implementation.

The client sends JSON to POST /api/agent/messages with key (a new UUID per send, reused on retry), optional sessionId, body, modelId, effort and images (private keys from POST /api/agent/attachments). The 202 response includes sessionId, requestId and a session snapshot. A model change takes effect on the next accepted send. The worker reads up to 32 completed exchanges within a 48,000-character text budget and includes the current turn's image. For prompt-only model wrappers, previous turns are serialized as labeled JSON. Reattach an image when asking a follow-up that requires seeing its pixels.

See the [persistence diagram](ai_chat_sessions/persistence.html) and [deployment guide](../reference/VPS_DEPLOYMENT.md).

## Communication and thinking

~~~mermaid
sequenceDiagram
    participant U as Web or desktop
    participant A as VPS Agent API
    participant D as Postgres
    participant W as VPS Agent worker
    participant P as Trusted provider
    participant R as Supabase Realtime
    U->>R: Subscribe to private Agent topic
    U->>A: Send with client send key
    A->>D: Commit prompt and queued request
    A-->>U: 202 with session and request IDs
    W->>D: Claim job and load context
    W->>P: Submit inference
    P-->>W: Prediction ID
    W->>D: Save prediction ID and phase
    W->>R: Signal changed Agent state
    R-->>U: Refresh if connected
    U->>A: Read current request
    loop Until terminal
        W->>P: Check prediction or cancel
    end
    W->>D: Commit reply, completion and notification work
    W->>R: Signal changed Agent state
    R-->>U: Refresh if connected
    U->>A: Fetch new messages and unread state
~~~

**HTTPS carries commands and authoritative reads.** Return from Send after the database commit. No long-lived HTTP request, SSE, direct browser connection to the worker, or QStash. The worker polls the provider independently of the UI. Closing the app never cancels a job.

**One private Agent channel carries changes across sessions.** Extract shared connection management from [threads realtime](../../client/providers/threads/realtime.js). Reuse the authenticated Supabase WebSocket and subscribe to a separate topic such as `agent:{environment}:{viewerId}`. Authorize the viewer and environment in Realtime policies, restrict publishing to the backend and test denied subscriptions. Keep the subscription alive at app scope while signed in and eligible. Release it on logout, account switch or revoked access. Never publish Agent changes on Chat topics.

**Thinking is request state.** A channel can signal every meaningful transition even with a non-streaming model. Persist the current phase and server timestamp before broadcasting. Use a content-free invalidation signal and return request IDs and revisions through authorized reads. Keep prompts, generated text and provider logs out of events. Refetch authoritative data, coalesce bursts and ignore stale responses. Clients may skip short phases.

| Worker observation | Durable status / phase | UI behavior |
|---|---|---|
| API accepted the prompt | queued / waiting | Block another send and show circular Stop |
| Worker claimed the request | running / preparing | Assemble context and validate attachments |
| Provider call started | running / submitting | Keep Stop available |
| Provider accepted the prediction | running / awaiting_result | Optional inline Thinking… with elapsed time from the server timestamp |
| Final result received | running / finalizing | Validate output and publish once |
| User pressed Stop | active with cancel_requested_at | Disable duplicate Stop until resolved |
| Publication committed | completed | Render the real message and restore Send |
| Failed or canceled | failed or canceled | Keep the prompt, show outcome and restore Send |

Keep the existing compact composer. Avoid a permanent Processing row, simulated steps, percentages or a timer-driven sequence of labels. A provider may report only a pending prediction and its final answer. Elapsed time measures waiting, not model effort. Model effort is an input setting. If a provider later supplies a displayable summary or a tool reports an actual step, persist ordered request events keyed by request and sequence, expose a cursor read and signal changes through this same channel. An expandable view can recover those steps after reconnect. Never expose raw internal reasoning. No progress event creates a message, unread count or notification. Future token previews belong in a separate temporary buffer.

**Recovery defaults to try on beta**

- [ ] Fetch the library and selected session on mount, first subscription, reconnect, focus and resume. Include active request state in those reads. Refresh affected summaries on events and fetch transcript deltas only for the open session.
- [ ] If realtime is unavailable, poll visible active requests every 3 seconds with jitter and back off on failures to 15 seconds. Check the library every 30 seconds while visible and disconnected to catch other-device activity. With a healthy socket, reconcile a silent active request after 30 seconds in case a broadcast was lost. Stop active checks on terminal state. Pause timers while hidden. Never require a socket for correctness.
- [ ] A browser that is closed receives no socket updates. Persist unread state and a deduplicated Agent notification for next launch. Audit available push delivery, permissions and preferences. Verify actual background delivery on a supported device before promising closed-app alerts. If push is unavailable, add an opt-in push delivery task for that capability.

## 1. Provider work in ../parascene-provider

- [ ] Extend the VPS path allowlist in `server.js` and authenticated dispatch in `api/index.js`. Add `api/llm.js`, `config/languageModels.js`, `generators/replicateLLM.js` and model-specific input/output mapping in `lib/languageModelPlans.js`. Reuse Replicate credentials and prediction helpers. Keep media methods, binary responses and Create discovery unchanged.
- [ ] Add a separate `languageModels` capability to authenticated GET /api. Advertise stable model keys, defaults, effort options, context and output limits, supported roles, attachment types and counts, cancellation and usage availability. Keep a server allowlist of trusted inference providers. Never forward conversations to arbitrary registered creation servers.
- [ ] Implement POST /api/llm with an environment-scoped request key, model, server system prompt, ordered role messages, authorized attachments, effort and output cap. Return a prediction handle and normalized status immediately. GET /api/llm/:id returns state, final text on success, optional usage/cost and safe errors. POST /api/llm/:id/cancel is repeatable. Scope handles to the authenticated caller and environment. No provider-owned conversation history.
- [ ] Map Replicate prediction creation, polling, cancellation, timeouts and terminal failures. Normalize text fragments in order. Reject empty or invalid output. Persist the request-key-to-prediction mapping for safe retries. If submission is ambiguous and no handle can be recovered, flag for reconciliation instead of blindly purchasing another prediction.
- [ ] Probe GPT-OSS 120B first. Verify a real multi-turn exchange, system instructions, effort, output formatting and cancellation before enabling it. If role history cannot be represented reliably, start with a verified role-aware model such as GPT-5.6 Luna. Do not silently flatten roles or discard images.

| Candidate family | Adapter checks before enabling each model |
|---|---|
| GPT-OSS 120B | Verify role history, low/medium/high effort and final-answer extraction |
| GPT-5.6 Luna, Terra, Sol | Verify messages versus prompt/system_prompt, image_input, reasoning_effort and completion budget |
| Gemini 3.5 Flash | Verify system_instruction, thinking_level, images and multi-turn roles |
| Claude Sonnet 5, Opus 5.5 | Verify system_prompt, effort semantics, image count and multi-turn roles |

- [ ] Contract-test all enabled adapters against fixtures and a small live request budget. Validate unsupported settings, cancellation races, malformed responses and missing usage. Keep unverified models out of the real picker. Preserve the option for native adapters behind the worker interface.

## 2. Database and isolation in Parascene

- [ ] Inspect deployed constraints, triggers, grants, realtime policies, inbox functions and message length limits. Add a versioned migration under `server/db/schemas` and transactional server-only functions for sends, claims, publication and cancellation. Verify long replies round-trip without truncation.
- [ ] Add the [three tables](ai_chat_sessions/persistence.html). Scope folders, sessions, requests and uniqueness to owner and deployment where storage is shared. Enforce same-owner folder/session references, a unique session thread, one active request per session, unique owner/client send key and one reply per request. Index queue eligibility, leases and recent sessions.
- [ ] Store folder order and name, session title, pin/archive state, last activity, read cursor, backend prompt/version and default model settings. Snapshot effective provider, model, effort, prompt version, attachment references and context cutoff per request. Include prediction ID, phase, revision, timestamps, attempts, claim token, lease expiry, cancellation, error code, usage and cost when available.
- [ ] Add an Agent thread type and explicit message role. Resolve sender constraints with a server-only Agent identity if required. Never persist the preview's synthetic -1 ID. Authorize via session ownership. Keep Agent threads out of ordinary Chat membership and prevent direct table access. Reuse low-level transcript helpers from [threads.js](../../server/db/threads.js) without DM, mention, command or Chat notification side effects.
- [ ] Explicitly restrict normal Chat queries and mutations to supported human thread types. Audit direct ID reads, search, unread totals, lists, invites, membership, reactions, links, canvases, realtime subscriptions and notification triggers. Test guessed IDs even as the session owner. Agent clients only use Agent endpoints for session data.
- [ ] Folder deletion moves sessions to root. Archive preserves history and supports restore. Reject deletion during active work until Stop resolves. Remove deleted sessions from reads and notifications immediately. Define transcript cleanup, attachment ownership and minimum billing record retention before enabling permanent deletion.

## 3. Agent API and worker

Add `server/routes/agent.js`, `server/db/agent.js` and `server/services/agent/`. Register routes with the existing authenticated server. Authorize oceanman's verified account ID server-side for this rollout, including model discovery, attachments, notifications and realtime. Derive identity and environment from trusted server state. Support web session and desktop bearer authentication. Return opaque IDs, server timestamps, revision, stable error codes and paginated results. Never expose provider credentials or require a thread ID.

| Proposed route under /api/agent | Contract |
|---|---|
| GET /models | Trusted enabled capabilities and defaults |
| GET /library | Folders, paginated session summaries, active requests and Agent unread totals |
| GET /sessions/:id | Setup safe for display, latest messages, read cursor and current or last request |
| GET /sessions/:id/messages | Older pages or changes after a cursor |
| POST /messages | Optional session ID, client send key, text, attachment IDs, model and effort. Return accepted session, message and request |
| GET /requests/:id and POST /requests/:id/cancel | Read progress or request Stop |
| POST /sessions/:id/read | Advance through a specific visible reply, monotonically |
| PATCH or DELETE /sessions/:id | Rename, pin, archive, move, restore or delete |
| POST /folders and PATCH or DELETE /folders/:id | Create, rename and remove folders |
| POST /attachments | Register a validated upload or accessible creation reference |

- [ ] Validate content, model capability, ownership, quota and rate limits before accepting. In one transaction create the session/thread on first send, derive a title, insert the user message and queue the request. Return 202 after commit. Replaying the same key and payload returns the original result. Reject changed payloads or concurrent sends with a conflict and refreshable state.
- [ ] Deploy one supervised Agent worker process per environment alongside its web container, using the same release image with a worker entry point. Update deployment packaging, startup, restart policy, health checks, graceful drain and rollback for both beta and prod. Verify database topology. Even with shared storage, filter all claims, reads, events and notification links by environment. Never route beta jobs through the production creation callback.
- [ ] Use Postgres as the durable queue. Atomically claim eligible rows with row locks and SKIP LOCKED, issue a lease and renew it during work. Start with bounded concurrency and short idle polling with backoff. Resume expired jobs by prediction handle. Fence stale workers with claim tokens. Stop claiming on shutdown. Each request ends independently of browser lifetime.
- [ ] Build context from the server prompt, prior completed exchanges and current prompt in order. Exclude failed/canceled attempts from future context by default while retaining them in the transcript. Reserve output space and drop oldest whole exchanges when needed. Validate authorized images again before submission. Never include unrelated Chat data, private-channel ciphertext or inaccessible creations.
- [ ] Implement listModels, submit, getStatus and cancel in the trusted provider adapter. Save the prediction handle immediately, poll with bounded backoff and timeouts, honor rate limits and reconcile ambiguous submissions. Cancel queued jobs immediately. For running jobs persist Stop intent, request provider cancellation and prevent late results from publishing. If completion committed first, return that result.
- [ ] Atomically verify lease and cancellation, insert exactly one complete Agent reply, link it, finish the request, update activity and enqueue durable Agent notification work. Retry delivery independently. Keep the original prompt on failure. Handle provider errors with safe user messages and explicit retry using a fresh key.
- [ ] Enforce a beta spend cap and per-user concurrency limits. Record usage, missing usage and provider costs separately. Define credit reservation, final settlement and release on failure/cancellation before enabling billed access. Deduplicate ledger entries by request. Log request IDs, duration, queue age and outcomes without conversation content, signed URLs or secrets.

## 4. Agent notifications and UI wiring

- [ ] Add an Agent reply type to [notifications](../../server/db/notifications.js) with a unique reply key and environment-correct deep link to `/assistant/chat/:sessionId`. Only completed replies qualify. Delay outward delivery briefly and recheck the read cursor to suppress alerts for a visible reply. Deduplicate retries and clear matching unread alerts across devices. A background tab or sidebar preview never marks a reply read.
- [ ] Add an HTTP transport beside [localTransport.js](../../client/providers/assistant/localTransport.js) and inject it through [the provider factory](../../client/providers/assistant/index.js). Preserve listLibrary, listSessions, organize, getSession, sendMessage, cancelRequest, subscribe and destroy. Add models, read acknowledgement, pagination and reconnection. Keep mock data separate and opt-in for development. Never silently fall back to fake replies after an API error.
- [ ] Update [AssistantController](../../client/views/Assistant/AssistantController.js) to manage Agent interactions only. Keep one send key through network retries, replace the new-session URL on acceptance, reconcile conflicts and guard against late reads overwriting newer results. Unmount only releases listeners. Normalize queued/running/canceling for both view and Stop logic, which currently check only processing.
- [ ] In [AssistantView](../../client/views/Assistant/AssistantView.js) retain the shared timeline, ready New Session composer, existing thinking picker and circular Stop. Restore effective model and effort, load built-in model settings and show unsupported selections explicitly. Preserve drafts until accepted. Render message roles and safe failure states. Mark read only when the reply is visible in the focused session.
- [ ] Extend the [shared composer](../../client/components/Messages/Composer.js) integration to pass structured attachment references alongside text and await acceptance before clearing. Handle uploads, previews, unsupported models, limits and retry. Preserve ordinary Chat behavior. Do not rely on URLs concatenated into prose.
- [ ] Wire AssistantLibrary and SidebarController to durable folder/session actions, Show more, copy transcript across pages, recents, pinned and archived groups. Preserve panel persistence, collapsed flyout, active route and independent center pane. Add Agent-only unread badges at session and navigation level. Reconcile on other-device edits and deletion.
- [ ] Document JSON examples and auth for the desktop SDK in `../parascene-desktop/src/sdk/parascene.ts`. Exercise bearer send, read and Stop without browser storage or a live socket. Desktop UI implementation is outside this rollout.

## 5. Delivery and acceptance

1. **Playable beta** — Deploy the authenticated provider adapter and one verified model. Apply isolation and queue migrations, deploy beta API and worker, then enable real transport for oceanman. Prove first send, contextual follow-up, refresh, Stop, away-and-return notification, read sync and zero Chat leakage. Hide unavailable model and attachment actions during this slice.
2. **Complete beta** — Finish library actions, attachments, model matrix, notification delivery and cost accounting. Test mobile and desktop-width layouts against the [composer](ai_chat_sessions/agent%20composer%204.png), [sidebar](ai_chat_sessions/agent%20sidebar%201.png) and [in-progress reference](ai_chat_sessions/response_in_progress.png). Verify normal Chat remains unchanged.
3. **Resilience checks** — Race two tabs, retry a lost first-send response, interrupt a worker before and after provider acknowledgement, lose a socket event, reconnect on another device, race Stop against publish, retry notification delivery and confirm no duplicate reply or charge. Test unauthorized users and cross-environment access with the same account.
4. **Production** — Run repository tests and builds in both repos, verify worker health and queue separation, then enable production for oceanman only. Monitor failure rate, queue age, latency and spend. Roll back by disabling new sends, draining or canceling jobs and reverting app/worker together. Preserve persisted sessions and keep Chat exclusions in force.

Later work includes streaming previews, provider-supported progress summaries, product help, authorized creation context, create/mutate tools and native model adapters. Keep Blue and existing creation jobs independent of inference.
