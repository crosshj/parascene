export const DEFAULT_AGENT_MODEL = 'deepseek-v4.1-flash-1214';

// Leave room for base64 expansion and text in the provider's 32 MiB request.
export const AGENT_IMAGE_BYTES = 23 * 1024 * 1024;

// See _docs/research/llm_lineup.md for published limits and measured lower bounds.
export const ASSISTANT_MODELS = [
	{ id: 'nemotron-3.5-super-vl', label: 'Nemotron 3.5 Super VL · Free', maxImages: 8, efforts: ['None'], defaultEffort: 'None' },
	{ id: 'glm-5.3-flash', label: 'GLM 5.3 Flash', maxImages: 600, efforts: ['Default'], defaultEffort: 'Default' },
	{ id: DEFAULT_AGENT_MODEL, label: 'DeepSeek V4.1 Flash', maxImages: 600, efforts: ['Default'], defaultEffort: 'Default' },
	{ id: 'gpt-6.2-sol', label: 'GPT-6.2 Sol', maxImages: 1500, efforts: ['Low', 'Medium', 'High'], defaultEffort: 'Low' },
	{ id: 'gemini-4-carbon', label: 'Gemini 4 Carbon', maxImages: 3000, efforts: ['Default', 'High'], defaultEffort: 'Default' },
	{ id: 'claude-opus-5.5', label: 'Claude Opus 5.5', maxImages: 600, efforts: ['Low', 'Medium', 'High'], defaultEffort: 'Low' },
	{ id: 'gpt-6.3-astra', label: 'GPT-6.3 Astra', maxImages: 1500, efforts: ['Low', 'Medium', 'High'], defaultEffort: 'Low' },
];
