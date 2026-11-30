import { resolveAdvancedCreate } from '../../shared.js';
import { showOccupancyConfirm } from '../../shared/gpuOccupancy.js';
import { refreshAfterSubmit } from '../../shared/createPageRuntime.js';
import { loadAdvancedConfig } from './config.js';

export function matchComposerPreset(catalog, output, preset) {
	if (!preset) return null;
	for (const model of catalog[output]?.models || []) {
		const selector = model.fields.find(field => ['variant', 'finetune'].includes(field.key));
		for (const option of selector?.options || [null]) {
			const routes = option?.routes || model.routes || {};
			if (Number(option?.serverId || model.serverId) !== Number(preset.serverId)) continue;
			if (!Object.values(routes).some(route => route.method === preset.methodKey &&
				(route.modelField ? option?.value : route.model) === preset.model)) continue;
			return { family: model.id, values: selector ? { [selector.key]: option.value } : {} };
		}
	}
	return null;
}

export async function submitAdvancedIntent(provider, advancedIntent, displayedCost) {
	const catalog = await loadAdvancedConfig();
	const call = resolveAdvancedCreate(catalog, advancedIntent);
	const submit = creditCost => provider.workflow.submit({
		...call, advancedIntent, styleKey: advancedIntent.styleKey, creditCost, navigate: 'none',
	}, { confirm: question => question.kind === 'occupancy'
		? showOccupancyConfirm(question.occupancy, question.options)
		: window.confirm(question.message || 'Continue?') });
	let result;
	try {
		result = await submit(displayedCost ?? call.credits);
	} catch (error) {
		if (error.code !== 'create_price_changed') throw error;
		if (!window.confirm(error.message)) throw new DOMException('Cancelled', 'AbortError');
		result = await submit(error.details.cost);
	}
	refreshAfterSubmit({ creationId: result.id });
	return result;
}
