import { createQuery } from '../../core/query.js';
import { createStorageCache } from '../../core/storageCache.js';
import { mergeThreadsInbox } from './model.js';

// Real inbox data must not reuse the earlier mock roster snapshot.
const CACHE_PREFIX = 'prsn-threads-inbox-v3';
const MESSAGE_CACHE_PREFIX = 'prsn-thread-messages-v2';
const MESSAGE_CACHE_LIMIT = 8;
const MESSAGE_PAGE_LIMIT = 40;

function createPublicThreadMessageCache(viewerId, threadId) {
	const baseKey = `${MESSAGE_CACHE_PREFIX}:${viewerId}`;
	const cacheKey = `${baseKey}:${threadId}`;
	const cache = createStorageCache(cacheKey, {
		validate: (data) => Array.isArray(data?.messages) && data.messages.length <= (data.complete ? 20000 : MESSAGE_PAGE_LIMIT)
			&& data.messages.every((message) => Number.isFinite(Number(message?.id)))
	});
	function touch() {
		try {
			const storage = localStorage;
			const indexKey = `${baseKey}:index`;
			const previous = JSON.parse(storage.getItem(indexKey) || '[]');
			const ids = Array.isArray(previous) ? previous.filter((id) => /^\d+$/.test(String(id)) && Number(id) !== Number(threadId)) : [];
			ids.push(String(threadId));
			while (ids.length > MESSAGE_CACHE_LIMIT) storage.removeItem(`${baseKey}:${ids.shift()}`);
			storage.setItem(indexKey, JSON.stringify(ids));
		} catch { /* Browser storage is an optional warm cache. */ }
	}
	return {
		read() { const entry = cache.read(); if (entry) touch(); return entry; },
		write(entry) {
			let data = entry.data;
			if (!data.complete && data.messages.length > MESSAGE_PAGE_LIMIT) {
				const messages = data.messages.slice(-MESSAGE_PAGE_LIMIT);
				const first = messages[0];
				let nextBefore = data.nextBefore;
				if (first?.created_at && Number.isFinite(Number(first.id))) {
					const cursor = btoa(JSON.stringify({ c: first.created_at, i: Number(first.id) }));
					nextBefore = cursor.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
				}
				data = { ...data, messages, hasMore: true, nextBefore };
			}
			if (JSON.stringify(data).length <= 3_000_000) { cache.write({ ...entry, data }); touch(); }
		},
		clear() { cache.clear(); }
	};
}

export function clearThreadMessagesCache(viewerId) {
	if (!viewerId) return;
	try {
		const prefix = `${MESSAGE_CACHE_PREFIX}:${Number(viewerId)}`;
		const storage = localStorage;
		const indexKey = `${prefix}:index`;
		const ids = JSON.parse(storage.getItem(indexKey) || '[]');
		if (Array.isArray(ids)) for (const id of ids) storage.removeItem(`${prefix}:${id}`);
		storage.removeItem(indexKey);
	} catch { /* Browser storage is optional. */ }
}

export function createThreadsInboxQuery({ viewerId, api } = {}) {
	const cacheKey = `${CACHE_PREFIX}:${viewerId}`;
	const cache = createStorageCache(cacheKey, {
		validate: (data) => Number(data?.viewerId) === viewerId && Array.isArray(data.threads) && Array.isArray(data.servers)
	});
	const query = createQuery({
		key: ['threads-inbox', viewerId], cache, maxAge: 45_000,
		load: async ({ signal, current }) => mergeThreadsInbox(await api.loadInbox({ signal }), current)
	});

	return {
		query,
		syncExternalCache(event) {
			if (event.key !== cacheKey) return;
			const entry = cache.read();
			if (entry) query.setData(entry.data, { persist: false, updated: entry.updatedAt });
			else void query.refresh({ force: true }).catch(() => undefined);
		},
		clearCache() { cache.clear(); }
	};
}

function abortIfStale(signal) {
	if (!signal?.aborted) return;
	const reason = new Error('The operation was aborted');
	reason.name = 'AbortError';
	throw reason;
}

// Keep messages published while this fetch was running, and messages older than the page.
function mergeMessagePage(live, page, initialIds) {
	const firstId = Number(page.messages[0]?.id) || 0;
	const latestId = Math.max(0, ...page.messages.map((row) => Number(row.id) || 0));
	const older = (live?.messages || []).filter((row) => firstId && Number(row.id) < firstId);
	const addedDuringFetch = (live?.messages || []).filter((row) => Number(row.id) > latestId && !initialIds.has(Number(row.id)));
	return { ...(older.length ? live : page), messages: [...older, ...page.messages, ...addedDuringFetch] };
}

export function createThreadMessagesQuery({ threadId, api, registry, viewerId, persist = false, mode = {}, reconcile = value => value } = {}) {
	const create = () => {
		let query;
		query = createQuery({
		key: ['thread-messages', Number(threadId)],
		cache: persist && viewerId ? createPublicThreadMessageCache(Number(viewerId), Number(threadId)) : undefined,
		maxAge: 0,
		load: async ({ signal, current }) => {
			const initialIds = new Set((current?.messages || []).map((row) => Number(row.id)));
			let page = await api.loadMessages(threadId, { signal, ...(mode.complete ? { limit: 100 } : {}) });
			abortIfStale(signal);
			const loadedIds = (current?.messages || []).map((row) => Number(row.id)).filter((id) => Number.isSafeInteger(id) && id > 0);
			const previousOldest = loadedIds.length ? Math.min(...loadedIds) : 0;
			// The newest page is the part a badge click is waiting on. Publish it
			// before walking older history so that walk does not hold the new message back.
			if (!mode.complete && page.messages?.length) query.setData(mergeMessagePage(query.data || current, page, initialIds));
			// Refresh the loaded range, including older reaction/edit/delete changes.
			const cursors = new Set();
			while (page.hasMore && page.nextBefore && (mode.complete || (previousOldest && Number(page.messages[0]?.id) > previousOldest))) {
				const cursor = page.nextBefore;
				if (cursors.has(cursor)) throw new Error('Message history cursor repeated');
				cursors.add(cursor);
				const previous = await api.loadMessages(threadId, { signal, before: cursor, ...(mode.complete ? { limit: 100 } : {}) });
				abortIfStale(signal);
				if (previous.hasMore && previous.nextBefore === cursor) throw new Error('Message history cursor did not advance');
				page = { ...previous, messages: [...previous.messages, ...page.messages] };
			}
			if (mode.complete && page.hasMore) throw new Error('Incomplete challenge history: pagination cursor missing');
			if (mode.complete) return { ...page, complete: true, messages: reconcile(page.messages) };
			// History loads and send responses can publish while this fetch runs.
			// Merge against that live query state rather than its starting snapshot.
			return mergeMessagePage(query.data || current, page, initialIds);
		},
		});
		return query;
	};
	return registry
		? registry.acquire(['thread-messages', Number(threadId)], create)
		: (() => { const query = create(); return { query, release() { query.destroy(); } }; })();
}
