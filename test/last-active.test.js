import http from 'node:http';
import test from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import express from 'express';
import cookieParser from 'cookie-parser';
import { createUsersStore } from '../server/db/users.js';
import { createAuthRoutes } from '../server/routes/auth.js';
import { createLastActiveMiddleware } from '../server/routes/middleware/lastActive.js';

const GAP_MS = 15 * 60 * 1000;

function usersClient(updates) {
	return {
		from(table) {
			assert.equal(table, 'prsn_users');
			const query = {
				update(payload) {
					query.payload = payload;
					return query;
				},
				eq(column, value) {
					query.eq = [column, value];
					return query;
				},
				or(filter) {
					updates.push({ payload: query.payload, eq: query.eq, or: filter });
					return Promise.resolve({ error: null });
				}
			};
			return query;
		}
	};
}

test('a signed-in request stamps last active, then waits 15 minutes', async () => {
	const updates = [];
	const users = createUsersStore(usersClient(updates));
	const now = Date.parse('2026-12-10T15:00:00.000Z');
	assert.equal(await users.touchLastActive(7, now), true);
	assert.equal(await users.touchLastActive(7, now + 60_000), false);
	assert.equal(updates.length, 1);
	assert.equal(updates[0].payload.last_active_at, '2026-12-10T15:00:00.000Z');
	assert.deepEqual(updates[0].eq, ['id', 7]);
	assert.equal(updates[0].or, 'last_active_at.is.null,last_active_at.lt."2026-12-10T14:45:00.000Z"');
	assert.equal(await users.touchLastActive(7, now + GAP_MS), true);
	assert.equal(updates.length, 2);
	assert.equal(updates[1].payload.last_active_at, '2026-12-10T15:15:00.000Z');
});

test('a failed stamp can be retried immediately', async () => {
	const updates = [];
	let fail = true;
	const users = createUsersStore({
		from() {
			const query = {
				update(payload) { query.payload = payload; return query; },
				eq() { return query; },
				or() {
					updates.push(query.payload);
					const error = fail ? new Error('down') : null;
					fail = false;
					return Promise.resolve({ error });
				}
			};
			return query;
		}
	});
	await assert.rejects(() => users.touchLastActive(7, 1_000), /down/);
	assert.equal(await users.touchLastActive(7, 1_000), true);
	assert.equal(updates.length, 2);
});

test('the request continues while last active is still writing', async () => {
	let release;
	const gate = new Promise((resolve) => { release = resolve; });
	let touches = 0;
	const middleware = createLastActiveMiddleware({
		touchLastActive() { touches += 1; return gate; }
	});
	let continued = false;
	middleware({ auth: { userId: 7 } }, {}, () => { continued = true; });
	assert.equal(continued, true);
	assert.equal(touches, 1);
	middleware({ auth: null }, {}, () => {});
	middleware({ auth: { userId: 7, apiKeyAuth: true } }, {}, () => {});
	middleware({ auth: { userId: 7, integrationAccess: true } }, {}, () => {});
	assert.equal(touches, 1);
	release();
	await gate;
});

test('login stamps last active and a bad password does not', async () => {
	process.env.SESSION_SECRET ||= 'last-active-test-secret';
	const touches = [];
	const password = bcrypt.hashSync('password1', 4);
	const user = {
		id: 7,
		email: 'giant@example.com',
		password_hash: password,
		role: 'consumer',
		created_at: '2026-01-01T00:00:00.000Z',
		last_active_at: '2026-12-05T00:00:00.000Z',
		meta: {}
	};
	const app = express();
	app.use(express.json());
	app.use(cookieParser());
	app.use(createAuthRoutes({
		users: {
			byEmail: async () => user,
			byUsername: async () => null,
			profileByUserId: async () => ({ user_name: 'friendlygiant106307' }),
			touchLastActive: async (id) => { touches.push(id); }
		},
		sessions: { create: async () => {} }
	}));
	const server = await new Promise((resolve) => {
		const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
	});
	try {
		const { port } = server.address();
		const post = (body) => new Promise((resolve, reject) => {
			const req = http.request({
				hostname: '127.0.0.1',
				port,
				path: '/api/auth/login',
				method: 'POST',
				headers: { 'content-type': 'application/json' }
			}, (res) => {
				const chunks = [];
				res.on('data', (chunk) => chunks.push(chunk));
				res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(Buffer.concat(chunks).toString() || '{}') }));
			});
			req.on('error', reject);
			req.end(JSON.stringify(body));
		});
		const denied = await post({ email: 'giant@example.com', password: 'nope' });
		assert.equal(denied.status, 401);
		assert.deepEqual(touches, []);
		const ok = await post({ email: 'giant@example.com', password: 'password1' });
		assert.equal(ok.status, 200);
		assert.equal(ok.body.authenticated, true);
		assert.deepEqual(touches, [7]);
		assert.ok(Date.now() - Date.parse(ok.body.user.last_active_at) < 60_000);
	} finally {
		await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
	}
});
