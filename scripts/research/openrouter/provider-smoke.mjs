// Run from the Parascene root with the sibling provider checked out.
// Default checks catalog parity offline. The live option sends synthetic chat only.
import { mkdtemp, appendFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import assert from 'node:assert/strict';
import express from 'express';
import { createInferenceProvider } from '../../../server/services/agent/provider.js';
import { agentSettings } from '../../../server/services/agent/settings.js';
import { ASSISTANT_MODELS } from '../../../shared/agentModels.js';
import { createLLMHandler, listLanguageModels } from '../../../../parascene-provider/api/llm.js';

const live = false;
assert.deepEqual((await listLanguageModels('fixture')).map(({history, ...m}) => m), ASSISTANT_MODELS);
console.log('Agent and provider catalogs match');
if (!live) process.exit();
if (!process.env.OPENROUTER_API_KEY) throw Error('Missing OpenRouter credential');

const token = randomUUID();
const app = express();
const directory = await mkdtemp(join(tmpdir(), 'provider-test-'));
app.use(express.json(), (req,res,next) => {
	if (req.headers.authorization !== 'Bearer ' + token) return res.sendStatus(401);
	next();
}, createLLMHandler({directory}));
const server = await new Promise(resolve => {
	const http = app.listen(0, '127.0.0.1', () => resolve(http));
});
const client = { from() {
	return {
		select(){return this;}, eq(){return this;}, in(){return this;},
		order(){return this;}, limit(){return this;}, maybeSingle(){return {data:{auth_token:token}};},
	};
} };
const provider = createInferenceProvider({client, env:'local', serverUrl:'http://127.0.0.1:'+server.address().port+'/api'});
try {
	for (const model of ASSISTANT_MODELS) {
		const start = Date.now();
		const {id} = await provider.submit({
			key:randomUUID(), model:model.id, effort:model.defaultEffort, maxOutputTokens:512,
			system:agentSettings.system+' For this test respond only with the final color in uppercase.',
			messages:[
				{role:'user',content:'My bike is blue.'},
				{role:'assistant',content:'Blue.'},
				{role:'user',content:'Correction, my bike is green. What color is it?'},
			],
		});
		let result;
		do {
			await wait(300);
			result = await provider.status(id);
		} while (result.status === 'processing' && Date.now()-start < 60000);
		if (result.status === 'processing') await provider.cancel(id);
		const row = {model:model.id, status:result.status, http:result.upstreamStatus, ms:Date.now()-start,
			correct:result.text?.trim()==='GREEN', cost:result.cost, usage:result.usage};
		console.log(row.model, row.status, row.http, row.correct, row.cost);
		if (row.cost > 0) await appendFile(new URL('provider-costs.jsonl',import.meta.url),JSON.stringify(row)+'\n');
		if (!row.correct) process.exitCode = 1;
	}
} finally {
	server.close();
}
