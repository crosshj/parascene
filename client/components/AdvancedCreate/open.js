import { loadMutateQueue } from '../../shared/mutateQueue.js';

/** The create pane is desktop-only. Mobile keeps the create and mutate overlays. */
export function advancedCreatePaneEnabled() {
	return typeof matchMedia === 'function' && !matchMedia('(max-width: 768px)').matches;
}

export function openAdvancedCreatePane({ output = 'image', handoff, dismissOverlay = false } = {}) {
	if (!advancedCreatePaneEnabled()) return false;
	window.dispatchEvent(new CustomEvent('prsn:open-advanced-create', {
		detail: { output, handoff, dismissOverlay },
	}));
	return true;
}

export function presentCreateQueue(output = 'image', options = {}) {
	if (!advancedCreatePaneEnabled()) return false;
	const detail = output && typeof output === 'object'
		? { output: 'image', dismissOverlay: false, ...output }
		: { output, dismissOverlay: false, ...options };
	window.dispatchEvent(new CustomEvent('prsn:present-create-queue', { detail }));
	return true;
}

export function queueHandoff() {
	const urls = [];
	const sources = {};
	for (const item of loadMutateQueue()) {
		const url = typeof item?.imageUrl === 'string' ? item.imageUrl.trim() : '';
		if (!url) continue;
		urls.push(url);
		sources[url] = {
			sourceId: Number(item.sourceId) > 0 ? Number(item.sourceId) : null,
			groupId: Number(item.groupId) > 0 ? Number(item.groupId) : null,
			published: item.published === true,
		};
	}
	return { image: urls[0] || '', extraImages: urls.slice(1), sources };
}
