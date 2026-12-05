#!/usr/bin/env node
/**
 * Recent failed creations, classified by where the failure happened.
 *
 * Classes:
 *   cf_host_error     Cloudflare page, origin side failed (tunnel up, provider process did not answer)
 *   cf_edge_error     Cloudflare page, Cloudflare itself failed or blocked (WAF, rate limit, 1xxx)
 *   cf_page           Cloudflare page we could not place
 *   provider_fetch    Provider answered JSON, but its own outbound fetch threw ("fetch failed")
 *   provider_media    Provider answered JSON, got a non-2xx fetching an input URL
 *   provider_error    Any other JSON error from the provider
 *   server_transport  Our fetch to the provider threw before a response
 *   server_timeout    Our fetch to the provider hit its timeout
 *
 * Cloudflare pages keep the Ray ID; look it up under Security > Events or via GraphQL.
 *
 * Requires: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
 *
 * Usage:
 *   node scripts/debug/provider-failures.js
 *   node scripts/debug/provider-failures.js --blue --days 3
 *   node scripts/debug/provider-failures.js --server 1 --rows
 *   node scripts/debug/provider-failures.js --json
 */

import "dotenv/config";
import ws from "ws";
import { createClient } from "@supabase/supabase-js";
import { PARASCENE_BLUE_SERVER_ID } from "../../shared/index.js";

const TABLE = "prsn_created_images";

function parseArgs(argv) {
	const opts = { days: 7, server: null, rows: false, json: false, help: false };
	for (let i = 0; i < argv.length; i++) {
		const arg = argv[i];
		if (arg === "--help" || arg === "-h") opts.help = true;
		else if (arg === "--blue") opts.server = PARASCENE_BLUE_SERVER_ID;
		else if (arg === "--server") opts.server = Number(argv[++i]);
		else if (arg === "--days") opts.days = Number(argv[++i]) || opts.days;
		else if (arg === "--rows") opts.rows = true;
		else if (arg === "--json") opts.json = true;
	}
	return opts;
}

function bodyText(body) {
	if (body == null) return "";
	if (typeof body === "string") return body;
	try {
		return JSON.stringify(body);
	} catch {
		return String(body);
	}
}

function cloudflareDetails(html) {
	const text = html
		.replace(/<style[\s\S]*?<\/style>/gi, " ")
		.replace(/<script[\s\S]*?<\/script>/gi, " ")
		.replace(/<[^>]+>/g, " ")
		.replace(/\s+/g, " ");
	const code = (text.match(/Error code (\d+)/i) || [])[1] || null;
	const ray = (text.match(/Ray ID:?\s*([0-9a-f]{16})/i) || [])[1] || null;
	const colo = (text.match(/Browser Working (\S+) Cloudflare/i) || [])[1] || null;
	let verdict = null;
	if (/Host Error/i.test(text)) verdict = "host";
	else if (/Cloudflare Error/i.test(text)) verdict = "cloudflare";
	return { code, ray, colo, verdict };
}

function classify(meta) {
	const pe = meta.provider_error || {};
	const body = bodyText(pe.body);
	const error = String(meta.error || "");
	const stored = pe.body && typeof pe.body === "object" ? pe.body.cloudflare : null;
	const isCf = stored || (/cloudflare/i.test(body) && /<html|<!doctype/i.test(body));
	if (isCf) {
		const cf = stored
			? { code: stored.cf_code, ray: stored.cf_ray, colo: stored.cf_colo, verdict: stored.cf_verdict }
			: cloudflareDetails(body);
		const cls = cf.verdict === "host" ? "cf_host_error" : cf.verdict === "cloudflare" ? "cf_edge_error" : "cf_page";
		return { cls, status: pe.status ?? null, cf, detail: `cf ${cf.code || "?"} ray ${cf.ray || "?"}` };
	}
	if (pe.status != null) {
		if (/^fetch failed$/i.test(error.trim())) return { cls: "provider_fetch", status: pe.status, detail: error };
		if (/Failed to fetch media/i.test(error)) return { cls: "provider_media", status: pe.status, detail: error };
		return { cls: "provider_error", status: pe.status, detail: error };
	}
	if (/timeout|aborted/i.test(error)) return { cls: "server_timeout", status: null, detail: error };
	if (/fetch failed|ECONN|ENOTFOUND|socket/i.test(error)) return { cls: "server_transport", status: null, detail: error };
	return { cls: meta.error_code || "other", status: null, detail: error };
}

async function main() {
	const opts = parseArgs(process.argv.slice(2));
	if (opts.help) {
		console.log("Usage: node scripts/debug/provider-failures.js [--blue | --server <id>] [--days n] [--rows] [--json]");
		return;
	}
	const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
		realtime: { transport: ws },
	});
	const since = new Date(Date.now() - opts.days * 864e5).toISOString();
	const { data, error } = await sb
		.from(TABLE)
		.select("id,created_at,user_id,meta")
		.eq("status", "failed")
		.gte("created_at", since)
		.order("created_at", { ascending: false })
		.limit(2000);
	if (error) throw error;

	const rows = data
		.filter((r) => opts.server == null || Number(r.meta?.server_id) === opts.server)
		.map((r) => {
			const meta = r.meta || {};
			const c = classify(meta);
			return {
				id: r.id,
				created_at: r.created_at,
				user_id: r.user_id,
				server_id: meta.server_id ?? null,
				method: meta.method ?? null,
				model: meta.args?.model ?? null,
				duration_ms: meta.duration_ms ?? null,
				cls: c.cls,
				status: c.status,
				cf: c.cf || null,
				detail: String(c.detail || "").replace(/\s+/g, " ").slice(0, 160),
			};
		});

	if (opts.json) {
		console.log(JSON.stringify(rows, null, 2));
		return;
	}

	const groups = new Map();
	for (const r of rows) {
		const key = `server ${r.server_id} | ${r.cls} | ${r.status ?? "-"}`;
		const g = groups.get(key) || { count: 0, latest: r.created_at, oldest: r.created_at };
		g.count++;
		g.oldest = r.created_at;
		groups.set(key, g);
	}
	console.log(`Failed creations since ${since} (${rows.length})`);
	for (const [key, g] of [...groups].sort((a, b) => b[1].count - a[1].count)) {
		console.log(`${String(g.count).padStart(4)}  ${key}  latest ${g.latest.slice(0, 16)}  oldest ${g.oldest.slice(0, 16)}`);
	}

	const notable = opts.rows ? rows : rows.filter((r) => /^cf_|provider_fetch|provider_media|server_/.test(r.cls));
	if (notable.length) {
		console.log("");
		for (const r of notable) {
			console.log(
				`${r.created_at.slice(0, 19)}  #${r.id}  server ${r.server_id}  ${r.method}/${r.model || "-"}  ${r.duration_ms ?? "?"}ms  ${r.cls}  ${r.detail}`
			);
		}
	}
}

main().catch((err) => {
	console.error(err);
	process.exit(1);
});
