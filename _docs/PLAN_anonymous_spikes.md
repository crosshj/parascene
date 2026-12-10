# Plan: Anonymous spikes

The tall anonymous bars are one-shot client ids that reached the app. Across the six slices in Dec 7–10 that was 3,122 ids. 67 had a host and a path: 53 on www, 13 on the bare IP, 1 on sh, none on api. The other 98% was counted and then forgotten. Dec 7’s two bars had no named probe at all.

A block aimed at those 67 does not tell us whether the bars shrink. If the unnamed requests are the rest of the same wordlists, path limits will. If they are real pages, the bars stay and the limits only add risk.

Two changes are already in the tree and go live on the next deploy.

- An anonymous visit stores the host, path, and user agent of its first hit. No query string, cookie, or body. Logged-in visits are unchanged. Share views, try requests, and unknown `/api` and `/oauth` routes already had their own logs. This is the missing line for everything else the bars count.
- Nginx closes a connection that does not send one of our hostnames. The bare IP stops. `www`, `api`, `sh`, `cdn`, and the beta names still pass, including when the connection itself is to the server address. That is how Cloudflare, QStash, and Stripe call in.

## Read one spike

After deploy, wait for one burst like this week’s. Read the new anonymous lines for that 15-minute slice: host, path, user agent.

Done when we can say which door the unnamed ids used, and whether the paths are probe-shaped or real pages. That answer picks the next phase. Do not add limits before it.

## If the paths are probes

Two limits. Both match traffic we already want to keep.

- On `sh`, allow the share page (`/s/…`), `/share/share.css`, `/share/share.js`, `/favicon.svg`, `/api/share/…` media (`image`, `video`, `audio`, `clip-audio`), and `GET /api/policy`. That is a person, a social crawler, and the share form. The form calls `/api/policy` before sending someone on to create. Anything else on `sh` already redirects to `www`, except every `/api/` path, which is how `GET /api/.env` on `sh` reached the app.
- On every host, drop probe-shaped paths: `/.env`, `/.git`, `/wp-admin`, and those same paths under `/api`. That is the `www` traffic Cloudflare already let through. Real pages and the QStash and Stripe callbacks are not in that shape.

Done when a repeat of the Dec 8–10 probe paths no longer reaches the app, and a share page still loads, previews, and submits.

## If the paths are real pages

Do not add those limits. The bars are then cookieless one-shots we chose to allow, including social crawlers on share links. A one-shot we allow still counts as an anonymous visitor. Stopping scanners and calming the chart are the same job only when the unnamed requests are the scans.

## Leave alone

`api.parascene.com` keeps its real `/api` routes. None of the named probes used that host. QStash worker posts, `POST /api/webhooks/stripe`, personal API keys, and “Log in with Parascene” tokens use it. Resend does not call in. A webhook-only allow list would cut the keys and tokens, and a missed worker path stops creations. This name is DNS-only so a long job is not cut off by the proxy.

Do not allow only Cloudflare addresses. `sh` and `api` point at the machine on purpose.

Do not rate-limit by connection address. Cloudflare puts `www` behind a few of its addresses, QStash bursts from a small set, and social crawlers share bot addresses.
