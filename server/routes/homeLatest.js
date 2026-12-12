import express from "express";
import { requireAuth } from "./middleware/auth.js";
import { serializeCreation } from "./creations.js";
import { homeLatestMediaType } from "../db/homeLatest.js";
import { featuredHref, featuredId, featuredKind, featuredLinks, featuredMeta, featuredOwnerIds, featuredPlaylist, featuredProgramHref, featuredTag } from "../../shared/featuredHref.js";
import { FEATURED_STORY_SEED } from "../db/featured.js";
import { buildEditorialPinFeedItems, getActiveEditorialPins } from "../services/feed/editorialPin.js";

const TYPES = new Set(["image", "video", "audio"]);

function limitFor(value) {
	const n = Number.parseInt(String(value ?? ""), 10);
	return Number.isInteger(n) ? Math.min(24, Math.max(1, n)) : 12;
}

const EMPTY_ENGAGEMENT = { like_count: 0, comment_count: 0, viewer_liked: false, liked_by: [], commented_by: [] };

async function engagementFor(creations, userId, rows) {
	if (typeof creations?.engagementForViewer !== "function") return {};
	return creations.engagementForViewer(userId, rows.map((row) => row.id));
}

export function createHomeLatestRoutes({ homeLatest, users, creations, queries, featured }) {
	const router = express.Router();
	router.get("/api/home/latest", requireAuth, async (req, res, next) => {
		try {
			const type = String(req.query.type || "").trim().toLowerCase();
			if (!TYPES.has(type)) return res.status(400).json({ error: "Invalid type" });
			const viewer = await users.byId(req.auth.userId);
			if (!viewer) return res.status(401).json({ error: "Unauthorized" });
			const beforeAt = String(req.query.before || "").trim();
			const beforeId = Number.parseInt(String(req.query.before_id ?? ""), 10);
			const before = beforeAt && Number.isInteger(beforeId) && beforeId > 0
				? { publishedAt: beforeAt, id: beforeId }
				: null;
			const pins = await getActiveEditorialPins(queries, Date.now(), "home");
			const page = await homeLatest.latestPublished(type, {
				limit: limitFor(req.query.limit),
				viewerEnableNsfw: viewer.meta?.enableNsfw === true,
				excludeIds: new Set(pins.map((pin) => Number(pin.created_image_id))),
				...(before ? { before } : {})
			});
			const rows = Array.isArray(page?.rows) ? page.rows : [];
			const engagement = await engagementFor(creations, viewer.id, rows);
			res.set("Cache-Control", "private, no-store");
			return res.json({
				items: rows.map((row) => presentHomeCreation(row, engagement[String(row.id)])),
				has_more: page?.hasMore === true,
				next: page?.next || null
			});
		} catch (error) {
			return next(error);
		}
	});
	router.get("/api/home/pinned", requireAuth, async (req, res, next) => {
		try {
			const viewer = await users.byId(req.auth.userId);
			if (!viewer) return res.status(401).json({ error: "Unauthorized" });
			const built = await buildEditorialPinFeedItems(queries, {
				enableNsfw: viewer.meta?.enableNsfw === true,
				feedSurface: "home"
			});
			const items = Array.isArray(built?.items) ? built.items : [];
			const engagement = await engagementFor(creations, viewer.id, items.map((item) => ({ id: item.created_image_id || item.id })));
			res.set("Cache-Control", "private, no-store");
			return res.json({
				items: items.map((item) => presentPinned(item, engagement[String(item.created_image_id || item.id)]))
			});
		} catch (error) {
			return next(error);
		}
	});
	router.get("/api/home/newbies", requireAuth, async (req, res, next) => {
		try {
			const viewer = await users.byId(req.auth.userId);
			if (!viewer) return res.status(401).json({ error: "Unauthorized" });
			const rows = await homeLatest.latestNewUsers({
				limit: limitFor(req.query.limit),
				viewerEnableNsfw: viewer.meta?.enableNsfw === true
			});
			const engagement = await engagementFor(creations, viewer.id, rows);
			res.set("Cache-Control", "private, no-store");
			return res.json({ items: rows.map((row) => presentHomeCreation(row, engagement[String(row.id)])) });
		} catch (error) {
			return next(error);
		}
	});
	router.get("/api/home/stories", requireAuth, async (req, res, next) => {
		try {
			const viewer = await users.byId(req.auth.userId);
			if (!viewer) return res.status(401).json({ error: "Unauthorized" });
			let rows = [];
			try {
				rows = await featured.list("stories");
			} catch (error) {
				if (!missingFeaturedTable(error)) throw error;
				rows = FEATURED_STORY_SEED;
			}
			res.set("Cache-Control", "private, no-store");
			return res.json({ items: rows.map(presentFeatured).filter(Boolean) });
		} catch (error) {
			return next(error);
		}
	});
	router.get("/api/featured/by-tag/:tag", requireAuth, async (req, res, next) => {
		try {
			const viewer = await users.byId(req.auth.userId);
			if (!viewer) return res.status(401).json({ error: "Unauthorized" });
			const tag = featuredTag(req.params.tag);
			if (!tag) return res.status(400).json({ error: "Invalid tag" });
			let row = null;
			try {
				row = typeof featured?.byTag === "function" ? await featured.byTag(tag) : null;
			} catch (error) {
				if (!missingFeaturedTable(error)) throw error;
				row = FEATURED_STORY_SEED.find((item) => featuredTag(item.href) === tag) || null;
			}
			res.set("Cache-Control", "private, no-store");
			return res.json({ item: row ? presentFeatured(row) : null });
		} catch (error) {
			return next(error);
		}
	});
	return router;
}

function missingFeaturedTable(error) {
	return error?.code === "PGRST205" || error?.code === "42P01";
}

function presentFeatured(row) {
	const title = String(row?.title || "").trim();
	const playlist = featuredPlaylist(row?.playlist ?? row?.playlist_ids);
	const href = featuredProgramHref(row?.href, playlist);
	if (!title || !href) return null;
	const image = featuredHref(row?.image_url);
	const type = featuredKind({ ...row, href });
	return {
		id: Number(row?.id) || 0,
		title,
		image_url: image || null,
		href,
		type,
		kind: type,
		tag: featuredTag(row?.tag) || featuredTag(href),
		channel_id: featuredId(row?.channel_id),
		creation_id: featuredId(row?.creation_id),
		owner_ids: featuredOwnerIds(row?.owner_ids),
		playlist,
		links: featuredLinks(row?.links),
		meta: featuredMeta(row?.meta)
	};
}

function presentPinned(item, engagement) {
	const id = Number(item.created_image_id || item.id);
	return {
		id,
		created_image_id: id,
		title: item.title || "",
		width: Number(item.width) || 0,
		height: Number(item.height) || 0,
		image_url: item.image_url || item.url || null,
		thumbnail_url: item.thumbnail_url || null,
		fit_thumbnail_url: item.fit_thumbnail_url || null,
		video_thumbnail_url: item.video_thumbnail_url || null,
		file_path: item.file_path || "",
		media_type: item.media_type || "image",
		published: item.published !== false,
		nsfw: item.nsfw === true,
		user_name: String(item.author_user_name || item.user_name || "").trim(),
		meta: item.meta && typeof item.meta === "object" ? item.meta : null,
		...(engagement || EMPTY_ENGAGEMENT)
	};
}

function presentHomeCreation(row, engagement) {
	const creation = serializeCreation(row);
	const userName = String(row.author_user_name || row.user_name || "").trim();
	const displayName = String(row.author_display_name || "").trim();
	const avatar = String(row.author_avatar_url || "").trim();
	return {
		...creation,
		// Feed cards read image_url and otherwise fall back to the 250px thumbnail.
		image_url: creation.url || null,
		created_image_id: row.id,
		media_type: homeLatestMediaType(row),
		author: displayName || userName || null,
		author_user_name: userName || null,
		author_display_name: displayName || null,
		author_avatar_url: avatar || null,
		author_plan: row.author_plan === "founder" ? "founder" : "free",
		...(userName ? { user_name: userName } : {}),
		...(engagement || EMPTY_ENGAGEMENT)
	};
}
