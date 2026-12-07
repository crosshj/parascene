/**
 * Group recent notifications about the same creation into one summary row.
 * Older rows stay individual so the full history is not folded together.
 */

const COLLAPSE_TYPES = new Set([
	'comment',
	'comment_thread',
	'tip',
	'creation_mention',
	'comment_mention',
]);

const RECENT_WITHIN_HOURS = 24;

function parseJson(value) {
	if (value == null) return null;
	if (typeof value === 'object') return value;
	if (typeof value !== 'string') return null;
	try { return JSON.parse(value); } catch { return null; }
}

export function getCreationIdFromRow(row) {
	const target = parseJson(row?.target);
	const targetId = target?.creation_id;
	if (targetId != null && Number.isFinite(Number(targetId))) return Number(targetId);
	const link = typeof row?.link === 'string' ? row.link.trim() : '';
	const match = link.match(/^\/creations\/(\d+)/);
	if (!match?.[1]) return null;
	const id = Number(match[1]);
	return Number.isFinite(id) ? id : null;
}

function getRecentCutoffIso(hoursAgo = RECENT_WITHIN_HOURS) {
	const date = new Date();
	date.setHours(date.getHours() - hoursAgo);
	return date.toISOString();
}

function creationTitleFromRow(row) {
	const meta = parseJson(row?.meta);
	const title = typeof meta?.creation_title === 'string' ? meta.creation_title.trim() : '';
	return title || null;
}

function actorWasDeleted(row) {
	if (row?.actor_deleted === true) return true;
	const meta = parseJson(row?.meta);
	return meta?.actor_deleted === true;
}

export function notificationForCollapse(row) {
	const creationId = row?.creation_id != null && Number.isFinite(Number(row.creation_id))
		? Number(row.creation_id)
		: getCreationIdFromRow(row);
	const actorUserId = Number(row?.actor_user_id);
	return {
		id: row?.id,
		title: row?.title,
		message: row?.message,
		link: row?.link ?? null,
		type: row?.type ?? null,
		created_at: row?.created_at,
		acknowledged_at: row?.acknowledged_at ?? null,
		creation_id: creationId,
		creation_title: creationTitleFromRow(row),
		...(Number.isInteger(actorUserId) && actorUserId > 0 ? { actor_user_id: actorUserId } : {}),
		...(actorWasDeleted(row) ? { actor_deleted: true } : {}),
	};
}

function stripForResponse(notification) {
	const creationId = notification.creation_id != null && Number.isFinite(Number(notification.creation_id))
		? Number(notification.creation_id)
		: getCreationIdFromRow(notification);
	const actorUserId = Number(notification.actor_user_id);
	return {
		id: notification.id,
		title: notification.title,
		message: notification.message,
		link: notification.link,
		type: notification.type ?? null,
		created_at: notification.created_at,
		acknowledged_at: notification.acknowledged_at,
		...(creationId != null ? { creation_id: creationId } : {}),
		...(Number.isInteger(actorUserId) && actorUserId > 0 ? { actor_user_id: actorUserId } : {}),
		...(notification.actor_deleted ? { actor_deleted: true } : {}),
	};
}

export function collapseNotificationsByCreation(notifications) {
	const cutoff = getRecentCutoffIso();
	const recent = [];
	const older = [];
	for (const notification of notifications || []) {
		if ((notification.created_at || '').localeCompare(cutoff) >= 0) recent.push(notification);
		else older.push(notification);
	}

	const byCreation = new Map();
	const ungroupedRecent = [];
	for (const notification of recent) {
		const creationId = notification.creation_id ?? null;
		const canCollapse = creationId != null && notification.type && COLLAPSE_TYPES.has(notification.type);
		if (!canCollapse) {
			ungroupedRecent.push(notification);
			continue;
		}
		if (!byCreation.has(creationId)) byCreation.set(creationId, []);
		byCreation.get(creationId).push(notification);
	}

	const collapsed = [];
	for (const group of byCreation.values()) {
		group.sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
		if (group.length === 1) {
			ungroupedRecent.push(group[0]);
			continue;
		}
		const latest = group[0];
		const commentCount = group.filter((notification) => notification.type === 'comment' || notification.type === 'comment_thread').length;
		const tipCount = group.filter((notification) => notification.type === 'tip').length;
		const parts = [];
		if (commentCount > 0) parts.push(commentCount === 1 ? '1 comment' : `${commentCount} comments`);
		if (tipCount > 0) parts.push(tipCount === 1 ? '1 tip' : `${tipCount} tips`);
		const creationTitle = typeof latest.creation_title === 'string' && latest.creation_title.trim()
			? latest.creation_title.trim()
			: null;
		const collapsedCreationId = latest.creation_id != null && Number.isFinite(Number(latest.creation_id))
			? Number(latest.creation_id)
			: getCreationIdFromRow(latest);
		const actorUserId = Number(latest.actor_user_id);
		collapsed.push({
			id: latest.id,
			title: creationTitle ? `Activity on "${creationTitle}"` : 'Activity on a creation',
			message: parts.length ? parts.join(', ') : 'New activity',
			link: latest.link,
			type: 'creation_activity',
			created_at: latest.created_at,
			acknowledged_at: group.every((notification) => notification.acknowledged_at) ? latest.acknowledged_at : null,
			count: group.length,
			unread_count: group.filter((notification) => !notification.acknowledged_at).length,
			...(collapsedCreationId != null ? { creation_id: collapsedCreationId } : {}),
			...(Number.isInteger(actorUserId) && actorUserId > 0 ? { actor_user_id: actorUserId } : {}),
			...(latest.actor_deleted ? { actor_deleted: true } : {}),
		});
	}

	const newestFirst = (a, b) => {
		const byTime = (b.created_at || '').localeCompare(a.created_at || '');
		if (byTime) return byTime;
		return (Number(b.id) || 0) - (Number(a.id) || 0);
	};
	const recentResult = [...collapsed, ...ungroupedRecent.map(stripForResponse)];
	recentResult.sort(newestFirst);
	const olderResult = older.map(stripForResponse);
	olderResult.sort(newestFirst);
	return [...recentResult, ...olderResult];
}

// Keep a creation's recent notes on one page so collapse does not split them.
export function sliceNotificationWindow(rows, { size = 25, capped = false } = {}) {
	const list = Array.isArray(rows) ? rows : [];
	const pageSize = Math.max(1, Number(size) || 25);
	if (!list.length) return { rows: [], nextBeforeId: null };
	let end = Math.min(pageSize, list.length);
	const cutoff = getRecentCutoffIso();
	while (end < list.length) {
		const keptId = getCreationIdFromRow(list[end - 1]);
		const nextId = getCreationIdFromRow(list[end]);
		const recent = String(list[end - 1]?.created_at || '') >= cutoff && String(list[end]?.created_at || '') >= cutoff;
		if (!(recent && keptId != null && keptId === nextId)) break;
		end += 1;
	}
	const window = list.slice(0, end);
	const more = end < list.length || capped;
	const cursor = Number(window[window.length - 1]?.id);
	return {
		rows: window,
		nextBeforeId: more && Number.isInteger(cursor) && cursor > 0 ? cursor : null,
	};
}

/** Link used to clear every notification represented by one collapsed creation row. */
export function creationAckLink(row) {
	const type = typeof row?.type === 'string' ? row.type.trim() : '';
	if (!COLLAPSE_TYPES.has(type)) return null;
	const creationId = getCreationIdFromRow(row);
	if (creationId == null) return null;
	return `/creations/${creationId}`;
}
