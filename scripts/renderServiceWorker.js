export function renderServiceWorker({ version, shell }) {
	const cache = `parascene-shell-${version}`;
	return `/* Generated for ${cache}. The build rewrites this file when the shell changes. */
const CACHE = ${JSON.stringify(cache)};
const SHELL = ${JSON.stringify(shell)};

self.addEventListener('install', (event) => {
	event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
	event.waitUntil((async () => {
		const keys = await caches.keys();
		await Promise.all(keys.filter((key) => key.startsWith('parascene-') && key !== CACHE).map((key) => caches.delete(key)));
		await self.clients.claim();
	})());
});

function isShell(url) {
	return SHELL.includes(url.pathname);
}

async function openCache() {
	return caches.open(CACHE);
}

async function stored(request) {
	if (request.cache === 'reload') return null;
	return (await openCache()).match(request);
}

async function remember(request, response) {
	if (!response || !response.ok || response.redirected || response.type === 'opaque') return;
	await (await openCache()).put(request, response.clone());
}

function isDocument(response) {
	if (!response?.ok || response.redirected || response.type === 'opaqueredirect') return false;
	return (response.headers.get('content-type') || '').includes('text/html');
}

async function fromNetwork(request, keep) {
	const response = await fetch(request);
	if (keep(response)) await remember(request, response);
	return response;
}

async function document(request) {
	try {
		return await fromNetwork(request, isDocument);
	} catch {
		const fallback = await (await openCache()).match(request);
		if (fallback) return fallback;
		return Response.error();
	}
}

async function respond(request, keep) {
	const hit = await stored(request);
	if (hit) return hit;
	try {
		return await fromNetwork(request, keep);
	} catch (error) {
		const fallback = await (await openCache()).match(request);
		if (fallback) return fallback;
		throw error;
	}
}

self.addEventListener('fetch', (event) => {
	const request = event.request;
	if (request.method !== 'GET') return;
	const url = new URL(request.url);
	if (url.origin !== self.location.origin) return;
	if (request.mode === 'navigate') {
		event.respondWith(document(request));
		return;
	}
	if (isShell(url)) event.respondWith(respond(request, () => true));
});

async function clearDocuments() {
	const cache = await openCache();
	const keys = await cache.keys();
	await Promise.all(keys.filter((request) => !SHELL.includes(new URL(request.url).pathname)).map((request) => cache.delete(request)));
}

self.addEventListener('message', (event) => {
	const type = event.data && event.data.type;
	if (type === 'PARASCENE_CLEAR_DOCUMENTS') {
		event.waitUntil(clearDocuments().then(() => {
			if (event.ports[0]) event.ports[0].postMessage({ ok: true });
		}));
		return;
	}
	if (type === 'PRSN_SW_INVALIDATE' && event.data.all === true) {
		event.waitUntil(caches.delete(CACHE));
	}
});
`;
}
