import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import createAdminUsersRoutes from '../server/routes/adminUsers.js';

const users = [
	{ id: 2, email: 'low@example.com', role: 'consumer', created_at: '2026-01-02T00:00:00.000Z', last_active_at: '2026-12-01T00:00:00.000Z', meta: {} },
	{ id: 4, email: 'none@example.com', role: 'consumer', created_at: '2026-01-04T00:00:00.000Z', last_active_at: '2026-12-02T00:00:00.000Z', meta: {} },
	{ id: 3, email: 'high@example.com', role: 'consumer', created_at: '2026-01-03T00:00:00.000Z', last_active_at: '2026-12-03T00:00:00.000Z', meta: {} },
	{ id: 9, email: 'admin@example.com', role: 'admin', created_at: '2026-01-01T00:00:00.000Z', last_active_at: '2026-12-09T00:00:00.000Z', meta: {} }
];
const credits = [
	{ user_id: 2, balance: 1.5 },
	{ user_id: 3, balance: 10 },
	{ user_id: 9, balance: 99 }
];
const sessions = [
	{ user_id: 4, created_at: '2026-11-01T00:00:00.000Z' },
	{ user_id: 4, created_at: '2026-12-10T16:00:00.000Z' }
];
const pulseDays = [];

function rowsFor(table, ids) {
	const allowed = new Set((ids || []).map(Number));
	if (table === 'prsn_user_credits') return credits.filter((row) => allowed.has(Number(row.user_id)));
	if (table === 'prsn_sessions') return sessions.filter((row) => allowed.has(Number(row.user_id)));
	if (table === 'prsn_visit_pulse_days') return pulseDays;
	return [...allowed].map((id) => ({ user_id: id, user_name: `user${id}` }));
}

function client() {
	return {
		from(table) {
			const state = { ids: null };
			const query = {
				select() { return query; },
				order() {
					if (table === 'prsn_users') return Promise.resolve({ data: users, error: null });
					return query;
				},
				gte() { return query; },
				range(start, end) {
					return Promise.resolve({ data: rowsFor(table, state.ids).slice(start, end + 1), error: null });
				},
				in(_column, ids) {
					state.ids = ids;
					return query;
				},
				then(resolve, reject) {
					return Promise.resolve({ data: rowsFor(table, state.ids), error: null }).then(resolve, reject);
				}
			};
			return query;
		}
	};
}

async function list(query) {
	const app = express();
	app.use((req, _res, next) => { req.auth = { userId: 1 }; next(); });
	app.use(createAdminUsersRoutes({
		client: client(),
		users: { byId: async () => ({ id: 1, role: 'admin' }) }
	}));
	const server = await new Promise((resolve) => {
		const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
	});
	try {
		const { port } = server.address();
		const response = await fetch(`http://127.0.0.1:${port}/api/admin/users?${query}`);
		assert.equal(response.status, 200);
		return response.json();
	} finally {
		await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
	}
}

test('credits sort the full active list before the page is cut', async () => {
	const descending = await list('segment=active&sort_by=credits&sort_dir=desc&limit=2');
	assert.equal(descending.total, 3);
	assert.deepEqual(descending.items.map((user) => [user.id, user.credits]), [[3, 10], [2, 1.5]]);

	const ascending = await list('segment=active&sort_by=credits&sort_dir=asc&limit=2');
	assert.deepEqual(ascending.items.map((user) => [user.id, user.credits]), [[4, 0], [2, 1.5]]);

	const secondPage = await list('segment=active&sort_by=credits&sort_dir=desc&limit=2&offset=2');
	assert.deepEqual(secondPage.items.map((user) => [user.id, user.credits]), [[4, 0]]);
});

test('last active is the later of the stored activity and the latest login', async () => {
	const body = await list('segment=active&sort_by=last_active_at&sort_dir=desc&limit=1');
	assert.equal(body.items[0].id, 4);
	assert.equal(body.items[0].last_active_at, '2026-12-10T16:00:00.000Z');
	assert.equal(body.items[0].logged_in_at, undefined);
});

test('a later signed-in visit beats an older login session', async () => {
	pulseDays.push({
		day: '2026-12-10',
		details: { visitors: [{ user_id: 2, ranges: [['2026-12-10T18:00:00.000Z', '2026-12-10T21:32:45.515Z']] }] }
	});
	try {
		const body = await list('segment=active&sort_by=last_active_at&sort_dir=desc&limit=2');
		assert.deepEqual(body.items.map((user) => [user.id, user.last_active_at]), [
			[2, '2026-12-10T21:32:45.515Z'],
			[4, '2026-12-10T16:00:00.000Z']
		]);
	} finally {
		pulseDays.length = 0;
	}
});

test('a signed-in visit older than the live window still counts', async () => {
	pulseDays.push({
		day: '2026-12-04',
		details: { visitors: [{ user_id: 2, ranges: [['2026-12-04T12:00:00.000Z', '2026-12-04T18:00:00.000Z']] }] }
	});
	try {
		const body = await list('segment=active&sort_by=last_active_at&sort_dir=desc&limit=3');
		assert.deepEqual(body.items.map((user) => [user.id, user.last_active_at]), [
			[4, '2026-12-10T16:00:00.000Z'],
			[2, '2026-12-04T18:00:00.000Z'],
			[3, '2026-12-03T00:00:00.000Z']
		]);
	} finally {
		pulseDays.length = 0;
	}
});
