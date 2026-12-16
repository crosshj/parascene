import { agentMarkdown } from '../utils/agentMarkdown.js';
import { agentSettings } from '../services/agent/settings.js';
import { validAttachment, bucket } from '../services/agent/attachments.js';
import express from 'express';
import { createHash, randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { requireAuth } from './middleware/auth.js';
import { createAgentStore, fail, data } from '../db/agent.js';
import { ASSISTANT_MODELS } from '../../shared/agentModels.js';
import { environment } from '../services/agent/provider.js';

const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const errors = {
	agent_limit:[429,'Agent request limit reached.'], agent_busy:[409,'Stop the active request first.'],
	agent_missing:[404,'Agent session not found.'], send_key_conflict:[409,'This send key has already been used.'],
	23505:[409,'That name is already in use.'], 23503:[404,'Agent item no longer exists.'], '22P02':[400,'Invalid identifier.'],
};
async function formatTranscript(result) {
	const transcript = await result;
	for (const message of transcript.messages || []) {
		if (message.role === 'assistant') message.agentHtml = agentMarkdown(message.body);
	}
	return transcript;
}

export function createAgentRoutes({ client, users, store = createAgentStore }) {
	const router = express.Router();
	router.use(requireAuth, async (req,res,next) => {
		res.set('Cache-Control','private, no-store');
		try {
			const viewer = Number(req.auth.userId);
			if (req.auth.integrationAccess && !req.auth.oauthScopes?.split(/\s+/).includes('agent')) fail(403,'Agent scope required.');
			const [profile,user] = await Promise.all([users.profileByUserId(viewer),users.byId(viewer)]);
			if (profile?.user_name?.toLowerCase() !== 'oceanman' || !user || user.meta?.suspended ||
				(process.env.AGENT_USER_ID && viewer !== Number(process.env.AGENT_USER_ID))) fail(403,'Agent unavailable.');
			req.agent = store(client,viewer);
			next();
		} catch (error) { next(error); }
	});
	const handle = fn => async (req,res,next) => {
		try { res.json(await fn(req,res) ?? { ok:true }); } catch (e) { next(e); }
	};
	router.get('/models',handle(async () => ({ models:ASSISTANT_MODELS })));
	router.get('/library',handle(req => req.agent.library()));
	router.get('/sessions/:id',handle(req => formatTranscript(req.agent.session(req.params.id))));
	router.get('/sessions/:id/messages',handle(req => formatTranscript(req.agent.page(req.params.id,req.query.before,req.query.after))));
	router.get('/requests/:id',handle(req => req.agent.request(req.params.id)));
	router.post('/requests/:id/cancel',handle(async req => {
		const { sessionId } = await req.agent.request(req.params.id);
		await req.agent.action('cancel',{ chatId:sessionId,requestId:req.params.id });
		return formatTranscript(req.agent.session(sessionId));
	}));
	router.post('/sessions/:id/read',handle(req => req.agent.action('read',{ chatId:req.params.id,messageId:req.body.messageId })));
	router.post('/folders',handle(req => req.agent.organize({type:'createFolder',title:req.body.title})));
	router.patch('/folders/:id',handle(req => req.agent.organize({type:'renameFolder',folderId:req.params.id,title:req.body.title})));
	router.delete('/folders/:id',handle(req => req.agent.organize({type:'deleteFolder',folderId:req.params.id})));
	router.patch('/sessions/:id',handle(req => req.agent.organize({type:req.body.type,chatId:req.params.id,folderId:req.body.folderId,title:req.body.title})));
	router.delete('/sessions/:id',handle(req => req.agent.organize({type:'delete',chatId:req.params.id})));
	router.get('/attachments/:key(*)',async (req,res,next) => {
		try {
			const key = req.params.key;
			if (!validAttachment(key,req.auth.userId,environment)) fail(404,'Image unavailable.');
			const image = await data(client.storage.from(bucket).download(key));
			res.type('image/jpeg').send(Buffer.from(await image.arrayBuffer()));
		} catch (e) { next(e); }
	});
	router.post('/attachments',express.raw({type:'image/*',limit:'12mb'}),handle(async req => {
		if (!Buffer.isBuffer(req.body)) fail(400,'Choose an image.');
		const key = environment + '/' + req.auth.userId + '/' + randomUUID() + '.jpg';
		const bytes = await sharp(req.body,{limitInputPixels:50000000}).rotate().resize({width:2048,height:2048,fit:'inside',withoutEnlargement:true})
			.jpeg({quality:88}).toBuffer().catch(() => fail(400,'Invalid image.'));
		await data(client.storage.from(bucket).upload(key,bytes,{contentType:'image/jpeg'}));
		return { key, bytes:bytes.length, url:'/api/agent/attachments/' + key };
	}));
	router.post('/messages',handle(async (req,res) => {
		const { key,sessionId=null,body,modelId,effort,images=[] } = req.body || {};
		if (typeof key !== 'string' || !uuid.test(key) || (sessionId !== null && (typeof sessionId !== 'string' || !uuid.test(sessionId))) || typeof body !== 'string' ||
			body.length>4000 || !Array.isArray(images) || (!body.trim() && !images.length)) fail(400,'Invalid Agent message.');
		const model = ASSISTANT_MODELS.find(m => m.id === modelId);
		if (!model) fail(400,'Select an available model.');
		if (!model.efforts.includes(effort)) fail(400,`Select an available thinking effort for ${model.label}.`);
		if (images.length > model.maxImages || !images.every(k=>validAttachment(k,req.auth.userId,environment))) fail(400,'This model cannot use these images.');
		const payload = { sessionId,body:body.trim(),model:model.id,effort,images };
		const accepted = await req.agent.send({ ...payload,key,hash:createHash('sha256').update(JSON.stringify(payload)).digest('hex'),
			title:body.trim().replace(/\s+/g,' ').slice(0,48) || 'Image', dailyLimit:Number(process.env.AGENT_DAILY_LIMIT) || 100,
			system:agentSettings.system, promptVersion:agentSettings.promptVersion });
		res.status(202);
		return { ...accepted, session:await formatTranscript(req.agent.session(accepted.sessionId)) };
	}));
	router.use((err,req,res,next) => {
		const [status,message] = (Object.hasOwn(errors,err.code) && errors[err.code]) || (Object.hasOwn(errors,err.message) && errors[err.message]) || (err.status && err.status<500 ? [err.status,err.message] : [503,req.route?.path === '/models' ? 'Could not load models.' :
				req.route?.path === '/messages' ? 'Could not confirm your message was sent.' :
				req.method === 'GET' ? 'Could not load session data.' : 'Could not save your changes.']);
		if (status>=500) console.warn('[agent]',req.method,req.route?.path,err.code || err.providerStatus || status);
		res.status(status).json({ message });
	});
	return router;
}
