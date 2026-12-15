export function isActive(request) {
	return ['queued','running','processing'].includes(request?.status);
}

export function createAssistantController({ assistant, sessionId, render, onStart }) {
	let session = null;
	let busy = false;
	let error = '';
	let destroyed = false;
	let loadVersion = 0;
	let reading = 0;
	let loadingOlder = false;

	function update() {
		if (!destroyed) render({ session, busy, error, loadingOlder });
	}

	function merge(next) {
		if (session && next.hasMore && next.messages.length) {
			const first = next.messages[0].id;
			const older = session.messages.filter(m => m.id < first);
			if (session.messages.some(m=>m.id === first)) {
				next.messages = [...older,...next.messages];
				next.hasMore = session.hasMore;
			}
		}
		session = next;
	}

	async function refresh() {
		const version = ++loadVersion;
		try {
			const next = await assistant.getSession(sessionId);
			if (destroyed || version !== loadVersion) return;
			merge(next);
			error = '';
		} catch (failure) {
			if (destroyed || version !== loadVersion) return;
			if ([403,404].includes(failure.status)) session = null;
			error = failure.message;
		}
		update();
	}

	async function run(action, apply) {
		if (busy || destroyed) return false;
		busy = true;
		error = '';
		update();
		try {
			const result = await action();
			if (destroyed) return false;
			loadVersion++;
			apply(result);
			return true;
		} catch (failure) {
			error = failure.message;
			return false;
		} finally {
			busy = false;
			update();
		}
	}

	const unsubscribe = sessionId ? assistant.subscribe(refresh) : null;
	if (sessionId) void refresh();

	return {
		refresh,
		send(body, settings, images) {
			if (isActive(session?.request)) return false;
			return run(() => assistant.sendMessage(session?.id ?? sessionId, body, settings, images), result => {
				const isNew = !sessionId && !session;
				merge(result);
				if (isNew) onStart(result);
			});
		},
		stop() {
			if (!isActive(session?.request) || session.request.canceling) return;
			return run(() => assistant.cancelRequest(sessionId, session.request.id), merge);
		},
		async read(id) {
			if (!session || !assistant.read || reading || id <= session.lastRead || !document.hasFocus()) return;
			const reply = session.messages.findLast(m => m.role==='assistant' && m.id<=id);
			if (!reply || reply.id<=session.lastRead) return;
			reading = reply.id;
			try {
				await assistant.read(session.id,reading);
				if (session) session.lastRead = Math.max(session.lastRead,reading);
			} catch { /* Next visible snapshot retries. */ }
			finally { reading = 0; }
		},
		async older() {
			if (!session?.hasMore || loadingOlder || destroyed) return;
			loadingOlder = true;
			const first = session.messages[0].id;
			try {
				const page = await assistant.page(sessionId,first);
				if (destroyed || session?.messages[0].id !== first) return;
				session.messages.unshift(...page.messages);
				session.hasMore = page.hasMore;
			} catch (failure) { error = failure.message; }
			finally { loadingOlder=false; update(); }
		},
		destroy() {
			destroyed = true;
			unsubscribe?.();
		},
	};
}
