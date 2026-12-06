/** Every account starts with these DMs, channels and all active servers. Members can leave any of them. */
export const DEFAULT_DM_USERNAMES = ['oceanman', 'paperman'];
export const DEFAULT_CHANNEL_SLUGS = ['challenges', 'random', 'suno-tics', 'challenges-forum', 'video-games', 'desktop-client'];
const IMPLICIT_SERVER_IDS = new Set([1, 6]);

async function result(request) {
	const { data, error } = await request;
	if (error) throw error;
	return data || [];
}

async function row(request) {
	const { data, error } = await request;
	if (error) throw error;
	return data ?? null;
}

function dmPairKey(a, b) {
	return `${Math.min(a, b)}:${Math.max(a, b)}`;
}

/** Looks up the shared targets once so a backfill does not repeat it per account. */
export async function loadDefaultMembershipTargets(client) {
	const [channels, profiles, servers] = await Promise.all([
		result(client.from('prsn_chat_threads').select('id, channel_slug, meta').eq('type', 'channel').in('channel_slug', DEFAULT_CHANNEL_SLUGS)),
		result(client.from('prsn_user_profiles').select('user_id, user_name').in('user_name', DEFAULT_DM_USERNAMES)),
		result(client.from('prsn_servers').select('id, user_id, status').eq('status', 'active')),
	]);
	return {
		channelIds: channels.filter((row) => row.meta?.visibility !== 'private').map((row) => Number(row.id)),
		dmUserIds: profiles.map((row) => Number(row.user_id)).filter((id) => id > 0),
		servers: servers.filter((row) => !IMPLICIT_SERVER_IDS.has(Number(row.id))).map((row) => ({ id: Number(row.id), ownerId: Number(row.user_id) })),
	};
}

async function ensureDmThread(client, userId, otherId) {
	const key = dmPairKey(userId, otherId);
	const existing = await row(client.from('prsn_chat_threads').select('id').eq('type', 'dm').eq('dm_pair_key', key).maybeSingle());
	if (existing?.id) return Number(existing.id);
	const inserted = await client.from('prsn_chat_threads').insert({ type: 'dm', dm_pair_key: key, channel_slug: null }).select('id').single();
	if (!inserted.error) return Number(inserted.data.id);
	const raced = await row(client.from('prsn_chat_threads').select('id').eq('type', 'dm').eq('dm_pair_key', key).maybeSingle());
	if (!raced?.id) throw inserted.error;
	return Number(raced.id);
}

async function joinServer(client, userId, server) {
	if (server.ownerId === userId) return false;
	const inserted = await client.from('prsn_server_members').insert({ server_id: server.id, user_id: userId });
	if (inserted.error) {
		if (inserted.error.code === '23505') return false;
		throw inserted.error;
	}
	const current = await row(client.from('prsn_servers').select('members_count').eq('id', server.id).maybeSingle());
	await result(client.from('prsn_servers').update({ members_count: (Number(current?.members_count) || 0) + 1 }).eq('id', server.id));
	return true;
}

/**
 * Adds one account to the default channels, DMs and servers. Existing rows are left alone,
 * so a DM the person closed stays closed. DMs only list this account until someone sends a message.
 */
export async function applyDefaultMemberships({ client, userId, targets }) {
	const id = Number(userId);
	if (!client || !(id > 0)) return null;
	const plan = targets || await loadDefaultMembershipTargets(client);
	const dmThreadIds = [];
	for (const otherId of plan.dmUserIds) {
		if (otherId !== id) dmThreadIds.push(await ensureDmThread(client, id, otherId));
	}
	// Channels start read up to their latest message so years of history do not show as unread.
	const channelRows = await Promise.all(plan.channelIds.map(async (threadId) => {
		const latest = await row(client.from('prsn_chat_messages').select('id').eq('thread_id', threadId).order('id', { ascending: false }).limit(1).maybeSingle());
		return { thread_id: threadId, user_id: id, last_read_message_id: latest?.id ?? null };
	}));
	const rows = [...channelRows, ...dmThreadIds.map((threadId) => ({ thread_id: threadId, user_id: id, last_read_message_id: null }))];
	const threadIds = rows.map((entry) => entry.thread_id);
	if (rows.length) {
		await result(client.from('prsn_chat_members').upsert(rows, { onConflict: 'thread_id,user_id', ignoreDuplicates: true }));
	}
	let serversJoined = 0;
	for (const server of plan.servers) {
		if (await joinServer(client, id, server)) serversJoined++;
	}
	return { threads: threadIds.length, serversJoined };
}
