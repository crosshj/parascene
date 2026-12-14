import { featuredTag } from "../../shared/featuredHref.js";

const TABLE = "prsn_featured";
const COLUMNS = "id, title, image_url, href, position, type, tag, channel_id, creation_id, owner_ids, playlist, links, meta";
const LEGACY_COLUMNS = "id, title, image_url, href, position";

// Shown only while prsn_featured is missing. Rows are added by hand, not by the schema script.
export const FEATURED_STORY_SEED = Object.freeze([
	Object.freeze({
		id: 1,
		section: "stories",
		title: "Wolverine",
		image_url: "/featured/wolverine.jpg",
		href: "/t/wolverine-story",
		position: 0
	})
]);

export function createFeaturedStore(client) {
	return {
		async list(section) {
			const name = String(section || "").trim();
			let result = await selectFeatured(client, name, COLUMNS);
			if (result.error && missingFeaturedColumn(result.error)) {
				result = await selectFeatured(client, name, LEGACY_COLUMNS);
			}
			if (result.error) {
				const error = new Error(result.error.message || "Failed to load featured links");
				error.code = result.error.code;
				throw error;
			}
			return Array.isArray(result.data) ? result.data : [];
		},
		async byTag(tag) {
			const name = featuredTag(tag);
			if (!name) return null;
			let result = await client
				.from(TABLE)
				.select(COLUMNS)
				.eq("tag", name)
				.eq("enabled", true)
				.order("position", { ascending: true })
				.order("id", { ascending: true })
				.limit(1);
			if (result.error && missingFeaturedColumn(result.error)) {
				result = await client
					.from(TABLE)
					.select(LEGACY_COLUMNS)
					.eq("href", `/t/${name}`)
					.eq("enabled", true)
					.order("position", { ascending: true })
					.order("id", { ascending: true })
					.limit(1);
			}
			if (result.error) {
				const error = new Error(result.error.message || "Failed to load featured tag");
				error.code = result.error.code;
				throw error;
			}
			const row = Array.isArray(result.data) ? result.data[0] : null;
			return row || null;
		}
	};
}

function selectFeatured(client, section, columns) {
	return client
		.from(TABLE)
		.select(columns)
		.eq("section", section)
		.eq("enabled", true)
		.order("position", { ascending: true })
		.order("id", { ascending: true })
		.limit(24);
}

function missingFeaturedColumn(error) {
	return error?.code === "42703" || error?.code === "PGRST204";
}
