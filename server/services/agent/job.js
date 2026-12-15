import { setTimeout as sleep } from 'node:timers/promises';
import { appendFile } from 'node:fs/promises';
import { data } from '../../db/agent.js';
import { validAttachment, bucket } from './attachments.js';

export async function buildContext(client, job) {
	const session = await data(client.from('prsn_ai_sessions').select('system_prompt,chat_thread_id')
		.eq('environment',job.environment).eq('owner_user_id',job.owner_user_id).eq('id',job.session_id).single());
	const previous = await data(client.from('prsn_ai_requests').select('user_message_id,reply_message_id')
		.eq('session_id',job.session_id).eq('status','completed').lt('user_message_id',job.user_message_id)
		.order('user_message_id',{ascending:false}).limit(32));
	const ids = [job.user_message_id, ...previous.flatMap(r=>[r.user_message_id,r.reply_message_id])];
	const rows = await data(client.from('prsn_chat_messages').select('id,body,meta').eq('thread_id',session.chat_thread_id).in('id',ids));
	const byId = new Map(rows.map(m=>[m.id,m]));
	const user = byId.get(job.user_message_id);
	const turn = m => ({ role:m.meta.agent_role, content:m.body || 'Describe the attached image.' });
	const messages = [turn(user)];
	let remaining = 48000 - user.body.length;
	for (const r of previous) {
		const prompt = byId.get(r.user_message_id);
		const answer = byId.get(r.reply_message_id);
		if (!prompt || !answer) continue;
		remaining -= prompt.body.length + answer.body.length;
		if (remaining < 0) break;
		messages.unshift(turn(prompt),turn(answer));
	}
	const images = [];
	for (const key of user.meta.images || []) {
		if (!validAttachment(key, job.owner_user_id, job.environment)) throw new Error('attachment');
		const blob = await data(client.storage.from(bucket).download(key));
		if (blob.size > 10000000 || blob.type !== 'image/jpeg') throw new Error('attachment');
		images.push('data:image/jpeg;base64,' + Buffer.from(await blob.arrayBuffer()).toString('base64'));
	}
	return { key:job.id, model:job.model_key, effort:job.reasoning_effort, system:session.system_prompt,messages,images };
}

export async function runJob({ client, provider, job, context = buildContext, wait = sleep, stopping = () => false }) {
	const step = args => data(client.rpc('prsn_ai_step',{ env:job.environment, job:job.id, token:job.claim_token, args }));
	let handle = job.provider_request_id;
	let cancel = Boolean(job.cancel_requested_at);
	const deadline = Date.parse(job.started_at) + 15*60000;
	async function stop(reason) {
		if (handle) await provider.cancel(handle).catch(() => {});
		return step({phase:reason ? 'failed':'canceled',error:reason});
	}
	try {
		if (job.attempt_count > 5 || Date.now() > deadline) return await stop('timeout');
		if (!handle) {
			if (cancel && job.phase !== 'submitting') return await stop();
			const input = await context(client,job);
			if ((await step({phase:'submitting'})).cancel && job.phase !== 'submitting') return await stop();
			// Provider reservations use the stable job ID, including after a lease expires.
			const prediction = await provider.submit(input);
			if (!prediction?.id) throw new Error('invalid_prediction');
			handle = prediction.id;
			cancel = (await step({phase:'awaiting_result',handle})).cancel;
		}
		let failures = 0;
		while (!stopping()) {
			if (cancel || (await step({})).cancel) return await stop();
			if (Date.now() > deadline) return await stop('timeout');
			let prediction;
			try {
				prediction = await provider.status(handle);
				failures = 0;
			} catch (e) {
				if (++failures >= 4) throw e;
				await wait(1000 * 2 ** failures);
				continue;
			}
			if (prediction.status === 'succeeded') {
				if (!prediction.text?.trim()) return await stop('empty_reply');
				if ((await step({phase:'finalizing'})).cancel) return await stop();
				return await step({phase:'completed', text:prediction.text, usage:prediction.usage, cost:prediction.cost});
			}
			if (prediction.status === 'canceled') return await step({phase:'canceled'});
			if (prediction.status === 'failed') return await step({phase:'failed',error:'provider_failed'});
			await wait(2000);
		}
	} catch (e) {
		if (e.message === 'agent_stale') return;
		const diagnostic = {
			requestId: job.id,
			environment: job.environment,
			model: job.model_key,
			phase: job.phase,
			providerStatus: Number.isFinite(e.providerStatus) ? e.providerStatus : undefined,
			providerError: typeof e.providerError === 'string' && e.providerError ? e.providerError : undefined,
			discoveryCode: typeof e.discoveryCode === 'string' ? e.discoveryCode : undefined,
			errorCode: typeof e.code === 'string' ? e.code : undefined,
			errorName: typeof e.name === 'string' ? e.name : undefined,
		};
		console.warn('[agent] request failed', diagnostic);
		if (job.environment === 'local') {
			const line = JSON.stringify({ at: new Date().toISOString(), ...diagnostic });
			await appendFile('/tmp/parascene-agent-local.log', line + '\n').catch(() => {});
		}
		// Database outages leave the lease recoverable. Never publish via an unfenced write.
		if (e.code || e.name === 'TimeoutError' || e instanceof TypeError) throw e;
		if (!handle && e.providerStatus >= 500 && job.attempt_count < 3) throw e;
		return step({phase:'failed', error:e.providerStatus === 409 ? 'submission_unresolved' : 'inference_failed'});
	}
}
