/**
 * Map retired consumer paths onto routes the current app still serves.
 * Emails and document requests cannot rely on the in-app notification remapper.
 */

function splitPath(link) {
	const raw = String(link || "").trim();
	if (!raw) return { pathname: "/", suffix: "" };
	let path = raw;
	if (/^https?:\/\//i.test(raw)) {
		try {
			const parsed = new URL(raw);
			path = `${parsed.pathname}${parsed.search}${parsed.hash}`;
		} catch {
			return null;
		}
	}
	if (!path.startsWith("/") || path.startsWith("//")) return null;
	const match = path.match(/^([^?#]*)([?#].*)?$/);
	const pathname = (match?.[1] || "/").replace(/\/+$/, "") || "/";
	return {
		pathname,
		suffix: match?.[2] || ""
	};
}

export function canonicalLegacyAppPath(link) {
	const parts = splitPath(link);
	if (!parts) return String(link || "").trim();
	let { pathname, suffix } = parts;
	if (pathname === "/connect") {
		if (suffix === "#challenges") return "/challenges";
		return "/chat";
	}
	if (pathname === "/reset-password") return "/auth#forgot";
	if (pathname === "/chat/notes") return `/notes${suffix}`;
	if (pathname.startsWith("/chat/c/")) pathname = `/ch/${pathname.slice("/chat/c/".length)}`;
	else if (pathname.startsWith("/chat/dm/")) pathname = `/dm/${pathname.slice("/chat/dm/".length)}`;
	else if (/^\/creation\/\d+(?:\/.*)?$/.test(pathname)) pathname = pathname.replace(/^\/creation\//, "/creations/");
	return `${pathname}${suffix}`;
}
