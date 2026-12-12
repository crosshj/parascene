/** A home-rail link: a site path, or an http(s) URL. */
export function featuredHref(value) {
	const href = String(value ?? "").trim();
	if (!href) return "";
	if (href.startsWith("/") && !href.startsWith("//")) return href;
	try {
		const url = new URL(href);
		if (url.protocol === "https:" || url.protocol === "http:") return url.toString();
	} catch {
		return "";
	}
	return "";
}

/** A story, unless the link is a game on the games site. */
export function featuredKind(row) {
	const explicit = String(row?.kind || "").trim().toLowerCase();
	if (explicit === "story" || explicit === "game") return explicit;
	const href = featuredHref(row?.href);
	if (!href) return "story";
	try {
		const url = new URL(href, "https://www.parascene.com");
		if (url.hostname === "games.parascene.com") return "game";
	} catch {
		return "story";
	}
	return "story";
}
