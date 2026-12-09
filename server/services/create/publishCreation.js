import { scheduleEmbeddingJob } from "./scheduleEmbeddingJob.js";
import { broadcastCreation } from "../sync/broadcast.js";
import { bumpFeedVersionCounter } from "../feed/feedVersion.js";
import { invalidateFeedCatalogSnapshot } from "../feed/ranking/catalogSnapshot.js";

/**
 * Publish a completed creation and put it in the feed: marks it published,
 * creates or updates its feed item, bumps the feed version, queues the
 * embedding, and broadcasts it. Callers check ownership and state first.
 * @param {{
 *   queries: object,
 *   image: object,
 *   actor: { id: number, email?: string | null },
 *   isAdmin?: boolean,
 *   title?: string | null,
 *   description?: string | null,
 *   nextMeta?: object | null
 * }} args
 * @returns {Promise<{ ok: true } | { ok: false, error: string }>}
 */
export async function publishCreationToFeed({ queries, image, actor, isAdmin = false, title = null, description = null, nextMeta = null }) {
	const id = Number(image?.id);
	const result = await queries.publishCreatedImage.run(id, actor.id, title || null, description || null, isAdmin);
	if (!result?.changes) return { ok: false, error: "Image not found" };
	if (nextMeta) await queries.updateCreatedImageMeta.run(id, image.user_id, nextMeta);

	let author = actor.email || "User";
	if (image.user_id && Number(image.user_id) !== Number(actor.id)) {
		try {
			const creator = await queries.selectUserById.get(image.user_id);
			if (creator?.email) author = creator.email;
		} catch { /* Keep the acting user's email as a fallback. */ }
	}
	const existingFeedItem = await queries.selectFeedItemByCreatedImageId?.get(id);
	if (existingFeedItem) {
		await queries.updateFeedItem?.run(id, title || "Untitled", description);
	} else {
		await queries.insertFeedItem.run(title || "Untitled", description, author, null, id);
	}
	await bumpFeedVersionCounter(queries);
	void invalidateFeedCatalogSnapshot().catch(() => {});

	let publishedRow = null;
	try {
		publishedRow = Number(image.user_id) === Number(actor.id)
			? await queries.selectCreatedImageById.get(id, actor.id)
			: await queries.selectCreatedImageByIdAnyUser?.get(id);
	} catch (error) {
		console.warn("[publish] Failed to reload published creation for embedding:", error?.message || error);
	}
	const creation = publishedRow || { ...image, id, title: title || null, description: description || null, published: true };
	void scheduleEmbeddingJob({ creation }).catch((error) => {
		console.warn("[publish] Failed to schedule embedding job:", error?.message || error);
	});
	broadcastCreation(publishedRow || image);
	return { ok: true };
}
