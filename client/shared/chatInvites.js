/**
 * Private-channel /invite commands, matching the previous chat composer.
 * `/invite` copies a join link. `/invite @name` sends that invite in a DM.
 */

const USERNAME = /^[a-z0-9][a-z0-9_]{2,23}$/;

export function parseInviteRecipients(raw) {
	const text = String(raw || '').trim();
	if (!text) return [];
	const out = [];
	for (const token of text.split(/[\s,]+/)) {
		const name = String(token || '').trim().replace(/^@/, '').trim().toLowerCase();
		if (USERNAME.test(name)) out.push({ user_name: name });
	}
	return out;
}

export function parseInviteCommand(text) {
	const value = String(text || '').trim();
	const dm = value.match(/^\/invite\s+(.+)$/i);
	if (dm) return { kind: 'dm', recipients: parseInviteRecipients(dm[1] || '') };
	if (/^\/invite$/i.test(value)) return { kind: 'link' };
	return null;
}

export function inviteTokenFromHash(hash) {
	const match = String(hash || '').match(/(?:^#|[?&])ci=([^&]+)/i);
	if (!match) return '';
	try {
		return decodeURIComponent(match[1] || '').trim();
	} catch {
		return String(match[1] || '').trim();
	}
}

export function privateChannelPath(threadId) {
	const id = Number(threadId);
	if (!Number.isFinite(id) || id <= 0) return '';
	return `/chat/t/${encodeURIComponent(String(id))}`;
}

export function isPrivateChannelThread(thread) {
	return thread?.type === 'channel' && String(thread.visibility || '').trim().toLowerCase() === 'private';
}
