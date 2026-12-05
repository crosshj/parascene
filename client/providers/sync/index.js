import { applyShellPayload } from './apply.js';
import { createStorageCache } from '../../core/storageCache.js';
import { planShellSync, REPLAY_LIMIT, REPLAY_WINDOW_MS, SHELL_TOPICS } from '../../../shared/shellSync.js';

function cacheKey(viewerId) {
	return `prsn-shell-sync-v1:${viewerId}`;
}

function emptyState() {
	return {
		topics: Object.fromEntries(SHELL_TOPICS.map((topic) => [topic.id, { cursor: null }])),
		rows: Object.fromEntries(SHELL_TOPICS.flatMap((topic) => topic.rows.map((id) => [id, { pulledAt: null }])))
	};
}

function isState(data) {
	return Boolean(data?.topics && data?.rows);
}

export function createSyncProvider({
	viewerId = null,
	home = null,
	credits = null,
	notifications = null,
	threads = null,
	listen = () => () => {},
	storage,
	now = () => Date.now()
} = {}) {
	const storageFn = typeof storage === 'function'
		? storage
		: () => storage || (typeof localStorage === 'undefined' ? null : localStorage);
	const cache = viewerId ? createStorageCache(cacheKey(viewerId), { storage: storageFn, validate: isState }) : null;
	const state = cache?.read()?.data || emptyState();
	const tails = new Map();
	const releases = [];
	let started = false;

	function write() {
		cache?.write({ data: state });
	}

	async function enact(topicId, decision, at) {
		if (!decision.pull.length || !home?.pull) return;
		let result;
		try {
			result = await home.pull(decision.pull, { paint: !home.hasSnapshot?.() });
		} catch {
			return;
		}
		const ok = new Set(result?.ok || []);
		let changed = false;
		for (const id of decision.pull) {
			if (!ok.has(id)) continue;
			state.rows[id] = { pulledAt: at };
			changed = true;
		}
		if (decision.advanceCursor && decision.pull.every((id) => ok.has(id))) {
			state.topics[topicId] = { cursor: at };
			changed = true;
		}
		if (changed) write();
	}

	function enqueue(topicId, build) {
		const previous = tails.get(topicId) || Promise.resolve();
		const next = previous.then(() => {
			const at = now();
			const topic = state.topics[topicId] || { cursor: null };
			return enact(topicId, build(at, topic), at);
		}).catch(() => undefined);
		tails.set(topicId, next);
		return next;
	}

	function plan(topicId, extra) {
		return enqueue(topicId, (at, topic) => planShellSync({
			topic: topicId,
			cursor: topic.cursor,
			rows: state.rows,
			now: at,
			...extra
		}));
	}

	function destroy() {
		started = false;
		for (const release of releases.splice(0)) release();
		tails.clear();
	}

	function start() {
		if (started || !viewerId || !home?.pull) return;
		started = true;
		const at = now();
		for (const topic of SHELL_TOPICS) {
			const cursor = Number(state.topics[topic.id]?.cursor);
			const fresh = Number.isFinite(cursor) && at - cursor <= REPLAY_WINDOW_MS;
			releases.push(listen(topic.id, {
				since: fresh ? cursor : at,
				limit: REPLAY_LIMIT,
				onBatch: (replay) => { void plan(topic.id, { reason: 'load', replay }); },
				onLive: ({ kind } = {}) => { void plan(topic.id, { reason: 'live', kind }); }
			}) || (() => {}));
			if (!fresh) void plan(topic.id, { reason: 'load', replay: { readable: false } });
		}
	}

	return {
		start,
		apply(body) { applyShellPayload({ credits, notifications, threads, body }); },
		onPulse() {
			if (!viewerId) return;
			for (const topic of SHELL_TOPICS) void plan(topic.id, { reason: 'ping' });
		},
		preload() {},
		syncExternalCache() {},
		clearCache() {
			destroy();
			cache?.clear();
		},
		destroy
	};
}
