import assert from 'node:assert/strict';
import test from 'node:test';
import { register } from 'node:module';

const loader = `data:text/javascript,${encodeURIComponent(`
	export async function load(url, context, nextLoad) {
		if (url.endsWith('.css')) return { format: 'module', source: 'export default "";', shortCircuit: true };
		return nextLoad(url, context);
	}
`)}`;
register(loader);
const { createSidebarModel } = await import('../client/views/Sidebar/SidebarModel.js');
const { orderDmsWithOnlineBand, resetOnlineBandHolds, ONLINE_BAND_HOLD_MS } = await import('../client/views/Sidebar/presenceOrder.js');

test('copies the feedback channel unread onto the sidebar item', () => {
	const model = createSidebarModel({}, {
		threads: [
			{ type: 'channel', id: 4, channel_slug: 'feedback', unread_count: 3, last_message: { id: 9 } },
			{ type: 'channel', id: 8, channel_slug: 'general', unread_count: 1, last_message: { id: 2 } },
		],
		unreadSummary: { challenges_unread: 0 },
	});
	assert.equal(model.navigation.find((item) => item.id === 'feedback').unread, 3);
	assert.equal(model.channels.some((item) => item.label === '#feedback'), false);
});

function person(id, { unread = 0, at = '2026-01-01T00:00:00Z' } = {}) {
	return {
		type: 'dm', id, other_user_id: id, other_user: { id, user_name: `user${id}` },
		unread_count: unread, last_message: { id, created_at: at },
	};
}

test('online people sit above offline people, and unread stays below that band', () => {
	resetOnlineBandHolds();
	const model = createSidebarModel({}, {
		viewerId: 1,
		threads: [
			person(2),
			person(3, { unread: 4, at: '2026-12-01T00:00:00Z' }),
			person(4),
		],
	}, { isOnline: (id) => id === 4 });
	assert.deepEqual(model.directMessages.map((item) => item.route.threadId), [4, 3, 2]);
	resetOnlineBandHolds();
});

test('an online person stays in the band through a short drop, then returns to place', () => {
	const holds = new Map();
	const rows = [{ id: 1 }, { id: 2 }];
	const options = { userId: (row) => row.id, holds, visibleCap: 20, isPinned: () => false };
	const raised = orderDmsWithOnlineBand(rows, { ...options, isOnline: (row) => row.id === 2, now: 1_000 });
	assert.deepEqual(raised.map((row) => row.id), [2, 1]);
	const held = orderDmsWithOnlineBand(rows, { ...options, isOnline: () => false, now: 1_000 + 60_000 });
	assert.deepEqual(held.map((row) => row.id), [2, 1]);
	const released = orderDmsWithOnlineBand(rows, { ...options, isOnline: () => false, now: 1_000 + ONLINE_BAND_HOLD_MS });
	assert.deepEqual(released.map((row) => row.id), [1, 2]);
});
