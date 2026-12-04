import { createPresenceHeartbeat } from './heartbeat.js';
import { createPresenceCache } from './cache.js';
import { createQuery } from '../../core/query.js';
import { getDmOtherUserId } from '../../shared/dmIdentity.js';

// Snapshot parsing, caching, failure fallback and grace are ported from the
// active WWW chatPage.js. The provider owns requests and app-lifetime cleanup.
export function createPresenceProvider({ viewerId, fetchImpl = globalThis.fetch } = {}) {
	let threads = [];
	const heartbeat = createPresenceHeartbeat({
		fetchImpl,
		userIds: () => collectDmOtherUserIdsForPresence(threads)
	});
	const cache = createPresenceCache(viewerId);
	const rosterMod = { getDmOtherUserId };
	const dmLastSeenOnlineAtByUserId = new Map();
	const DM_OFFLINE_GRACE_MS = 45 * 1000;
	let lastPresenceOnlineSnapshot = null;
	let lastPresenceOnlineSnapshotAt = 0;
	const PRESENCE_ONLINE_SNAPSHOT_TTL_MS = 15000;
	let pendingLastActive = null;
	let forwardSync = null;
	let started = false, destroyed = false, pollTimer = null;
	let refreshing = null, queued = false;
	let removeVisibilityListener = () => {};
	const controllers = new Set();
	async function fetch(url, options) {
		const controller = new AbortController();
		controllers.add(controller);
		try {
			const response = await fetchImpl(url, { ...options, signal: controller.signal });
			// Snapshot bodies must also be abortable until JSON has been consumed.
			if (!response.ok) { controllers.delete(controller); return response; }
			return { ok: response.ok, json: async () => {
				try { return await response.json(); }
				finally { controllers.delete(controller); }
			} };
		} catch (error) { controllers.delete(controller); throw error; }
	}
	function isDmConsideredOnlineWithGrace(otherUserId, onlineIds) {
		const oid = Number(otherUserId);
		if (!Number.isFinite(oid) || oid <= 0) return false;
		const now = Date.now();
		if (onlineIds && onlineIds.has(oid)) {
			dmLastSeenOnlineAtByUserId.set(oid, now);
			return true;
		}
		const last = dmLastSeenOnlineAtByUserId.get(oid);
		if (last != null && now - last < DM_OFFLINE_GRACE_MS) {
			return true;
		}
		return false;
	}

	async function fetchPresenceOnlineSnapshot({ allowCached = false } = {}) {
		if (
			allowCached &&
			lastPresenceOnlineSnapshot &&
			Date.now() - lastPresenceOnlineSnapshotAt < PRESENCE_ONLINE_SNAPSHOT_TTL_MS
		) {
			return lastPresenceOnlineSnapshot;
		}
		try {
			const res = await fetch('/api/presence/online', { credentials: 'include' });
			if (!res.ok) {
				return lastPresenceOnlineSnapshot || { onlineIds: new Set(), lastSeenMsByUserId: new Map() };
			}
			const data = await res.json().catch(() => ({}));
			if (destroyed) return {};
			const users = Array.isArray(data.users) ? data.users : [];
			const onlineIds = new Set();
			const lastSeenMsByUserId = new Map();
			for (const u of users) {
				const id = Number(u.user_id);
				if (!Number.isFinite(id) || id <= 0) continue;
				onlineIds.add(id);
				const ms = Date.parse(String(u?.presence_last_seen_at || ''));
				if (Number.isFinite(ms)) lastSeenMsByUserId.set(id, ms);
				// Grace starts when we confirm them, not at the heartbeat time.
				// A heartbeat can already be a minute old, which used up the hold
				// and dropped the dot on the next poll.
				const confirmedAt = Date.now();
				const previous = dmLastSeenOnlineAtByUserId.get(id) || 0;
				if (confirmedAt > previous) dmLastSeenOnlineAtByUserId.set(id, confirmedAt);
			}
			const snapshot = { onlineIds, lastSeenMsByUserId };
			lastPresenceOnlineSnapshot = snapshot;
			lastPresenceOnlineSnapshotAt = Date.now();
			return snapshot;
		} catch {
			return lastPresenceOnlineSnapshot || { onlineIds: new Set(), lastSeenMsByUserId: new Map() };
		}
	}

	function lastActiveMap(users) {
		const out = new Map();
		for (const user of Array.isArray(users) ? users : []) {
			const id = Number(user?.user_id);
			if (!Number.isFinite(id) || id <= 0) continue;
			const activeMs = Date.parse(String(user?.last_active_at || ''));
			const presenceMs = Date.parse(String(user?.presence_last_seen_at || ''));
			const best = Math.max(Number.isFinite(activeMs) ? activeMs : 0, Number.isFinite(presenceMs) ? presenceMs : 0);
			if (best > 0) out.set(id, best);
		}
		return out;
	}

	function applyLastActive(body) {
		if (!body?.last_active || !Array.isArray(body.last_active.users)) return;
		const out = lastActiveMap(body.last_active.users);
		if (!query.data) {
			pendingLastActive = out;
			return;
		}
		query.update((current) => current ? { ...current, lastActiveMsByUserId: out } : current);
	}

	function collectDmOtherUserIdsForPresence(threads) {
		const list = Array.isArray(threads) ? threads : [];
		const ids = [];
		for (const t of list) {
			if (!t || t.type !== 'dm') continue;
			const oid = Number(rosterMod.getDmOtherUserId(t));
			if (!Number.isFinite(oid) || oid <= 0) continue;
			if (viewerId != null && Number.isFinite(Number(viewerId)) && Number(oid) === Number(viewerId)) {
				continue;
			}
			ids.push(oid);
		}
		return [...new Set(ids)];
	}


	const query = createQuery({ key: ['presence', viewerId], cache, load: async () => {
		const online = await fetchPresenceOnlineSnapshot({ allowCached: true });
		const lastActiveMsByUserId = pendingLastActive || query.data?.lastActiveMsByUserId || new Map();
		pendingLastActive = null;
		return { ...online, lastActiveMsByUserId };
	} });
	heartbeat.setOnSync((body) => {
		applyLastActive(body);
		forwardSync?.(body);
	});
	function refresh() {
		if (destroyed || !viewerId) return Promise.resolve();
		if (refreshing) { queued = true; return refreshing; }
		refreshing = query.refresh().catch(() => undefined).finally(() => {
			refreshing = null;
			if (queued && !destroyed) { queued = false; void refresh(); }
		});
		return refreshing;
	}
	function onVisibility() {
		if (document.visibilityState === 'visible') void refresh();
	}
	function start() {
		if (started || destroyed || !viewerId) return;
		started = true;
		heartbeat.start();
		void refresh();
		// WWW polls the roster even when hidden/offline; only heartbeat pauses.
		pollTimer = setInterval(() => void refresh(), 30000);
		document.addEventListener('visibilitychange', onVisibility);
		const target = document;
		removeVisibilityListener = () => target.removeEventListener('visibilitychange', onVisibility);
	}
	function destroy() {
		if (destroyed) return;
		destroyed = true;
		heartbeat.destroy(); clearInterval(pollTimer); query.destroy();
		for (const controller of controllers) controller.abort();
		controllers.clear(); dmLastSeenOnlineAtByUserId.clear();
		removeVisibilityListener();
	}
	return {
		query, start, refresh, destroy, markActivity: heartbeat.markActivity,
		setOnPulse(fn) { heartbeat.setOnPulse(fn); },
		setOnSync(fn) { forwardSync = typeof fn === 'function' ? fn : null; },
		setThreads(next) {
			const before = collectDmOtherUserIdsForPresence(threads).join(',');
			threads = Array.isArray(next) ? next : [];
			if (started && before !== collectDmOtherUserIdsForPresence(threads).join(',')) void refresh();
		},
		isOnline(id) { return isDmConsideredOnlineWithGrace(id, query.data?.onlineIds); },
		lastActiveMs(id) {
			for (const source of [query.data?.lastActiveMsByUserId, query.data?.lastSeenMsByUserId, dmLastSeenOnlineAtByUserId]) {
				const ms = Number(source?.get(Number(id)));
				if (Number.isFinite(ms) && ms > 0) return ms;
			}
			return 0;
		},
		preload() {}, syncExternalCache() {}, clearCache() { cache?.clear(); destroy(); },
	};
}
