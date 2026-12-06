function askWorkerToClear() {
	const controller = globalThis.navigator?.serviceWorker?.controller;
	if (!controller) return Promise.resolve();
	return new Promise((resolve) => {
		const channel = new MessageChannel();
		const timer = setTimeout(resolve, 400);
		channel.port1.onmessage = () => {
			clearTimeout(timer);
			resolve();
		};
		try {
			controller.postMessage({ type: 'PARASCENE_CLEAR_DOCUMENTS' }, [channel.port2]);
		} catch {
			clearTimeout(timer);
			resolve();
		}
	});
}

// Saved pages embed their signed-in user. Older workers cannot find them by request mode,
// so also drop every extensionless entry from the page side.
async function deleteCachedDocuments() {
	const store = globalThis.caches;
	if (!store) return;
	try {
		for (const name of await store.keys()) {
			if (!name.startsWith('parascene-')) continue;
			const cache = await store.open(name);
			const requests = await cache.keys();
			await Promise.all(requests.filter((request) => !/\.[a-z0-9]+$/i.test(new URL(request.url).pathname)).map((request) => cache.delete(request)));
		}
	} catch {
		// Cache Storage can be unavailable.
	}
}

export function clearCachedDocuments() {
	return Promise.all([askWorkerToClear(), deleteCachedDocuments()]).then(() => undefined);
}
