import http from 'node:http';
import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { clearSessionCookie, setSessionCookie } from '../server/routes/utils/session.js';

async function cookiesFor(host, action) {
	const app = express();
	app.post('/session', (req, res) => {
		action(res, req);
		res.end();
	});
	const server = await new Promise((resolve) => {
		const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
	});
	try {
		const { port } = server.address();
		return await new Promise((resolve, reject) => {
			const req = http.request({ hostname: '127.0.0.1', port, path: '/session', method: 'POST', headers: { host } }, (res) => {
				const cookies = res.headers['set-cookie'] || [];
				res.resume();
				res.on('end', () => resolve(cookies));
			});
			req.on('error', reject);
			req.end();
		});
	} finally {
		await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
	}
}

test('logout expires the session cookie instead of renewing it', async () => {
	const cleared = await cookiesFor('beta.parascene.com', clearSessionCookie);
	assert.ok(cleared.length >= 2);
	assert.ok(cleared.every((cookie) => cookie.startsWith('ps_session=')));
	assert.ok(cleared.every((cookie) => cookie.includes('Expires=Thu, 01 Jan 1970 00:00:00 GMT')));
	assert.equal(cleared.some((cookie) => /Max-Age=[1-9]/.test(cookie)), false);
	assert.equal(cleared.some((cookie) => cookie.includes('Domain=.parascene.com')), true);
	assert.equal(cleared.some((cookie) => !cookie.includes('Domain=')), true);

	const issued = await cookiesFor('beta.parascene.com', (res, req) => setSessionCookie(res, 'token', req));
	assert.equal(issued.length, 1);
	assert.match(issued[0], /Max-Age=604800/);
	assert.match(issued[0], /Domain=\.parascene\.com/);
});
