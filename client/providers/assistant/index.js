import { createAgentTransport } from './httpTransport.js';

export function canUseAssistant(user) {
	return String(user?.profile?.user_name || '').trim().toLowerCase() === 'oceanman';
}

export function assistantChatPath(id) {
	return `/assistant/chat/${encodeURIComponent(id)}`;
}

export function createAssistantProvider({ viewerId, realtime, onChange, transport = createAgentTransport({ viewerId, realtime, onChange }) }) {
	return {
		...transport,
		preload() {},
		syncExternalCache(event) { transport.syncExternalCache?.(event); },
	};
}
