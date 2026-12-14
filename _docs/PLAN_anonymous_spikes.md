# Anonymous traffic

Stop obvious scans at Cloudflare before they reach the VPS, or at nginx before they reach Node. Preserve human visits, social previews and third-party integrations.

## Current state — Dec 14, 2026

- Live since Dec 10. Nginx drops bare-IP and unknown-host requests. Visit pulse records each anonymous ID’s first host, path and user agent. The hourly chart groups IDs by first hit.
- Dec 12, 4:45–5 pm Eastern. 83 of 95 IDs used a loopback host for build checks. The same window included social previews. The “probe / other” count alone can mislead.
- Dec 13, 4:45–5 pm Eastern. 544 one-hit IDs on www. Scans targeted configuration files, backups, database dumps and repository metadata.
- Tested locally, pending deployment. Nginx returns 404 for known scan paths before proxying. Rules matched 531 of 544 first hits in the Dec 13 window. No matches among the Google, Facebook, Twitter or Slack user agents checked Dec 10–13.

## After rollout

- Allow time for another burst. Compare Cloudflare events, nginx access logs and visit pulse for the same 15 minutes. Count what reached the VPS and which unwanted paths still reached Node.
- If scans recur on proxied hosts, move confirmed patterns to Cloudflare. Extend nginx rules for repeated misses, including direct traffic.
- If unrelated API requests persist on sh, consider restricting that host. Verify share pages, assets, media previews, redirects and the form’s GET /api/policy call first.
- Keep direct access to sh and api. Check CDN downloads, QStash jobs, Stripe webhooks, API keys and OAuth after changes. Avoid blanket limits by IP or user agent.
