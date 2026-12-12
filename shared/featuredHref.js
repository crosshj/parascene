const FEATURED_SITE = "https://www.parascene.com";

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

/** The card link. A site path always opens on www, with one slash before the path. */
export function featuredLink(value) {
	const href = String(value ?? "").trim();
	if (!href || href.startsWith("//") || /^javascript:/i.test(href)) return "";
	if (/^https?:\/\//i.test(href)) return featuredHref(href);
	const path = href.replace(/^\/+/, "");
	if (!path) return "";
	return `${FEATURED_SITE}/${path}`;
}

/** A playlist tag opens /t/:tag/pg so the page can paint before the data arrives. */
export function featuredProgramHref(href, playlist) {
	const link = featuredLink(href);
	if (!link || !featuredPlaylist(playlist).sections.length) return link;
	try {
		const url = new URL(link);
		const match = url.pathname.match(/^\/t\/([a-z0-9][a-z0-9_-]{1,31})(?:\/program)?$/i);
		if (!match) return link;
		url.pathname = `/t/${match[1]}/pg`;
		return url.toString();
	} catch {
		return link;
	}
}

/** A story, unless type says otherwise or the link is a game on the games site. */
export function featuredKind(row) {
	const explicit = String(row?.type || row?.kind || "").trim().toLowerCase();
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

/** Tag slug for the page this row restyles. Accepts a slug or a /t/:tag href. */
export function featuredTag(value) {
	const raw = String(value ?? "").trim();
	if (!raw) return null;
	let slug = raw;
	const path = raw.split("?")[0].split("#")[0];
	const match = path.match(/^(?:https?:\/\/[^/]+)?\/t\/([^/]+)(?:\/(?:pg|program))?$/i);
	if (match) {
		try {
			slug = decodeURIComponent(match[1]);
		} catch {
			slug = match[1];
		}
	}
	slug = slug.replace(/^#+/, "").trim().toLowerCase();
	if (!/^[a-z0-9][a-z0-9_-]{1,31}$/.test(slug)) return null;
	return slug;
}

/** A user, creation, or channel id. Blank and non-positive values are empty. */
export function featuredId(value) {
	const id = Number(value);
	if (!Number.isInteger(id) || id <= 0) return null;
	return id;
}

/** User ids, in order, with blanks and duplicates dropped. */
export function featuredOwnerIds(value) {
	const list = Array.isArray(value) ? value : [];
	const ids = [];
	const seen = new Set();
	for (const entry of list) {
		const id = featuredId(entry);
		if (id == null || seen.has(id)) continue;
		seen.add(id);
		ids.push(id);
	}
	return ids;
}

/** Ordered playlist sections. A bare id list is one untitled section. */
export function featuredPlaylist(value) {
	const seen = new Set();
	const sections = [];
	for (const source of playlistSections(value)) {
		const ids = [];
		for (const entry of source.ids) {
			const id = Number(entry);
			if (!Number.isInteger(id) || id <= 0 || seen.has(id)) continue;
			seen.add(id);
			ids.push(id);
		}
		if (!ids.length) continue;
		sections.push({ title: source.title, ids });
	}
	return { sections };
}

function playlistSections(value) {
	if (Array.isArray(value)) return [{ title: "", ids: value }];
	if (!value || typeof value !== "object") return [];
	if (Array.isArray(value.ids)) return [{ title: "", ids: value.ids }];
	if (!Array.isArray(value.sections)) return [];
	return value.sections.map((section) => ({
		title: String(section?.title ?? "").trim(),
		ids: Array.isArray(section?.ids) ? section.ids : []
	}));
}

/** Outbound links for the tag page. The home card still uses href. */
export function featuredLinks(value) {
	const links = [];
	const seen = new Set();
	for (const entry of linkEntries(value)) {
		const href = featuredLink(entry?.href || entry?.url);
		if (!href || seen.has(href)) continue;
		seen.add(href);
		const label = String(entry?.label || entry?.title || "").trim();
		links.push({ label, href });
		if (links.length >= 24) break;
	}
	return links;
}

function linkEntries(value) {
	if (Array.isArray(value)) {
		return value.map((entry) => (typeof entry === "string" ? { href: entry } : entry));
	}
	if (value && typeof value === "object" && (value.href || value.url)) return [value];
	return [];
}

/** Spare object. Anything else becomes an empty object. */
export function featuredMeta(value) {
	if (!value || typeof value !== "object" || Array.isArray(value)) return {};
	return { ...value };
}
