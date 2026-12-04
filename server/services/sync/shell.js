function utcDayStart(value = new Date()) {
	return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));
}

function warn(error) {
	console.warn('[shell sync]', error?.message || error);
	return null;
}

async function readCredits(user, credits) {
	if (!credits?.get) return null;
	const record = await credits.get(user.id);
	const lastClaim = record?.last_daily_claim_at ? new Date(record.last_daily_claim_at) : null;
	const canClaim = user.role !== 'admin' && (!lastClaim || utcDayStart(lastClaim) < utcDayStart());
	return {
		viewer_id: Number(user.id),
		balance: Number(record?.balance) || 0,
		canClaim,
		lastClaimDate: record?.last_daily_claim_at || null,
		topupPacks: []
	};
}

async function readNotifications(user, notifications) {
	if (!notifications?.unreadCount) return null;
	const summary = await notifications.unreadCount(user.id, user.role);
	const count = Math.max(0, Number(summary?.count) || 0);
	return {
		viewer_id: Number(user.id),
		count,
		attention: Number.isFinite(Number(summary?.attention)) ? Math.max(0, Number(summary.attention)) : count
	};
}

async function readInbox(userId, threads) {
	if (!threads?.unread) return null;
	const summary = await threads.unread(userId);
	if (!Number.isFinite(Number(summary?.total_unread)) || !Number.isFinite(Number(summary?.challenges_unread))) return null;
	return {
		viewer_id: Number(summary.viewer_id) || Number(userId),
		total_unread: Math.max(0, Number(summary.total_unread)),
		challenges_unread: Math.max(0, Number(summary.challenges_unread)),
		chat_unread: Math.max(0, Number(summary.chat_unread) || 0)
	};
}

export async function readShellSync({ userId, users, credits, notifications, threads } = {}) {
	const user = await users?.byId?.(userId);
	if (!user) return {};
	const [creditsBody, notes, inbox] = await Promise.all([
		readCredits(user, credits).catch(warn),
		readNotifications(user, notifications).catch(warn),
		readInbox(userId, threads).catch(warn)
	]);
	return {
		...(creditsBody ? { credits: creditsBody } : {}),
		...(notes ? { notifications: notes } : {}),
		...(inbox ? { inbox } : {})
	};
}
