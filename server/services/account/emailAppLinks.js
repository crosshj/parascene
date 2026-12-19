import { canonicalLegacyAppPath } from "../../../shared/legacyAppPath.js";

export function canonicalEmailAppPath(link) {
	return canonicalLegacyAppPath(link);
}

export function emailAppUrl(base, link) {
	const root = String(base || "").replace(/\/$/, "");
	const raw = String(link || "").trim();
	if (!raw) return root;
	if (/^https?:\/\//i.test(raw)) {
		try {
			const parsed = new URL(raw);
			const rootOrigin = new URL(root.includes("://") ? root : `https://${root}`).origin;
			if (parsed.origin !== rootOrigin) return raw;
			const nextPath = canonicalLegacyAppPath(`${parsed.pathname}${parsed.search}${parsed.hash}`);
			if (!nextPath.startsWith("/")) return raw;
			return `${parsed.origin}${nextPath}`;
		} catch {
			return raw;
		}
	}
	const path = canonicalLegacyAppPath(raw);
	return path.startsWith("/") ? `${root}${path}` : root;
}
