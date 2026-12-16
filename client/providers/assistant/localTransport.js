import { resolveSettings } from './models.js';

const DEFAULT_PROMPT = 'You are a helpful assistant for Parascene.';
const RESPONSE_DELAY_MS = 4500;

export function createLocalAssistantTransport({
	viewerId, storage, now = Date.now, responseDelay = RESPONSE_DELAY_MS,
	id = () => globalThis.crypto.randomUUID(),
} = {}) {
	const key = `parascene.assistant-preview.v1.${viewerId}`;
	const listeners = new Set();
	let timer;
	let destroyed = false;

	function read() {
		storage ??= globalThis.localStorage;
		const saved = storage.getItem(key);
		return saved ? JSON.parse(saved) : [];
	}

	function notify() {
		for (const listener of listeners) listener();
	}

	function schedule(sessions) {
		clearTimeout(timer);
		const next = Math.min(...sessions.filter(({ request }) => request?.status === 'processing').map(({ request }) => request.readyAt));
		if (!destroyed && Number.isFinite(next)) {
			timer = setTimeout(() => { void transact(() => {}).catch(() => notify()); }, Math.max(0, next - now()));
		}
	}

	function transact(operation) {
		const run = () => {
			const saved = read();
			const { sessions, folders } = Array.isArray(saved) ? { sessions: saved, folders: [] } : saved;
			let changed = false;
			const markChanged = () => { changed = true; };
			const time = now();
			for (const session of sessions) {
				const request = session.request;
				if (request?.status !== 'processing' || request.readyAt > time) continue;
				const prompt = session.messages.find(message => message.id === request.messageId);
				const excerpt = prompt.body.length > 180 ? `${prompt.body.slice(0, 180)}…` : prompt.body;
				session.messages.push({
					id: session.messages.length + 1,
					role: 'assistant',
					settings: prompt.settings,
					body: `Demo reply from ${session.setup.modelLabel}. You asked:\n\n${excerpt}`,
					created_at: new Date(time).toISOString(),
				});
				request.status = 'complete';
				markChanged();
			}
			try {
				return operation(sessions, markChanged, time, folders);
			} finally {
				if (changed) storage.setItem(key, JSON.stringify({ sessions, folders }));
				schedule(sessions);
				if (changed) notify();
			}
		};
		// Serialize writes across tabs where Web Locks are available.
		const locks = globalThis.navigator?.locks;
		return locks ? locks.request(key, run) : Promise.resolve().then(run);
	}

	function requireSession(sessions, sessionId) {
		const session = sessions.find(item => item.id === sessionId);
		if (!session) throw new Error('This Agent chat is unavailable.');
		return session;
	}

	return {
		listLibrary() {
			return transact((sessions, _, time, folders) => ({
				folders,
				chats: sessions.map(({ id, title, pinned, archived, folderId, messages }) => ({
					id, title, pinned, archived, folderId, updated: messages.at(-1)?.created_at || '',
				})).reverse().sort((a, b) => b.updated.localeCompare(a.updated)),
			}));
		},
		organize({ type, chatId, folderId, title }) {
			return transact((sessions, changed, time, folders) => {
				const chat = chatId ? requireSession(sessions, chatId) : null;
				const folder = folders.find(item => item.id === folderId);
				if (folderId && !folder) throw new Error('Folder no longer exists.');
				if (['renameFolder', 'deleteFolder'].includes(type) && !folder) throw new Error('Folder no longer exists.');
				const creating = type === 'createFolder' || (type === 'move' && title !== undefined);
				const name = title?.trim();
				if (creating || ['rename', 'renameFolder'].includes(type)) {
					if (!name || name.length > 100) throw new Error('Enter a name of 1–100 characters.');
					if ((creating || !chat) && folders.some(item => item !== folder && item.title.toLowerCase() === name.toLowerCase())) {
						throw new Error('A folder with this name already exists.');
					}
				}
				switch (type) {
					case 'createFolder': folders.push({ id: id(), title: name }); break;
					case 'renameFolder': folder.title = name; break;
					case 'deleteFolder':
						folders.splice(folders.indexOf(folder), 1);
						for (const item of sessions) if (item.folderId === folderId) item.folderId = null;
						break;
					case 'move':
						chat.folderId = creating ? id() : folderId || null;
						if (creating) folders.push({ id: chat.folderId, title: name });
						break;
					case 'rename': chat.title = name; break;
					case 'pin': case 'unpin': chat.pinned = type === 'pin'; break;
					case 'archive': case 'restore': chat.archived = type === 'archive'; break;
					case 'delete': sessions.splice(sessions.indexOf(chat), 1); break;
					default: throw new Error('Unknown Agent action.');
				}
				changed();
			});
		},
		listSessions() {
			return transact(sessions => sessions.map(({ id, title }) => ({ id, title })).reverse());
		},
		getSession(sessionId) {
			return transact(sessions => requireSession(sessions, sessionId));
		},
		sendMessage(sessionId, body, selection) {
			return transact((sessions, changed, time) => {
				const text = body.trim();
				if (!text || text.length > 4000) throw new Error('Enter a message of up to 4,000 characters.');
				const session = sessionId ? requireSession(sessions, sessionId) : {
					id: id(), title: 'New Session',
					setup: { systemPrompt: DEFAULT_PROMPT },
					messages: [], request: null,
				};
				if (session.request?.status === 'processing') throw new Error('A response is already processing.');
				const settings = resolveSettings(selection ?? session.setup);
				Object.assign(session.setup, settings);
				const message = { settings, id: session.messages.length + 1, role: 'user', body: text, created_at: new Date(time).toISOString() };
				if (!session.messages.length) {
					const title = text.replace(/\s+/g, ' ');
					session.title = title.length > 48 ? `${title.slice(0, 47)}…` : title;
				}
				session.messages.push(message);
				session.request = { id: id(), messageId: message.id, status: 'processing', readyAt: time + responseDelay };
				if (!sessionId) sessions.push(session);
				changed();
				return session;
			});
		},
		cancelRequest(sessionId, requestId) {
			return transact((sessions, changed) => {
				const session = requireSession(sessions, sessionId);
				if (session.request?.id === requestId && session.request.status === 'processing') {
					session.request.status = 'canceled';
					changed();
				}
				return session;
			});
		},
		subscribe(listener) {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		syncExternalCache(event) {
			if (event.key === key || event.key === null) notify();
		},
		destroy() {
			destroyed = true;
			clearTimeout(timer);
			listeners.clear();
		},
	};
}
