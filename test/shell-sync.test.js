import test from 'node:test';
import assert from 'node:assert/strict';
import { planShellSync, REPLAY_LIMIT, REPLAY_WINDOW_MS, ROW_DEADLINE_MS } from '../shared/shellSync.js';
import { createSyncProvider } from '../client/providers/sync/index.js';
import { applyShellPayload } from '../client/providers/sync/apply.js';
import { readShellSync } from '../server/services/sync/shell.js';

const NOW = 1_000_000_000_000;

function rows(pulledAt) {
	return {
		images: { pulledAt },
		videos: { pulledAt },
		songs: { pulledAt },
		commented: { pulledAt },
		newbies: { pulledAt },
		articles: { pulledAt }
	};
}

function storage() {
	const data = new Map();
	return {
		get length() { return data.size; },
		key: (index) => [...data.keys()][index],
		getItem: (key) => data.get(key) || null,
		setItem: (key, value) => data.set(key, value),
		removeItem: (key) => data.delete(key)
	};
}

test('a quiet complete log leaves fresh rows alone and does not move the cursor', () => {
	const decision = planShellSync({
		topic: 'global',
		cursor: NOW - 1000,
		rows: rows(NOW - 1000),
		replay: { readable: true, events: [] },
		now: NOW,
		reason: 'load'
	});
	assert.deepEqual(decision, { pull: [], advanceCursor: false });
});

test('a log that names videos pulls videos only', () => {
	const decision = planShellSync({
		topic: 'global',
		cursor: NOW - 1000,
		rows: rows(NOW - 1000),
		replay: { readable: true, events: [{ kind: 'video' }, { kind: 'video' }] },
		now: NOW,
		reason: 'load'
	});
	assert.deepEqual(decision, { pull: ['videos'], advanceCursor: false });
});

test('a full replay page pulls every row that topic owns', () => {
	const decision = planShellSync({
		topic: 'global',
		cursor: NOW - 1000,
		rows: rows(NOW - 1000),
		replay: { readable: true, events: Array.from({ length: REPLAY_LIMIT }, () => ({ kind: 'video' })) },
		now: NOW,
		reason: 'load'
	});
	assert.deepEqual(decision, { pull: ['images', 'videos', 'songs'], advanceCursor: true });
});

test('a cursor older than the replay window pulls even when the log is quiet', () => {
	const decision = planShellSync({
		topic: 'system.comments',
		cursor: NOW - REPLAY_WINDOW_MS - 1,
		rows: rows(NOW - 1000),
		replay: { readable: true, events: [] },
		now: NOW,
		reason: 'load'
	});
	assert.deepEqual(decision, { pull: ['commented'], advanceCursor: true });
});

test('an unreadable replay pulls, and a failed deadline is already due', () => {
	assert.deepEqual(planShellSync({
		topic: 'system.articles',
		cursor: NOW - 1000,
		rows: rows(NOW - 1000),
		replay: { readable: false },
		now: NOW,
		reason: 'load'
	}), { pull: ['articles'], advanceCursor: true });
	assert.deepEqual(planShellSync({
		topic: 'global',
		cursor: NOW - 1000,
		rows: rows(NOW - ROW_DEADLINE_MS),
		replay: { readable: true, events: [] },
		now: NOW,
		reason: 'load'
	}), { pull: ['images', 'videos', 'songs'], advanceCursor: true });
});

test('a live video also checks the other global deadlines and ignores comments', () => {
	const stored = rows(NOW - 1000);
	stored.images.pulledAt = NOW - ROW_DEADLINE_MS;
	assert.deepEqual(planShellSync({
		topic: 'global',
		cursor: NOW - 1000,
		rows: stored,
		now: NOW,
		reason: 'live',
		kind: 'video'
	}), { pull: ['images', 'videos'], advanceCursor: false });
	assert.deepEqual(planShellSync({
		topic: 'system.comments',
		cursor: NOW - 1000,
		rows: stored,
		now: NOW,
		reason: 'ping'
	}), { pull: [], advanceCursor: false });
});

test('sync pulls what the replay names and leaves the open snapshot for the next visit', async () => {
	const store = storage();
	const at = NOW;
	store.setItem('prsn-shell-sync-v1:7', JSON.stringify({
		version: 1,
		updatedAt: 1,
		data: {
			topics: {
				global: { cursor: at - 1000 },
				'system.comments': { cursor: at - 1000 },
				'system.newbies': { cursor: at - 1000 },
				'system.articles': { cursor: at - 1000 }
			},
			rows: rows(at - 1000)
		}
	}));
	const calls = [];
	const batches = new Map();
	let clock = at;
	const home = {
		hasSnapshot: () => true,
		pull(ids, options) {
			calls.push({ ids: ids.slice(), paint: options.paint });
			return Promise.resolve({ ok: ids.slice(), failed: [] });
		}
	};
	const sync = createSyncProvider({
		viewerId: 7,
		home,
		storage: () => store,
		now: () => clock,
		listen(topic, handlers) {
			batches.set(topic, handlers);
			return () => batches.delete(topic);
		}
	});
	sync.start();
	assert.equal(calls.length, 0);
	batches.get('global').onBatch({ readable: true, events: [{ kind: 'song' }] });
	for (let i = 0; i < 8; i += 1) await Promise.resolve();
	assert.deepEqual(calls, [{ ids: ['songs'], paint: false }]);
	const saved = JSON.parse(store.getItem('prsn-shell-sync-v1:7')).data;
	assert.equal(saved.rows.songs.pulledAt, at);
	assert.equal(saved.topics.global.cursor, at - 1000);
	clock = at + ROW_DEADLINE_MS - 500;
	sync.onPulse();
	for (let i = 0; i < 12; i += 1) await Promise.resolve();
	assert.deepEqual(calls.slice(1).map((call) => call.ids), [
		['images', 'videos'],
		['commented'],
		['newbies'],
		['articles']
	]);
	assert.ok(calls.slice(1).every((call) => call.paint === false));
	const after = JSON.parse(store.getItem('prsn-shell-sync-v1:7')).data;
	assert.equal(after.topics.global.cursor, at - 1000);
	assert.equal(after.rows.songs.pulledAt, at);
	sync.destroy();
});

test('a heartbeat payload updates credits, the notification count, and the inbox summary', () => {
	const credits = { data: { viewerId: 7, balance: 3, canClaim: false, lastClaimDate: null } };
	const notes = { data: { count: 1, attention: 1, viewerId: 7, items: [{ id: 4 }] } };
	const threads = { data: { threads: [{ id: 1, unread_count: 2 }], unreadSummary: { total_unread: 2, challenges_unread: 0 } } };
	const query = (box) => ({
		get data() { return box.data; },
		update(fn) { box.data = fn(box.data); }
	});
	applyShellPayload({
		credits: { query: query(credits) },
		notifications: { query: query(notes) },
		threads: { query: query(threads) },
		body: {
			credits: { viewer_id: 7, balance: 12, canClaim: true, lastClaimDate: null },
			notifications: { viewer_id: 7, count: 4, attention: 3 },
			inbox: { viewer_id: 7, total_unread: 6, challenges_unread: 1, chat_unread: 5 }
		}
	});
	assert.equal(credits.data.balance, 12);
	assert.equal(credits.data.canClaim, true);
	assert.equal(credits.data.viewerId, 7);
	assert.equal(notes.data.count, 4);
	assert.equal(notes.data.attention, 3);
	assert.equal(notes.data.items[0].id, 4);
	assert.equal(threads.data.threads[0].unread_count, 2);
	assert.equal(threads.data.unreadSummary.total_unread, 6);
	assert.equal(threads.data.unreadSummary.challenges_unread, 1);
});

test('the heartbeat reads credits, the count, and the inbox summary, and skips a failed one', async () => {
	const body = await readShellSync({
		userId: 7,
		users: { byId: async () => ({ id: 7, role: 'member' }) },
		credits: { get: async () => { throw new Error('credits down'); } },
		notifications: { unreadCount: async () => ({ count: 2, attention: 1, items: [{ id: 9 }] }) },
		threads: { unread: async () => ({ viewer_id: 7, total_unread: 3, challenges_unread: 1, chat_unread: 2 }) }
	});
	assert.equal(body.credits, undefined);
	assert.equal(body.notifications.count, 2);
	assert.equal(body.notifications.attention, 1);
	assert.equal(body.notifications.items, undefined);
	assert.equal(body.inbox.total_unread, 3);
	assert.equal(body.inbox.challenges_unread, 1);
});

test('clearCache removes saved shell sync state and stops listeners', () => {
	const store = storage();
	store.setItem('prsn-shell-sync-v1:7', JSON.stringify({
		version: 1,
		updatedAt: 1,
		data: { topics: { global: { cursor: 1 } }, rows: { songs: { pulledAt: 1 } } }
	}));
	let listening = 0;
	const sync = createSyncProvider({
		viewerId: 7,
		home: { hasSnapshot: () => true, pull: () => new Promise(() => {}) },
		storage: () => store,
		listen() {
			listening += 1;
			return () => { listening -= 1; };
		}
	});
	sync.start();
	assert.ok(listening > 0);
	sync.clearCache();
	assert.equal(store.getItem('prsn-shell-sync-v1:7'), null);
	assert.equal(listening, 0);
});
