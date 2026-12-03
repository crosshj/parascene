import test from 'node:test';
import assert from 'node:assert/strict';
import { createQuery } from '../client/core/query.js';
import { createChallengesController } from '../client/views/Challenges/ChallengesController.js';

const settle = () => new Promise((resolve) => setImmediate(resolve));

function controllerFor(threads, missing) {
	return createChallengesController({
		services: { providers: { threads, challengeHistory: null } },
		organizing: true,
		bindChannel() {},
		onQuery() {},
		onDelivery() {},
		onThreadMissing(snapshot) { missing.push(snapshot); },
	});
}

test('a viewer with no challenges membership joins the channel instead of seeing it missing', async () => {
	const missing = [];
	const bound = [];
	const inbox = createQuery({
		initialData: { threads: [{ id: 2, channel_slug: 'general' }] },
		load: async () => ({ threads: [{ id: 2, channel_slug: 'general' }] }),
	});
	const messages = createQuery({
		initialData: { messages: [], complete: true },
		load: async () => ({ messages: [], complete: true }),
	});
	const threads = {
		query: inbox,
		async ensurePublicChannel(slug) {
			assert.equal(slug, 'challenges');
			const thread = { id: 9, type: 'channel', channel_slug: 'challenges' };
			inbox.update((current) => ({ ...current, threads: [...(current.threads || []), thread] }));
			return thread;
		},
		acquireMessages(id) {
			bound.push(id);
			return { query: messages, release() {} };
		},
	};
	const controller = controllerFor(threads, missing);
	await settle();
	assert.deepEqual(bound, [9]);
	assert.equal(missing.length, 0);
	controller.destroy();
	messages.destroy();
	inbox.destroy();
});

test('a failed challenges join shows the server error and does not keep retrying', async () => {
	const missing = [];
	const inbox = createQuery({
		initialData: { threads: [] },
		load: async () => ({ threads: [] }),
	});
	const threads = {
		query: inbox,
		async ensurePublicChannel() {
			throw Object.assign(new Error('Private channels require an invitation'), { status: 403 });
		},
		acquireMessages() { throw new Error('should not load messages'); },
	};
	const controller = controllerFor(threads, missing);
	await settle();
	await settle();
	assert.equal(missing.length, 2);
	assert.equal(missing.at(-1).error.message, 'Private channels require an invitation');
	await settle();
	assert.equal(missing.length, 2);
	controller.destroy();
	inbox.destroy();
});
