import test from 'node:test';
import assert from 'node:assert/strict';
import { requestJson } from '../client/core/request.js';

function jsonResponse(body, status = 200) {
	return {
		ok: status >= 200 && status < 300,
		status,
		json: async () => body
	};
}

test('identical GETs share one request and a later call runs again', async () => {
	const original = globalThis.fetch;
	let calls = 0;
	globalThis.fetch = () => {
		calls += 1;
		return Promise.resolve(jsonResponse({ ok: true }));
	};
	try {
		const first = requestJson('/api/chat/threads/9/canvases');
		const second = requestJson('/api/chat/threads/9/canvases');
		assert.equal(calls, 1);
		assert.deepEqual(await first, { ok: true });
		assert.deepEqual(await second, { ok: true });
		await requestJson('/api/chat/threads/9/canvases');
		assert.equal(calls, 2);
	} finally {
		globalThis.fetch = original;
	}
});

test('one aborted GET leaves the shared request running', async () => {
	const original = globalThis.fetch;
	let calls = 0;
	let release;
	globalThis.fetch = (_url, { signal } = {}) => {
		calls += 1;
		return new Promise((resolve, reject) => {
			const abort = () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
			if (signal?.aborted) { abort(); return; }
			signal?.addEventListener('abort', abort, { once: true });
			release = () => resolve(jsonResponse({ n: 1 }));
		});
	};
	try {
		const controller = new AbortController();
		const cancelled = requestJson('/api/profile', { signal: controller.signal });
		const kept = requestJson('/api/profile');
		controller.abort();
		await assert.rejects(cancelled, { name: 'AbortError' });
		release();
		assert.deepEqual(await kept, { n: 1 });
		assert.equal(calls, 1);
	} finally {
		globalThis.fetch = original;
	}
});

test('POST requests are not shared', async () => {
	const original = globalThis.fetch;
	let calls = 0;
	globalThis.fetch = async () => {
		calls += 1;
		return jsonResponse({ ok: true });
	};
	try {
		await Promise.all([
			requestJson('/api/chat/dm', { method: 'POST', body: { other_user_id: 1 } }),
			requestJson('/api/chat/dm', { method: 'POST', body: { other_user_id: 1 } })
		]);
		assert.equal(calls, 2);
	} finally {
		globalThis.fetch = original;
	}
});
