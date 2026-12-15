import { setTimeout as wait } from 'node:timers/promises';
import { writeFile } from 'node:fs/promises';
import { createSupabaseContext } from '../../db/supabase.js';
import { data } from '../../db/agent.js';
import { createInferenceProvider, environment as env } from './provider.js';
import { runJob } from './job.js';

const { client } = createSupabaseContext();
const provider = createInferenceProvider({client});
const running = new Set();
const concurrency = Math.min(4,Math.max(1,Number(process.env.AGENT_CONCURRENCY) || 2));
let stopping = false;
for (const signal of ['SIGTERM','SIGINT']) process.on(signal,()=>{ stopping = true; });
console.info('[agent] worker started',env);
while (!stopping) {
	try {
		await data(client.rpc('prsn_ai_notify',{env}));
		while (!stopping && running.size < concurrency) {
			const job = await data(client.rpc('prsn_ai_claim',{env}));
			if (!job) break;
			const pending = runJob({client,provider,job,stopping:()=>stopping})
				.catch(e => console.warn('[agent] lease recovery required',job.id,e.code || e.name))
				.finally(()=>running.delete(pending));
			running.add(pending);
		}
		if (env !== 'local') await writeFile('/tmp/agent-heartbeat',String(Date.now()));
		await wait(2000);
	} catch (e) {
		console.warn('[agent] queue unavailable',e.code || e.name);
		await wait(10000);
	}
}
await Promise.allSettled(running);
