export function clearCachedDocuments() {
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
