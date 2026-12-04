export class ApiError extends Error {
	constructor(message, { status = 0, data = null, cause } = {}) {
		super(message, { cause });
		this.name = 'ApiError';
		this.status = status;
		this.data = data;
	}
}

const inflightGets = new Map();

function abortError() {
	const error = new Error('The operation was aborted');
	error.name = 'AbortError';
	return error;
}

function getShareKey(path, method, headers, credentials) {
	if (method !== 'GET' && method !== 'HEAD') return null;
	const names = Object.keys(headers).sort();
	const headerKey = names.map((name) => `${name}:${headers[name]}`).join('\n');
	return `${method}\n${credentials}\n${headerKey}\n${path}`;
}

// One network call for every identical GET that is still running.
// A caller that aborts drops out; the call continues while anyone else is waiting.
function shareGet(key, signal, start) {
	if (signal?.aborted) return Promise.reject(abortError());
	let flight = inflightGets.get(key);
	if (!flight) {
		const controller = new AbortController();
		let waiters = 0;
		let started;
		try { started = start(controller.signal); }
		catch (error) { started = Promise.reject(error); }
		const promise = Promise.resolve(started)
			.then(
				(value) => ({ ok: true, value }),
				(error) => ({ ok: false, error })
			)
			.finally(() => {
				if (inflightGets.get(key)?.promise === promise) inflightGets.delete(key);
			});
		flight = {
			promise,
			add() { waiters += 1; },
			drop() {
				waiters -= 1;
				if (waiters <= 0) controller.abort();
			}
		};
		inflightGets.set(key, flight);
	}
	flight.add();
	let settled = false;
	let onAbort = null;
	function finish() {
		if (settled) return;
		settled = true;
		if (onAbort) signal?.removeEventListener('abort', onAbort);
		flight.drop();
	}
	return new Promise((resolve, reject) => {
		onAbort = () => {
			finish();
			reject(abortError());
		};
		if (signal) signal.addEventListener('abort', onAbort, { once: true });
		flight.promise.then((result) => {
			if (settled) return;
			finish();
			if (!result.ok) reject(result.error);
			else resolve(result.value);
		});
	});
}

async function fetchJson(path, { method, body, signal, headers, credentials }) {
	let response;
	try {
		response = await fetch(path, {
			method,
			credentials,
			cache: 'no-store',
			signal,
			headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers },
			...(body === undefined ? {} : { body: JSON.stringify(body) })
		});
	} catch (cause) {
		if (cause?.name === 'AbortError') throw cause;
		throw new ApiError('Unable to reach Parascene. Check your connection and try again.', { cause });
	}
	const data = await response.json().catch(() => null);
	if (!response.ok) {
		const message = data?.message || data?.error || `Request failed (${response.status})`;
		throw new ApiError(message, { status: response.status, data });
	}
	return data;
}

export async function requestJson(path, { method = 'GET', body, signal, headers = {}, credentials = 'include' } = {}) {
	const key = body === undefined ? getShareKey(path, method, headers, credentials) : null;
	if (!key) return fetchJson(path, { method, body, signal, headers, credentials });
	return shareGet(key, signal, (sharedSignal) => fetchJson(path, { method, body, signal: sharedSignal, headers, credentials }));
}
