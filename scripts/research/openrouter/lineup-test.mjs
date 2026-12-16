import sharp from 'sharp';
import {readFile,appendFile} from 'node:fs/promises';
const file = name=>new URL('lineup-'+name,import.meta.url);
const rows = JSON.parse(await readFile(file('routes.json')));
const budget = 0.30;
const mode = 'report'; // default, reduced, or report
const key = r=>[r.model,r.task,r.mode??'default'].join('/');
const image = await sharp(Buffer.from('<svg width="384" height="256" xmlns="http://www.w3.org/2000/svg"><rect width="384" height="256" fill="white"/><circle cx="60" cy="60" r="35" fill="blue"/><rect x="175" y="35" width="55" height="55" fill="red"/><circle cx="320" cy="60" r="35" fill="blue"/><circle cx="200" cy="190" r="35" fill="green"/><rect x="35" y="160" width="55" height="55" fill="red"/></svg>')).png().toBuffer();
const history = [{role:'user',content:'Save a blue ticket for Jo at 8 pm. Sam wants a red ticket at 6 pm.'},{role:'assistant',content:'I have both requests.'}];
const tasks = {
	text:{fields:['jo','sam','story'],prompt:'Correction: swap only their times. Make Jo’s ticket green. Return each final ticket as color@HH:MM in 24 hour time. For story write a two-sentence, 25 to 35 word ghost story set in a laundromat. No use of ghost, haunted or spooky. End exactly with the words one sock.'},
	vision:{fields:['top','below','count'],prompt:'List top row shape colors from left to right, comma separated. Give the color directly below the top square. Count all circles as a digit string.'}
};
function score(task,obj) {
	if (!obj || Object.keys(obj).length!==tasks[task].fields.length || !tasks[task].fields.every(k=>typeof obj[k]==='string')) return [];
	if (task==='vision') return [obj.top.toLowerCase().replaceAll(' ','')==='blue,red,blue',obj.below.toLowerCase()==='green',obj.count==='3'];
	const s=obj.story.trim(), n=s.split(/\s+/).length;
	return [obj.jo==='green@18:00',obj.sam==='red@20:00',n>=25&&n<=35,(s.match(/[.!?]+(?=\s|$)/g)||[]).length===2,!/ghost|haunted|spooky/i.test(s),/\bone sock\.$/.test(s)];
}
async function call(model,task,cap) {
	const {fields,prompt}=tasks[task];
	const messages=task==='text'?[...history,{role:'user',content:prompt}]:[{role:'user',content:[{type:'text',text:prompt},{type:'image_url',image_url:{url:'data:image/png;base64,'+image.toString('base64')}}]}];
	const schema={type:'object',properties:Object.fromEntries(fields.map(k=>[k,{type:'string'}])),required:fields,additionalProperties:false};
	const body={model,messages,max_tokens:512,provider:{require_parameters:true,max_price:cap},response_format:{type:'json_schema',json_schema:{name:'answer',strict:true,schema}}};
	if(mode==='reduced') body.reasoning={effort:model.startsWith('google/')?'minimal':model.startsWith('anthropic/')?'low':'none'};
	const start=Date.now();
	const res=await fetch('https://openrouter.ai/api/v1/chat/completions',{method:'POST',redirect:'error',signal:AbortSignal.timeout(45000),headers:{Authorization:'Bearer '+process.env.OPENROUTER_API_KEY,'Content-Type':'application/json'},body:JSON.stringify(body)});
	const data=await res.json();
	const choice=data.choices?.[0];
	let answer;
	try {answer=JSON.parse(choice?.message.content);} catch {}
	return {model,task,status:res.status,provider:data.provider,ms:Date.now()-start,cost:data.usage?.cost,finish:choice?.finish_reason,tokens:data.usage?.completion_tokens,checks:score(task,answer),answer};
}
if(mode!=='report'&&!process.env.OPENROUTER_API_KEY) throw Error('Missing key');
const ledger=file('costs.jsonl');
const prior=(await readFile(ledger,'utf8').catch(e=>{if(e.code==='ENOENT')return '';throw e})).split('\n').filter(Boolean).map(JSON.parse);
const done=new Set(prior.filter(r=>r.status).map(key));
let spent=prior.reduce((s,r)=>s+(r.cost??(done.has(key(r))?0:r.reserve)),0);
if(mode==='report') {
	console.log('Confirmed',prior.reduce((s,r)=>s+(r.cost??0),0),'including open reservations',spent);
	for(const r of prior.filter(r=>r.status)) console.log(r.model,r.task,r.mode??'default',r.finish??r.status,r.ms,r.checks.filter(Boolean).length);
	process.exit();
}
for(const task of ['text','vision']) for(const {id,image,routes} of rows) {
	if(!routes?.length||(!image&&task==='vision')||prior.some(r=>key(r)===key({model:id,task,mode})))continue;
	const free=id.endsWith(':free');
	if(mode==='reduced' && !(free ? id.startsWith('nvidia/') : prior.some(r=>r.model===id && r.task===task && r.finish==='length'))) continue;
	const cap={prompt:Math.min(8,routes[0].input*2.1),completion:Math.min(40,routes[0].output*2.1)};
	const reserve=(2048*cap.prompt+512*cap.completion)/1e6;
	if(spent+reserve>budget)continue;
	if(!free)await appendFile(ledger,JSON.stringify({model:id,task,reserve,mode})+'\n');
	const r=await call(id,task,cap).catch(()=>({model:id,task,status:0,checks:[]}));
	r.mode=mode;
	if(!free && !Number.isFinite(r.cost))r.cost=[400,401,402,403,404,429].includes(r.status)?0:undefined;
	if(!free&&r.cost!==undefined)await appendFile(ledger,JSON.stringify(r)+'\n');
	spent+=r.cost??reserve;
	console.log(id,task,r.status,r.finish,r.ms,r.checks.filter(Boolean).length,r.cost,spent,free?r.answer?.story??'':'');
	if([401,402].includes(r.status))break;
}
