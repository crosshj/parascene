import { outstandingChallengeVotes } from '../../shared/challenges/model/outstandingVotes.js';
import { mergeThreadsInbox } from './model.js';
import { createChallengeVotes } from '../challenges/votes.js';
import { createThreadsApi } from './api.js';
import { clearThreadMessagesCache, createThreadMessagesQuery, createThreadsInboxQuery } from './query.js';
import { encryptThreadText } from './private.js';
import { createThreadsRealtime } from './realtime.js';
import { createQueryRefresh } from './refresh.js';

function threadById(inbox, threadId) {
	return inbox?.threads?.find((row) => Number(row.id) === Number(threadId)) || null;
}

function placeThread(inbox, thread) {
	if (!inbox || !Number.isFinite(Number(thread?.id))) return inbox;
	const threads = (inbox.threads || []).filter((row) => Number(row.id) !== Number(thread.id));
	return { ...inbox, threads: [thread, ...threads] };
}

function dmThreadFromOpen(opened, { viewerId, otherUserId, otherUserName } = {}) {
	const row = opened?.thread || {};
	const pair = String(row.dm_pair_key || '').split(':').map(Number);
	const fromPair = pair.find((id) => id !== Number(viewerId)) || Number(viewerId);
	const otherId = Number(row.other_user_id) > 0 ? Number(row.other_user_id) : (Number(otherUserId) > 0 ? Number(otherUserId) : fromPair);
	const requestedName = typeof otherUserName === 'string' ? otherUserName.trim().replace(/^@/, '') : '';
	const name = row.other_user?.user_name || requestedName || null;
	return {
		id: Number(row.id),
		type: 'dm',
		dm_pair_key: row.dm_pair_key || null,
		channel_slug: null,
		title: row.title || name || (otherId ? `User ${otherId}` : 'Direct message'),
		visibility: row.visibility === 'private' ? 'private' : 'public',
		unread_count: Number(row.unread_count) || 0,
		last_read_message_id: row.last_read_message_id ?? null,
		other_user_id: otherId,
		other_user: {
			id: otherId,
			user_name: name,
			display_name: row.other_user?.display_name || null,
			avatar_url: row.other_user?.avatar_url || null,
			plan: row.other_user?.plan === 'founder' ? 'founder' : 'free',
		},
		last_message: row.last_message || null,
	};
}

function channelThreadFromOpen(opened, slug) {
	const row = opened?.thread || {};
	const tag = String(row.channel_slug || slug || '').replace(/^#+/, '').trim().toLowerCase();
	return {
		id: Number(row.id),
		type: 'channel',
		channel_slug: tag || null,
		title: row.title || (tag ? `#${tag}` : 'Channel'),
		visibility: row.visibility === 'private' ? 'private' : 'public',
		unread_count: Number(row.unread_count) || 0,
		last_read_message_id: row.last_read_message_id ?? null,
		last_message: row.last_message || null,
	};
}

function channelStamp(messages) {
	const list = Array.isArray(messages) ? messages : [];
	let hash = list.length;
	for (const message of list) {
		hash = Math.imul(hash, 33) + (Number(message?.id) || 0);
		const body = typeof message?.body === 'string' ? message.body : '';
		hash = Math.imul(hash, 33) + body.length;
		const reactions = message?.reactions;
		if (reactions) hash = Math.imul(hash, 33) + JSON.stringify(reactions).length;
		const viewerReactions = message?.viewer_reactions;
		if (viewerReactions) hash = Math.imul(hash, 33) + JSON.stringify(viewerReactions).length;
	}
	return String(hash);
}

export function createThreadsProvider({ viewerId, registry, realtimeFactory = createThreadsRealtime, apiFactory = createThreadsApi, onChallengeChannel, onChallengePing } = {}) {
	const api = apiFactory();
	const inbox = viewerId ? createThreadsInboxQuery({ viewerId, api }) : null;
	const lease = inbox ? registry.acquire(['threads-inbox', viewerId], () => inbox.query) : null;
	const query = lease?.query || null;
	const realtime = viewerId ? realtimeFactory({ viewerId }) : null;
	const inboxRefresh = query ? createQueryRefresh(query) : null;
	const rooms = new Map();
	// Keep a small provider-scoped message window so route changes can paint
	// immediately, then revalidate through the same query on the next visit.
	const messageQueries = new Map();
	const canvasSnapshots = new Map();
	const MAX_CACHED_THREADS = 8;
	const MAX_CACHED_CANVASES = 16;
	let destroyed = false;
 const votes = createChallengeVotes({ viewerId,
  send: (messageId, payload, options) => api.saveChallengeVote(messageId, payload, options),
  onChange() {
   for (const cached of messageQueries.values()) if (cached.mode.complete && cached.lease.query.data) cached.lease.query.update(current => ({ ...current, messages: votes.project(current.messages) }), { updated: cached.lease.query.getSnapshot().updatedAt });
  },
  onSaved(threadId) { rooms.get(Number(threadId))?.refresh.request(); inboxRefresh?.request(); },
 });
	let challengeAttention = null;
	const attentionListeners = new Set();
	let stopChallengeAttentionInbox = null;
	let stopChallengeAttentionMessages = null;
	let challengeAttentionLease = null;
	let attentionThreadId = null;
	let seenAttentionStamp = '';
	let seenChallengeUnread = null;
	function setChallengeAttention(count) {
		const next = count == null || !Number.isFinite(Number(count)) ? null : Math.max(0, Math.floor(Number(count)));
		if (Object.is(challengeAttention, next)) return;
		challengeAttention = next;
		for (const listener of attentionListeners) listener(next);
	}
	function challengeUnread(summary) {
		const server = Math.max(0, Number(summary?.challenges_unread) || 0);
		return typeof challengeAttention === 'number' && challengeAttention > 0 ? challengeAttention : server;
	}
	let stopUser = null;
	const stopInbox = query?.subscribe((snapshot) => {
		if (snapshot.data && !stopUser && !destroyed) stopUser = realtime.subscribe(`user:${viewerId}`, () => inboxRefresh.request(), { debounceMs: 280 });
		noteFreshMessages(snapshot);
	});
	function resume() {
		if (destroyed || (typeof document !== 'undefined' && document.visibilityState === 'hidden')) return;
		realtime?.retry();
		inboxRefresh?.request();
		for (const room of rooms.values()) room.refresh.request();
	}
	if (typeof document !== 'undefined') document.addEventListener('visibilitychange', resume);
	if (typeof window !== 'undefined') window.addEventListener('online', resume);
	function publishChallengeAttention(snapshot) {
		if (destroyed || !snapshot?.data?.complete) return;
		const messages = votes.project(snapshot.data.messages);
		setChallengeAttention(outstandingChallengeVotes(messages, viewerId));
		const stamp = channelStamp(messages);
		if (stamp === seenAttentionStamp) return;
		seenAttentionStamp = stamp;
		if (attentionThreadId) onChallengeChannel?.({ threadId: attentionThreadId, messages });
	}
	function noteChallengeUnread(snapshot) {
		const unread = Math.max(0, Number(snapshot?.data?.unreadSummary?.challenges_unread) || 0);
		if (seenChallengeUnread == null) {
			seenChallengeUnread = unread;
			return;
		}
		const increased = unread > seenChallengeUnread;
		seenChallengeUnread = unread;
		if (!increased) return;
		const thread = snapshot.data?.threads?.find((row) => row.channel_slug === 'challenges');
		if (thread) onChallengePing?.(Number(thread.id));
	}
	function watchChallengeAttention() {
		if (stopChallengeAttentionInbox || !query) return;
		stopChallengeAttentionInbox = query.subscribe((snapshot) => {
			noteChallengeUnread(snapshot);
			if (destroyed || challengeAttentionLease) return;
			const thread = snapshot?.data?.threads?.find((row) => row.channel_slug === 'challenges');
			if (!thread) return;
			attentionThreadId = Number(thread.id);
			challengeAttentionLease = provider.acquireMessages(attentionThreadId, { persist: true, complete: true });
			stopChallengeAttentionMessages = challengeAttentionLease.query.subscribe(publishChallengeAttention);
			void challengeAttentionLease.query.loadIfNeeded().catch(() => undefined);
		});
	}
	const seenTails = new Map();
	const warming = new Set();
	const warmQueue = [];
	let warmActive = 0;
	function newestMessageId(data) {
		let newest = 0;
		for (const row of data?.messages || []) {
			const id = Number(row?.id) || 0;
			if (id > newest) newest = id;
		}
		return newest;
	}
	// The inbox badge arrives before the conversation is opened. Record the first
	// tail as a baseline, then load any later message in the background.
	function noteFreshMessages(snapshot) {
		if (destroyed || !snapshot?.data) return;
		const threads = snapshot.data.threads || [];
		queueMicrotask(() => {
			if (destroyed) return;
			for (const thread of threads) {
				const id = Number(thread?.id);
				const lastId = Number(thread?.last_message?.id) || 0;
				if (!id || !lastId || thread.channel_slug === 'challenges') continue;
				const seen = seenTails.get(id);
				seenTails.set(id, Math.max(seen || 0, lastId));
				if (seen == null || lastId <= seen) continue;
				enqueueWarm(thread, lastId);
			}
		});
	}
	function enqueueWarm(thread, lastId) {
		const id = Number(thread.id);
		if (warming.has(id)) return;
		warmQueue.push({ thread, lastId });
		pumpWarm();
	}
	function pumpWarm() {
		while (warmActive < 3 && warmQueue.length && !destroyed) {
			const job = warmQueue.shift();
			const id = Number(job.thread.id);
			if (warming.has(id)) continue;
			if (newestMessageId(messageQueries.get(id)?.lease.query.data) >= job.lastId) continue;
			warming.add(id);
			warmActive++;
			void runWarm(job.thread, job.lastId).finally(() => {
				warming.delete(id);
				warmActive--;
				const wanted = seenTails.get(id) || 0;
				const cached = messageQueries.get(id);
				// The same tail failing once must not requeue forever. A newer tail can.
				if (!destroyed && cached && wanted > job.lastId && wanted > newestMessageId(cached.lease.query.data)) warmQueue.push({ thread: threadById(query.data, id) || job.thread, lastId: wanted });
				pumpWarm();
			});
		}
	}
	async function runWarm(thread, lastId) {
		if (destroyed) return;
		let lease;
		try {
			lease = provider.acquireMessages(thread.id, { persist: thread.type === 'channel' && thread.visibility !== 'private' });
			const state = lease.query.getSnapshot();
			const behind = () => newestMessageId(lease.query.data) < lastId;
			if (state.isLoading || state.isRefreshing) {
				await lease.query.refresh().catch(() => undefined);
				if (!destroyed && behind()) await lease.query.refresh();
			} else if (behind()) await lease.query.refresh();
		} catch { /* The query keeps the last good page. */ }
		finally { lease?.release(); }
	}
	function destroy() {
		if (destroyed) return;
		destroyed = true;
		warmQueue.length = 0;
		stopChallengeAttentionMessages?.();
		challengeAttentionLease?.release();
		stopChallengeAttentionInbox?.();
		votes.destroy(); stopInbox?.(); stopUser?.(); inboxRefresh?.destroy(); realtime?.destroy();
		for (const room of rooms.values()) { room.refresh.destroy(); room.unsubscribe(); }
		rooms.clear();
		for (const entry of messageQueries.values()) entry.lease.release();
		messageQueries.clear(); canvasSnapshots.clear();
		if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', resume);
		if (typeof window !== 'undefined') window.removeEventListener('online', resume);
	}

	let challengesFlight = null;
	// One startup check for every screen. Joining here puts the channel in the
	// inbox, and the attention watcher then stores its history.
	function ensureChallenges() {
		if (!query) return Promise.reject(new Error('Sign in to open a channel.'));
		if (!challengesFlight) {
			challengesFlight = (async () => {
				await query.loadIfNeeded().catch(() => null);
				if (destroyed) return null;
				const existing = query.data?.threads?.find((row) => row.channel_slug === 'challenges');
				if (existing) return existing;
				const thread = channelThreadFromOpen(await api.openChannel('challenges'), 'challenges');
				if (!Number.isFinite(thread.id) || thread.id <= 0) throw new Error('Could not open this channel.');
				return retainOpenedThread(thread);
			})().catch((error) => {
				challengesFlight = null;
				throw error;
			});
		}
		return challengesFlight;
	}

	// Keep the opened conversation in the inbox even when an older refresh
	// finishes afterward and would otherwise wipe the new row.
	async function retainOpenedThread(thread) {
		if (!query.data) await query.loadIfNeeded().catch(() => null);
		const already = threadById(query.data, thread.id);
		if (already) return already;
		if (query.data) query.update((current) => placeThread(current, thread));
		let refreshed = null;
		try { refreshed = await query.refresh({ force: true }); }
		catch (error) {
			const kept = threadById(query.data, thread.id);
			if (kept) return kept;
			throw error;
		}
		const listed = threadById(refreshed, thread.id) || threadById(query.data, thread.id);
		if (listed) return listed;
		if (query.data) query.update((current) => placeThread(current, thread));
		return thread;
	}

	const provider = {
		api,
		votes,
		query,
		preload() {
			watchChallengeAttention();
			void ensureChallenges().catch(() => undefined);
		},
		listen(topic, options) {
			return realtime?.listen?.(topic, options) || (() => {});
		},
		ensureChallenges,
		async ensureDm(target = {}, options = {}) {
			if (!query) throw new Error('Sign in to send a message.');
			const opened = await api.openDm(target, options);
			const thread = dmThreadFromOpen(opened, { ...target, viewerId });
			if (!Number.isFinite(thread.id) || thread.id <= 0) throw new Error('Could not open this conversation.');
			return retainOpenedThread(thread);
		},
		async ensurePublicChannel(tag, options = {}) {
			if (!query) throw new Error('Sign in to open a channel.');
			const opened = await api.openChannel(tag, options);
			const thread = channelThreadFromOpen(opened, tag);
			if (!Number.isFinite(thread.id) || thread.id <= 0) throw new Error('Could not open this channel.');
			return retainOpenedThread(thread);
		},
		get challengeAttention() { return challengeAttention; },
		setChallengeAttention,
		challengeUnread,
		subscribeChallengeAttention(listener) {
			attentionListeners.add(listener);
			return () => attentionListeners.delete(listener);
		},
		acquireMessages(threadId, { persist = false, complete = false } = {}) {
			if (destroyed) throw new Error('Threads provider has been destroyed');
			const key = Number(threadId);
			let cached = messageQueries.get(key);
			if (!cached) {
				const mode = { complete };
			cached = { mode, lease: createThreadMessagesQuery({ threadId, api, viewerId, persist, mode, reconcile: messages => votes.project(messages) }), refs: 0, touched: Date.now() };
				messageQueries.set(key, cached);
			}
			if (complete) cached.mode.complete = true;
			cached.refs++; cached.touched = Date.now();
			let room = rooms.get(key);
			if (!room) {
				const refresh = createQueryRefresh(cached.lease.query);
				const unsubscribe = realtime.subscribe(`room:${key}`, () => refresh.request(), { onDeleted: () => {
					inboxRefresh?.request();
					cached.lease.query.refresh({ force: true }).catch(() => undefined);
				} });
				room = { refs: 0, refresh, unsubscribe };
				rooms.set(key, room);
			}
			room.refs++;
			let released = false;
			return {
				query: cached.lease.query,
				release() {
					if (released) return;
					released = true;
					if (--room.refs === 0) { room.refresh.destroy(); room.unsubscribe(); rooms.delete(key); }
					cached.refs = Math.max(0, cached.refs - 1); cached.touched = Date.now();
					if (messageQueries.size > MAX_CACHED_THREADS) {
						for (const [id, entry] of [...messageQueries].sort((a, b) => a[1].touched - b[1].touched)) {
							if (messageQueries.size <= MAX_CACHED_THREADS) break;
							if (!entry.refs) { entry.lease.release(); messageQueries.delete(id); }
						}
					}
				},
			};
		},
		getCanvases(threadId) { return canvasSnapshots.get(Number(threadId)) || null; },
		async refreshCanvases(threadId, options = {}) {
			const key = Number(threadId);
			const data = await api.loadCanvases(key, options);
			if (!destroyed) {
				canvasSnapshots.delete(key); canvasSnapshots.set(key, data);
				while (canvasSnapshots.size > MAX_CACHED_CANVASES) canvasSnapshots.delete(canvasSnapshots.keys().next().value);
			}
			return data;
		},
		async send(thread, body, reply) {
			let wire = body;
			if (thread.visibility === 'private') {
				const { k } = await api.getPrivateKey(thread.id);
				wire = await encryptThreadText(body, k);
			}
			const response = await api.sendMessage(thread.id, { body: wire, ...(reply ? { referenced_message_id: reply.referenced_id } : {}) });
			// Inbox refresh failure must not turn a committed send into a retry.
			void query?.refresh().catch(() => undefined);
			return response.message;
		},
		async markRead(threadId, messageId, options) {
			const response = await api.markRead(threadId, messageId, options);
   query?.update(current => current ? mergeThreadsInbox(current, { ...current, readMarkers: { ...current.readMarkers, [String(threadId)]: response.last_read_message_id } }) : current);
			void query?.refresh().catch(() => undefined);
			return response;
		},
		async edit(thread, messageId, body) {
			let wire = body;
			if (thread.visibility === 'private') {
				const { k } = await api.getPrivateKey(thread.id);
				wire = await encryptThreadText(body, k);
			}
			const response = await api.editMessage(messageId, { body: wire });
			void query?.refresh().catch(() => undefined);
			return response.message;
		},
		async react(thread, messageId, emoji) {
			const response = await api.toggleReaction(messageId, emoji);
			rooms.get(Number(thread.id))?.refresh.request();
			return response;
		},
		async remove(thread, messageId) {
			const response = await api.deleteMessage(messageId);
			rooms.get(Number(thread.id))?.refresh.request(); inboxRefresh?.request();
			return response;
		},
		syncExternalCache(event) { inbox?.syncExternalCache(event); votes.syncExternalCache(event); },
		clearCache() { votes.clear(); inbox?.clearCache(); clearThreadMessagesCache(viewerId); destroy(); },
		destroy,
	};
	return provider;
}
