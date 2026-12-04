import test from 'node:test';
import assert from 'node:assert/strict';
import { createQueryRegistry } from '../client/core/queryRegistry.js';
import { createNotificationsProvider } from '../client/providers/notifications/index.js';

function api(lists) {
	let count = 0;
	return {
		async unreadCount() { return { count, attention: count, viewerId: 7 }; },
		async list() {
			lists.push(count);
			return { notifications: [{ id: count }], viewerId: 7 };
		},
		acknowledge() { return { updated: 0 }; },
		acknowledgeAll() { return { updated: 0 }; },
		setCount(next) { count = next; }
	};
}

test('a higher notification count loads the list before the bell opens', async () => {
	const registry = createQueryRegistry();
	const lists = [];
	const source = api(lists);
	const provider = createNotificationsProvider({ viewerId: 7, registry, api: source });
	source.setCount(2);
	await provider.query.refresh({ force: true });
	for (let i = 0; i < 8; i += 1) await Promise.resolve();
	assert.deepEqual(lists, [2]);
	await provider.query.refresh({ force: true });
	for (let i = 0; i < 8; i += 1) await Promise.resolve();
	assert.deepEqual(lists, [2]);
	source.setCount(3);
	provider.query.setData({ count: 3, attention: 3, viewerId: 7 });
	for (let i = 0; i < 8; i += 1) await Promise.resolve();
	assert.deepEqual(lists, [2, 3]);
	provider.query.setData({ count: 0, attention: 0, viewerId: 7 });
	for (let i = 0; i < 8; i += 1) await Promise.resolve();
	assert.deepEqual(lists, [2, 3]);
	provider.destroy();
	registry.clear();
});
