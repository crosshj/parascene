import sharp from "sharp";
import { isNewUserCreation } from "../../../shared/newUserCreation.js";
import { extractGenericImageKey } from "./profileAvatar.js";
import { scheduleEmbeddingJob } from "../create/scheduleEmbeddingJob.js";
import { broadcastCreation } from "../sync/broadcast.js";

async function hasIntroduction(queries, userId) {
	const rows = await queries.selectCreatedImagesForUser.all(userId, { limit: 200, includeUnavailable: true });
	return (rows || []).some((row) => isNewUserCreation(row));
}

function welcomeMeta(description, existing) {
	if (typeof existing === "string") {
		try { existing = JSON.parse(existing); } catch { existing = {}; }
	}
	const prior = existing && typeof existing === "object" && !Array.isArray(existing) ? existing : {};
	const args = prior.args && typeof prior.args === "object" && !Array.isArray(prior.args) ? prior.args : {};
	return {
		...prior,
		new_user: true,
		locked: true,
		...(description ? { args: { ...args, prompt: description } } : {})
	};
}

async function avatarBytes(storage, avatarUrl) {
	const key = extractGenericImageKey(avatarUrl);
	if (!key || typeof storage?.getGenericImageBuffer !== "function") return null;
	return storage.getGenericImageBuffer(key);
}

/**
 * Publishes the "Welcome @handle" post that puts a finished newcomer in the Newbies row.
 * `creationId` reuses an unpublished avatar creation; otherwise `buffer` (or the saved avatar) becomes a new one.
 */
export async function announceNewbie({ queries, storage, user, profile, creationId = null, buffer = null, prompt = null }) {
	const userId = Number(user?.id);
	const handle = String(profile?.user_name || "").trim();
	if (!Number.isInteger(userId) || userId <= 0 || !handle) return null;
	if (await hasIntroduction(queries, userId)) return null;

	const title = `Welcome @${handle}`;
	const description = String(prompt || profile?.meta?.character_description || "").trim() || null;
	const meta = welcomeMeta(description);
	let id = creationId;
	let filename = null;
	if (!id) {
		const source = buffer || await avatarBytes(storage, profile?.avatar_url);
		if (!source?.length || typeof storage?.uploadImage !== "function") return null;
		const image = sharp(source).rotate();
		const { width, height } = await image.metadata();
		const png = await image.png().toBuffer();
		filename = `welcome_${userId}_${Date.now()}.png`;
		const url = await storage.uploadImage(png, filename);
		const inserted = await queries.insertCreatedImage.run(userId, filename, url, width || 1024, height || 1024, null, "completed", meta);
		id = inserted?.insertId;
	} else {
		const row = await queries.selectCreatedImageById?.get?.(id, userId);
		filename = row?.filename || null;
		if (queries.updateCreatedImageMeta?.run) {
			await queries.updateCreatedImageMeta.run(id, userId, welcomeMeta(description, row?.meta));
		}
	}
	if (!id) return null;

	await queries.publishCreatedImage.run(id, userId, title, description, false);
	broadcastCreation({ title, filename, meta });
	const author = String(profile?.display_name || "").trim() || handle;
	await queries.insertFeedItem.run(title, description || "", author, null, id);
	void scheduleEmbeddingJob({ creation: { id, user_id: userId, title, description, meta } }).catch((error) => {
		console.warn("[newbie] Failed to schedule embedding job:", error?.message || error);
	});
	return id;
}
