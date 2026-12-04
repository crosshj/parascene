import { settleCredits } from '../credits/dailyClaim.js';

export function applyShellPayload({ credits, notifications, threads, body } = {}) {
	const creditsBody = body?.credits;
	if (
		credits?.query
		&& Number.isFinite(Number(creditsBody?.viewer_id))
		&& Number.isFinite(Number(creditsBody?.balance))
		&& typeof creditsBody?.canClaim === 'boolean'
	) {
		credits.query.update((current) => settleCredits({
			viewerId: Number(creditsBody.viewer_id),
			balance: Number(creditsBody.balance),
			canClaim: creditsBody.canClaim === true,
			lastClaimDate: creditsBody.lastClaimDate || null,
			topupPacks: Array.isArray(creditsBody.topupPacks) ? creditsBody.topupPacks : []
		}, current));
	}

	const notes = body?.notifications;
	if (notifications?.query && Number.isFinite(Number(notes?.count))) {
		const count = Math.max(0, Number(notes.count));
		const attention = Number.isFinite(Number(notes.attention)) ? Math.max(0, Number(notes.attention)) : count;
		notifications.query.update((current) => ({
			...(current && typeof current === 'object' ? current : {}),
			count,
			attention,
			viewerId: Number(notes.viewer_id) || current?.viewerId
		}));
	}

	const inbox = body?.inbox;
	if (
		threads?.query?.data
		&& Number.isFinite(Number(inbox?.total_unread))
		&& Number.isFinite(Number(inbox?.challenges_unread))
	) {
		threads.query.update((current) => current ? {
			...current,
			unreadSummary: {
				...(current.unreadSummary || {}),
				viewer_id: Number(inbox.viewer_id) || current.unreadSummary?.viewer_id,
				total_unread: Math.max(0, Number(inbox.total_unread)),
				challenges_unread: Math.max(0, Number(inbox.challenges_unread)),
				chat_unread: Math.max(0, Number(inbox.chat_unread) || 0)
			}
		} : current);
	}
}
