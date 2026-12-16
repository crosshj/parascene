// Synthetic, small JPEGs only. No account data. Set live to run once per paid model/count pair.
import sharp from 'sharp';
import { readFile, appendFile } from 'node:fs/promises';
const live = false;
const counts = [20, 100, 8, 4, 2, 600];
const models = [
	['nvidia/nemotron-3.5-super-vl:free', 'none',0,0],
	['z-ai/glm-5.3-flash', null,.2,1],
	['deepseek/deepseek-v4.1-flash-1214', null,.2,1],
	['openai/gpt-6.2-sol','low',2,10],
	['google/gemini-4-carbon',null,4,20],
	['anthropic/claude-opus-5.5','low',4,20],
	['openai/gpt-6.3-astra','low',8,40],
];
const file = new URL('image-count-costs.jsonl',import.meta.url);
const prior = (await readFile(file,'utf8').catch(e=>{if(e.code==='ENOENT')return '';throw e})).trim().split('\n').filter(Boolean).map(JSON.parse);
let total = prior.reduce((n,r)=>n+(r.cost??0),0);
console.log('Confirmed USD',total);
if (!live) process.exit();
if (!process.env.OPENROUTER_API_KEY) throw Error('Missing key');
let nvidiaOK=false;
for(const count of counts){
const images=[];
for(let i=0;i<count;i++){
	const color=i===0?'red':i===count-1?'blue':'green';
	const bytes=await sharp(Buffer.from(`<svg width="128" height="128" xmlns="http://www.w3.org/2000/svg"><rect width="128" height="128" fill="white"/><circle cx="64" cy="64" r="${40+i%18}" fill="${color}"/></svg>`)).jpeg().toBuffer();
	images.push({type:'image_url',image_url:{url:'data:image/jpeg;base64,'+bytes.toString('base64')}});
}
for (const [model,effort,prompt,completion] of models) {
	if(count>=100 && !/glm|deepseek/.test(model))continue;
	if(!prompt && nvidiaOK)continue;
	if(count<20 && prompt)continue;
	if(prior.some(r=>r.model===model&&r.count===count)) continue;
	if(total+(count*320*prompt+256*completion)/1e6>0.18) break;
	const body={model,max_tokens:256,provider:{require_parameters:true,max_price:{prompt,completion}},
		messages:[{role:'user',content:[{type:'text',text:'Reply only with the colors of the FIRST and LAST images, in order. Use two words.'},...images]}]};
	if(effort)body.reasoning={effort};
	const response=await fetch('https://openrouter.ai/api/v1/chat/completions',{method:'POST',redirect:'error',signal:AbortSignal.timeout(60000),
		headers:{Authorization:'Bearer '+process.env.OPENROUTER_API_KEY,'Content-Type':'application/json'},body:JSON.stringify(body)});
	const data=await response.json();
	const choice=data.choices?.[0];
	const row={model,count,status:response.status,provider:data.provider,cost:data.usage?.cost,input:data.usage?.prompt_tokens,
		finish:choice?.finish_reason,ends:/red\W+blue/i.test(choice?.message?.content||'')};
	if(row.cost>0)await appendFile(file,JSON.stringify(row)+'\n');
	total+=row.cost??0;
	console.log(row,total);
	if(!prompt && choice?.finish_reason==='stop') nvidiaOK=true;
	if(response.ok&&!Number.isFinite(row.cost))break;
	if(!response.ok)console.log(String(data.error?.message).slice(0,120),String(data.error?.metadata?.raw||'').replace(/data:image[^ ]+/g,'').slice(0,160));
}
}
