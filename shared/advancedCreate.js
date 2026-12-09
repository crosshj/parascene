// Resolve only catalog-declared fields. Menu selections describe a variant and
// never become provider arguments unless the route explicitly names modelField.
export function resolveAdvancedCreate(catalog, intent, { validate = true, founder = false } = {}) {
	const { output, family, values = {} } = intent || {};
	const node = Object.hasOwn(catalog, output) && catalog[output];
	const model = node?.models ? node.models.find(item => item.id === family) : node;
	if (!model?.fields) throw new Error('Choose an available model.');
	const fields = [...model.fields];
	let routes = model.routes;
	let serverId = model.serverId;
	let credits = model.credits;
	let prices = model.prices;
	let server = model.server;
	let label = model.label || 'Upload';
	const args = {};
	const roles = new Set();
	const imageFields = {};
	const gated = [];
	let missingRequirement;
	for (const field of fields) {
		const { key, type } = field;
		if (field.show_when?.field && !showWhenMatches(field.show_when, values[field.show_when.field])) continue;
		let value = Object.hasOwn(values, key) ? values[key] : '';
		if (type === 'select') {
			const option = value === '' ? field.options[0] : field.options.find(item => String(item.value ?? item) === value);
			if (!option) throw new Error('Choose an available ' + field.label + '.');
			value = option.value ?? option;
			if (option.fields) fields.push(...option.fields);
			routes = option.routes ?? routes;
			serverId = option.serverId ?? serverId;
			server = option.server ?? server;
			credits = option.credits ?? credits;
			prices = option.prices ?? prices;
			if (key === 'variant' || key === 'finetune') {
				label = option.label || label;
				continue;
			}
		}
		if (typeof value !== 'string') throw new Error('Invalid ' + field.label + '.');
		const argument = field.argument || key;
		if (type === 'boolean') {
			const present = Object.hasOwn(values, key);
			args[argument] = value === 'true' || (!present && field.default === true);
			if (field.methods?.length) gated.push({ argument, methods: field.methods });
			continue;
		}
		if (!value.trim()) {
			if (field.required && !missingRequirement) {
				const verb = ['image', 'video', 'audio'].includes(type) ? 'Choose ' : 'Enter ';
				missingRequirement = { message: verb + field.label.toLowerCase() + ' before creating.', field: key };
			}
			continue;
		}
		if (field.role) roles.add(field.role);
		if (type === 'number') {
			const number = Number(value);
			if (!Number.isFinite(number)) throw new Error('Check ' + field.label + '.');
			if (field.min != null && number < Number(field.min)) throw new Error(field.label + ' must be at least ' + field.min + '.');
			if (field.max != null && number > Number(field.max)) throw new Error(field.label + ' must be at most ' + field.max + '.');
		}
		const list = ['input_images', 'input_audio_urls', 'input_video_urls'].includes(argument);
		args[argument] = list ? [value] : type === 'number' ? Number(value) : value;
		if (field.methods?.length) gated.push({ argument, methods: field.methods });
		if (type === 'image') imageFields[argument] = { type: list ? 'image_url_array' : 'image_url' };
	}
	const role = ['audio', 'video', 'image', 'ref', 'text'].find(key => routes?.[key] && (roles.has(key) || key === 'text')) || Object.keys(routes || {})[0];
	const route = routes?.[role];
	if (!route?.method) throw new Error('This selection has no available method.');
	for (const gate of gated) {
		if (!gate.methods.includes(route.method)) delete args[gate.argument];
	}
	if (!missingRequirement && role !== 'text' && !roles.has(role)) {
		missingRequirement = { message: 'Choose media for this model before creating.' };
	}
	if (validate && missingRequirement) throw Object.assign(new Error(missingRequirement.message), missingRequirement);
	const executionModel = route.modelField ? values[route.modelField] || fields.find(field => field.key === route.modelField)?.options[0]?.value : route.model;
	if (validate && args.image && intent.extraImages?.length) throw new Error('This model accepts one start image. Choose a single image before creating.');
	if (args.input_images && intent.extraImages?.length) {
		if (!Array.isArray(intent.extraImages) || intent.extraImages.some(url => typeof url !== 'string' || !url.trim())) throw new Error('Invalid image selection.');
		args.input_images.push(...intent.extraImages);
	}
	if (executionModel) args.model = executionModel;
	const scheduled = scheduledCredits(catalog.creditBands, executionModel, args.duration_seconds);
	if (scheduled != null) credits = scheduled;
	const quoted = quoteModelPrices(prices, args, founder);
	if (quoted?.unpriced) {
		const message = 'This resolution or duration is not available.';
		if (validate) throw new Error(message);
		if (!missingRequirement) missingRequirement = { message };
	} else if (quoted) {
		if (validate && quoted.tooManyReferences) throw new Error('This model accepts up to ' + quoted.maxReferences + ' reference images.');
		credits = quoted.credits;
	}
	return {
		missingRequirement, server, serverId, methodKey: route.method, role, credits, label, args, fields: imageFields,
		founderOnly: Boolean(model.founderOnly),
		founderCredits: quoted && !quoted.unpriced && !founder ? quoted.founderCredits : null,
	};
}

const SHARED_MODEL_METHODS = new Set([
	'replicate', 'replicatePro', 'replicateVideo', 'replicateSpeech', 'replicateMusic',
]);

function routeMatches(route, method, modelId) {
	if (route?.method !== method) return false;
	if (route.model && modelId) return route.model === modelId;
	if (route.model && !modelId) return !SHARED_MODEL_METHODS.has(method);
	return !route.model || !modelId;
}

function routesFor(model) {
	const found = [];
	for (const route of Object.values(model?.routes || {})) found.push({ route, founderOnly: Boolean(model?.founderOnly) });
	for (const field of model?.fields || []) {
		for (const option of field.options || []) {
			for (const route of Object.values(option?.routes || {})) {
				found.push({ route, founderOnly: Boolean(model?.founderOnly || option?.founderOnly) });
			}
		}
	}
	return found;
}

/** Models with founderOnly stay out of the list everyone else is shown. */
export function modelsForPlan(models, founder) {
	const list = Array.isArray(models) ? models : [];
	if (founder) return list;
	return list.filter((model) => model?.founderOnly !== true);
}

/** Catalog copy for a viewer. Founder-only models are removed unless the viewer is a Founder. */
export function catalogForPlan(catalog, founder) {
	if (founder || !catalog || typeof catalog !== 'object') return catalog;
	const next = { ...catalog };
	for (const [key, node] of Object.entries(catalog)) {
		if (!Array.isArray(node?.models)) continue;
		next[key] = { ...node, models: modelsForPlan(node.models, false) };
	}
	return next;
}

export function isFounderOnlyCall(catalog, method, args) {
	const modelId = typeof args?.model === 'string' ? args.model : '';
	for (const node of Object.values(catalog || {})) {
		const models = Array.isArray(node?.models) ? node.models : [];
		for (const model of models) {
			if (routesFor(model).some((item) => item.founderOnly && routeMatches(item.route, method, modelId))) return true;
		}
	}
	return false;
}

/** Parascene price for a provider call whose catalog model or variant declares one. */
export function quoteGeneration(catalog, method, args, founder = false) {
	const modelId = typeof args?.model === 'string' ? args.model : '';
	for (const node of Object.values(catalog || {})) {
		for (const model of node?.models || []) {
			for (const priced of pricedRoutes(model)) {
				if (!routeMatches(priced.route, method, modelId)) continue;
				const quoted = quoteModelPrices(priced.prices, args || {}, founder);
				if (quoted?.unpriced) throw new Error('This resolution or duration is not available.');
				return quoted;
			}
		}
	}
	return null;
}

function pricedRoutes(model) {
	const found = [];
	if (model?.prices) {
		for (const route of Object.values(model.routes || {})) found.push({ prices: model.prices, route });
	}
	for (const field of model?.fields || []) {
		for (const option of field.options || []) {
			if (!option?.prices) continue;
			for (const route of Object.values(option.routes || {})) found.push({ prices: option.prices, route });
		}
	}
	return found;
}

function quotePerSecond(prices, args, founder) {
	const table = prices.perSecond;
	const pinned = prices.defaultResolution && table?.[prices.defaultResolution] ? prices.defaultResolution : '';
	const resolution = String(pinned || args?.resolution || prices.defaultResolution || '');
	const rate = table?.[resolution];
	if (!rate) return { unpriced: true };
	let seconds = Number(args?.duration_seconds);
	if (!Number.isFinite(seconds) || seconds <= 0) seconds = Number(prices.defaultDuration) || 5;
	seconds = Math.ceil(seconds);
	const min = Number(prices.minDuration);
	const max = Number(prices.maxDuration);
	if ((Number.isFinite(min) && seconds < min) || (Number.isFinite(max) && seconds > max)) return { unpriced: true };
	const founderEach = Number(rate.founder);
	const publicEach = rate.public == null ? founderEach : Number(rate.public);
	if (!Number.isFinite(founderEach) || !Number.isFinite(publicEach)) return null;
	const founderCredits = founderEach * seconds;
	const publicCredits = publicEach * seconds;
	return {
		credits: founder ? founderCredits : publicCredits,
		founderCredits,
		maxReferences: 0,
		tooManyReferences: false,
	};
}

function quoteModelPrices(prices, args, founder) {
	if (prices?.perSecond) return quotePerSecond(prices, args, founder);
	if (prices && prices.founder != null && prices.public != null && !Array.isArray(prices.bands)) {
		const founderCredits = Number(prices.founder);
		const publicCredits = Number(prices.public);
		if (!Number.isFinite(founderCredits) || !Number.isFinite(publicCredits)) return null;
		return { credits: founder ? founderCredits : publicCredits, founderCredits, maxReferences: 0, tooManyReferences: false };
	}
	const bands = prices?.bands;
	if (!Array.isArray(bands) || bands.length === 0) return null;
	const usesResolution = bands.some((item) => item.resolution != null);
	const requested = usesResolution ? args?.resolution : args?.size;
	let band = bands[0];
	if (requested != null && String(requested) !== '') {
		band = bands.find((item) => String(item.resolution ?? item.size) === String(requested));
		if (!band) return { unpriced: true };
	}
	const references = Array.isArray(args?.input_images) ? args.input_images.length : 0;
	const per = prices.perReference || {};
	const founderEach = Number(per.founder) || 0;
	const publicEach = Number(per.public) || 0;
	const founderCredits = Number(band.founder) + references * founderEach;
	const publicCredits = Number(band.public) + references * publicEach;
	const maxReferences = Number(prices.maxReferences);
	return {
		credits: founder ? founderCredits : publicCredits,
		founderCredits,
		maxReferences,
		tooManyReferences: Number.isFinite(maxReferences) && maxReferences > 0 && references > maxReferences,
	};
}

function showWhenMatches(rule, raw) {
	const current = String(raw ?? '').trim();
	if (rule.filled) return current !== '';
	return String(raw ?? '') === String(rule.equals ?? '');
}

function scheduledCredits(schedule, model, durationSeconds) {
	const rows = schedule?.schedules;
	if (!model || !Array.isArray(rows)) return null;
	const match = rows.find(row => Array.isArray(row.models) && row.models.includes(model));
	const bands = match?.bands;
	if (!Array.isArray(bands) || bands.length === 0) return null;
	const band = Number.isFinite(durationSeconds)
		? bands.find(item => item.upTo == null || durationSeconds <= Number(item.upTo)) || bands[bands.length - 1]
		: bands[0];
	const credits = Number(band?.credits);
	return Number.isFinite(credits) ? credits : null;
}
