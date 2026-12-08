/**
 * Chronological type feeds (`/feed/images`, `/feed/video`, `/feed/songs`).
 * Published creations of one media type, newest first. No ranked pins or challenge cards.
 */

export const CHRONOLOGICAL_FEED_PAGE_SIZE = 24;

const TYPE_BY_PATH = Object.freeze({
	'/feed/images': 'image',
	'/feed/images/more': 'image',
	'/feed/video': 'video',
	'/feed/video/more': 'video',
	'/feed/songs': 'audio',
	'/feed/songs/more': 'audio'
});

/** @param {string|undefined} url */
export function chronologicalFeedType(url) {
	if (!url) return null;
	try {
		const path = new URL(url, 'http://localhost').pathname.replace(/\/+$/, '') || '/';
		return TYPE_BY_PATH[path] || null;
	} catch {
		return null;
	}
}

/**
 * Cursor that starts a type feed after the home row already shown.
 * @param {string|undefined} url
 * @returns {{ before: string, before_id: number } | null}
 */
export function chronologicalFeedStart(url) {
	if (!url) return null;
	try {
		const parsed = new URL(url, 'http://localhost');
		if (!parsed.pathname.replace(/\/+$/, '').endsWith('/more')) return null;
		const before = String(parsed.searchParams.get('before') || '').trim();
		const beforeId = Number(parsed.searchParams.get('before_id'));
		if (!before || !Number.isInteger(beforeId) || beforeId <= 0) return null;
		return { before, before_id: beforeId };
	} catch {
		return null;
	}
}

/**
 * More continues past the home row. The row header stays on the full list.
 * @param {string} base
 * @param {{ before?: string, before_id?: number } | null | undefined} cursor
 */
export function chronologicalMoreHref(base, cursor) {
	const path = String(base || '').replace(/\/+$/, '');
	const before = String(cursor?.before || '').trim();
	const id = Number(cursor?.before_id);
	if (!path.startsWith('/feed/') || !before || !Number.isInteger(id) || id <= 0) return path;
	const params = new URLSearchParams({ before, before_id: String(id) });
	return `${path}/more?${params}`;
}

/**
 * @param {object} opts
 * @param {(path: string) => Promise<{ data?: object }>} opts.fetchJson
 * @param {'image'|'video'|'audio'} opts.type
 * @param {{ before: string, before_id: number } | null} [opts.startCursor]
 * @param {number} [opts.pageSize]
 */
export function createChronologicalFeedFetchPage(opts) {
	const fetchJson = opts.fetchJson;
	const type = opts.type;
	const startCursor = opts.startCursor?.before && opts.startCursor?.before_id ? opts.startCursor : null;
	const pageSize = Number.isFinite(opts.pageSize) && opts.pageSize > 0
		? opts.pageSize
		: CHRONOLOGICAL_FEED_PAGE_SIZE;
	let cursor = startCursor;

	return async function fetchChronologicalPage({ initial }) {
		if (initial) cursor = startCursor;
		const params = new URLSearchParams({ type, limit: String(pageSize) });
		if (cursor?.before && cursor?.before_id) {
			params.set('before', String(cursor.before));
			params.set('before_id', String(cursor.before_id));
		}
		const feed = await fetchJson(`/api/home/latest?${params}`);
		const body = feed?.data && typeof feed.data === 'object' ? feed.data : {};
		const pageItems = Array.isArray(body.items) ? body.items : [];
		if (body.next?.before && body.next?.before_id) cursor = body.next;
		return { pageItems, hasMore: body.has_more === true };
	};
}
