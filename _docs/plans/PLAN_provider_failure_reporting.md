# Plan: Provider failures the admin can see

Bug from 2026-12-03. A signed-in generation failed twice. More Info showed `fetch failed` and then a Cloudflare HTML document (the `no-js ie6 oldie` page). The user guessed the prompt. The prompt never ran.

The Seedream card in that chat was a finished creation, used only to point at the More Info menu.

## What went wrong

The provider is supposed to answer whether or not it is busy. Busy is a JSON queue ack. The app already polls that and can show a place in line. An HTML page is not a busy response.

Cloudflare on this hop is unexpected. Cloudflare in front of the site (Cf-Ray on share and try views, `_docs/reference/CLOUDFLARE_CORRELATION.md`) is a different request. This page was saved as the provider error. That happens only when the POST to `server.server_url` comes back non-2xx and the body is not JSON (`readProviderErrorPayload` and `providerBodyToMessage` in `server/services/create/creationJob.js`). Either something in front of that URL returned Cloudflare’s page, or the worker fetched a Cloudflare URL and sent the page back as its error. The paste stopped at `<head>`, so the error code and Ray ID — further down the document — were never captured.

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

## Evidence so far (2026-12-04)

Run `node scripts/debug/provider-failures.js --blue --days 30` to reproduce. Cloudflare analytics are read through the GraphQL API (Free plan: per-request data covers about the last 24h, hourly rollups go further back).

- The Dec 3 page was a Cloudflare 502 with the verdict "Host Error" (Ray `a6453bd18fdebd5b`, edge ATL). Cloudflare and the tunnel were up. The provider process behind `cloudflared` did not answer. The Nov 17 520 was also a Host Error.
- In the last 24h there were no Cloudflare security actions (WAF, rate limit, bot) on blue's home IP or on the VPS. Rate limiting is not the cause.
- The two `fetch failed` errors after it came from blue as JSON 400. Blue's own `fetch` of the input image threw (`server/lib/media-resolve.js` `fetchToBuffer`, cause dropped). All four such failures in 30 days took about 11.7s, which matches Node's 10s connect timeout. The inputs were on `cdn` (proxied) and `sh` (DNS-only), so Cloudflare is not the common factor. Blue's outbound connection is.
- The Dec 3 window was the first blue job after about 80 idle minutes. Blue recovered within 3 minutes.
- Blue's health poll shows tunnel and origin outages on Dec 4 at 03:48–03:52, 09:57–10:03 and 16:41–16:47 UTC. Two of the three had no Parascene jobs in flight, so not all outages are load-related. Job 37738 (started 09:31) is still `processing`.
- The supervisor restarts the node app with no drain when a single `nvidia-smi` call fails (`service/src/supervisor/index.js` `pollGpuAndEscalate`, every 30s). Under heavy GPU load, one flaky probe kills in-flight requests. This is the leading suspect for "only when blue is busy".
- Stuck `processing` jobs: the poll worker returned 500 on every QStash retry for them (QStash DLQ, Dec 4 05:52–12:47 UTC). Blue had finished them. The `prsn_created-images` bucket caps files at 20 MB. 12s 16:9 `fasth3_i2v` videos run 18.3–19.7 MB when they fit. Larger ones failed upload (`VIDEO_STORAGE_FAILED`), and nothing failed the row after the 4h poll cap. Blue's outputs have since expired.
- `Failed to fetch media` on audio2video is a separate bug. Raw `/api/images/generic/prompt-audio/...` URLs reach blue unsigned and answer 401.

## Logging to add

- Provider: include `err.cause.code` and the URL host in `fetchToBuffer` errors. Log every node-app rollout with its reason (deploy or GPU) and the in-flight job ids.
- Provider: require several consecutive `nvidia-smi` failures before a GPU-degraded rollout.
- App: on a Cloudflare page, store `cf_code`, `cf_ray`, `cf_verdict` instead of the HTML. On a thrown fetch, store `err.cause.code`.
- On blue, run `cloudflared` with `--logfile` so each 502 has its own reason line.

## Reading logs

Admin session or an admin `psn_` key. Filters: `since` (`2h` or ISO), `until`, `level` (min), `q` (substring), `limit` (max 2000). Newest first.

```
GET https://api.parascene.com/api/admin/logs?since=2h&level=warn       # prod
GET https://beta-api.parascene.com/api/admin/logs?q=[Creation]          # beta
GET https://api.parascene.com/api/admin/logs?target=blue&event=gpu.     # blue service.log
GET https://api.parascene.com/api/admin/logs?target=blue&source=cloudflared
```

- VPS: console is teed to `$HOME/<app home>-logs/app.log` (mounted at `/app/logs`, `LOG_DIR`). 25 MB x 4 files. Survives deploys.
- Blue: supervisor `GET /logs`, bearer `PARASCENE_API_KEY`, 503 when unset. `service.log` rotates 25 MB x 4. `source=cloudflared` needs `CLOUDFLARED_LOG_PATH`.
