import test from 'node:test';
import assert from 'node:assert/strict';
import { createQuery } from '../client/core/query.js';

function deferred() {
	let resolve;
	let reject;
	const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
	return { promise, resolve, reject };
}

test('loadIfNeeded waits for a first load that is already running', async () => {
	const gate = deferred();
	let loads = 0;
	const query = createQuery({ key: ['first'], load: () => { loads++; return gate.promise; } });
	const first = query.refresh();
	const joined = query.loadIfNeeded();
	gate.resolve({ messages: [1, 2] });
	assert.deepEqual(await joined, { messages: [1, 2] });
	await first;
	assert.equal(loads, 1);
});

test('loadIfNeeded follows a first load that a forced refresh replaced', async () => {
	const gates = [deferred(), deferred()];
	let loads = 0;
	const query = createQuery({ key: ['replaced'], load: () => gates[loads++].promise });
	void query.refresh();
	const joined = query.loadIfNeeded();
	void query.refresh({ force: true });
	gates[1].resolve('newer');
	gates[0].resolve('older');
	assert.equal(await joined, 'newer');
});

test('loadIfNeeded rejects when the first load it joined fails', async () => {
	const gate = deferred();
	const query = createQuery({ key: ['failed'], load: () => gate.promise });
	void query.refresh().catch(() => undefined);
	const joined = query.loadIfNeeded();
	gate.reject(new Error('offline'));
	await assert.rejects(joined, /offline/);
});
