import { environment } from '../services/agent/provider.js';

export async function data(query) {
	const result = await query;
	if (result.error) throw result.error;
	return result.data;
}

export function fail(status, message) {
	throw Object.assign(new Error(message), { status });
}

const requestFields = 'id,session_id,user_message_id,reply_message_id,status,phase,phase_started_at,revision,cancel_requested_at,model_key,reasoning_effort,error_code';
function requestView(r) {
	return r && { id: r.id, sessionId: r.session_id, messageId: r.user_message_id, replyId: r.reply_message_id,
		status: r.status, phase: r.phase, phaseStartedAt: r.phase_started_at, revision: r.revision,
		canceling: Boolean(r.cancel_requested_at && r.status === 'running'), error: r.error_code,
		modelId: r.model_key, effort: r.reasoning_effort };
}

export function createAgentStore(client, viewer, env = environment) {
	const scope = q => q.eq('environment', env).eq('owner_user_id', viewer);
	const table = name => client.from('prsn_ai_' + name);
	const sessions = () => scope(table('sessions').select('*'));
	const requests = () => scope(table('requests').select(requestFields));
	const rpc = (name, args) => data(client.rpc('prsn_ai_' + name, { env, viewer, ...args }));
	async function required(query) {
		return await data(query.maybeSingle()) || fail(404, 'Agent item not found.');
	}
	async function messages(thread, before, after) {
		let query = client.from('prsn_chat_messages').select('id,body,meta,created_at').eq('thread_id', thread);
		if (before) query = query.lt('id', before);
		if (after) query = query.gt('id', after);
		const rows = await data(query.order('id', { ascending: !!after }).limit(101));
		const page = rows.slice(0,100);
		if (!after) page.reverse();
		return { hasMore: rows.length > 100, messages: page.map(({ meta, ...m }) => ({
			...m, role: meta.agent_role, images: meta.images || [],
			settings: { modelId: meta.model, effort: meta.effort },
		})) };
	}
	return {
		async library() {
			const [folders, rows, active] = await Promise.all([
				data(scope(table('folders').select('id,title:name')).order('sort_order').order('created_at')),
				data(scope(table('sessions').select('id,title,pinned,archived,folder_id,last_activity_at,last_read_message_id,last_reply_id')).order('last_activity_at', { ascending: false })),
				data(requests().in('status', ['queued','running'])),
			]);
			const chats = rows.map(row => ({ id:row.id, title:row.title, pinned:row.pinned, archived:row.archived,
				folderId:row.folder_id, updated:row.last_activity_at, unread:Number(row.last_reply_id > row.last_read_message_id),
				request:requestView(active.find(r => r.session_id === row.id)) }));
			return { folders, chats, unread:chats.reduce((n,c) => n+c.unread,0), topic:'agent:' + env + ':' + viewer };
		},
		async session(id) {
			const row = await required(sessions().eq('id',id));
			const last = await data(requests().eq('session_id', id).order('user_message_id', { ascending:false }).limit(1).maybeSingle());
			return { id, title:row.title, setup:{ modelId:row.model_key, effort:row.reasoning_effort },
				lastRead:row.last_read_message_id, request:requestView(last), ...await messages(row.chat_thread_id) };
		},
		async page(id,before,after) {
			const row = await required(sessions().eq('id',id));
			return messages(row.chat_thread_id,before,after);
		},
		async request(id) { return requestView(await required(requests().eq('id',id))); },
		send: args => rpc('send', { args }),
		action: (action,args) => rpc('action', { action,args }),
		async organize({ type,chatId,folderId,title }) {
			if (title !== undefined && (typeof title !== 'string' || !title.trim() || title.trim().length > 100)) fail(400,'Enter a name of 1–100 characters.');
			const name = title?.trim();
			if (['rename','createFolder','renameFolder'].includes(type) && !name) fail(400,'Name required.');
			if (type === 'createFolder') return data(table('folders').insert({ environment:env, owner_user_id:viewer, name }));
			if (type === 'deleteFolder' || type === 'renameFolder') {
				const folders = table('folders');
				return required(scope(type === 'deleteFolder' ? folders.delete() : folders.update({name})).eq('id',folderId).select('id'));
			}
			if (type === 'move' || type === 'delete') return rpc('action',{action:type,args:{chatId,folderId:folderId || null,title:name}});
			const patches = { rename:{title:name},pin:{pinned:true},unpin:{pinned:false},archive:{archived:true},restore:{archived:false} };
			if (!Object.hasOwn(patches,type)) fail(400,'Unknown Agent action.');
			return required(scope(table('sessions').update(patches[type])).eq('id',chatId).select('id'));
		},
	};
}
