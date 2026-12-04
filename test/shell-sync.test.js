import test from 'node:test';
import assert from 'node:assert/strict';
import { planShellSync, REPLAY_LIMIT, REPLAY_WINDOW_MS, ROW_DEADLINE_MS } from '../shared/shellSync.js';
import { createSyncProvider } from '../client/providers/sync/index.js';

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
