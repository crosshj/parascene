/**
 * Classify provider failures that are not real provider answers:
 * Cloudflare error pages in front of the provider, and fetches that threw.
 */

function pageText(html) {
	return String(html || "")
		.replace(/<style[\s\S]*?<\/style>/gi, " ")
		.replace(/<script[\s\S]*?<\/script>/gi, " ")
		.replace(/<[^>]+>/g, " ")
		.replace(/&bull;/g, " ")
		.replace(/\s+/g, " ")
		.trim();
}

/**
 * Pull the useful fields out of a Cloudflare error page.
 * cf_verdict "host" means the origin behind Cloudflare failed (Cloudflare passes
 * an origin 502/504 through as its branded page); "cloudflare" means the edge failed.
 * @returns {null | { cf_code: string|null, cf_ray: string|null, cf_verdict: "host"|"cloudflare"|null, cf_colo: string|null, title: string|null }}
 */
export function parseCloudflareErrorPage(text) {
	const raw = String(text || "");
	if (!/<html|<!doctype/i.test(raw) || !/cloudflare/i.test(raw)) return null;
	const plain = pageText(raw);
	const title = (raw.match(/<title>([^<]*)<\/title>/i) || [])[1]?.trim() || null;
	const cf_code = (plain.match(/Error code (\d+)/i) || [])[1] || null;
	const cf_ray = (plain.match(/Ray ID:?\s*([0-9a-f]{16})/i) || [])[1] || null;
	const cf_colo = (plain.match(/Browser Working (\S+) Cloudflare/i) || [])[1] || null;
	let cf_verdict = null;
	if (/Host Error/i.test(plain)) cf_verdict = "host";
	else if (/Cloudflare Error/i.test(plain)) cf_verdict = "cloudflare";
	return { cf_code, cf_ray, cf_verdict, cf_colo, title };
}

export function cloudflareFailureMessage(cf, status) {
	const code = cf?.cf_code || status || "error";
	const where =
		cf?.cf_verdict === "host"
			? "the provider did not answer behind Cloudflare"
			: cf?.cf_verdict === "cloudflare"
				? "Cloudflare could not reach or refused the request"
				: "Cloudflare returned an error page";
	const ray = cf?.cf_ray ? ` (ray ${cf.cf_ray})` : "";
	return `Provider unreachable: Cloudflare ${code}, ${where}${ray}.`;
}

/** Node fetch throws "fetch failed" and hides the reason in err.cause. */
export function transportErrorCode(err) {
	if (!err || typeof err !== "object") return null;
	if (err.name === "AbortError" || err.name === "TimeoutError") return null;
	const cause = err.cause;
	const code = cause?.code || cause?.errno || null;
	if (code) return String(code);
	if (/^fetch failed$/i.test(String(err.message || "").trim())) return cause?.name || "FETCH_FAILED";
	return null;
}
