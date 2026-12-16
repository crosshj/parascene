import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import express from 'express';
import { createAgentRoutes } from '../server/routes/agent.js';
import { createInferenceProvider } from '../server/services/agent/provider.js';
import { buildContext, runJob } from '../server/services/agent/job.js';
import { validAttachment } from '../server/services/agent/attachments.js';
import { createAgentTransport } from '../client/providers/assistant/httpTransport.js';
import { createThreadsStore } from '../server/db/threads.js';

const job = { id:randomUUID(), session_id:randomUUID(), environment:'beta', owner_user_id:7, user_message_id:12,
	claim_token:randomUUID(), model_key:'second', reasoning_effort:'High', attempt_count:1, started_at:new Date().toISOString() };

test('Agent API checks the account, scopes, attachment ownership, server settings and accepted send',async t=>{
	const app = express();
	const sent = [];
	const users = { byId:async id=>({ id }), profileByUserId:async id=>({user_name:id===7?'OceanMan':'other'}) };
	const store = () => ({ send:async args=>{ sent.push(args);return { sessionId:job.session_id, requestId:job.id }; },
		session:async id=>({id,messages:[{role:'user',body:'**Hello**'},{role:'assistant',body:'**Hi**'}]}) });
	app.use(express.json());
	app.use((req,res,next)=>{ if (req.headers.viewer) req.auth={userId:Number(req.headers.viewer),integrationAccess:!!req.headers.integration}; next(); });
	app.use('/api/agent',createAgentRoutes({users,store}));
	const server = await new Promise(resolve=>{ const http=app.listen(0,'127.0.0.1',()=>resolve(http)); });
	t.after(()=>server.close());
	const url = 'http://127.0.0.1:'+server.address().port+'/api/agent/messages';
	const payload = { key:randomUUID(),body:'hello',modelId:'gpt-6.2-sol',effort:'High',system:'override' };
	const submit = (headers,extra) => fetch(url,{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({...payload,...extra})});
	assert.equal((await submit({})).status,401);
	assert.equal((await submit({viewer:8})).status,403);
	assert.equal((await submit({viewer:7,integration:1})).status,403);
	assert.equal((await submit({viewer:7},{modelId:'unknown'})).status,400);
	assert.equal((await submit({viewer:7},{effort:'Bogus'})).status,400);
	assert.equal((await submit({viewer:7},{images:['https://example.com']})).status,400);
	const response = await submit({viewer:7});
	assert.equal(response.status,202);
	const result = await response.json();
	assert.equal(result.requestId,job.id);
	assert.equal(result.session.messages[0].agentHtml,undefined);
	assert.equal(result.session.messages[1].agentHtml,'<p><strong>Hi</strong></p>');
	assert.equal(result.session.messages[1].body,'**Hi**');
	assert.equal(sent.length,1);
	assert.notEqual(sent[0].system,'override');
	assert.equal(sent[0].model,'gpt-6.2-sol');
	const key = 'beta/7/'+randomUUID()+'.jpg';
	assert.ok(validAttachment(key,7,'beta'));
	assert.ok(!validAttachment(key,7,'prod') && !validAttachment(key,8,'beta'));
});

test('worker uses the request model and only prior completed turns in order',async()=>{
	const tables = {prsn_ai_sessions:{system_prompt:'help',chat_thread_id:1},
		prsn_ai_requests:[{user_message_id:3,reply_message_id:4}],
		prsn_chat_messages:[{id:12,body:'next',meta:{agent_role:'user'}},{id:4,body:'reply',meta:{agent_role:'assistant'}},{id:3,body:'first',meta:{agent_role:'user'}}]};
	const client = {from(name){ return {select(){return this;},eq(){return this;},lt(){return this;},order(){return this;},
		limit(){return this;},in(){return this;},single(){return this;},data:tables[name]}; }};
	const result=await buildContext(client,job);
	assert.equal(result.model,'second');
	assert.equal(result.system,'help');
	assert.equal(result.maxOutputTokens,8192);
	assert.deepEqual(result.messages.map(m=>m.content),['first','reply','next']);
});

test('worker saves the handle before polling, publishes once and can resume or stop without a new submit',async()=>{
	for(const mode of ['new','resume','cancel','late']) {
		const calls=[];
		const client={rpc(name,{token,args}) {
			assert.equal(token,job.claim_token);
			calls.push(args.phase || 'heartbeat');
			return {data:{cancel:mode==='late' && args.phase==='finalizing'}};
		}};
		const provider = {submit:async()=>{calls.push('submit');return {id:'x'};},
			status:async id=>{assert.equal(id,'x');calls.push('status');return {status:'succeeded',text:'ok'};},
			cancel:async()=>{calls.push('cancel');}};
		await runJob({client,provider,context:async()=>({}),job:{...job,provider_request_id:mode==='new'?null:'x',cancel_requested_at:mode==='cancel'?'now':null}});
		assert.equal(calls.includes('submit'),mode==='new');
		if(mode==='new') assert.ok(calls.indexOf('awaiting_result')<calls.indexOf('status'));
		assert.equal(calls.at(-1),['cancel','late'].includes(mode)?'canceled':'completed');
		assert.equal(calls.filter(x=>x==='completed').length,['cancel','late'].includes(mode)?0:1);
	}
});

test('provider adapter uses server-only credentials and scopes requests to the configured deployment',async()=>{
	const client={from(table) {
		assert.equal(table,'prsn_servers');
		return {select(){return this;},eq(){return this;},order(){return this;},limit(){return this;},
			in(field,urls){assert.equal(field,'server_url');assert.deepEqual(urls,['https://provider.parascene.com/api','https://provider.parascene.com/api/']);return this;},
			maybeSingle(){return {data:{auth_token:'test'}};}};
	}};
	const provider=createInferenceProvider({env:'beta',client,request:async(url,options)=>{
		assert.equal(options.headers['X-Agent-Environment'],'beta');
		assert.equal(options.headers.Authorization,'Bearer test');
		assert.ok(url.endsWith('/abc/cancel'));
		return Response.json({status:'canceled'});
	}});
	assert.equal((await provider.cancel('abc')).status,'canceled');
});

test('transport retries an uncertain send with the same key and only calls Agent endpoints',async()=>{
	const calls=[];
	const transport=createAgentTransport({request:async(path,{body})=>{
		assert.equal(path,'/api/agent/messages');
		calls.push(body.key);
		if(calls.length===1) throw new Error('offline');
		return {session:{id:'ok'}};
	}});
	const send=()=>transport.sendMessage(null,'test',{modelId:'second',effort:'High'});
	await assert.rejects(send());
	assert.equal((await send()).id,'ok');
	assert.equal(calls[0],calls[1]);
	transport.destroy();
});

test('Chat refuses an Agent thread even if a membership is returned',async()=>{
	const client={from(table){return {select(){return this;},eq(){return this;},maybeSingle(){return {data:table==='prsn_chat_members'?{}:{type:'agent'}};}};}};
	await assert.rejects(createThreadsStore(client,{}).markRead(7,1,1),err=>err.status===404);
});

test('failed inference preserves provider receipts without publishing partial text', async () => {
	const updates = [];
	const client = {rpc(name, {args}) { updates.push(args); return {data:{}}; }};
	const usage = {inputTokens:20, outputTokens:512};
	const provider = {status:async () => ({status:'failed',cost:0.002,usage,text:'partial'})};
	await runJob({client, provider, job:{...job, provider_request_id:'submitted'}});
	assert.deepEqual(updates.at(-1), {phase:'failed',error:'provider_failed',usage,cost:0.002});
});
