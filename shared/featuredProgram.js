import { featuredId, featuredLinks, featuredPlaylist } from "./featuredHref.js";

/** The heading and row label. An imported "EP n - PARASCENE" title collapses to the episode. */
export function programLabel(title, index) {
	const raw = String(title || "").trim();
	if (!raw) return `Episode ${index}`;
	const withoutSite = raw.replace(/\s*[-–—]\s*parascene\s*$/i, "").replace(/[-–—]\s*$/, "").trim();
	const episode = withoutSite.match(/\bEP\s*(\d+(?:\.\d+)?)\s*$/i);
	if (episode) return `EP ${episode[1]}`;
	return withoutSite || `Episode ${index}`;
}

/**
 * The tag page program. Playlist order wins. creation_id opens the player
 * and is inserted at the front only when the playlist left it out.
 * Items already on the tag and absent from the program are the other grid.
 */
export function buildTagProgram(featured, items) {
	const playlist = featuredPlaylist(featured?.playlist);
	if (!playlist.sections.length) return null;
	const list = Array.isArray(items) ? items : [];
	const byId = new Map();
	for (const item of list) {
		const id = Number(item?.id);
		if (!Number.isInteger(id) || id <= 0 || byId.has(id)) continue;
		byId.set(id, item);
	}
	const used = new Set();
	const sections = [];
	for (const section of playlist.sections) {
		const rows = [];
		for (const id of section.ids) {
			if (used.has(id) || !byId.has(id)) continue;
			used.add(id);
			rows.push(byId.get(id));
		}
		if (rows.length) sections.push({ title: section.title, items: rows });
	}
	const creationId = featuredId(featured?.creation_id);
	if (creationId && !used.has(creationId) && byId.has(creationId)) {
		used.add(creationId);
		const lead = byId.get(creationId);
		if (sections[0] && !sections[0].title) sections[0].items.unshift(lead);
		else sections.unshift({ title: "", items: [lead] });
	}
	const flat = sections.flatMap((section) => section.items);
	if (!flat.length) return null;
	const start = flat.find((item) => Number(item.id) === creationId) || flat[0];
	return {
		title: String(featured?.title || "").trim(),
		sections,
		other: list.filter((item) => !used.has(Number(item?.id))),
		startId: Number(start.id),
		links: featuredLinks(featured?.links)
	};
}
