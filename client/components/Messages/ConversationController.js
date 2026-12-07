import { encryptThreadText } from '../../providers/threads/private.js';
import { plainTextReplyPreview } from '../../shared.js';
import { syncChatComposerSuggestCaches } from '../../shared/chatComposerSuggestCaches.js';
import { isPrivateChannelThread, parseInviteCommand, privateChannelPath } from '../../shared/chatInvites.js';

function dmOpenRequest(slug, viewerId) {
	if (slug === 'self') return { otherUserId: Number(viewerId) };
	const forcedId = /^id-(\d+)$/.exec(slug);
	if (forcedId) return { otherUserId: Number(forcedId[1]) };
	const name = /^[a-z0-9][a-z0-9_]{2,23}$/i.test(slug) ? slug : '';
	const id = /^\d+$/.test(slug) ? Number(slug) : 0;
	if (name && id) return { otherUserName: name, otherUserId: id };
	if (id) return { otherUserId: id };
	return { otherUserName: slug };
}

function findThread(inbox, route, viewerId) {
	const rows = inbox?.threads || [];
	if (route.kind === 'channel') {
		return rows.find((row) => row.type === 'channel' && (route.threadId
			? Number(row.id) === Number(route.threadId)
			: row.channel_slug === route.slug)) || null;
	}
	const slug = String(route.slug || '');
	const dms = rows.filter((row) => row.type === 'dm');
	if (slug === 'self') return dms.find((row) => Number(row.other_user_id) === Number(viewerId)) || null;
	const forcedId = /^id-(\d+)$/.exec(slug);
	if (forcedId) return dms.find((row) => String(row.other_user_id) === forcedId[1]) || null;
	const byName = /^[a-z0-9][a-z0-9_]{2,23}$/i.test(slug)
		? dms.find((row) => row.other_user?.user_name?.toLowerCase() === slug.toLowerCase())
		: null;
	if (byName) return byName;
	if (/^\d+$/.test(slug)) return dms.find((row) => String(row.other_user_id) === slug) || null;
	return dms.find((row) => row.other_user?.user_name?.toLowerCase() === slug.toLowerCase()) || null;
}

export function createConversationController({ view, provider, route, viewerId, getViewer = () => null, onUnauthorized, onNavigate }) {
	const abort = new AbortController();
	let destroyed = false;
	let lease = null;
	let unsubscribe = null;
	let thread = null;
	let inbox = null;
	let loadingOlder = false;
	let lastData = null;
	let lastRead = 0;
	let readTarget = 0;
	let reading = false;
	let jumping = false;
	const outgoing = new Map();
	const confirmed = new Map();
	const reacting = new Set();
	function syncSuggestCaches(messages) {
		if (destroyed) return;
		syncChatComposerSuggestCaches({ thread, inbox, messages });
	}
	function render() {
		if (!destroyed && lease?.query.data) {
			const messages = [
				...lease.query.data.messages.map((message) =>
					confirmed.has(String(message.id))
						? { ...message, clientKey: confirmed.get(String(message.id)).clientKey, created_at: confirmed.get(String(message.id)).created_at }
						: message
				),
				...outgoing.values(),
			];
			const data = lease.query.data;
			view.render({
				...data,
				viewerIsAdmin: provider.query.data?.viewerIsAdmin === true,
				viewerCanPinMessages: provider.query.data?.viewerCanPinMessages === true,
				channelPinEligible: thread?.type === 'channel' && thread?.channel_slug !== 'challenges',
				pinnedMessageId: data.pinned_message_id ?? null,
				pinnedMessage: data.pinned_message ?? null,
				editable: thread?.channel_slug !== 'challenges',
				messages,
			});
			syncSuggestCaches(messages);
		}
	}
	function error(reason) {
		if (destroyed || reason?.name === 'AbortError') return;
		if (reason?.status === 401) return onUnauthorized?.();
		view.setStatus({ error: reason });
	}
	async function refresh() {
		if (lease) await lease.query.refresh().catch(error);
		else await start();
	}
	async function start() {
		view.setStatus({ isLoading: true });
		try {
			let nextInbox = provider.query.data;
			if (nextInbox) { if (provider.query.isStale()) void provider.query.refresh().catch(() => undefined); }
			else nextInbox = await provider.query.loadIfNeeded();
			if (destroyed) return;
			thread = findThread(nextInbox, route, viewerId);
			if (!thread) {
				nextInbox = await provider.query.refresh({ force: true });
				if (destroyed) return;
				thread = findThread(nextInbox, route, viewerId);
			}
			if (!thread && route.kind === 'channel' && !route.threadId) {
				const opened = await provider.ensurePublicChannel(route.slug, { signal: abort.signal });
				if (destroyed) return;
				thread = findThread(provider.query.data, route, viewerId) || opened;
				nextInbox = provider.query.data || nextInbox;
			}
			if (!thread && route.kind === 'dm') {
				const opened = await provider.ensureDm(dmOpenRequest(route.slug, viewerId), { signal: abort.signal });
				if (destroyed) return;
				thread = provider.query.data?.threads?.find((row) => Number(row.id) === Number(opened?.id)) || opened;
				nextInbox = provider.query.data || nextInbox;
			}
			if (!thread) throw new Error('This conversation is not in your thread list yet.');
			inbox = nextInbox;
			view.setThread?.(thread, inbox);
			syncSuggestCaches([]);
			lastRead = Number(thread.last_read_message_id) || 0;
			view.setUnreadBoundary?.(lastRead);
			lease = provider.acquireMessages(thread.id, { persist: thread.type === 'channel' && thread.visibility !== 'private' });
			unsubscribe = lease.query.subscribe((snapshot) => {
				if (destroyed) return;
				if (snapshot.error?.status === 401) return onUnauthorized?.();
				if (snapshot.data && snapshot.data !== lastData) { lastData = snapshot.data; render(); void view.refreshChrome?.(); }
				view.setStatus(snapshot);
				view.setReady?.(!!snapshot.data && !snapshot.error);
			});
			const incoming = Number(thread.last_message?.id) || 0;
			const have = Math.max(0, ...(lease.query.data?.messages || []).map((row) => Number(row.id) || 0));
			const state = lease.query.getSnapshot?.() || {};
			// The inbox warm already has this message, or is fetching it. Joining that
			// fetch avoids a second load; a finished warm is already on screen.
			if (!state.data || state.isLoading || state.isRefreshing || have < incoming) void lease.query.refresh().catch(error);
		} catch (reason) { error(reason); }
	}
	async function markRead(messageId) {
		if (destroyed || !thread || messageId <= lastRead) return;
		readTarget = Math.max(readTarget, messageId);
		if (reading) return;
		reading = true;
		try {
			while (!destroyed && readTarget > lastRead) {
				const response = await provider.markRead(thread.id, readTarget, { signal: abort.signal });
				lastRead = Math.max(lastRead, Number(response.last_read_message_id));
				view.clearUnread?.(lastRead);
			}
		} catch (reason) { if (reason?.status === 401) onUnauthorized?.(); }
		finally { reading = false; }
	}
	async function deliver(record) {
		if (destroyed || record.delivery.status === 'pending') return;
		record.delivery = { status: 'pending' }; render();
		try {
			const message = await provider.send(thread, record.body, record.meta?.reply);
			if (destroyed) return;
			outgoing.delete(record.id);
			confirmed.set(String(message.id), { clientKey: record.clientKey, created_at: record.created_at });
			const data = lease.query.data;
			lease.query.setData({ ...data, messages: [...data.messages.filter((row) => String(row.id) !== String(message.id)), message].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at) || Number(a.id) - Number(b.id)) });
		} catch (reason) {
			if (destroyed) return;
			record.delivery = { status: 'failed', error: reason.message || 'Could not send.' }; render();
			if (reason.status === 401) onUnauthorized?.();
		}
	}
	function notice(message, tone = 'error') {
		if (!destroyed) view.showNotice?.(message, tone);
	}
	async function copyInviteUrl(inviteUrl) {
		if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
			try {
				await navigator.clipboard.writeText(inviteUrl);
				return true;
			} catch { /* The link stays visible when the clipboard is blocked. */ }
		}
		return false;
	}
	async function runInvite(raw) {
		if (destroyed) return;
		const command = parseInviteCommand(raw);
		if (!command) return;
		try {
			const threadId = Number(thread?.id);
			if (!Number.isFinite(threadId) || threadId <= 0) throw new Error('Open a channel first.');
			if (command.kind === 'dm') {
				if (!isPrivateChannelThread(thread)) throw new Error('DM invites are only for private channels.');
				if (!command.recipients.length) throw new Error('Add at least one @username.');
				const data = await provider.api.sendChannelInviteDm(threadId, command.recipients, { signal: abort.signal });
				if (destroyed) return;
				const sentCount = Number(data?.sent_count) || 0;
				const alreadyJoined = Array.isArray(data?.already_joined)
					? data.already_joined.map((item) => String(item || '').trim()).filter(Boolean)
					: [];
				notice(alreadyJoined.length ? `Already joined: ${alreadyJoined.join(', ')}` : '', 'error');
				if (sentCount > 0) await refresh();
				return;
			}
			if (!isPrivateChannelThread(thread)) throw new Error('Invites are only for private channels.');
			const data = await provider.api.createChannelInvite(threadId, { signal: abort.signal });
			if (destroyed) return;
			const inviteUrl = typeof data?.invite_url === 'string' ? data.invite_url.trim() : '';
			if (!inviteUrl) throw new Error('Invite created, but URL was missing.');
			const copied = await copyInviteUrl(inviteUrl);
			if (destroyed) return;
			notice(copied ? 'Invite link copied to clipboard.' : `Invite link created. ${inviteUrl}`, 'notice');
		} catch (reason) {
			if (destroyed || reason?.name === 'AbortError') return;
			if (reason?.status === 401) return onUnauthorized?.();
			notice(reason?.message || (command.kind === 'dm' ? 'Could not send invites.' : 'Could not create invite.'));
		}
	}
	async function acceptInvite(token) {
		const inviteToken = String(token || '').trim();
		if (destroyed || !inviteToken) return false;
		try {
			const data = await provider.api.acceptChannelInvite(inviteToken, { signal: abort.signal });
			if (destroyed) return false;
			const threadId = Number(data?.thread_id);
			const path = privateChannelPath(threadId);
			if (!path) throw new Error('Invite could not be accepted.');
			await provider.query?.refresh?.({ force: true }).catch(() => undefined);
			if (destroyed) return false;
			onNavigate?.(path);
			return true;
		} catch (reason) {
			if (destroyed || reason?.name === 'AbortError') return false;
			if (reason?.status === 401) { onUnauthorized?.(); return false; }
			notice(reason?.message || 'Invite could not be accepted.');
			return false;
		}
	}
	function send(body, reply) {
		if (parseInviteCommand(body)) {
			void runInvite(body);
			return true;
		}
		if (destroyed || !thread || !lease?.query.data) return false;
		const viewer = getViewer() || {};
		const profile = viewer.profile || viewer;
		const clientKey = `pending-${crypto.randomUUID()}`;
		const record = { id: clientKey, clientKey, sender_id: viewerId, sender_user_name: profile.user_name, sender_avatar_url: profile.avatar_url, sender_plan: viewer.plan === 'founder' || viewer.meta?.plan === 'founder' ? 'founder' : 'free', body, created_at: new Date().toISOString(), meta: reply ? { reply: { ...reply } } : {}, reply_parent_exists: !!reply, delivery: { status: 'queued' } };
		outgoing.set(record.id, record); void deliver(record); return true;
	}
	async function loadOlder() {
		const data = lease?.query.data;
		if (destroyed || loadingOlder || !data?.hasMore || !data.nextBefore) return;
		loadingOlder = true;
		view.setLoadingOlder(true);
		try {
			const page = await provider.api.loadMessages(thread.id, { before: data.nextBefore, signal: abort.signal });
			if (destroyed) return;
			const current = lease.query.data;
			const existing = new Set(current.messages.map((row) => String(row.id)));
			lease.query.setData({ ...page, messages: [...page.messages.filter((row) => !existing.has(String(row.id))), ...current.messages] });
			return true;
		} catch (reason) { error(reason); }
		finally { loadingOlder = false; if (!destroyed) view.setLoadingOlder(false); }
	}
	void start();
	return {
		refresh, loadOlder, send, runInvite, acceptInvite, markRead,
		showError: error,
		async editCanvas(id, payload) {
			let body = payload.body;
			if (thread.visibility === 'private') { const { k } = await provider.api.getPrivateKey(thread.id, { signal: abort.signal }); body = await encryptThreadText(body, k); }
			return provider.api.editMessage(id, { title: payload.title, body }, { signal: abort.signal });
		},
		async remove(id) {
			if (destroyed || !thread || !lease?.query.data) return false;
			try {
				await provider.remove(thread, Number(id));
				if (destroyed) return false;
				lease.query.update((data) => {
					const next = {
						...data,
						messages: data.messages.filter((row) => Number(row.id) !== Number(id)).map((row) => Number(row.meta?.reply?.referenced_id) === Number(id) ? { ...row, reply_parent_exists: false } : row),
					};
					if (Number(data.pinned_message_id) === Number(id)) {
						next.pinned_message_id = null;
						next.pinned_message = null;
					}
					return next;
				});
				return true;
			} catch (reason) { if (!destroyed && reason?.status === 401) onUnauthorized?.(); throw reason; }
		},
		async react(id, emoji) {
			const messageId = Number(id);
			if (destroyed || !lease?.query.data || reacting.has(messageId)) return false;
			reacting.add(messageId);
			try {
				const response = await provider.react(thread, messageId, emoji);
				if (destroyed) return false;
				lease.query.update((data) => ({ ...data, messages: data.messages.map((row) => Number(row.id) === messageId
					? { ...row, reactions: response.reactions, viewer_reactions: response.viewer_reactions } : row) }));
				return true;
			} catch (reason) { if (!destroyed && reason?.status === 401) onUnauthorized?.(); throw reason; }
			finally { reacting.delete(messageId); }
		},
		async jumpToReply(id) {
			if (destroyed || jumping || loadingOlder || !lease) return;
			jumping = true;
			try {
				while (!destroyed && !lease.query.data?.messages.some((row) => Number(row.id) === Number(id)) && lease.query.data?.hasMore) {
					const before = lease.query.data.nextBefore;
					if (!await loadOlder() || lease.query.data.nextBefore === before) return;
				}
				if (!destroyed && !view.jumpToMessage?.(id)) view.setStatus({ error: new Error('The original message is no longer available.') });
			} finally { jumping = false; }
		},
		reply(id) {
			const message = lease?.query.data?.messages.find((row) => Number(row.id) === Number(id));
			if (destroyed || !message || thread?.channel_slug === 'challenges') return;
			view.setReply?.({ referenced_id: Number(message.id), sender_id: Number(message.sender_id), sender_user_name: message.sender_user_name,
				sender_avatar_url: message.sender_avatar_url, sender_plan: message.sender_plan, preview_text: plainTextReplyPreview(message.body) });
		},
		async edit(id, body) {
			if (destroyed || !thread || !lease?.query.data) return false;
			try {
				const message = await provider.edit(thread, Number(id), body);
				if (destroyed) return false;
				lease.query.update((data) => ({ ...data, messages: data.messages.map((row) => Number(row.id) === Number(id) ? { ...row, ...message } : row) }));
				return true;
			} catch (reason) { if (!destroyed && reason?.status === 401) onUnauthorized?.(); throw reason; }
		},
		retrySend(id) { const record = outgoing.get(id); if (record) void deliver(record); },
		async pinMessage(messageId) {
			if (destroyed || !thread || thread.type !== 'channel' || !lease?.query.data) return false;
			if (provider.query.data?.viewerCanPinMessages !== true) return false;
			try {
				const currentId = Number(lease.query.data.pinned_message_id);
				const target = Number(messageId);
				const clear = Number.isFinite(currentId) && currentId > 0 && currentId === target;
				const response = await provider.api.pinMessage(thread.id, clear ? null : target, { signal: abort.signal });
				if (destroyed) return false;
				lease.query.update((data) => ({
					...data,
					pinned_message_id: response.pinned_message_id ?? null,
					pinned_message: response.pinned_message ?? null,
				}));
				return true;
			} catch (reason) { if (!destroyed && reason?.status === 401) onUnauthorized?.(); throw reason; }
		},
		destroy() { destroyed = true; abort.abort(); unsubscribe?.(); lease?.release(); },
	};
}
