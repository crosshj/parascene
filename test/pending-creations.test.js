import assert from 'node:assert/strict';
import test from 'node:test';
import { creationCardMarkup } from '../client/shared/creationGrid.js';
import { creationCanCheckProviderStatus, creationGpuWaitLabel } from '../client/shared/creationGpuWait.js';
import { createPendingCreationsStore } from '../client/providers/creations/pending.js';

function installSession() {
	const store = new Map();
	globalThis.sessionStorage = {
		getItem: (key) => (store.has(key) ? store.get(key) : null),
		setItem: (key, value) => { store.set(key, String(value)); },
		removeItem: (key) => { store.delete(key); }
	};
}

test('an in-flight server row hides the placeholder without forgetting the optimistic wait', () => {
	installSession();
	const pending = createPendingCreationsStore('viewer');
	sessionStorage.setItem(pending.key, JSON.stringify([{
		id: 41,
		status: 'creating',
		created_at: new Date().toISOString(),
		creation_token: 'crt_test',
		placeholder_id: 'pending-1'
	}]));
	const visible = pending.reconcile([{ id: 41, status: 'creating', meta: { creation_token: 'crt_test' } }]);
	assert.deepEqual(visible, []);
	assert.equal(pending.read().length, 1);
	const afterFinish = pending.reconcile([{ id: 41, status: 'completed', meta: { creation_token: 'crt_test' } }]);
	assert.deepEqual(afterFinish, []);
	assert.equal(pending.read().length, 0);
});

test('a stand-in image file stays a status tile until the real file exists', () => {
	const standIn = creationCardMarkup({
		id: 41,
		status: 'completed',
		filename: 'creating_8_1.png',
		url: '/api/creations/media/creating_8_1.png?creation_id=41',
		thumbnail_url: '/api/creations/media/creating_8_1.png?creation_id=41&variant=thumbnail',
		meta: { creation_token: 'crt_test' },
	});
	assert.match(standIn, /GENERATING…/);
	assert.match(standIn, /data-bg-url=""/);
	assert.match(standIn, /data-creation-token="crt_test"/);
	assert.doesNotMatch(standIn, /creating_8_1/);
	const ready = creationCardMarkup({ id: 41, status: 'completed', filename: 'done.png', url: '/api/creations/media/done.png?creation_id=41', meta: { creation_token: 'crt_test' } });
	assert.match(ready, /data-bg-url="\/api\/creations\/media\/done\.png\?creation_id=41&amp;variant=thumbnail"/);
	assert.doesNotMatch(ready, /GENERATING/);
});

test('a generating card keeps its icon through a queued blip', async () => {
	const item = { id: 70, status: 'creating', meta: { creation_token: 'crt_hold' } };
	assert.match(creationCardMarkup(item), /GENERATING/);
	assert.match(creationCardMarkup({ ...item, status: 'queued' }), /GENERATING/);
	assert.doesNotMatch(creationCardMarkup({ ...item, status: 'queued', __optimistic: true }), />QUEUED</);
	await new Promise((resolve) => setTimeout(resolve, 800));
	assert.match(creationCardMarkup({ ...item, status: 'queued' }), />QUEUED</);
	assert.match(creationCardMarkup(item), /GENERATING/);
	const fresh = { id: 71, status: 'pending', meta: { creation_token: 'crt_up' } };
	assert.match(creationCardMarkup(fresh), />QUEUED</);
	assert.match(creationCardMarkup({ ...fresh, status: 'creating' }), /GENERATING/);
});

test('queued is the optimistic wait and generating starts once the server row is creating', () => {
	const optimistic = creationCardMarkup({ id: 41, status: 'creating', __optimistic: true, creation_token: 'crt_test' });
	const confirmed = creationCardMarkup({ id: 41, status: 'creating', meta: { creation_token: 'crt_test' } });
	assert.match(optimistic, />QUEUED</);
	assert.doesNotMatch(optimistic, /GENERATING/);
	assert.match(confirmed, /GENERATING…/);
	assert.doesNotMatch(confirmed, />QUEUED</);
	assert.equal(creationGpuWaitLabel('creating'), 'Generating…');
	assert.equal(creationGpuWaitLabel('pending'), 'QUEUED');
});

test('a timed-out creation shows the timeout state on the grid', () => {
	const failed = creationCardMarkup({
		id: 9,
		status: 'failed',
		meta: { error_code: 'timeout' },
	});
	const stillRunning = creationCardMarkup({
		id: 10,
		status: 'processing',
		meta: { timeout_at: '2020-01-01T00:00:00.000Z' },
	});
	const messageOnly = creationCardMarkup({
		id: 11,
		status: 'failed',
		meta: { error: 'Timed out waiting for generation to finish.' },
	});
	const clockThenFailed = creationCardMarkup({
		id: 12,
		status: 'failed',
		meta: { timeout_at: '2020-01-01T00:00:00.000Z', error_code: 'provider_error' },
	});
	const plainFailed = creationCardMarkup({
		id: 13,
		status: 'failed',
		meta: { error_code: 'provider_error', error: 'Server is not active' },
	});
	for (const markup of [failed, stillRunning, messageOnly, clockThenFailed]) {
		assert.match(markup, /creation-grid__status is-timeout/);
		assert.match(markup, /TIMED OUT/);
		assert.doesNotMatch(markup, />FAILED</);
		assert.doesNotMatch(markup, /route-media-wait/);
	}
	assert.match(plainFailed, />FAILED</);
	assert.doesNotMatch(plainFailed, /TIMED OUT/);
	assert.doesNotMatch(stillRunning, /GENERATING/);
});

test('an owner can check a queued Blue job before the display timeout', () => {
	const meta = { provider_async: true, provider_job_id: 'blue-job' };
	assert.equal(creationCanCheckProviderStatus('queued', meta), true);
	assert.equal(creationCanCheckProviderStatus('processing', meta), true);
	assert.equal(creationCanCheckProviderStatus('completed', meta), false);
	assert.equal(creationCanCheckProviderStatus('queued', { provider_async: true }), false);
	assert.equal(creationCanCheckProviderStatus('failed', { error_code: 'timeout', provider_job_id: 'blue-job' }), true);
});
