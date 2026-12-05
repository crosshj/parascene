import { appendCreationIdToMediaUrl, getThumbnailUrl } from "../create/url.js";

function parseMeta(value) {
	if (value == null) return null;
	if (typeof value === "object") return value;
	if (typeof value !== "string") return null;
	try { return JSON.parse(value); } catch { return null; }
}

export function safeAssetUrl(value) {
	const url = typeof value === "string" ? value.trim() : "";
	if (url.startsWith("/") && !url.startsWith("//")) return url;
	if (/^https?:\/\//i.test(url)) return url;
	return "";
}

function addressedThumb(source, creationId) {
	const safe = safeAssetUrl(source);
	if (!safe) return "";
	if (/^https?:\/\//i.test(safe)) return safe;
	return safeAssetUrl(getThumbnailUrl(appendCreationIdToMediaUrl(safe, creationId)));
}

export function notificationThumbnailUrl(row) {
	const creationId = Number(row?.id);
	const meta = parseMeta(row?.meta) || {};
	const audio = meta.audio && typeof meta.audio === "object" ? meta.audio : {};
	for (const cover of [meta.cover_url, meta.cover_image_url, audio.cover_url, audio.cover_image_url, audio.thumbnail_url]) {
		const thumb = addressedThumb(cover, creationId);
		if (thumb) return thumb;
	}
	const filePath = typeof row?.file_path === "string" ? row.file_path.trim() : "";
	const filename = typeof row?.filename === "string" ? row.filename.trim() : "";
	const source = filePath || (filename ? `/api/images/created/${encodeURIComponent(filename)}` : "");
	return addressedThumb(source, creationId);
}

function activityTitle(item, image, viewerId) {
	if (item?.type !== "creation_activity" || item.title !== "Activity on a creation") return item?.title;
	const name = String(image?.title || "").trim();
	if (name) return `Activity on "${name}"`;
	if (Number(image?.user_id) > 0 && Number(image.user_id) === Number(viewerId)) return "Activity on your creation";
	return item.title;
}

export function applyNotificationVisuals(items, { profiles = [], images = [], viewerId = null } = {}) {
	const actors = new Map((profiles || []).map((profile) => [Number(profile.user_id), profile]));
	const imagesById = new Map((images || []).map((image) => [Number(image.id), image]));
	return (items || []).map((item) => {
		const { actor_user_id, ...rest } = item || {};
		const image = imagesById.get(Number(item?.creation_id));
		const actor = actors.get(Number(actor_user_id));
		const name = String(actor?.display_name || actor?.user_name || "").trim();
		const avatarUrl = safeAssetUrl(actor?.avatar_url);
		const thumbnailUrl = image ? notificationThumbnailUrl(image) : "";
		return {
			...rest,
			title: activityTitle(rest, image, viewerId),
			...(name || avatarUrl ? { actor: { name, avatar_url: avatarUrl } } : {}),
			...(thumbnailUrl ? { thumbnail_url: thumbnailUrl } : {}),
		};
	});
}
