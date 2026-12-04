import test from 'node:test';
import assert from 'node:assert/strict';
import { createThreadsRealtime } from '../client/providers/threads/realtime.js';
import { createThreadsProvider } from '../client/providers/threads/index.js';
import { createQueryRegistry } from '../client/core/queryRegistry.js';
import { createQueryRefresh } from '../client/providers/threads/refresh.js';
import { createThreadMessagesQuery } from '../client/providers/threads/query.js';
import { createQuery } from '../client/core/query.js';

const settle = () => new Promise((resolve) => setTimeout(resolve, 5));
function transport(request) {
	const channels = [];
	const removed = [];
	let disconnected = false;
	const client = {
		auth: { async setSession() { return {}; }, stopAutoRefresh() {} },
		realtime: { disconnect() { disconnected = true; } },
		channel(topic, options) {
			const entry = { topic, options, listeners: {}, on(_type, { event }, callback) { this.listeners[event] = callback; return this; }, subscribe(callback) { this.status = callback; return this; } };
			channels.push(entry); return entry;
		},
		async removeChannel(channel) { removed.push(channel.topic); },
	};
	const realtime = createThreadsRealtime({ viewerId: 1, request: request || (async () => ({ viewer_id: 1, url: 'fixture', anonKey: 'fixture', access_token: 'fixture', refresh_token: 'fixture' })), makeClient: () => client });
	return { realtime, channels, removed, get disconnected() { return disconnected; } };
}

test('late authentication cannot attach a released room subscription', async () => {
	let complete;
	const state = transport(() => new Promise((resolve) => { complete = resolve; }));
	const release = state.realtime.subscribe('room:7', () => {});
	release();
	complete({ viewer_id: 1, url: 'fixture', anonKey: 'fixture' });
	await settle();
	assert.equal(state.channels.length, 0);
	state.realtime.destroy();
	assert.equal(state.disconnected, true);
});

test('first connection, broadcasts, and reconnect invalidate; teardown cancels queued invalidation', async () => {
	const state = transport();
	let dirty = 0;
	const release = state.realtime.subscribe('room:7', () => { dirty++; }, { debounceMs: 0 });
	await settle();
	const channel = state.channels[0];
	channel.status('SUBSCRIBED'); await settle();
	channel.listeners.dirty(); await settle();
	channel.status('CHANNEL_ERROR'); channel.status('SUBSCRIBED'); await settle();
	assert.equal(dirty, 3);
	channel.listeners.dirty(); release(); await settle();
	assert.equal(dirty, 3);
	assert.deepEqual(state.removed, ['room:7']);
	state.realtime.destroy();
});

test('a shell topic replays its batch, then treats a later signal as live', async () => {
	const state = transport();
	let batch = null;
	let live = null;
	const release = state.realtime.listen('global', {
		since: 10,
		limit: 25,
		onBatch(payload) { batch = payload; },
		onLive(payload) { live = payload; }
	});
	await settle();
	const channel = state.channels[0];
	assert.equal(channel.options.config.private, true);
	assert.deepEqual(channel.options.config.broadcast.replay, { since: 10, limit: 25 });
	channel.listeners.dirty({ meta: { replayed: true }, payload: { kind: 'video' } });
	channel.status('SUBSCRIBED');
	await settle();
	assert.deepEqual(batch, { readable: true, events: [{ kind: 'video' }] });
	channel.listeners.dirty({ payload: { kind: 'image' } });
	assert.deepEqual(live, { kind: 'image' });
	release();
	assert.deepEqual(state.removed, ['global']);
	state.realtime.destroy();
});

test('message leases share one room listener and the final release removes it', () => {
	const subscribed = [];
	const removed = [];
	const registry = createQueryRegistry();
	const provider = createThreadsProvider({ viewerId: 1, registry,
		apiFactory: () => ({}),
		realtimeFactory: () => ({ subscribe(topic) { subscribed.push(topic); return () => removed.push(topic); }, destroy() {}, retry() {} }),
	});
	const first = provider.acquireMessages(7);
	const second = provider.acquireMessages(7);
	assert.equal(first.query, second.query);
	assert.deepEqual(subscribed, ['room:7']);
	first.release(); assert.deepEqual(removed, []);
	second.release(); second.release(); assert.deepEqual(removed, ['room:7']);
	provider.destroy(); registry.clear();
});

test('an invalidation during an in-flight fetch schedules another fetch', async () => {
	let complete;
	let calls = 0;
	const refresh = createQueryRefresh({ refresh() { if (++calls === 1) return new Promise((resolve) => { complete = resolve; }); return Promise.resolve(); } });
	refresh.request(); refresh.request(); refresh.request();
	assert.equal(calls, 1); complete(); await settle();
	assert.equal(calls, 2); refresh.destroy(); refresh.request(); assert.equal(calls, 2);
});

test('a room refresh retains older history and fetches gaps accumulated while disconnected', async () => {
	const requested = [];
	const api = { async loadMessages(_id, { before }) {
		requested.push(before);
		return before === 'older' ? { messages: [{ id: 1, reactions: { heart: ['@person'] } }, { id: 2 }], hasMore: false, nextBefore: null }
			: before ? { messages: [{ id: 3 }, { id: 4 }], hasMore: true, nextBefore: 'older' }
			: { messages: [{ id: 5 }, { id: 6 }], hasMore: true, nextBefore: 'gap' };
	} };
	const registry = createQueryRegistry();
	const lease = createThreadMessagesQuery({ threadId: 7, api, registry });
	lease.query.setData({ messages: [{ id: 1 }, { id: 2 }, { id: 3 }], hasMore: false, nextBefore: null });
	await lease.query.refresh();
	assert.deepEqual(lease.query.data.messages.map((row) => row.id), [1, 2, 3, 4, 5, 6]);
	assert.equal(lease.query.data.hasMore, false);
	assert.deepEqual(requested, [undefined, 'gap', 'older']);
	assert.deepEqual(lease.query.data.messages[0].reactions, { heart: ['@person'] });
	lease.release();
});

test('ensureDm keeps the opened conversation when a refresh still omits it', async () => {
	const channel = { id: 2, type: 'channel', channel_slug: 'general' };
	const base = { viewerId: 1, threads: [channel], servers: [], unreadSummary: { viewer_id: 1, total_unread: 0, challenges_unread: 0, chat_unread: 0 } };
	let loads = 0;
	let releaseStale;
	const api = {
		async openDm() {
			return { thread: { id: 9, type: 'dm', dm_pair_key: '1:4', other_user_id: 4, title: 'Ada', other_user: { id: 4, user_name: 'ada', display_name: 'Ada', plan: 'free' } } };
		},
		loadInbox() {
			loads += 1;
			if (loads === 1) return new Promise((resolve) => { releaseStale = () => resolve({ ...base, threads: [channel] }); });
			return Promise.resolve({ ...base, threads: [channel] });
		},
	};
	const registry = createQueryRegistry();
	const provider = createThreadsProvider({
		viewerId: 1, registry, apiFactory: () => api,
		realtimeFactory: () => ({ subscribe() { return () => {}; }, destroy() {}, retry() {} }),
	});
	provider.query.setData(base);
	const stale = provider.query.refresh();
	await Promise.resolve();
	const opening = provider.ensureDm({ otherUserId: 4, otherUserName: 'ada' });
	await Promise.resolve();
	releaseStale();
	const thread = await opening;
	await stale;
	assert.equal(thread.id, 9);
	assert.equal(thread.other_user.user_name, 'ada');
	assert.equal(provider.query.data.threads.filter((row) => row.id === 9).length, 1);
	provider.destroy();
	registry.clear();
});

test('ensurePublicChannel keeps the joined channel when a refresh still omits it', async () => {
	const channel = { id: 2, type: 'channel', channel_slug: 'general' };
	const base = { viewerId: 1, threads: [channel], servers: [], unreadSummary: { viewer_id: 1, total_unread: 0, challenges_unread: 0, chat_unread: 0 } };
	let loads = 0;
	let releaseStale;
	const api = {
		async openChannel(tag) {
			return { thread: { id: 9, type: 'channel', channel_slug: tag, visibility: 'public' } };
		},
		loadInbox() {
			loads += 1;
			if (loads === 1) return new Promise((resolve) => { releaseStale = () => resolve({ ...base, threads: [channel] }); });
			return Promise.resolve({ ...base, threads: [channel] });
		},
	};
	const registry = createQueryRegistry();
	const provider = createThreadsProvider({
		viewerId: 1, registry, apiFactory: () => api,
		realtimeFactory: () => ({ subscribe() { return () => {}; }, destroy() {}, retry() {} }),
	});
	provider.query.setData(base);
	const stale = provider.query.refresh();
	await Promise.resolve();
	const opening = provider.ensurePublicChannel('challenges');
	await Promise.resolve();
	releaseStale();
	const thread = await opening;
	await stale;
	assert.equal(thread.id, 9);
	assert.equal(thread.channel_slug, 'challenges');
	assert.equal(provider.query.data.threads.filter((row) => row.id === 9).length, 1);
	provider.destroy();
	registry.clear();
});

test('a room refresh preserves older pages and send responses published during its fetch', async () => {
	let complete;
	const registry = createQueryRegistry();
	const lease = createThreadMessagesQuery({ threadId: 7, registry, api: { loadMessages: () => new Promise((resolve) => { complete = resolve; }) } });
	lease.query.setData({ messages: [{ id: 3 }, { id: 4 }], hasMore: true, nextBefore: 'old' });
	const request = lease.query.refresh();
	await settle();
	lease.query.setData({ messages: [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }, { id: 6 }], hasMore: false, nextBefore: null });
	complete({ messages: [{ id: 3 }, { id: 4 }, { id: 5 }], hasMore: true, nextBefore: 'old' });
	await request;
	assert.deepEqual(lease.query.data.messages.map((row) => row.id), [1, 2, 3, 4, 5, 6]);
	assert.equal(lease.query.data.hasMore, false);
	lease.release();
});

test('the newest page is shown before older history finishes loading', async () => {
	let releaseOlder;
	const seen = [];
	const api = { async loadMessages(_id, { before } = {}) {
		if (before) return new Promise((resolve) => { releaseOlder = () => resolve({ messages: [{ id: 3 }, { id: 4 }], hasMore: false, nextBefore: null }); });
		return { messages: [{ id: 5 }, { id: 6 }], hasMore: true, nextBefore: 'old' };
	} };
	const registry = createQueryRegistry();
	const lease = createThreadMessagesQuery({ threadId: 7, api, registry });
	lease.query.setData({ messages: [{ id: 3 }, { id: 4 }], hasMore: false, nextBefore: null });
	lease.query.subscribe((snapshot) => { if (snapshot.data) seen.push(snapshot.data.messages.map((row) => row.id).join(',')); });
	const pending = lease.query.refresh();
	await settle();
	assert.equal(releaseOlder instanceof Function, true);
	assert.equal(seen.at(-1), '3,4,5,6');
	releaseOlder();
	await pending;
	assert.deepEqual(lease.query.data.messages.map((row) => row.id), [3, 4, 5, 6]);
	lease.release();
});

test('a newer inbox tail loads that conversation before it is opened', async () => {
	const requested = [];
	let release;
	const summary = { viewer_id: 1, total_unread: 0, challenges_unread: 0, chat_unread: 0 };
	const challenges = { id: 4, type: 'channel', channel_slug: 'challenges', last_message: { id: 1 } };
	const thread = { id: 7, type: 'dm', visibility: 'public', last_message: { id: 1 } };
	const inbox = { viewerId: 1, threads: [thread, challenges], servers: [], unreadSummary: summary };
	const api = {
		loadMessages(threadId) {
			requested.push(threadId);
			return new Promise((resolve) => { release = () => resolve({ messages: [{ id: 2 }], hasMore: false, nextBefore: null }); });
		},
	};
	const registry = createQueryRegistry();
	const provider = createThreadsProvider({
		viewerId: 1, registry, apiFactory: () => api,
		realtimeFactory: () => ({ subscribe() { return () => {}; }, destroy() {}, retry() {} }),
	});
	provider.query.setData(inbox);
	await settle();
	assert.deepEqual(requested, []);
	provider.query.setData({ ...inbox, threads: [{ ...thread, last_message: { id: 2 }, unread_count: 1 }, { ...challenges, last_message: { id: 3 } }] });
	await settle();
	assert.deepEqual(requested, [7]);
	release();
	await settle();
	const lease = provider.acquireMessages(7);
	assert.deepEqual(lease.query.data.messages.map((row) => row.id), [2]);
	const state = lease.query.getSnapshot();
	assert.equal(state.isLoading || state.isRefreshing, false);
	lease.release();
	provider.destroy();
	registry.clear();
});

test('a refresh scheduled onto an in-flight fetch runs again once that fetch finishes', async () => {
	let release;
	let calls = 0;
	const query = createQuery({ load: async () => {
		calls++;
		if (calls === 1) return new Promise((resolve) => { release = () => resolve({ n: 1 }); });
		return { n: 2 };
	} });
	const refresh = createQueryRefresh(query);
	const first = query.refresh();
	await settle();
	refresh.request();
	assert.equal(calls, 1);
	release();
	await first;
	await settle();
	assert.equal(calls, 2);
	assert.equal(query.data.n, 2);
	refresh.destroy();
});

test('preload joins challenges once and the attention watcher stores the channel', async () => {
	let opens = 0;
	let messageLoads = 0;
	const general = { id: 2, type: 'channel', channel_slug: 'general' };
	const summary = { viewer_id: 1, total_unread: 0, challenges_unread: 0, chat_unread: 0 };
	const api = {
		async openChannel(tag) {
			opens += 1;
			return { thread: { id: 9, type: 'channel', channel_slug: tag, visibility: 'public' } };
		},
		loadInbox() {
			const challenges = { id: 9, type: 'channel', channel_slug: 'challenges', visibility: 'public' };
			return Promise.resolve({ viewerId: 1, threads: opens ? [general, challenges] : [general], servers: [], unreadSummary: summary });
		},
		loadMessages() {
			messageLoads += 1;
			return Promise.resolve({ messages: [{ id: 1, body: '{}' }], hasMore: false, nextBefore: null });
		},
	};
	const registry = createQueryRegistry();
	const provider = createThreadsProvider({
		viewerId: 1, registry, apiFactory: () => api,
		realtimeFactory: () => ({ subscribe() { return () => {}; }, destroy() {}, retry() {} }),
	});
	provider.preload();
	const thread = await provider.ensureChallenges();
	await settle();
	assert.equal(opens, 1);
	assert.equal(thread.channel_slug, 'challenges');
	assert.equal(provider.query.data.threads.some((row) => row.channel_slug === 'challenges'), true);
	assert.equal((await provider.ensureChallenges()).id, 9);
	assert.equal(opens, 1);
	assert.equal(messageLoads > 0, true);
	provider.destroy();
	registry.clear();
});
