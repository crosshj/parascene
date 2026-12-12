import { createStorageCache } from '../../core/storageCache.js';
import { HOME_ROW_HEIGHT } from '../../shared/homeRow.js';
import { HOME_SAMPLE, loadHomeSection } from './api.js';
import { bindCreationEngagement, subscribeCreationEngagement } from '../../shared/creationEngagement.js';

export const HOME_SECTIONS = Object.freeze([
	Object.freeze({ id: 'images', title: 'Images', href: '/feed/images', kind: 'creation', empty: 'No images yet.' }),
	Object.freeze({ id: 'videos', title: 'Videos', href: '/feed/video', kind: 'creation', empty: 'No videos yet.' }),
	Object.freeze({ id: 'songs', title: 'Songs', href: '/feed/songs', kind: 'creation', empty: 'No songs yet.' }),
	Object.freeze({ id: 'challenges', title: 'Challenges', href: '/challenges', kind: 'challenge', empty: 'No challenges yet.' }),
	Object.freeze({ id: 'commented', title: 'Comments', href: '/comments', kind: 'creation', empty: 'No comments yet.' }),
	Object.freeze({ id: 'pinned', title: 'Pinned', href: '', kind: 'creation', empty: 'Nothing pinned.' }),
	Object.freeze({ id: 'stories', title: 'Stories & Games', href: '', kind: 'link', empty: 'No stories yet.' }),
	Object.freeze({ id: 'newbies', title: 'Newbies', href: '/explore#not-following', kind: 'creation', empty: 'No new people yet.' }),
	Object.freeze({ id: 'articles', title: 'Articles', href: '/blog', kind: 'article', empty: 'No articles yet.' })
]);

const TILE_HEIGHT = HOME_ROW_HEIGHT;

function cacheKey(viewerId) {
	return `prsn-home-v21:${viewerId}`;
}

export function homeSkeletonItems() {
	return Array.from({ length: HOME_SAMPLE }, () => ({ skeleton: true, width: TILE_HEIGHT, height: TILE_HEIGHT }));
}

function emptySnapshot() {
	return { sections: HOME_SECTIONS.map((section) => ({ id: section.id, items: section.id === 'pinned' || section.id === 'stories' ? [] : homeSkeletonItems() })) };
}

function isSnapshot(data) {
	return Array.isArray(data?.sections)
		&& data.sections.length === HOME_SECTIONS.length
		&& data.sections.every((row) => row && typeof row.id === 'string' && Array.isArray(row.items) && row.items.every((item) => !item?.skeleton));
}

export function createHomeProvider({
	viewerId = null,
	threads = null,
	storage,
	fetchJson,
	loadSection = loadHomeSection
} = {}) {
	const storageFn = typeof storage === 'function'
		? storage
		: () => storage || (typeof localStorage === 'undefined' ? null : localStorage);
	const cache = viewerId ? createStorageCache(cacheKey(viewerId), { storage: storageFn, validate: isSnapshot }) : null;
	let memory = cache?.read()?.data || null;
	let challengesSync = null;
	const listeners = new Set();
	const inflight = new Map();
	let writeQueued = false;
	bindCreationEngagement();
	const stopEngagement = subscribeCreationEngagement((state) => noteEngagement(state?.id, state));

	function toView(snapshot, { pending = false, unauthorized = false } = {}) {
		const byId = new Map((snapshot?.sections || []).map((row) => [row.id, row]));
		return {
			unauthorized,
			sections: HOME_SECTIONS.map((section) => {
				const row = byId.get(section.id);
				const items = Array.isArray(row?.items) ? row.items : [];
				const failed = !pending && Number(row?.errorStatus) > 0 && !items.length;
				return {
					...section,
					status: pending ? 'loading' : (failed ? 'error' : 'ready'),
					items,
					hasMore: row?.hasMore === true,
					moreBefore: row?.moreBefore || null,
					moreBeforeId: row?.moreBeforeId || null,
					errorStatus: failed ? Number(row.errorStatus) : 0
				};
			})
		};
	}

	function publish(snapshot) {
		const view = toView(snapshot);
		for (const listener of listeners) listener(view);
	}

	// The startup join can land after Home painted a saved empty row. Fill that
	// row in storage and show it. A row that already has cards stays as painted.
	function syncChallenges() {
		if (challengesSync) return challengesSync;
		challengesSync = (async () => {
			if (!viewerId || !memory) return;
			const before = memory.sections?.find((row) => row.id === 'challenges');
			if (Array.isArray(before?.items) && before.items.length > 0) return;
			let items = [];
			try {
				const data = await loadSection('challenges', { viewerId, threads, fetchJson });
				items = Array.isArray(data?.items) ? data.items : [];
			} catch (error) {
				if (error?.name === 'AbortError') throw error;
				return;
			}
			if (!memory) return;
			const current = memory.sections?.find((row) => row.id === 'challenges');
			if (Array.isArray(current?.items) && current.items.length > 0) {
				publish(memory);
				return;
			}
			if (!items.length) return;
			memory = {
				...memory,
				sections: memory.sections.map((row) => row.id === 'challenges' ? { ...row, items, errorStatus: 0 } : row)
			};
			cache?.write({ data: memory });
			publish(memory);
		})().finally(() => { challengesSync = null; });
		return challengesSync;
	}

	function loadOne(id) {
		const current = inflight.get(id);
		if (current) return current;
		const job = (async () => {
			try {
				const data = await loadSection(id, { viewerId, threads, fetchJson });
				return {
					id,
					items: Array.isArray(data?.items) ? data.items : [],
					hasMore: data?.hasMore === true,
					moreBefore: data?.moreBefore || null,
					moreBeforeId: data?.moreBeforeId || null
				};
			} catch (error) {
				if (error?.name === 'AbortError') throw error;
				return {
					id,
					items: [],
					errorStatus: Number(error?.status) || 1,
					unauthorized: error?.status === 401
				};
			}
		})().finally(() => {
			if (inflight.get(id) === job) inflight.delete(id);
		});
		inflight.set(id, job);
		return job;
	}

	function merge(sections, { paint }) {
		const incoming = new Map(sections.map((row) => [row.id, row]));
		const base = memory?.sections || [];
		const covered = new Set([...base.map((row) => row.id), ...incoming.keys()]);
		if (!memory && !HOME_SECTIONS.every((section) => covered.has(section.id) && incoming.has(section.id))) return;
		const next = {
			sections: HOME_SECTIONS.map((section) => {
				const row = incoming.get(section.id);
				const previous = base.find((item) => item.id === section.id);
				if (!row) return previous || { id: section.id, items: [] };
				if (row.errorStatus && previous?.items?.length && !previous.items.some((item) => item.skeleton)) return previous;
				return {
					id: section.id,
					items: row.items,
					errorStatus: row.errorStatus || 0,
					hasMore: row.hasMore === true,
					moreBefore: row.moreBefore || null,
					moreBeforeId: row.moreBeforeId || null
				};
			})
		};
		memory = next;
		if (isSnapshot(memory)) cache?.write({ data: memory });
		if (paint) publish(memory);
	}

	function pull(ids, { paint = false } = {}) {
		const unique = [...new Set(ids)].filter((id) => HOME_SECTIONS.some((section) => section.id === id));
		return Promise.all(unique.map((id) => loadOne(id))).then((sections) => {
			if (sections.some((row) => row.unauthorized)) {
				const error = new Error('Unauthorized');
				error.status = 401;
				throw error;
			}
			merge(sections, { paint });
			return {
				ok: sections.filter((row) => !row.errorStatus).map((row) => row.id),
				failed: sections.filter((row) => row.errorStatus).map((row) => row.id)
			};
		});
	}

	return {
		// A stored snapshot paints and stays. A pull while this page is open writes
		// the store for the next visit. The first visit has nothing stored, so that
		// fill is the one that replaces the skeletons.
		syncChallenges,
		hasSnapshot() { return isSnapshot(memory); },
		pull,
		observe(listener) {
			let stopped = false;
			listeners.add(listener);
			if (memory) listener(toView(memory));
			else {
				listener(toView(emptySnapshot(), { pending: true }));
				void pull(HOME_SECTIONS.map((section) => section.id), { paint: true }).catch((error) => {
					if (stopped) return;
					if (error?.status === 401) {
						listener({ ...toView(memory || emptySnapshot(), { pending: !memory }), unauthorized: true });
						return;
					}
					if (!memory) listener(toView(emptySnapshot()));
				});
			}
			return () => { stopped = true; listeners.delete(listener); };
		},
		preload() {},
		syncExternalCache(event) {
			if (!viewerId || event?.key !== cacheKey(viewerId)) return;
			memory = cache?.read()?.data || null;
		},
		noteEngagement,
		clearCache() { memory = null; cache?.clear(); },
		destroy() { stopEngagement(); memory = null; }
	};

	// Tiles share objects with memory, so a like can already be applied in memory
	// before this runs. Any match is written so storage never lags memory.
	function noteEngagement(creationId, patch) {
		const id = Number(creationId);
		if (!memory || !Number.isInteger(id) || id <= 0 || !patch) return;
		let found = false;
		for (const section of memory.sections || []) {
			for (const item of section.items || []) {
				if (Number(item?.created_image_id ?? item?.id) !== id) continue;
				found = true;
				if (patch.like_count != null) item.like_count = patch.like_count;
				if (typeof patch.viewer_liked === 'boolean') item.viewer_liked = patch.viewer_liked;
				if (patch.comment_count != null) item.comment_count = patch.comment_count;
				if (Array.isArray(patch.liked_by)) item.liked_by = patch.liked_by;
				if (Array.isArray(patch.commented_by)) item.commented_by = patch.commented_by;
			}
		}
		if (found) scheduleWrite();
	}

	// A paint projects every tile, so coalesce those notifications into one write.
	function scheduleWrite() {
		if (writeQueued) return;
		writeQueued = true;
		queueMicrotask(() => {
			writeQueued = false;
			if (memory) cache?.write({ data: memory });
		});
	}
}
