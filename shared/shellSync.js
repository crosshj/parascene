// Home rows stay fresh from broadcast topics. This module only decides.
// A pull, a cursor move, and a paint happen outside, after a decision.

export const REPLAY_WINDOW_MS = 72 * 60 * 60 * 1000;
export const REPLAY_LIMIT = 25;
export const ROW_DEADLINE_MS = 30 * 60 * 1000;

export const SHELL_TOPICS = Object.freeze([
	Object.freeze({ id: 'global', rows: Object.freeze(['images', 'videos', 'songs']) }),
	Object.freeze({ id: 'system.comments', rows: Object.freeze(['commented']) }),
	Object.freeze({ id: 'system.newbies', rows: Object.freeze(['newbies']) }),
	Object.freeze({ id: 'system.articles', rows: Object.freeze(['articles']) })
]);

const ROW_BY_KIND = Object.freeze({
	image: 'images',
	video: 'videos',
	song: 'songs',
	audio: 'songs',
	comment: 'commented',
	newbie: 'newbies',
	article: 'articles'
});

export function rowForShellKind(kind) {
	return ROW_BY_KIND[String(kind || '').trim().toLowerCase()] || '';
}

function topicRows(topic) {
	return SHELL_TOPICS.find((item) => item.id === topic)?.rows || [];
}

function expiredRows(owned, rows, now) {
	return owned.filter((id) => {
		const at = Number(rows?.[id]?.pulledAt);
		return !Number.isFinite(at) || now - at >= ROW_DEADLINE_MS;
	});
}

function decision(owned, pull) {
	const list = owned.filter((id) => pull.includes(id));
	return {
		pull: list,
		advanceCursor: list.length > 0 && list.length === owned.length
	};
}

export function planShellSync({
	topic,
	cursor = null,
	rows = {},
	replay = null,
	now = Date.now(),
	reason = 'load',
	kind = ''
} = {}) {
	const owned = topicRows(topic);
	if (!owned.length) return { pull: [], advanceCursor: false };
	const expired = expiredRows(owned, rows, now);
	if (reason === 'ping') return decision(owned, expired);
	if (reason === 'live') {
		const named = rowForShellKind(kind);
		return decision(owned, owned.filter((id) => id === named || expired.includes(id)));
	}
	const cursorAt = Number(cursor);
	const cursorFresh = Number.isFinite(cursorAt) && now - cursorAt <= REPLAY_WINDOW_MS;
	if (!cursorFresh || !replay?.readable) return decision(owned, owned);
	const events = Array.isArray(replay.events) ? replay.events : [];
	if (events.length >= REPLAY_LIMIT) return decision(owned, owned);
	const named = new Set(events.map((event) => rowForShellKind(event?.kind)).filter((id) => owned.includes(id)));
	return decision(owned, owned.filter((id) => named.has(id) || expired.includes(id)));
}
