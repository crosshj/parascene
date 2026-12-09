import test from 'node:test';
import assert from 'node:assert/strict';
import {
	easternStartOfDayIso,
	listPromoPins,
	promoPinWindow,
	removePromoPin,
	upsertPromoPin
} from '../server/services/feed/promoPins.js';
import { createHomeLatestStore } from '../server/db/homeLatest.js';

test('daily pins run through the next day and weekly pins run Sunday to Saturday, in Eastern time', () => {
	assert.equal(easternStartOfDayIso('2026-12-09'), '2026-12-09T05:00:00.000Z');
	assert.equal(easternStartOfDayIso('2026-07-01'), '2026-07-01T04:00:00.000Z');
	assert.deepEqual(promoPinWindow('daily', '2026-12-09'), {
		slot: '2026-12-09',
		starts_at: '2026-12-09T05:00:00.000Z',
		until: '2026-12-11T04:59:59.999Z'
	});
	assert.deepEqual(promoPinWindow('weekly', '2026-12-10'), {
		slot: '2026-12-06',
		starts_at: '2026-12-06T05:00:00.000Z',
		until: '2026-12-13T04:59:59.999Z'
	});
	assert.equal(promoPinWindow('weekly', '2026-12-12').slot, '2026-12-06');
	assert.equal(promoPinWindow('weekly', '2026-12-13').slot, '2026-12-13');
	assert.equal(promoPinWindow('daily', '2026-02-30'), null);
	assert.equal(promoPinWindow('monthly', '2026-12-09'), null);
});

const NOW = Date.parse('2026-12-07T12:00:00Z');

function memoryQueries(creations) {
	const policy = new Map([['feed.editorial_pins', JSON.stringify({ pins: [{ id: 'challenge-open-x', created_image_id: 1, enabled: true, starts_at: '2026-12-01T05:00:00.000Z', until: '2026-12-30T04:59:59.999Z' }] })]]);
	return {
		get pins() { return JSON.parse(policy.get('feed.editorial_pins')).pins; },
		selectPolicyByKey: { get: async (key) => (policy.has(key) ? { value: policy.get(key) } : undefined) },
		upsertPolicyKey: { run: async (key, value) => { policy.set(key, value); } },
		selectFeedItemsByCreationIds: { all: async (ids) => ids.map((id) => creations[id]).filter(Boolean) }
	};
}

test('pinning a slot replaces its previous creation and leaves other pins alone', async () => {
	const creations = {
		10: { id: 10, title: 'Monday', published: true, file_path: 'a.png', meta: {} },
		11: { id: 11, title: 'Better Monday', published: true, file_path: 'b.png', meta: {} },
		12: { id: 12, title: 'Draft', published: false, file_path: 'c.png', meta: {} },
		13: { id: 13, title: 'Weekly', published: true, file_path: 'd.png', meta: {} }
	};
	const queries = memoryQueries(creations);
	assert.equal((await upsertPromoPin({ nowMs: NOW, queries, kind: 'daily', ymd: '2026-12-07', createdImageId: 10 })).ok, true);
	assert.equal((await upsertPromoPin({ nowMs: NOW, queries, kind: 'daily', ymd: '2026-12-07', createdImageId: 11 })).ok, true);
	const draft = await upsertPromoPin({ nowMs: NOW, queries, kind: 'weekly', ymd: '2026-12-07', createdImageId: 12 });
	assert.equal(draft.ok, false);
	assert.match(draft.error, /Publish/);
	assert.deepEqual(queries.pins.map((pin) => [pin.id, pin.created_image_id]), [['daily-2026-12-07', 11], ['challenge-open-x', 1]]);
	assert.equal(queries.pins[0].show_metadata, false);

	const listed = await listPromoPins(queries, Date.parse('2026-12-08T12:00:00Z'));
	assert.deepEqual(listed.map((pin) => [pin.id, pin.active, pin.creation.title]), [['daily-2026-12-07', true, 'Better Monday']]);

	await queries.upsertPolicyKey.run('feed.editorial_pins', JSON.stringify({ pins: [{ id: 'weekly-2026-12-07', created_image_id: 10, enabled: true, starts_at: '2026-12-07T05:00:00.000Z', until: '2026-12-14T04:59:59.999Z' }, ...queries.pins] }));
	assert.match((await upsertPromoPin({ nowMs: NOW, queries, kind: 'weekly', ymd: '2026-12-20', createdImageId: 11 })).error, /already pinned as the daily/);
	assert.equal((await upsertPromoPin({ nowMs: NOW, queries, kind: 'weekly', ymd: '2026-12-09', createdImageId: 13 })).ok, true);
	assert.deepEqual(queries.pins.filter((pin) => pin.id.startsWith('weekly-')).map((pin) => [pin.id, pin.created_image_id]), [['weekly-2026-12-06', 13]]);

	assert.equal((await upsertPromoPin({ nowMs: NOW, queries, kind: 'daily', ymd: '2026-12-08', createdImageId: 11, replaces: 'daily-2026-12-07' })).ok, true);
	assert.deepEqual(queries.pins.filter((pin) => pin.id.startsWith('daily-')).map((pin) => pin.id), ['daily-2026-12-08']);
	assert.deepEqual(await removePromoPin({ nowMs: NOW, queries, id: 'daily-2026-12-08' }), { ok: true, removed: true });
	assert.equal((await upsertPromoPin({ nowMs: NOW, queries, kind: 'daily', ymd: '2026-12-07', createdImageId: 11 })).ok, true);

	assert.deepEqual(await removePromoPin({ nowMs: NOW, queries, id: 'daily-2026-12-07' }), { ok: true, removed: true });
	assert.equal((await removePromoPin({ nowMs: NOW, queries, id: 'challenge-open-x' })).ok, false);
	assert.deepEqual(queries.pins.map((pin) => pin.id), ['weekly-2026-12-06', 'challenge-open-x']);
});

test('a save drops ended pins, so an ended pin no longer blocks re-pinning its creation', async () => {
	const creations = { 10: { id: 10, title: 'Again', published: true, file_path: 'a.png', meta: {} } };
	const queries = memoryQueries(creations);
	await queries.upsertPolicyKey.run('feed.editorial_pins', JSON.stringify({ pins: [
		{ id: 'daily-2026-12-01', created_image_id: 10, enabled: true, starts_at: '2026-12-01T05:00:00.000Z', until: '2026-12-03T04:59:59.999Z' },
		{ id: 'challenge-winners-old', created_image_id: 2, enabled: true, starts_at: '2026-11-01T04:00:00.000Z', until: '2026-11-08T04:59:59.999Z' },
		{ id: 'open-ended', created_image_id: 3, enabled: true, starts_at: '2026-11-01T04:00:00.000Z' },
		...queries.pins
	] }));
	assert.equal((await upsertPromoPin({ nowMs: NOW, queries, kind: 'daily', ymd: '2026-12-08', createdImageId: 10 })).ok, true);
	assert.deepEqual(queries.pins.map((pin) => pin.id), ['daily-2026-12-08', 'open-ended', 'challenge-open-x']);
});

test('an unpublished creation is published on save, but only after the slot checks pass', async () => {
	const creations = {
		10: { id: 10, title: 'Pinned', published: true, file_path: 'a.png', meta: {} },
		12: { id: 12, title: 'Draft', published: false, file_path: 'c.png', meta: {}, user_id: 7 }
	};
	const queries = memoryQueries(creations);
	const published = [];
	const publish = async (creation) => { published.push(creation.id); return { ok: true }; };
	assert.equal((await upsertPromoPin({ nowMs: NOW, queries, kind: 'daily', ymd: '2026-12-08', createdImageId: 12, publish })).ok, true);
	assert.deepEqual(published, [12]);
	assert.equal(queries.pins[0].id, 'daily-2026-12-08');

	creations[12].published = false;
	const duplicate = await upsertPromoPin({ nowMs: NOW, queries, kind: 'daily', ymd: '2026-12-09', createdImageId: 12, publish });
	assert.equal(duplicate.ok, false);
	assert.deepEqual(published, [12]);

	const refused = await upsertPromoPin({ nowMs: NOW, queries, kind: 'daily', ymd: '2026-12-10', createdImageId: 10, publish: async () => ({ ok: false, error: 'nope' }) });
	assert.equal(refused.ok, true);
	const denied = await upsertPromoPin({ nowMs: NOW, queries, kind: 'weekly', ymd: '2026-12-13', createdImageId: 12, replaces: 'daily-2026-12-08', publish: async () => ({ ok: false, error: 'Only its creator can publish this creation.' }) });
	assert.equal(denied.ok, false);
	assert.match(denied.error, /creator/);
	assert.ok(queries.pins.some((pin) => pin.id === 'daily-2026-12-08'));
});

test('latest creations skip excluded ids', async () => {
	const rows = [
		{ id: 3, published_at: '2026-12-09T00:00:00.000Z', filename: 'c.png', file_path: 'c.png', meta: { media_type: 'image' } },
		{ id: 2, published_at: '2026-12-08T00:00:00.000Z', filename: 'b.png', file_path: 'b.png', meta: { media_type: 'image' } }
	];
	const client = {
		from() {
			const query = new Proxy({}, {
				get(_target, key) {
					if (key === 'then') return (ok, bad) => Promise.resolve({ data: rows, error: null }).then(ok, bad);
					return () => query;
				}
			});
			return query;
		}
	};
	const page = await createHomeLatestStore(client).latestPublished('image', { viewerEnableNsfw: true, excludeIds: new Set([3]) });
	assert.deepEqual(page.rows.map((row) => row.id), [2]);
});
