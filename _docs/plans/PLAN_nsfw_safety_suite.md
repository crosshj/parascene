# Plan: NSFW and content safety suite

Goal: the server decides what is NSFW, who may see it, and how it is shown. CSAM is blocked before it is stored. Clients only render what they are given.

Order is by risk, not by size. CSAM comes first because Parascene Blue runs a self-hosted NSFW model (`Qwen-Rapid-AIO-NSFW-v9` in `server/data/advancedCreateConfig.json`) with no provider-side safety filter. Our gate is the only gate.

Legal items below need counsel before launch. Notes here are starting points, not advice.

## Where we are (2026-12-10)

- NSFW is a creator checkbox at publish/edit (`meta.nsfw`). Nothing else sets it, except `scripts/set-creation-nsfw.js`.
- `enableNsfw` lives on the user. The server hides NSFW rows from collections and 404s direct links when it is off.
- "Show unobscured" lives only in browser localStorage. The server cannot blur by default.
- Blur bytes: `/api/creations/media/<key>?variant=blur`. The plain URL serves the original to anyone with access. Both are public-cached at Cloudflare.
- Each client surface must call `client/shared/nsfwPolicy.js`. Rule: `.cursor/rules/nsfw-media.mdc`.
- Known leaks: detail group thumbs on first paint (`seedGroupSectionHtml`), Mutate source preview, share pages and unfurl images (`server/routes/share.js`).
- "Moderation" today means only a provider refusing a prompt (`isModeratedError` in `server/routes/create.js`).
- No reporting, no review queue, no age or location handling.
- Community-run servers can generate content. Help says moderation stays with the system, so their output must pass the same gates.

## Phase 1: CSAM prevention at generation

Hard block. Nothing here depends on the viewer's settings.

Prompt gate, before any provider call:
- Block prompts that combine minor indicators with sexual or nudity terms. Keep the term lists server-side and versioned.
- Run on every route: text2image, img2img, mutate, video, group members, community servers, try/anon.
- Blocked: no generation, no credit charge. Generic message to the user. Log the attempt with user id and prompt hash.
- Repeat attempts: rate limit, then suspend the account and notify an admin.

Input gate, for anything uploaded or referenced:
- Covers img2img and mutate sources, avatars, chat and comment attachments.
- Hash-match against known CSAM before storing. Options: Cloudflare CSAM Scanning Tool (free with our Cloudflare setup; turn on now), Thorn Safer, PhotoDNA.
- NSFW-capable models must not accept a photo of a real person as input until age estimation (below) is in place.

Output gate, before a file is saved or shown:
- Age-estimation plus nudity classifier on every image output, and on sampled frames for video.
- Apparent minor plus sexual content: do not store or show it. Quarantine the bytes in a separate restricted bucket, and open a CSAM case.
- Hash matching alone misses AI-generated images. The classifier is the main defense here.

CSAM case handling:
- Separate path from normal moderation. Never shown in the general review queue.
- Report to NCMEC CyberTipline as required for US providers. Preserve evidence for the required period (1 year since the 2024 REPORT Act). Confirm with counsel.
- Restricted access list. Admin email on each case.

Done when: a test prompt in the block list never reaches a provider, a quarantined output is never served, and an admin gets a case notice.

## Phase 2: Moderation data model and review queue

Phases 1, 4 and 5 all feed this queue.

One effective flag, several sources:
- `meta.nsfw`: effective value, read by every endpoint.
- `meta.nsfw_sources`: `creator`, `auto` (score, model, at), `community` (count, first_at), `moderator` (decision, by, at).
- Effective NSFW is true if any source says true, unless a moderator cleared it.
- A creator can mark NSFW but cannot unmark an auto or community flag. They can appeal instead.

Cases table (`prsn_moderation_cases`): creation id, reason, source, status (open, confirmed, cleared, removed, escalated), reviewer, timestamps.

Admin queue page:
- Blurred by default, with reveal per item.
- Actions: confirm NSFW, clear, remove, escalate to CSAM path.

Mutations inherit: a mutate of an NSFW source starts NSFW. This extends `mutate_of_nsfw`.

## Phase 3: Server-owned presentation

- Store "show unobscured" on the user next to `enableNsfw`. On first load, migrate the localStorage value once.
- One server function maps (creation, viewer) to media URLs: blurred or clear image, thumbnail, poster and group members. When blurred, leave out the video URL.
- Every endpoint that returns a creation goes through it: feed, explore, profile, comments, challenges, chat embed payload, home, detail, related, lineage.
- Apply at read time. Never bake viewer blur into a shared snapshot or feed cache.
- Reveal: `POST /api/creations/:id/reveal` checks `enableNsfw` and returns clear URLs for that creation only.
- Clear NSFW originals only through short-lived signed URLs, the same pattern as `signedPlaybackUrl`. Plain `/api/creations/media/<key>` for an NSFW key returns the blur. Blur stays public-cacheable.
- Share pages and OG/Twitter images: blurred for NSFW.
- Client: delete URL rewriting from `nsfwPolicy.js`. Keep the reveal UI and `itemIsNsfw` for labels.

Done when: grepping the client finds no place that builds a clear NSFW URL, and a raw media URL for an NSFW key returns the blur.

## Phase 4: Automatic NSFW detection

- Run the nudity/sexual classifier from Phase 1 on every completed output. One model pass serves both CSAM and NSFW.
- Score above the high threshold: set `nsfw_sources.auto` and make it NSFW immediately.
- Score in the grey zone: make it NSFW and open a low-priority case.
- Video: sample frames. Audio: classify the cover art.
- Prompt signal as a weak second input, never alone.
- Backfill existing published creations in batches. Record the model version so we can re-run it.
- Options: an open-source classifier on Blue's GPU, or a hosted moderation API. Pick on cost and latency. Compare against a labeled sample first.

Done when: an obviously explicit test output is NSFW without the creator ticking the box, and the false-positive rate on a labeled sample is known.

## Phase 5: Community flagging

- Flag action on cards, detail, chat embeds and comments. Reasons: NSFW, minor/CSAM, other illegal, harassment.
- An NSFW flag makes the creation NSFW immediately and opens a case.
- A minor/CSAM flag hides the creation from everyone except moderators immediately, and goes to the CSAM path.
- Abuse limits: per-user daily cap, account-age minimum, trust score. Flags later cleared lower the flagger's trust. Low-trust flags still queue a case but do not auto-apply.
- The creator is told their creation was flagged, and can appeal. The flagger's identity is never shown.
- Notify the flagger of the outcome when it is resolved.

Done when: a flag blurs the item for all viewers within one request, and an admin sees the case.

## Phase 6: Locality awareness

- Country from Cloudflare `CF-IPCountry`. Region needs Cloudflare's visitor-location headers managed transform; turn it on.
- Policy table by jurisdiction: NSFW allowed, allowed with age assurance, or not allowed.
- Resolve on each request; never trust a client-sent region. Store the last seen country on the session for audit.
- Not allowed: treat as `enableNsfw` off, and hide the setting.
- VPNs will get around this. The goal is good-faith compliance and a record of it.
- Laws move fast: UK Online Safety Act age assurance, US state age-verification laws (Texas HB 1181 was upheld in 2025), EU DSA. Counsel owns the table. Code reads it from config.

## Phase 7: Age verification

- Turning on `enableNsfw` requires age assurance where the policy table says so. Elsewhere, a self-attested 18+ confirmation plus a date of birth.
- Use a vendor for verification (Yoti, Persona, Veriff and similar). Store only the result, method, vendor reference and date. Never store ID images.
- Re-check when the jurisdiction changes to one with a stricter rule.
- Accounts verified or stated as under 18 can never enable NSFW. Hide their content from NSFW-only contexts. Apply stricter generation limits (no NSFW models).
- Gate the NSFW-capable models on the same check: a viewer who cannot see NSFW cannot generate it.

Done when: in a jurisdiction that requires it, the NSFW toggle cannot be turned on without a verified result on file.

## Cross-cutting

- Terms, content policy and help (`server/pages/help/12-content-safety.md`) are updated with each phase.
- Audit log for every moderation action, setting change, reveal and verification result.
- Admin dashboard: open cases by reason, auto-flag rate, flags per day, CSAM cases (count only outside the restricted view).
- Tests for each gate in `test/`, including a "never serves the original" test per endpoint.
