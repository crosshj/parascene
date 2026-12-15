import { ASSISTANT_MODELS } from '../../../shared/agentModels.js';

export { ASSISTANT_MODELS };

export function formatEffortLabel(effort) {
	if (effort === 'Default') return 'Standard';
	if (effort === 'Xhigh') return 'Extra high';
	return effort || '';
}

export function resolveSettings(selection, models = ASSISTANT_MODELS) {
	const model = models.find(item => item.id === selection?.modelId)
		?? models.find(item => item.id === 'gpt-5.6-terra') ?? models[0];
	const effort = model.efforts.includes(selection?.effort) ? selection.effort : model.defaultEffort;
	return { modelId: model.id, modelLabel: model.label, effort };
}
