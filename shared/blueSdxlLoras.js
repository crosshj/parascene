import { PARASCENE_BLUE_SERVER_ID } from './generationDefaults.js';

/** Blue SDXL and Pony checkpoints. Pony is SDXL. The provider applies these on text-to-image only. */
const MODEL_PREFIXES = ['checkpoints/xl/', 'checkpoints/pony/'];
/** Checkpoints whose workflows read negative_prompt. Pony image-to-image is not a route. */
const NEGATIVE_PROMPT_PREFIXES = ['checkpoints/1.5/', 'checkpoints/xl/', 'checkpoints/pony/'];
const MAX_LORA_STACK = 20;
const MIN_STRENGTH = -2;
const MAX_STRENGTH = 2;

/**
 * Hardcoded Blue LoRA catalog. Ids match the provider catalog.
 * Thumbs are local so the picker does not depend on a live capabilities response.
 */
export const BLUE_SDXL_LORAS = [
	{
		id: 'detail_tweaker_xl',
		label: 'Detail Tweaker XL',
		defaultStrength: 1.5,
		triggerWords: [],
		thumb: '/images/loras/detail-tweaker-xl.jpg',
		url: 'https://civitai.com/models/122359/detail-tweaker-xl',
	},
	{
		id: 'xl_more_art_full',
		label: 'xl_more_art-full',
		defaultStrength: 0.8,
		triggerWords: ['Aerial'],
		thumb: '/images/loras/xl-more-art.jpg',
		url: 'https://civitai.com/models/124347/xlmoreart-full-xlreal-enhancer',
	},
	{
		id: 'super_eye_detailer_xl',
		label: 'Super Eye Detailer XL',
		defaultStrength: 0.7,
		triggerWords: ['detailed eyes', 'perfect eyes', 'photorealistic eyes', 'perfect skin texture', 'freckles'],
		thumb: '/images/loras/super-eye-detailer-xl.jpg',
		url: 'https://civitai.com/models/178167/detailsliderbystable-yogi?modelVersionId=1071060',
	},
	{
		id: 'realistic_skin_texture_xl',
		label: 'Realistic Skin Texture XL',
		defaultStrength: 0.6,
		triggerWords: ['skin texture style', 'detailed skin pore', 'detailed skin', 'realistic skin'],
		thumb: '/images/loras/realistic-skin-xl.jpg',
		url: 'https://civitai.com/models/580857?modelVersionId=707763',
	},
	{
		id: 'hand_detail_xl',
		label: 'Hand Detail XL',
		defaultStrength: 0.8,
		triggerWords: ['hand'],
		thumb: '/images/loras/hand-detail-xl.jpg',
		url: 'https://civitai.com/models/260852/hand-detail-xl-lora?modelVersionId=294259',
	},
];

const byId = new Map(BLUE_SDXL_LORAS.map((lora) => [lora.id, lora]));

export function loraById(id) {
	return byId.get(String(id || '').trim()) || null;
}

export function isBlueSdxlRoute(call) {
	if (Number(call?.serverId) !== Number(PARASCENE_BLUE_SERVER_ID)) return false;
	if (call?.methodKey !== 'text2image') return false;
	const model = String(call?.args?.model || '');
	return MODEL_PREFIXES.some((prefix) => model.startsWith(prefix));
}

/** SD 1.5 and SDXL text-to-image, plus SDXL image-to-image. */
export function isBlueNegativePromptRoute(call) {
	if (Number(call?.serverId) !== Number(PARASCENE_BLUE_SERVER_ID)) return false;
	const method = call?.methodKey;
	if (method !== 'text2image' && method !== 'image2image') return false;
	const model = String(call?.args?.model || '');
	if (method === 'image2image' && !model.startsWith('checkpoints/xl/')) return false;
	return NEGATIVE_PROMPT_PREFIXES.some((prefix) => model.startsWith(prefix));
}

export function attachRequestedNegativePrompt(call, raw) {
	if (!isBlueNegativePromptRoute(call)) return '';
	return String(raw || '').trim();
}

function clampStrength(value, fallback) {
	const number = Number(value);
	const strength = Number.isFinite(number) ? number : Number(fallback);
	if (!Number.isFinite(strength) || strength === 0) return null;
	return Math.min(MAX_STRENGTH, Math.max(MIN_STRENGTH, Math.round(strength * 10) / 10));
}

/** Keep known ids, in catalog order, with a usable strength. */
export function normalizeLoraStack(raw) {
	const requested = new Map();
	for (const item of Array.isArray(raw) ? raw : []) {
		if (!item || typeof item !== 'object') continue;
		const id = String(item.id || '').trim();
		if (!byId.has(id) || requested.has(id)) continue;
		requested.set(id, item.strength);
		if (requested.size >= MAX_LORA_STACK) break;
	}
	const stack = [];
	for (const lora of BLUE_SDXL_LORAS) {
		if (!requested.has(lora.id)) continue;
		const strength = clampStrength(requested.get(lora.id), lora.defaultStrength);
		if (strength == null) continue;
		stack.push({ id: lora.id, strength });
	}
	return stack;
}

/** LoRAs to send with a create call. Other routes drop the stack. */
export function attachRequestedLoras(call, requested) {
	if (!isBlueSdxlRoute(call)) return [];
	return normalizeLoraStack(requested);
}

/** LoRAs stored on a creation, known ones first in catalog order. */
export function lorasUsedFromArgs(args) {
	const raw = Array.isArray(args?.loras) ? args.loras : [];
	const known = normalizeLoraStack(raw);
	const seen = new Set(known.map((item) => item.id));
	const extra = [];
	for (const item of raw) {
		if (seen.size >= MAX_LORA_STACK) break;
		if (!item || typeof item !== 'object') continue;
		const id = String(item.id || '').trim();
		if (!id || seen.has(id)) continue;
		const number = Number(item.strength);
		if (!Number.isFinite(number) || number === 0) continue;
		const strength = Math.min(MAX_STRENGTH, Math.max(MIN_STRENGTH, Math.round(number * 10) / 10));
		if (strength === 0) continue;
		seen.add(id);
		extra.push({ id, strength });
	}
	return [...known, ...extra].map((item) => {
		const entry = loraById(item.id);
		return {
			id: item.id,
			label: entry?.label || item.id,
			strength: item.strength,
			thumb: entry?.thumb || '',
			url: entry?.url || '',
		};
	});
}

export function promptHasPhrase(prompt, phrase) {
	const text = String(phrase || '').trim();
	if (!text) return false;
	const escaped = text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	return new RegExp(`(?:^|\\W)${escaped}(?:$|\\W)`, 'i').test(String(prompt || ''));
}

export function missingTriggerWords(prompt, words) {
	return (Array.isArray(words) ? words : []).filter((word) => word && !promptHasPhrase(prompt, word));
}

export function appendTriggerWords(prompt, words) {
	const missing = missingTriggerWords(prompt, words);
	if (!missing.length) return String(prompt || '');
	const extra = missing.join(', ');
	const base = String(prompt || '').trim();
	return base ? `${base}, ${extra}` : extra;
}
