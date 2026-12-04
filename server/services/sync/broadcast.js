import { isNewUserCreation } from '../../../shared/newUserCreation.js';
import { homeLatestMediaType } from '../../db/homeLatest.js';
import { getSupabaseServiceClient } from '../create/supabaseService.js';

function kindForCreation(row) {
	if (isNewUserCreation(row)) return { topic: 'system.newbies', kind: 'newbie' };
	const type = homeLatestMediaType(row);
	if (type === 'video') return { topic: 'global', kind: 'video' };
	if (type === 'audio') return { topic: 'global', kind: 'song' };
	return { topic: 'global', kind: 'image' };
}

export function broadcastShell(topic, kind) {
	const client = getSupabaseServiceClient();
	if (!client || typeof topic !== 'string' || !topic || typeof kind !== 'string' || !kind) return;
	void client.rpc('prsn_shell_broadcast', { p_topic: topic, p_kind: kind }).then(({ error }) => {
		if (error) console.warn('[shell sync]', error.message);
	}).catch((error) => {
		console.warn('[shell sync]', error?.message || error);
	});
}

export function broadcastCreation(row) {
	const signal = kindForCreation(row);
	broadcastShell(signal.topic, signal.kind);
}
