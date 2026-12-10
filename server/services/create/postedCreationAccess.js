import { verifyShareToken } from "../../routes/utils/shareLink.js";

function decodeShareTokenPart(raw) {
	try {
		return decodeURIComponent(String(raw || ""));
	} catch {
		return String(raw || "");
	}
}

export function postedTextReferencesCreation(text, creationId) {
	const id = Number(creationId);
	if (!Number.isFinite(id) || id <= 0) return false;
	const raw = String(text || "");
	if (!raw) return false;
	if (new RegExp(`/creations/${id}(?:\\D|$)`, "i").test(raw)) return true;
	if (new RegExp(`/(?:api/)?create/images/${id}(?:\\D|$)`, "i").test(raw)) return true;
	const shareRe = /\/s\/(v\d+)\/([^/\s"'<>]+)(?:\/|$)/gi;
	let match;
	while ((match = shareRe.exec(raw))) {
		const verified = verifyShareToken({ version: match[1], token: decodeShareTokenPart(match[2]) });
		if (verified.ok && Number(verified.imageId) === id) return true;
	}
	return false;
}

export function creationArchivedIntoLiveGroup(groupRows, sourceId) {
	const id = Number(sourceId);
	if (!Number.isInteger(id) || id <= 0 || !Array.isArray(groupRows)) return false;
	return groupRows.some((row) => {
		if (!row || (row.unavailable_at != null && row.unavailable_at !== "")) return false;
		const group = row.meta && typeof row.meta === "object" ? row.meta.group : null;
		if (!group || group.kind !== "group_creations") return false;
		const ids = Array.isArray(group.source_creation_ids) ? group.source_creation_ids : [];
		return ids.some((value) => Number(value) === id);
	});
}

export function commentAllowsUnpublishedCreation({ image, comment, parent, viewerId, archivedInGroup = false }) {
	if (!image || !comment) return false;
	// Grouping archives the source rows. A comment that already posted one of
	// those sources still shows it. A plain delete stays hidden.
	if (image.unavailable_at != null && image.unavailable_at !== "" && !archivedInGroup) return false;
	const viewer = Number(viewerId);
	if (!Number.isInteger(viewer) || viewer <= 0) return false;
	const onThisCreation = Number(comment.created_image_id) === Number(image.id);
	const pastedHere = postedTextReferencesCreation(comment.text, image.id);
	if (onThisCreation) return true;
	if (!pastedHere || !parent) return false;
	if (Number(parent.user_id) === viewer) return true;
	return parent.published === true || parent.published === 1;
}

export function chatMessageAllowsUnpublishedCreation({ image, message, member }) {
	if (!image || !message || member !== true) return false;
	if (image.unavailable_at != null && image.unavailable_at !== "") return false;
	const threadId = Number(message.thread_id);
	if (!Number.isInteger(threadId) || threadId <= 0) return false;
	return postedTextReferencesCreation(message.body, image.id);
}
