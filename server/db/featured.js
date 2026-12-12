const TABLE = "prsn_featured";

// Shown only while prsn_featured is missing. The schema file inserts this same row.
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
			const result = await client
				.from(TABLE)
				.select("id, title, image_url, href, position")
				.eq("section", name)
				.eq("enabled", true)
				.order("position", { ascending: true })
				.order("id", { ascending: true })
				.limit(24);
			if (result.error) {
				const error = new Error(result.error.message || "Failed to load featured links");
				error.code = result.error.code;
				throw error;
			}
			return Array.isArray(result.data) ? result.data : [];
		}
	};
}
