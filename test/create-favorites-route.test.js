import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import express from 'express';
import createProfileRoutes from '../server/routes/profile.js';
import { normalizeCreateFavorites } from '../shared/createFavorites.js';

test('create favorites drop temporary urls and extra rows', () => {
	const list = normalizeCreateFavorites([
		{
			id: 'one',
			name: '  Portrait  ',
			output: 'image',
			modelId: 'alpha',
			values: { prompt: 'look', leftover: 'blob:http://local/1', count: 3 },
			media: { image: { urls: ['blob:http://local/a', 'https://cdn.example/a.jpg', 'https://cdn.example/a.jpg'] } },
		},
		{ id: 'one', name: 'Duplicate', output: 'image' },
		{ id: '', name: 'Missing', output: 'image' },
		{ name: 'No id', output: 'audio' },
	]);
	assert.equal(list.length, 1);
	assert.equal(list[0].name, 'Portrait');
	assert.equal(list[0].values.prompt, 'look');
	assert.equal(list[0].values.leftover, '');
	assert.equal(list[0].values.count, undefined);
	assert.deepEqual(list[0].media, { image: { urls: ['https://cdn.example/a.jpg'] } });
});

test('create favorites are saved on the user record', async () => {
	const users = new Map([[7, { id: 7, meta: { enableNsfw: true } }]]);
	const queries = { selectUserById: { async get(id) { return users.get(id); } } };
	const client = {
		from() {
			return {
				update(row) {
					return {
						eq(_column, id) {
							const current = users.get(id);
							users.set(id, { ...current, meta: row.meta });
							return Promise.resolve({ error: null });
						},
					};
				},
			};
		},
	};
	const app = express();
	app.use(express.json());
	let userId = 7;
	app.use((req, _res, next) => {
		if (userId) req.auth = { userId };
		next();
	});
	app.use(createProfileRoutes({ queries, storage: {}, users: { invalidateCache() {} }, client }));
	const server = await new Promise((resolve) => {
		app.listen(0, '127.0.0.1', function listening() { resolve(this); });
	});
	try {
		const port = server.address().port;
		const origin = `http://127.0.0.1:${port}`;
		userId = 0;
		const denied = await fetch(`${origin}/api/profile/create-favorites`);
		assert.equal(denied.status, 401);
		userId = 7;
		const empty = await fetch(`${origin}/api/profile/create-favorites`);
		assert.equal(empty.status, 200);
		assert.deepEqual(await empty.json(), { favorites: [] });
		const saved = await fetch(`${origin}/api/profile/create-favorites`, {
			method: 'PUT',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				favorites: [{
					id: 'portrait',
					name: 'Cinematic portrait',
					output: 'image',
					modelId: 'alpha',
					values: { prompt: 'first look' },
					media: { image: { urls: ['data:image/png;base64,xx', 'https://cdn.example/a.jpg'] } },
				}],
			}),
		});
		assert.equal(saved.status, 200);
		const body = await saved.json();
		assert.equal(body.favorites[0].name, 'Cinematic portrait');
		assert.deepEqual(body.favorites[0].media, { image: { urls: ['https://cdn.example/a.jpg'] } });
		assert.equal(users.get(7).meta.enableNsfw, true);
		const again = await fetch(`${origin}/api/profile/create-favorites`);
		assert.equal((await again.json()).favorites[0].values.prompt, 'first look');
		const bad = await fetch(`${origin}/api/profile/create-favorites`, {
			method: 'PUT',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ favorites: 'nope' }),
		});
		assert.equal(bad.status, 400);
	} finally {
		server.close();
		if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
		await once(server, 'close');
	}
});
