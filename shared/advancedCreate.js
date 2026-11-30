// Resolve only catalog-declared fields. Menu selections describe a variant and
// never become provider arguments unless the route explicitly names modelField.
export function resolveAdvancedCreate(catalog, intent, { validate = true } = {}) {
	const { output, family, values = {} } = intent || {};
	const node = Object.hasOwn(catalog, output) && catalog[output];
	const model = node?.models ? node.models.find(item => item.id === family) : node;
	if (!model?.fields) throw new Error('Choose an available model.');
	const fields = [...model.fields];
	let routes = model.routes;
	let serverId = model.serverId;
	let credits = model.credits;
	let server = model.server;
	let label = model.label || 'Upload';
	const args = {};
	const roles = new Set();
	const imageFields = {};
	let missingRequirement;
	for (const field of fields) {
		const { key, type } = field;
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
			if (key === 'variant' || key === 'finetune') {
				label = option.label || label;
				continue;
			}
		}
		if (typeof value !== 'string') throw new Error('Invalid ' + field.label + '.');
		if (!value.trim() && type !== 'boolean') {
			if (field.required && !missingRequirement) {
				const verb = ['image', 'video', 'audio'].includes(type) ? 'Choose ' : 'Enter ';
				missingRequirement = { message: verb + field.label.toLowerCase() + ' before creating.', field: key };
			}
			continue;
		}
		if (field.role) roles.add(field.role);
		if (type === 'number' && !Number.isFinite(Number(value))) throw new Error('Check ' + field.label + '.');
		const argument = field.argument || key;
		const list = ['input_images', 'input_audio_urls', 'input_video_urls'].includes(argument);
		args[argument] = list ? [value] : type === 'number' ? Number(value) : type === 'boolean' ? value === 'true' : value;
		if (type === 'image') imageFields[argument] = { type: list ? 'image_url_array' : 'image_url' };
	}
	const role = ['audio', 'video', 'image', 'ref', 'text'].find(key => routes?.[key] && (roles.has(key) || key === 'text')) || Object.keys(routes || {})[0];
	const route = routes?.[role];
	if (!route?.method) throw new Error('This selection has no available method.');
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
	return { missingRequirement, server, serverId, methodKey: route.method, role, credits, label, args, fields: imageFields };
}
