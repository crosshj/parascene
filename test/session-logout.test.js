import test from 'node:test';
import assert from 'node:assert/strict';
import { createSession } from '../client/core/session.js';

test('logout still ends the session when cache cleanup throws', async () => {
	const visits = [];
	globalThis.location = {
		pathname: '/feed',
		search: '',
		hash: '',
		set href(url) { visits.push(url); },
		get href() { return visits.at(-1) || 'http://localhost/feed'; }
	};
	const fetches = [];
	globalThis.fetch = async (url, init) => {
		fetches.push({ url, method: init?.method });
		return { ok: true, status: 200, json: async () => ({}) };
	};
	const session = createSession({
		initialUser: { id: 1 },
		onLogout() { throw new Error('clearCache missing'); }
	});
	await session.logout();
	assert.deepEqual(fetches, [{ url: '/api/auth/logout', method: 'POST' }]);
	assert.deepEqual(visits, ['/auth#login']);
});
