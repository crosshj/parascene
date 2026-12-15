import { requestJson } from '../../core/request.js';

export function createAgentTransport({ realtime, request = requestJson, onChange, viewerId }) {
	const listeners = new Set();
	let unsubscribe, timer, live = false, active = false, started = false, destroyed = false;
	let failures = 0;
	let retry;
	const path = '/api/agent';
	const call = (url,method='GET',body) => request(path+url,{method,body});
	const getSession = id => call('/sessions/'+encodeURIComponent(id));
	function notify() {
		if (destroyed) return;
		for (const listener of listeners) listener();
	}
	function schedule() {
		clearTimeout(timer);
		if (destroyed || (!started && !failures) || document.hidden || (live && !active && !failures)) return;
		const delay = !live && active ? Math.min(15000,3000*2**failures) : 30000;
		timer = setTimeout(() => { if (!live) realtime?.retry(); notify(); },delay+Math.random()*350);
	}
	function resume() {
		if (!document.hidden) { notify(); onChange?.(); }
		schedule();
	}
	function start(topic) {
		if (started || destroyed) return;
		started = true;
		document.addEventListener('visibilitychange',resume);
		window.addEventListener('focus',resume);
		window.addEventListener('online',resume);
		if (topic?.endsWith(':'+viewerId)) unsubscribe = realtime?.subscribe(topic,() => {
			if (!document.hidden) { notify(); onChange?.(); }
		},{onStatus:connected => { live=connected; schedule(); }});
	}
	async function listLibrary() {
		try {
			const library = await call('/library');
			active = library.chats.some(c => c.request);
			failures = 0;
			start(library.topic);
			return library;
		} catch (error) {
			if ([401,403].includes(error.status)) {
				destroy();
				throw error;
			}
			failures++;
			throw error;
		} finally { schedule(); }
	}
	async function organize(change) {
		const { type, chatId, folderId, title } = change;
		if (type==='createFolder') await call('/folders','POST',{title});
		else if (type==='deleteFolder' || type==='renameFolder') await call('/folders/'+folderId,type==='deleteFolder'?'DELETE':'PATCH',{title});
		else await call('/sessions/'+chatId,type==='delete'?'DELETE':'PATCH',{type,title,folderId});
		notify();
	}
	function destroy() {
		destroyed = true;
		clearTimeout(timer);
		unsubscribe?.();
		listeners.clear();
		if (!started) return;
		document.removeEventListener('visibilitychange',resume);
		window.removeEventListener('focus',resume);
		window.removeEventListener('online',resume);
	}
	return {
		listLibrary, getSession, organize,
		async listSessions() { return (await listLibrary()).chats; },
		page: (id,before) => call('/sessions/'+id+'/messages?before='+before),
		async upload(file) {
			if (!file.type.startsWith('image/')) throw new Error('Choose an image.');
			const result = await fetch(path+'/attachments',{method:'POST',body:file,credentials:'include'});
			if (!result.ok) throw new Error('Could not upload image. Use an image under 12 MB.');
			return result.json();
		},
		async sendMessage(sessionId,body,selection,images=[]) {
			const payload = { sessionId,body,modelId:selection.modelId,effort:selection.effort,images };
			const signature = JSON.stringify(payload);
			const key = retry?.signature === signature ? retry.key : crypto.randomUUID();
			retry = {signature,key};
			try {
				const response = await call('/messages','POST',{...payload,key});
				retry = null;
				active = true;
				notify();
				return response.session;
			} catch (error) {
				if (error.status && error.status<500) retry=null;
				if (error.status===409) notify();
				throw error;
			}
		},
		async cancelRequest(id,requestId) {
			const session = await call('/requests/'+requestId+'/cancel','POST',{});
			notify();
			return session;
		},
		async read(id,messageId) {
			await call('/sessions/'+id+'/read','POST',{messageId});
			notify();
			onChange?.();
		},
		subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
		destroy,
	};
}
