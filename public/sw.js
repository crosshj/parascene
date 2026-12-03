/* Minimal worker: support installation and take control, while keeping all
 * requests online. Activation also drops caches left by the earlier beta prefix. */
self.addEventListener('install', (event) => {
	event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
	event.waitUntil((async () => {
		const staleCaches = (await caches.keys()).filter((name) => name.startsWith('parascene-beta-'));
		await Promise.all(staleCaches.map((name) => caches.delete(name)));
		await self.clients.claim();
	})());
});

// A network pass-through keeps the worker eligible for browser install flows
// without introducing stale or cross-account offline responses.
// Presence is left to the page: the heartbeat and away calls are POST, and the
// online list must not be replayed by this worker or the dots flicker.
self.addEventListener('fetch', (event) => {
	if (event.request.method !== 'GET') return;
	const url = new URL(event.request.url);
	if (url.origin === self.location.origin && url.pathname.startsWith('/api/presence')) return;
	event.respondWith(fetch(event.request));
});
