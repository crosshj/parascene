import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

const loader = `data:text/javascript,${encodeURIComponent(`
	export async function load(url, context, nextLoad) {
		if (url.endsWith('.css')) return { format: 'module', source: 'export default "";', shortCircuit: true };
		return nextLoad(url, context);
	}
`)}`;
register(loader);

const { createConversationController } = await import('../client/components/Messages/ConversationController.js');
const { createQuery } = await import('../client/core/query.js');

const settle = () => new Promise((resolve) => setImmediate(resolve));
function fixture(send, getViewer) {
	const snapshots = [];
	let released = false;
	const query = createQuery({ load: async () => ({ messages: [], hasMore: false, nextBefore: null }) });
	const inbox = { threads: [{ id: 7, type: 'channel', channel_slug: 'general' }] };
	const provider = {
		query: createQuery({ initialData: inbox, load: async () => inbox }),
		acquireMessages: () => ({ query, release() { released = true; query.destroy(); } }),
		send,
	};
	const controller = createConversationController({ view: { render: (data) => snapshots.push(structuredClone(data)), setStatus() {}, setReady() {} }, provider, route: { kind: 'channel', slug: 'general' }, viewerId: 1, getViewer });
	return { controller, query, snapshots, get released() { return released; } };
}

test('failed sends retain their body and retry replaces the temporary row with one confirmed message', async () => {
	let attempts = 0;
	const state = fixture(async (_thread, body) => {
		if (++attempts === 1) throw new Error('Offline');
		return { id: 9, body, sender_id: 1, created_at: new Date().toISOString() };
	});
	await settle();
	state.controller.send('Hello');
	await settle();
	const failed = state.snapshots.at(-1).messages[0];
	assert.equal(failed.body, 'Hello');
	assert.equal(failed.delivery.status, 'failed');
	state.controller.retrySend(failed.id);
	await settle();
	assert.deepEqual(state.snapshots.at(-1).messages.map((row) => row.id), [9]);
	state.controller.destroy();
});

test('an optimistic row uses the viewer founder plan before the server confirms', async () => {
	let complete;
	const state = fixture(() => new Promise((resolve) => { complete = resolve; }), () => ({ plan: 'founder', profile: { user_name: 'ada' } }));
	await settle();
	state.controller.send('Hello');
	const pending = state.snapshots.at(-1).messages[0];
	assert.equal(pending.sender_plan, 'founder');
	assert.equal(pending.sender_user_name, 'ada');
	assert.equal(pending.delivery.status, 'pending');
	complete({ id: 9, body: 'Hello', sender_id: 1, sender_plan: 'founder', created_at: pending.created_at });
	await settle();
	state.controller.destroy();
});

function directMessage(slug, { inbox = { threads: [] }, load, ensureDm } = {}) {
	const statuses = [];
	const requests = [];
	const messages = createQuery({ load: async () => ({ messages: [], hasMore: false, nextBefore: null }) });
	const provider = {
		query: createQuery({ initialData: inbox, load: load || (async () => inbox) }),
		ensureDm: ensureDm || (async (request) => {
			requests.push(request);
			return { id: 9, type: 'dm', other_user_id: request.otherUserId || 4, other_user: { id: request.otherUserId || 4, user_name: request.otherUserName || 'ada' } };
		}),
		acquireMessages: () => ({ query: messages, release() { messages.destroy(); } }),
	};
	const controller = createConversationController({
		view: { render() {}, setStatus(snapshot) { statuses.push(snapshot); }, setReady() {}, setThread() {} },
		provider, route: { kind: 'dm', slug }, viewerId: 1,
	});
	return { controller, statuses, requests };
}

test('a profile or new-message route opens a direct message that is not in the inbox yet', async () => {
	const state = directMessage('ada');
	await settle();
	assert.deepEqual(state.requests, [{ otherUserName: 'ada' }]);
	assert.equal(state.statuses.some((row) => row.error), false);
	state.controller.destroy();
});

test('a numeric direct-message slug tries the username and the user id', async () => {
	const state = directMessage('12345');
	await settle();
	assert.deepEqual(state.requests, [{ otherUserName: '12345', otherUserId: 12345 }]);
	state.controller.destroy();
});

test('an id-only direct-message slug opens that user', async () => {
	const state = directMessage('id-8');
	await settle();
	assert.deepEqual(state.requests, [{ otherUserId: 8 }]);
	state.controller.destroy();
});

test('a direct message already returned by the inbox refresh is not opened twice', async () => {
	let opened = false;
	const state = directMessage('ada', {
		load: async () => ({ threads: [{ id: 9, type: 'dm', other_user_id: 4, other_user: { user_name: 'ada' } }] }),
		ensureDm: async () => { opened = true; return null; },
	});
	await settle();
	assert.equal(opened, false);
	assert.equal(state.statuses.some((row) => row.error), false);
	state.controller.destroy();
});

test('opening a public channel the viewer has not joined shows that conversation', async () => {
	const messages = createQuery({ load: async () => ({ messages: [{ id: 3, body: 'hi', sender_id: 2 }], hasMore: false, nextBefore: null }) });
	const inbox = createQuery({ initialData: { threads: [] }, load: async () => ({ threads: [] }) });
	let opened = '';
	const seen = [];
	const controller = createConversationController({
		view: { render(data) { seen.push(data.messages.map((row) => row.id)); }, setStatus() {}, setReady() {}, setThread() {} },
		provider: {
			query: inbox,
			async ensurePublicChannel(slug) {
				opened = slug;
				const thread = { id: 11, type: 'channel', channel_slug: slug, visibility: 'public' };
				inbox.update((current) => ({ ...current, threads: [thread] }));
				return thread;
			},
			acquireMessages: () => ({ query: messages, release() { messages.destroy(); } }),
		},
		route: { kind: 'channel', slug: 'feedback' },
		viewerId: 1,
	});
	await settle();
	assert.equal(opened, 'feedback');
	assert.deepEqual(seen.at(-1), [3]);
	controller.destroy();
});

test('a failed open shows the server error instead of the missing-thread message', async () => {
	const state = directMessage('ada', {
		ensureDm: async () => { throw Object.assign(new Error('User not found'), { status: 404 }); },
	});
	await settle();
	assert.equal(state.statuses.at(-1).error.message, 'User not found');
	state.controller.destroy();
});

function privateChannel({ api, onNavigate } = {}) {
	const notices = [];
	const navigated = [];
	const query = createQuery({ load: async () => ({ messages: [{ id: 1, body: 'hello', sender_id: 2 }], hasMore: false, nextBefore: null }) });
	const inbox = { threads: [{ id: 7, type: 'channel', channel_slug: 'secret', visibility: 'private', title: 'Secret' }] };
	const provider = {
		query: createQuery({ initialData: inbox, load: async () => inbox }),
		acquireMessages: () => ({ query, release() { query.destroy(); } }),
		send: async () => { throw new Error('slash invite must not be posted as a message'); },
		api,
	};
	const snapshots = [];
	const controller = createConversationController({
		view: {
			render: (data) => snapshots.push(structuredClone(data)),
			setStatus() {},
			setReady() {},
			showNotice(message, tone) { notices.push({ message, tone }); },
		},
		provider,
		route: { kind: 'channel', threadId: 7 },
		viewerId: 1,
		onNavigate: (href) => { navigated.push(href); onNavigate?.(href); },
	});
	return { controller, notices, navigated, snapshots, query };
}

test('/invite @name sends a private-channel DM invite instead of a chat message', async () => {
	const calls = [];
	const state = privateChannel({
		api: {
			async sendChannelInviteDm(threadId, recipients) {
				calls.push({ threadId, recipients });
				return { ok: true, sent_count: 1, sent: [{ to_user_id: 4 }], already_joined: [] };
			},
		},
	});
	await settle();
	assert.equal(state.controller.send('/invite @Ada, bob'), true);
	await settle();
	await settle();
	assert.deepEqual(calls, [{ threadId: 7, recipients: [{ user_name: 'ada' }, { user_name: 'bob' }] }]);
	assert.equal(state.snapshots.at(-1).messages.some((row) => String(row.body || '').startsWith('/invite')), false);
	state.controller.destroy();
});

test('/invite on a public channel reports that invites are private and does not post', async () => {
	const notices = [];
	const query = createQuery({ load: async () => ({ messages: [], hasMore: false, nextBefore: null }) });
	const inbox = { threads: [{ id: 7, type: 'channel', channel_slug: 'general', visibility: 'public' }] };
	let posted = false;
	const controller = createConversationController({
		view: { render() {}, setStatus() {}, setReady() {}, showNotice(message) { notices.push(message); } },
		provider: {
			query: createQuery({ initialData: inbox, load: async () => inbox }),
			acquireMessages: () => ({ query, release() { query.destroy(); } }),
			send: async () => { posted = true; },
			api: { sendChannelInviteDm: async () => { posted = true; } },
		},
		route: { kind: 'channel', slug: 'general' },
		viewerId: 1,
	});
	await settle();
	controller.send('/invite @ada');
	await settle();
	assert.equal(posted, false);
	assert.equal(notices.at(-1), 'DM invites are only for private channels.');
	controller.destroy();
});

test('/invite copies a join link for the open private channel', async () => {
	const writes = [];
	const descriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
	Object.defineProperty(navigator, 'clipboard', {
		configurable: true,
		value: { writeText: async (value) => { writes.push(value); } },
	});
	const state = privateChannel({
		api: {
			async createChannelInvite(threadId) {
				return { invite_url: `https://parascene.test/chat#ci=token-${threadId}`, invite_token: 'token' };
			},
		},
	});
	try {
		await settle();
		state.controller.send('/invite');
		await settle();
		await settle();
		assert.deepEqual(writes, ['https://parascene.test/chat#ci=token-7']);
		assert.equal(state.notices.at(-1).message, 'Invite link copied to clipboard.');
		assert.equal(state.notices.at(-1).tone, 'notice');
	} finally {
		state.controller.destroy();
		if (descriptor) Object.defineProperty(navigator, 'clipboard', descriptor);
		else delete navigator.clipboard;
	}
});

test('accepting an invite opens that private channel', async () => {
	const state = privateChannel({
		api: {
			async acceptChannelInvite(token) {
				assert.equal(token, 'abc.def');
				return { ok: true, thread_id: 42 };
			},
		},
	});
	await settle();
	const accepted = await state.controller.acceptInvite('abc.def');
	assert.equal(accepted, true);
	assert.deepEqual(state.navigated, ['/chat/t/42']);
	state.controller.destroy();
});

test('unmount releases the message query and a late send result cannot render into the old view', async () => {
	let complete;
	const state = fixture(() => new Promise((resolve) => { complete = resolve; }));
	await settle();
	state.controller.send('Hello');
	state.controller.destroy();
	const count = state.snapshots.length;
	complete({ id: 9, body: 'Hello', sender_id: 1 });
	await settle();
	assert.equal(state.released, true);
	assert.equal(state.snapshots.length, count);
});
