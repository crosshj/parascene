import { isBlueNegativePromptRoute } from '../../shared.js';

const IMAGE_KEYS = new Set(['image', 'image_url', 'input_images']);

function matchPreset(catalog, output, preset) {
	if (!preset?.methodKey) return null;
	for (const model of catalog?.[output]?.models || []) {
		const selector = model.fields?.find((field) => field.key === 'variant' || field.key === 'finetune');
		for (const option of selector?.options || [null]) {
			const routes = option?.routes || model.routes || {};
			if (Number(option?.serverId || model.serverId) !== Number(preset.serverId)) continue;
			const matched = Object.values(routes).some((route) => route?.method === preset.methodKey &&
				(route.modelField ? option?.value : route?.model) === preset.model);
			if (!matched) continue;
			return { family: model.id, values: selector ? { [selector.key]: option.value } : {} };
		}
	}
	return null;
}

function locate(catalog, preset, preferred) {
	const outputs = [preferred, ...Object.keys(catalog || {})].filter((key, index, all) => key && all.indexOf(key) === index);
	for (const output of outputs) {
		const matched = matchPreset(catalog, output, preset);
		if (matched) return { output, matched };
	}
	return { output: preferred || 'image', matched: null };
}

function modelFields(model, chosen) {
	const fields = [];
	const extras = [];
	for (const field of model?.fields || []) {
		fields.push(field);
		const options = Array.isArray(field.options) ? field.options : [];
		const option = options.find((item) => String(item?.value ?? '') === String(chosen.get(field.key) || '')) || options[0];
		if (Array.isArray(option?.fields)) extras.push(...option.fields);
	}
	return fields.concat(extras);
}

function textOf(value) {
	if (typeof value === 'string') return value;
	if (typeof value === 'number' || typeof value === 'boolean') return String(value);
	return '';
}

function argValue(args, field) {
	for (const name of [field.key, field.argument]) {
		if (!name || !Object.hasOwn(args, name)) continue;
		const value = args[name];
		if (value == null || value === '') continue;
		return value;
	}
	return undefined;
}

function imageList(args) {
	const listed = Array.isArray(args.input_images) ? args.input_images : [];
	const urls = listed.filter((item) => typeof item === 'string' && item.trim()).map((item) => item.trim());
	const single = typeof args.image_url === 'string' ? args.image_url.trim() : typeof args.image === 'string' ? args.image.trim() : '';
	if (!urls.length && single) urls.push(single);
	return urls;
}

/**
 * Map a creation's saved server, method, and args onto the create pane's model and fields.
 * A mutate image replaces the original inputs. Recreate keeps the inputs the creation used.
 * @param {object} catalog
 * @param {object} snapshot
 * @param {{ image?: string, sourceId?: number|null, groupId?: number|null, published?: boolean }|null} mutate
 */
export function formFromCreation(catalog, snapshot = {}, mutate = null) {
	const args = snapshot.args && typeof snapshot.args === 'object' && !Array.isArray(snapshot.args) ? snapshot.args : {};
	const preferred = snapshot.output === 'video' || snapshot.output === 'audio' ? snapshot.output : 'image';
	const preset = {
		serverId: Number(snapshot.serverId),
		methodKey: typeof snapshot.methodKey === 'string' ? snapshot.methodKey.trim() : '',
		model: typeof args.model === 'string' ? args.model.trim() : '',
	};
	const located = locate(catalog, preset, preferred);
	const model = (catalog?.[located.output]?.models || []).find((item) => item.id === located.matched?.family) || null;
	const values = { ...(located.matched?.values || {}) };
	const chosen = new Map(Object.entries(values));
	if (model) {
		for (const field of modelFields(model, chosen)) {
			if (field.type === 'image' || field.type === 'audio' || field.type === 'video') continue;
			if (IMAGE_KEYS.has(field.key) || IMAGE_KEYS.has(field.argument)) continue;
			if (values[field.key]) continue;
			const text = textOf(argValue(args, field));
			if (!text) continue;
			values[field.key] = text;
			chosen.set(field.key, text);
		}
	} else {
		for (const [key, value] of Object.entries(args)) {
			if (IMAGE_KEYS.has(key) || key === 'model') continue;
			const text = textOf(value);
			if (text) values[key] = text;
		}
	}
	const userPrompt = typeof snapshot.userPrompt === 'string' ? snapshot.userPrompt.trim() : '';
	if (userPrompt) values.prompt = userPrompt;
	if (isBlueNegativePromptRoute({ serverId: preset.serverId, methodKey: preset.methodKey, args: { model: preset.model } })) {
		const negative = textOf(args.negative_prompt).trim();
		if (negative) values.negative_prompt = negative;
	}
	const styleKey = typeof snapshot.styleKey === 'string' ? snapshot.styleKey.trim() : '';
	const mutateImage = typeof mutate?.image === 'string' ? mutate.image.trim() : '';
	const urls = mutateImage ? [mutateImage] : imageList(args);
	const sources = {};
	if (mutateImage) {
		sources[mutateImage] = {
			sourceId: Number(mutate.sourceId) > 0 ? Number(mutate.sourceId) : null,
			groupId: Number(mutate.groupId) > 0 ? Number(mutate.groupId) : null,
			published: mutate.published === true,
		};
	}
	return {
		output: located.output,
		handoff: {
			preset: preset.methodKey ? preset : null,
			values,
			styleKey,
			image: urls[0] || '',
			extraImages: urls.slice(1),
			sources,
		},
	};
}

/** Copy provider argument names onto the field keys of the model this handoff selects. */
export function alignHandoffValues(catalog, output, handoff) {
	if (!handoff?.values || !handoff.preset) return handoff;
	const located = locate(catalog, handoff.preset, output);
	if (!located.matched) return handoff;
	const model = (catalog?.[located.output]?.models || []).find((item) => item.id === located.matched.family);
	const values = { ...located.matched.values, ...handoff.values };
	const chosen = new Map(Object.entries(values));
	for (const field of modelFields(model, chosen)) {
		if (values[field.key]) continue;
		const text = textOf(argValue(values, field));
		if (text) values[field.key] = text;
	}
	return { ...handoff, values };
}
