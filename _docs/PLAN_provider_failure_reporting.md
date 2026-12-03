# Plan: Provider failures the admin can see

Bug from 2026-12-03. A signed-in generation failed twice. More Info showed `fetch failed` and then a Cloudflare HTML document (the `no-js ie6 oldie` page). The user guessed the prompt. The prompt never ran.

The Seedream card in that chat was a finished creation, used only to point at the More Info menu.

## What went wrong

The provider is supposed to answer whether or not it is busy. Busy is a JSON queue ack. The app already polls that and can show a place in line. An HTML page is not a busy response.

Cloudflare on this hop is unexpected. Cloudflare in front of the site (Cf-Ray on share and try views, `_docs/CLOUDFLARE_CORRELATION.md`) is a different request. This page was saved as the provider error. That happens only when the POST to `server.server_url` comes back non-2xx and the body is not JSON (`readProviderErrorPayload` and `providerBodyToMessage` in `server/services/create/creationJob.js`). Either something in front of that URL returned Cloudflare’s page, or the worker fetched a Cloudflare URL and sent the page back as its error. The paste stopped at `<head>`, so the error code and Ray ID — further down the document — were never captured.

`fetch failed` is Node’s message when `fetch` throws before any response. Together with the HTML, this was not a normal provider exchange.

The creation is marked failed, credits are refunded, and the owner sees the raw body (capped at 20KB). A later poll treats 502, 503, 504, and fetch errors as transient and retries. The first POST does not. A manual retry fails the same way until something at that URL answers with JSON or image bytes.

## Why the admin did not hear about it

The failure is a `console.error` line (`[Creation] Marking job as failed`) and fields on the creation row: `status`, `meta.error`, `meta.error_code`, `meta.provider_error` (HTTP status, content type, body).

Admin Jobs lists `prsn_jobs`. Its failures tab is only anonymous tries (`prsn_created_images_anon` via `/api/admin-tools/try-failures`). Signed-in creation failures are not on that page. Unhandled is unknown API routes. Site health analytics counts people, not provider quality. The admin email path (founder renewal, site requests, to `parascene.admin@crosshj.com`) is not used for generation failures.

This one showed up because the user pasted More Info into Discord.

## How to track it

Classify the body before anyone reads it.

- HTML, a doctype, or Cloudflare markers: edge or origin. Keep the HTTP status, content type, and, when the page has them, the Cloudflare error code and Ray ID. Do not show the document to the user.
- Thrown fetch (`fetch failed`, timeout, socket): transport. Same short message.
- JSON `error` or `message` from the worker: a real provider error. That one can stay on the creation. A queue ack is not a failure and must not alert.

Alert on a pattern, not on every row. A server that is only busy, and still returns JSON, stays quiet. Two or more edge or transport failures for the same server inside a short window is an outage. Send one note per server per window, not one per retry. Include server id, method, creation id, status, class, and the short code. The existing admin email channel is enough for the first cut.

Give the admin a place to look without waiting for a user. Signed-in failures already live on the creation row. List recent `status=failed` grouped by server and class, next to the anonymous try-failures tab. No new event table for the first cut. A count by server and class over the last hour matters more than the raw HTML.

Done when a Cloudflare page or a thrown fetch is classified, the owner sees one short line, and the admin is told without opening that creation. A busy server that still returns a queue ack does not alert.
