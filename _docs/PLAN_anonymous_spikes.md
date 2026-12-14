# Anonymous traffic

Stop obvious scans at Cloudflare on proxied hosts and at nginx before they reach Node. Preserve human visits, social previews and third-party integrations.

Keep `sh` and `api` DNS-only. Cloudflare Free has blocked legitimate traffic on both hosts with no usable override on our plan. Filter these hosts at nginx.

## Current state — Dec 14, 2026

- Live since Dec 10. Nginx drops bare-IP and unknown-host requests. Visit pulse records each anonymous ID’s first host, path and user agent. The hourly chart groups IDs by first hit.
- Dec 12, 4:45–5 pm Eastern. 83 of 95 IDs used a loopback host for build checks. The same window included social previews. The “probe / other” count alone can mislead.
- Dec 13, 4:45–5 pm Eastern. 544 one-hit IDs on www. Scans targeted configuration files, backups, database dumps and repository metadata.
- Live on beta, pending production. Nginx returns 404 for known scan paths before proxying. Rules matched 531 of 544 first hits in the Dec 13 window. No matches among the Google, Facebook, Twitter or Slack user agents checked Dec 10–13.

## Spike comparison

One-hit anonymous IDs per 15-minute window, Eastern start times.

- Dec 7, 2:00 am — 569
- Dec 7, 7:30 pm — 550
- Dec 8, 7:45 am — 307
- Dec 9, 2:45 am — 763
- Dec 9, 7:00 pm — 385
- Dec 10, 3:00 pm — 548
- Dec 10, 5:37 pm — nginx began rejecting bare-IP and unknown-host requests
- Dec 10, 8:00 pm — 1,089
- Dec 13, 4:45 pm — 544
- Dec 14, 10:09 am — nginx scanner-path blocking

The six earlier spikes averaged 520 IDs, with a median of 549. Dec 13 was within 1% of that median and half the size of the Dec 10 evening spike. Both later bursts used www, so the hostname filter let them through.

## After rollout

- Allow time for another burst. Compare Cloudflare events, nginx access logs and visit pulse for the same 15 minutes. Count what reached the VPS and which unwanted paths still reached Node.
- If scans recur on proxied hosts, move confirmed patterns to Cloudflare. Extend nginx rules for repeated misses, including direct traffic.
- If unrelated API requests persist on sh, consider restricting that host. Verify share pages, assets, media previews, redirects and the form’s GET /api/policy call first.
- Check CDN downloads, QStash jobs, Stripe webhooks, API keys and OAuth after changes. Avoid blanket limits by IP or user agent.
