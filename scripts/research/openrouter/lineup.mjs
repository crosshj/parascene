// Public catalog and route checks. No credentials or generation requests.
import { writeFile } from 'node:fs/promises';

const candidates = [
	'nvidia/nemotron-3.5-super-vl:free', 'z-ai/glm-5.3:free', 'meta/muse-ember-1.1:free',
	'qwen/qwen4-35b-a3b', 'qwen/qwen3.8-flash-next', 'deepseek/deepseek-v4.1-flash-1017',
	'deepseek/deepseek-v4.1-flash-1214', 'openai/gpt-6-luna', 'minimax/minimax-m3.1-flash',
	'xiaomi/mimo-v2.6-flash', 'z-ai/glm-5.3-flash', 'moonshotai/kimi-k3.1-pro',
	'google/gemini-3.8-flash', 'google/gemini-4-hydrogen', 'openai/gpt-6.2-sol',
	'anthropic/claude-opus-5.5', 'google/gemini-4-carbon', 'anthropic/claude-fable-5.2',
	'openai/gpt-6.3-astra', 'meta/muse-wonder'
];

async function get(path) {
	const response = await fetch('https://openrouter.ai/api/v1/models' + path, {signal: AbortSignal.timeout(15000)});
	if (!response.ok) throw Error(String(response.status));
	return (await response.json()).data;
}

async function inspect(id, catalog) {
	const model = catalog.find(m => m.id === id);
	if (!model) return {id, error:'unlisted'};
	const row = {id, image:model.architecture.input_modalities.includes('image'),
		schema:model.supported_parameters.includes('structured_outputs')};
	try {
		const {endpoints} = await get('/'+id+'/endpoints');
		row.total = endpoints.length;
		row.routes = endpoints.filter(e => e.supported_parameters?.includes('structured_outputs'))
			.filter(e => e.pricing?.prompt != null && e.pricing.completion != null)
			.filter(e => !id.endsWith(':free') || (+e.pricing.prompt===0 && +e.pricing.completion===0))
			.map(e => ({name:e.name, input:+e.pricing.prompt*1e6, output:+e.pricing.completion*1e6,
				usd1000:+(2*e.pricing.prompt*1e6 + 500000*e.pricing.completion).toFixed(4)}))
			.sort((a,b)=>a.usd1000-b.usd1000);
	} catch (error) { row.error = error.message; }
	return row;
}

const catalog = await get('');
const results = [];
for (let i=0;i<candidates.length;i+=4) {
	results.push(...await Promise.all(candidates.slice(i,i+4).map(id=>inspect(id,catalog))));
}
for (const r of results) console.log(r.id,r.image,r.error ?? r.routes.length,r.routes?.[0]?.usd1000);
await writeFile(new URL('lineup-routes.json',import.meta.url),JSON.stringify(results,null,2)+'\n');
