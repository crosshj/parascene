import template from './AdvancedCreate.html';
import './AdvancedCreate.css';
import { bindRefs, mountTemplate } from '../../utils/dom.js';
import { iconMarkup } from '../Icon/Icon.js';
import { loadAdvancedConfig } from './config.js';
import { fitSurfaceInView, mountField, mountListSelect } from './fields.js';

import { dimensionsMatchAspectRatio, isBlueNegativePromptRoute, isBlueSdxlRoute, isReferenceToVideoMethod, loraById, modelsForPlan, normalizeLoraStack, resolveAdvancedCreate } from '../../shared.js';
import { openLoraModal } from './loraModal.js';
import { readImageUrlDimensions, uploadImageFile } from '../../providers/create/transport.js';
import { refreshAfterSubmit } from '../../shared/createPageRuntime.js';
import { matchComposerPreset, submitAdvancedIntent } from './intent.js';
import { isHighCreditCost } from './price.js';
import { alignHandoffValues } from './fromCreation.js';
import { bindCreateComposerCreationDropTargets, PRSN_FEED_CREATION_DRAG_MIME } from '../../shared/creationComposerDrag.js';
import { dataTransferHasAudioClip, readAudioClipDrag } from '../../shared/audioClipDrag.js';
import { loadMutateQueue } from '../../shared/mutateQueue.js';
import { MUTATE_QUEUE_UPDATED_EVENT } from '../../shared/mutateQueueEvents.js';
import { mountFormFavorites, storedMedia } from './favorites.js';
import { createModalDismissButton } from '../../shared/modalDismiss.js';
import { cropImportImageFile } from './importImageCrop.js';
import { openImportImageModal } from './importImageModal.js';
import { openImportLinkModal } from './importSoonModal.js';
import { requestCreate } from '../../providers/create/api.js';


const OUTPUT_LABELS = { image: 'Image', audio: 'Audio', video: 'Video', upload: 'Import' };
const IMPORT_NAME_PLACEHOLDERS = new Set(['image', 'audio', 'video', 'link', 'pasted image']);

function filenameFromUrl(url) {
	try {
		const last = decodeURIComponent(new URL(url).pathname.split('/').filter(Boolean).pop() || '');
		return /\.[a-z0-9]{1,8}$/i.test(last) ? last : '';
	} catch {
		return '';
	}
}

function importAttachmentName(item) {
	const fileName = String(item?.file?.name || '').trim();
	if (fileName) return fileName;
	const fromUrl = filenameFromUrl(item?.url);
	if (fromUrl) return fromUrl;
	const name = String(item?.name || '').trim();
	if (name && !IMPORT_NAME_PLACEHOLDERS.has(name.toLowerCase())) return name;
	return 'Untitled';
}

function friendlyDuration(seconds) {
	const total = Number(seconds);
	if (!Number.isFinite(total) || total <= 0) return '';
	if (total < 60) {
		const rounded = Math.round(total * 10) / 10;
		const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
		return `${text}s`;
	}
	const whole = Math.round(total);
	const minutes = Math.floor(whole / 60);
	const rem = whole % 60;
	if (minutes >= 60) {
		const hours = Math.floor(minutes / 60);
		const remMin = minutes % 60;
		return remMin > 0 ? `${hours}h ${remMin}m` : `${hours}h`;
	}
	return rem > 0 ? `${minutes}m ${rem}s` : `${minutes}m`;
}

function importAttachmentMeasure(item, seconds) {
	const ratio = typeof item?.ratio === 'string' ? item.ratio.trim() : '';
	return [ratio, friendlyDuration(seconds)].filter(Boolean).join(' · ');
}

function entries(record) {
	if (!record || typeof record !== 'object') return [];
	return Object.entries(record).filter(([key]) => Object.hasOwn(OUTPUT_LABELS, key));
}

function clear(node) {
	node.replaceChildren();
}

function choiceButton(label, pressed, onClick) {
	const button = document.createElement('button');
	button.type = 'button';
	button.className = 'advanced-create__choice';
	button.setAttribute('aria-pressed', pressed ? 'true' : 'false');
	button.textContent = label;
	button.addEventListener('click', onClick);
	return button;
}

/**
 * Desktop advanced create. The form is whatever the selected config node lists.
 * @param {{ outlet: HTMLElement, output?: string }} args
 */
export function mountAdvancedCreate({ outlet, output = 'image', provider, profile, handoff } = {}) {
	const root = mountTemplate(outlet, template);
	const refs = bindRefs(root);
	refs['price-icon'].innerHTML = iconMarkup('credits');
	refs['submit-cost-icon'].innerHTML = iconMarkup('credits');
	let closed = false;
	let config = null;
	let outputKey = handoff ? output : provider.draft.read().advancedSelection?.intent.output || output;
	let importImage = null;
	let importLink = null;
	let importImageModal = null;
	let importSoonModal = null;
	let modelId = '';
	let modelSelect = null;

	const draft = provider.draft.read();
	const memory = draft.advancedMemory || { models: {}, setups: {}, sources: {} };
	const unbindDrops = [];
	let sending = false;
	let founder = false;
	let needsModelChoice = false;
	let loadingTimer = 0;
	let dismissFavoritesMenu = () => {};
	let loraModal = null;
	const setupKey = () => outputKey + '/' + (selectedModel()?.id || 'upload');
	function remember() {
		if (needsModelChoice) return;
		syncMediaCarry();
		const values = Object.fromEntries(collectValues());
		const model = selectedModel();
		const imageNode = mediaControl('image');
		const intent = {
			output: outputKey, family: model?.id, values,
			styleKey: handoff?.styleKey ?? draft.advancedSelection?.intent.styleKey,
			extraImages: imageNode?.holdsMany ? (imageNode.extraImages || []) : [],
			loras: lorasForIntent(model, values),
		};
		memory.models[outputKey] = model?.id;
		memory.setups[setupKey()] = { ...memory.setups[setupKey()], ...values };
		if (Object.hasOwn(values, 'prompt') && modelHasField(model?.fields, 'prompt')) {
			memory.prompts ||= {};
			memory.prompts[outputKey] = values.prompt;
		}
		if (values.aspect_ratio) {
			const choices = fieldOptionValues(model?.fields, 'aspect_ratio');
			if (!memory.aspectRatio || !choices.length || choices.includes(memory.aspectRatio)) memory.aspectRatio = values.aspect_ratio;
		}
		storeDuration(model, values.duration_seconds);
		const preview = resolveAdvancedCreate(config, intent, { validate: false, founder });
		const fields = visibleFields(model);
		const start = fields.find(field => field.role === 'image' && field.type === 'image');
		const custom = fields.some(field => {
			if (['variant', 'finetune', 'prompt', 'lyrics', 'aspect_ratio', start?.key].includes(field.key)) return false;
			const value = values[field.key];
			if (!value || value === 'false') return false;
			if (field.type === 'select' && value === field.options?.[0]?.value) return false;
			if (field.type === 'boolean' && field.default === true && value === 'true') return false;
			return true;
		});
		const images = Object.keys(preview.fields).flatMap(field => preview.args[field] || []);
		const current = provider.draft.read();
		const imageSources = { ...current.imageSources, ...memory.sources };
		if (images.length) {
			for (const url of images) if (imageSources[url]) memory.sources[url] = imageSources[url];
		}
		const variant = values.variant || values.finetune;
		if (variant) {
			memory.variants ||= {};
			memory.variants[setupKey() + '/' + variant] = values;
		}
		const fieldValues = Object.fromEntries(['prompt', 'lyrics', 'aspect_ratio']
			.filter(name => name in values).map(name => [name, values[name]]));
		const change = {
			advancedMemory: memory,
			advancedSelection: {
				intent, custom, hasMedia: fields.some(field => ['image', 'audio', 'video'].includes(field.type) && values[field.key]),
				label: preview.label, credits: preview.credits, startKey: start?.key,
				preset: [preview.serverId, preview.methodKey, preview.args.model].join('\x1e'),
			},
			outputMode: outputKey,
			fieldValues,
		};
		const removed = memory.imageRemoved === true;
		delete memory.imageRemoved;
		const usable = visibleFields(model).some((field) => field.type === 'image');
		const nextImages = removed ? [] : (usable ? images : null);
		if (nextImages && JSON.stringify(nextImages) !== JSON.stringify(current.inputImages) && (removed || nextImages.length)) {
			change.imageChange = { type: 'replace', images: nextImages };
			change.imageSources = imageSources;
		}
		provider.workflow.edit(change, { notify: false });
	}
	function feedback(message, kind = '') {
		const error = kind === 'error' ? message : '';
		const status = kind === 'error' ? '' : message;
		refs['error-message'].textContent = error;
		refs['feedback-message'].textContent = status;
		refs.error.hidden = !error;
		refs.feedback.hidden = !status;
		refs.feedback.dataset.kind = kind;
		refs['submit-hint'].textContent = ['requirement', 'sending'].includes(kind)
			? status.replace(/ before creating\.?$/, '').replace(/\.$/, '')
			: '';
		const state = kind || (status ? 'ready' : '');
		for (const [icon, iconState] of [[refs.feedback.querySelector('.advanced-create__state-icon'), state === 'error' ? '' : state], [refs.error.querySelector('.advanced-create__state-icon'), state === 'error' ? state : '']]) {
			icon.innerHTML = iconState === 'error'
				? '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6"/><path d="M8 4.5v4M8 11.2v.3"/></svg>'
				: iconState === 'requirement'
					? '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6"/><path d="M8 7v4M8 4.8v.3"/></svg>'
					: iconState === 'sending'
						? '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6"/><path d="M8 5v3.2l2 1.3"/></svg>'
						: iconState
							? '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6"/><path d="m5 8 2 2 4-4"/></svg>'
							: '';
		}
	}

	function outputNode() {
		return config?.[outputKey] || null;
	}

	function models() {
		const node = outputNode();
		const list = Array.isArray(node?.models) ? node.models : [];
		return modelsForPlan(list, founder);
	}

	function fieldValue(key) {
		const control = refs.form.elements.namedItem(key);
		if (!control) return '';
		if (control instanceof HTMLInputElement && control.type === 'checkbox') return control.checked ? 'true' : '';
		return 'value' in control ? String(control.value || '').trim() : '';
	}

	function optionFor(field, values) {
		const options = Array.isArray(field?.options) ? field.options : [];
		const value = values ? (values.get(field?.key) || '') : fieldValue(field?.key);
		return options.find((option) => String(option?.value ?? '') === value) || options[0] || null;
	}

	function visibleFields(model, values) {
		const fields = [];
		const extras = [];
		for (const field of model?.fields || []) {
			fields.push(field);
			const extra = optionFor(field, values)?.fields;
			if (Array.isArray(extra)) extras.push(...extra);
		}
		return fields.concat(extras);
	}

	function fieldShown(field, values) {
		const rule = field?.show_when;
		if (!rule?.field) return true;
		const current = String(values?.get(rule.field) ?? '');
		if (rule.filled) return current.trim() !== '';
		return current === String(rule.equals ?? '');
	}

	function selectedModel() {
		const list = models();
		if (list.length) return list.find((model) => model.id === modelId) || list[0];
		const node = outputNode();
		return node?.fields ? node : null;
	}

	function collectValues() {
		const values = new Map();
		for (const element of refs.form.elements) {
			if (!element.name) continue;
			if (element instanceof HTMLInputElement && element.type === 'checkbox') values.set(element.name, element.checked ? 'true' : 'false');
			else if ('value' in element) values.set(element.name, element.value);
		}
		return values;
	}

	function releaseFields() {
		for (const unbind of unbindDrops.splice(0)) unbind();
		for (const select of refs.form.querySelectorAll('.advanced-create__select')) {
			if (refs.model?.contains(select)) continue;
			select.listSelect?.destroy();
		}
		for (const media of refs.form.querySelectorAll('[data-advanced-create-media]')) {
			media.imageModal?.close();
			media.mediaPicker?.destroy();
		}
	}

	function importAddButton(phrase, icon, onClick) {
		const button = document.createElement('button');
		button.type = 'button';
		button.className = 'advanced-create__media-choose';
		button.setAttribute('aria-label', phrase);
		const lead = document.createElement('span');
		lead.className = 'advanced-create__media-choose-label';
		const glyph = document.createElement('span');
		glyph.className = 'advanced-create__media-choose-icon';
		glyph.setAttribute('aria-hidden', 'true');
		glyph.innerHTML = iconMarkup(icon);
		const label = document.createElement('span');
		label.textContent = phrase;
		lead.append(glyph, label);
		const mark = document.createElement('span');
		mark.className = 'advanced-create__media-add-mark';
		mark.setAttribute('aria-hidden', 'true');
		mark.textContent = '+';
		button.append(lead, mark);
		if (onClick) button.addEventListener('click', onClick);
		return button;
	}

	function closeImportImage() {
		importImageModal?.close();
		importImageModal = null;
	}

	function closeImportSoon() {
		importSoonModal?.close();
		importSoonModal = null;
	}

	function openImportSoon(kind) {
		if (importSoonModal) return;
		const same = importLink?.kind === kind;
		importSoonModal = openImportLinkModal(kind, {
			initial: same ? importLink : null,
			onAttach(next) {
				releaseImportImage();
				const previous = importLink;
				importLink = next;
				if (previous && previous !== next) releaseOwnedPreview(previous, next);
				if (refs.error.textContent) feedback('');
				render();
			},
			onClose() {
				importSoonModal = null;
			},
		});
	}

	function openImportImage() {
		if (importImageModal) return;
		importImageModal = openImportImageModal({
			initial: importImage,
			onAttach(next) {
				const previous = importImage?.url;
				if (typeof previous === 'string' && previous.startsWith('blob:') && previous !== next.url) URL.revokeObjectURL(previous);
				importImage = next;
				releaseImportLink();
				if (refs.error.textContent) feedback('');
				render();
			},
			onClose() {
				importImageModal = null;
			},
		});
	}

	function releaseOwnedUrl(value) {
		if (typeof value === 'string' && value.startsWith('blob:')) URL.revokeObjectURL(value);
	}

	function releaseOwnedPreview(link, next) {
		if (!link) return;
		if (link.poster !== next?.poster) releaseOwnedUrl(link.poster);
		if (link.previewUrl !== next?.previewUrl) releaseOwnedUrl(link.previewUrl);
		if (link.cover?.previewUrl && link.cover.previewUrl !== next?.cover?.previewUrl) releaseOwnedUrl(link.cover.previewUrl);
	}

	function releaseImportLink() {
		releaseOwnedPreview(importLink, null);
		importLink = null;
	}

	function releaseImportImage() {
		const url = importImage?.url;
		if (typeof url === 'string' && url.startsWith('blob:')) URL.revokeObjectURL(url);
		importImage = null;
		if (refs.error.textContent) feedback('');
	}

	function importImageSummary() {
		const row = document.createElement('div');
		row.className = 'advanced-create__media-selected';
		const open = document.createElement('button');
		open.type = 'button';
		open.className = 'advanced-create__import-summary';
		open.setAttribute('aria-label', `Edit ${importAttachmentName(importImage)}`);
		open.addEventListener('click', openImportImage);
		const frame = document.createElement('span');
		frame.className = 'advanced-create__import-summary-frame';
		const thumb = document.createElement('img');
		thumb.className = 'advanced-create__import-summary-photo';
		thumb.alt = '';
		thumb.src = importImage.url;
		thumb.style.objectPosition = `${importImage.panX ?? 50}% ${importImage.panY ?? 50}%`;
		frame.append(thumb);
		const copy = document.createElement('span');
		copy.className = 'advanced-create__media-copy';
		const name = document.createElement('span');
		name.className = 'advanced-create__audio-title';
		name.textContent = importAttachmentName(importImage);
		const meta = document.createElement('span');
		meta.className = 'advanced-create__audio-meta';
		meta.textContent = 'Image';
		const measure = document.createElement('span');
		const measureText = importAttachmentMeasure(importImage);
		measure.className = 'advanced-create__audio-meta advanced-create__import-measure';
		measure.textContent = measureText;
		measure.hidden = !measureText;
		copy.append(name, meta, measure);
		open.append(frame, copy);
		const remove = document.createElement('button');
		remove.type = 'button';
		remove.className = 'advanced-create__media-remove';
		remove.setAttribute('aria-label', 'Remove image');
		const mark = document.createElement('span');
		mark.className = 'advanced-create__media-add-mark';
		mark.setAttribute('aria-hidden', 'true');
		mark.textContent = '×';
		remove.append(mark);
		remove.addEventListener('click', () => {
			releaseImportImage();
			render();
		});
		row.append(open, remove);
		return row;
	}

	function importLinkDetail(link) {
		if (link.kind === 'audio' || link.provider === 'suno' || link.provider === 'audio_file' || link.provider === 'audio_url') return 'Audio';
		return 'Video';
	}

	function importLinkSeconds(link) {
		if (importLinkDetail(link) === 'Audio') return Number(link.duration) || 0;
		const start = Number(link.start);
		const end = Number(link.end);
		if (Number.isFinite(start) && Number.isFinite(end) && end > start) return end - start;
		return Number(link.duration) || 0;
	}

	function importLinkFrame(link) {
		const poster = typeof link.poster === 'string' ? link.poster : '';
		const source = link.previewUrl || link.url || '';
		const showVideo = !poster && link.kind === 'video' && (source || link.file);
		if (!poster && !showVideo) return null;
		const frame = document.createElement('span');
		frame.className = 'advanced-create__import-summary-frame';
		const thumb = document.createElement(poster ? 'img' : 'video');
		thumb.className = 'advanced-create__import-summary-photo';
		if (poster) thumb.alt = '';
		thumb.style.objectPosition = `${link.panX ?? 50}% ${link.panY ?? 50}%`;
		if (poster) thumb.src = poster;
		else {
			thumb.muted = true;
			thumb.playsInline = true;
			thumb.preload = 'metadata';
			thumb.src = source;
			const time = Number(link.frame) || 0;
			thumb.addEventListener('loadeddata', () => {
				try { thumb.currentTime = time; } catch { /* the still is optional */ }
			});
		}
		frame.append(thumb);
		return frame;
	}

	function importLinkSummary() {
		const row = document.createElement('div');
		row.className = 'advanced-create__media-selected';
		const open = document.createElement('button');
		open.type = 'button';
		open.className = 'advanced-create__import-summary';
		open.setAttribute('aria-label', `Edit ${importAttachmentName(importLink)}`);
		open.addEventListener('click', () => openImportSoon(importLink.kind === 'video' ? 'video' : 'audio'));
		const frame = importLinkFrame(importLink);
		const copy = document.createElement('span');
		copy.className = 'advanced-create__media-copy';
		const name = document.createElement('span');
		name.className = 'advanced-create__audio-title';
		name.textContent = importAttachmentName(importLink);
		const meta = document.createElement('span');
		meta.className = 'advanced-create__audio-meta';
		meta.textContent = importLinkDetail(importLink);
		const measureText = importAttachmentMeasure(importLink, importLinkSeconds(importLink));
		const measure = document.createElement('span');
		measure.className = 'advanced-create__audio-meta advanced-create__import-measure';
		measure.textContent = measureText;
		measure.hidden = !measureText;
		copy.append(name, meta, measure);
		open.append(...[frame, copy].filter(Boolean));
		const remove = document.createElement('button');
		remove.type = 'button';
		remove.className = 'advanced-create__media-remove';
		remove.setAttribute('aria-label', 'Remove link');
		const mark = document.createElement('span');
		mark.className = 'advanced-create__media-add-mark';
		mark.setAttribute('aria-hidden', 'true');
		mark.textContent = '×';
		remove.append(mark);
		remove.addEventListener('click', () => {
			releaseImportLink();
			if (refs.error.textContent) feedback('');
			render();
		});
		row.append(open, remove);
		return row;
	}

	function routeFor(model, values) {
		if (!config || !model) return null;
		const record = values instanceof Map ? Object.fromEntries(values) : values || {};
		try {
			return resolveAdvancedCreate(config, { output: outputKey, family: model.id, values: record }, { validate: false, founder });
		} catch {
			return null;
		}
	}

	function loraStack() {
		return normalizeLoraStack(memory.loraStack);
	}

	function lorasForIntent(model, values) {
		const call = routeFor(model, values);
		return isBlueSdxlRoute(call) ? loraStack() : [];
	}

	function closeLoraModal() {
		loraModal?.close();
		loraModal = null;
	}

	function strengthLabel(value) {
		const number = Math.round(Number(value) * 10) / 10;
		return Number.isInteger(number) ? String(number) : number.toFixed(1);
	}

	function openLoraStack() {
		if (loraModal) return;
		loraModal = openLoraModal({
			stack: loraStack(),
			getPrompt() {
				const prompt = refs.form.elements.namedItem('prompt');
				return prompt && 'value' in prompt ? String(prompt.value || '') : '';
			},
			setPrompt(next) {
				const prompt = refs.form.elements.namedItem('prompt');
				if (!prompt || !('value' in prompt)) return;
				prompt.value = next;
				prompt.dispatchEvent(new Event('input', { bubbles: true }));
			},
			onCommit(next) {
				memory.loraStack = next;
				paintLoraSlot();
				remember();
			},
			onClose() { loraModal = null; },
		});
	}

	function loraSummary(stack) {
		const row = document.createElement('div');
		row.className = 'advanced-create__media-selected';
		const open = document.createElement('button');
		open.type = 'button';
		open.className = 'advanced-create__import-summary';
		open.setAttribute('aria-label', 'Edit LoRAs');
		open.addEventListener('click', openLoraStack);
		const thumbs = document.createElement('span');
		thumbs.className = stack.length > 1 ? 'advanced-create__lora-thumbs' : 'advanced-create__import-summary-frame';
		for (const item of stack) {
			const lora = loraById(item.id);
			if (!lora) continue;
			const thumb = document.createElement('img');
			thumb.className = stack.length > 1 ? 'advanced-create__lora-thumb' : 'advanced-create__import-summary-photo';
			thumb.alt = '';
			thumb.src = lora.thumb;
			thumbs.append(thumb);
		}
		const copy = document.createElement('span');
		copy.className = 'advanced-create__media-copy';
		const name = document.createElement('span');
		name.className = 'advanced-create__audio-title';
		const meta = document.createElement('span');
		meta.className = 'advanced-create__audio-meta';
		if (stack.length === 1) {
			const lora = loraById(stack[0].id);
			name.textContent = lora?.label || 'LoRA';
			meta.textContent = `LoRA · ${strengthLabel(stack[0].strength)}`;
		} else {
			name.textContent = `${stack.length} LoRAs`;
			meta.textContent = stack.map((item) => loraById(item.id)?.label).filter(Boolean).join(', ');
		}
		copy.append(name, meta);
		open.append(thumbs, copy);
		const remove = document.createElement('button');
		remove.type = 'button';
		remove.className = 'advanced-create__media-remove';
		remove.setAttribute('aria-label', 'Remove LoRAs');
		const mark = document.createElement('span');
		mark.className = 'advanced-create__media-add-mark';
		mark.setAttribute('aria-hidden', 'true');
		mark.textContent = '×';
		remove.append(mark);
		remove.addEventListener('click', () => {
			memory.loraStack = [];
			paintLoraSlot();
			remember();
		});
		row.append(open, remove);
		return row;
	}

	function loraChooser() {
		const choose = document.createElement('button');
		choose.type = 'button';
		choose.className = 'advanced-create__media-choose';
		choose.setAttribute('aria-label', 'Add a LoRA');
		const label = document.createElement('span');
		label.textContent = 'Add a LoRA';
		const mark = document.createElement('span');
		mark.className = 'advanced-create__media-add-mark';
		mark.setAttribute('aria-hidden', 'true');
		mark.textContent = '+';
		choose.append(label, mark);
		choose.addEventListener('click', openLoraStack);
		return choose;
	}

	function negativePromptField(value) {
		const node = mountField({
			key: 'negative_prompt',
			label: 'Negative prompt',
			type: 'text',
		}, value, { writing: true });
		node.classList.add('advanced-create__workspace');
		return node;
	}

	function paintLoraSlot() {
		const slot = refs.form.querySelector('[data-lora-slot]');
		if (!slot) return;
		const stack = loraStack();
		slot.replaceChildren(stack.length ? loraSummary(stack) : loraChooser());
	}

	function fieldPlace(field, model) {
		if (field.key === 'variant' || field.key === 'finetune') return 'selection';
		if (field.key === 'prompt' || field.key === 'lyrics') return 'workspace';
		if (field.key === 'aspect_ratio' || field.type === 'image' || field.type === 'audio' || field.type === 'video') return 'setting';
		if (model?.section === 'Speech') return 'speech';
		return 'more';
	}

	function renderFields(model, preserved = collectValues()) {
		const values = preserved instanceof Map ? new Map(preserved) : new Map(Object.entries(preserved || {}));
		const media = memory.media || {};
		const fields = visibleFields(model, values);
		for (const field of fields) {
			if (field.type === 'image') values.set(field.key, media.image?.urls?.[0] || '');
			if (field.type === 'audio' && media.audio) values.set(field.key, media.audio.url || '');
			if (field.type === 'video' && media.video) values.set(field.key, media.video.url || '');
		}
		releaseFields();
		for (const child of [...refs.form.children]) {
			if (child !== refs.selection) child.remove();
		}
		for (const row of [...refs.selection.children]) {
			if (row !== refs['model-field']) row.remove();
		}
		if (outputKey === 'upload') {
			const adds = document.createElement('div');
			adds.className = 'advanced-create__import-adds';
			if (importImage) adds.append(importImageSummary());
			else if (importLink) adds.append(importLinkSummary());
			else {
				adds.append(importAddButton('Add an image', 'picture', openImportImage));
				adds.append(importAddButton('Add audio', 'music', () => openImportSoon('audio')));
				adds.append(importAddButton('Add a video', 'video', () => openImportSoon('video')));
			}
			refs.form.append(adds, refs.footer);
			refs.selection.hidden = true;
			return;
		}
		const hasWorkspace = fields.some((field) => fieldPlace(field, model) === 'workspace');
		const settings = document.createElement('div');
		settings.className = 'advanced-create__settings';
		const speechFields = document.createElement('div');
		speechFields.className = 'advanced-create__surface';
		const moreFields = document.createElement('div');
		moreFields.className = 'advanced-create__surface';
		for (const field of fields) {
			if (field.key === 'start_offset_seconds') continue;
			if (!fieldShown(field, values)) continue;
			const place = fieldPlace(field, model);
			const groupedWriting = field.type === 'text' && !field.single && place !== 'workspace' && (place === 'speech' || (place === 'more' && hasWorkspace));
			const node = mountField(field, values.get(field.key), { writing: groupedWriting });
			if (place === 'selection') {
				node.classList.add('advanced-create__row');
				refs.selection.append(node);
			} else if (place === 'workspace') {
				node.classList.add('advanced-create__workspace');
				if (field.key === 'prompt') node.classList.add('is-prompt');
				refs.form.append(node);
				if (field.key === 'prompt' && isBlueNegativePromptRoute(routeFor(model, values))) {
					refs.form.append(negativePromptField(values.get('negative_prompt') || ''));
				}
			} else if (place === 'setting') {
				node.classList.add('advanced-create__setting');
				settings.append(node);
			} else if (place === 'speech') {
				node.classList.add(groupedWriting ? 'advanced-create__writing' : 'advanced-create__row');
				speechFields.append(node);
			} else if (hasWorkspace) {
				node.classList.add(groupedWriting ? 'advanced-create__writing' : 'advanced-create__row');
				moreFields.append(node);
			} else {
				node.classList.add('advanced-create__setting');
				settings.append(node);
			}
		}
		const extraUrls = media.image ? (media.image.urls || []).slice(1) : (memory.extras?.[setupKey()] || []);
		for (const imageMedia of settings.querySelectorAll('[data-media-kind="image"]')) {
			imageMedia.openWorkspace = () => openImageInput(imageMedia);
			imageMedia.setExtras?.(extraUrls);
		}
		if (media.audio?.url) for (const audioMedia of settings.querySelectorAll('[data-media-kind="audio"]')) audioMedia.restoreClip?.(media.audio);
		for (const videoMedia of settings.querySelectorAll('[data-media-kind="video"]')) {
			videoMedia.openWorkspace = () => openVideoInput(videoMedia);
			if (media.video?.url || media.video?.file) videoMedia.restoreClip?.(media.video);
		}

		if (isBlueSdxlRoute(routeFor(model, values))) {
			const slot = document.createElement('div');
			slot.className = 'advanced-create__lora-slot';
			slot.setAttribute('data-lora-slot', '');
			settings.append(slot);
		}
		if (speechFields.childElementCount) refs.form.append(speechFields);
		if (settings.childElementCount) refs.form.append(settings);
		if (moreFields.childElementCount) refs.form.append(moreFields);
		refs.form.append(refs.footer);
		paintLoraSlot();
		refs.selection.hidden = refs['model-field'].hidden && refs.selection.children.length < 2;
	}

	let fitFrame = 0;
	let fittedWidth = window.innerWidth;

	function fitPrompt() {
		const surface = refs.form.querySelector('.advanced-create__workspace.is-prompt');
		fitSurfaceInView(surface, refs.footer, root.closest('.app-right-sidebar__content'));
	}

	function scheduleFitPrompt() {
		if (fitFrame) cancelAnimationFrame(fitFrame);
		fitFrame = requestAnimationFrame(() => {
			fitFrame = requestAnimationFrame(() => {
				fitFrame = 0;
				if (!closed) fitPrompt();
			});
		});
	}

	function onPaneResize() {
		const width = window.innerWidth;
		const widthChanged = Math.abs(width - fittedWidth) > 1;
		fittedWidth = width;
		const typing = !widthChanged && window.matchMedia('(max-width: 768px)').matches && root.contains(document.activeElement);
		if (typing) return;
		scheduleFitPrompt();
	}

	function renderRoute(model) {
		const imageNode = mediaControl('image');
		const call = resolveAdvancedCreate(config, {
			output: outputKey,
			family: model.id,
			values: Object.fromEntries(collectValues()),
			extraImages: imageNode?.holdsMany ? (imageNode.extraImages || []) : [],
		}, { validate: false, founder });
		refs['server-full'].textContent = call.server || '';
		refs['server-compact'].textContent = config.serverShortNames?.[call.server] || call.server || '';
		refs['server-short'].hidden = !call.server;
		const unit = Object.assign(document.createElement('span'), { className: 'advanced-create__cost-unit', textContent: call.credits === 1 ? ' credit' : ' credits' });
		refs['price-message'].replaceChildren(...(call.credits == null ? [] : [String(call.credits), unit]));
		refs.price.classList.toggle('is-high', isHighCreditCost(call.credits));
		refs['submit-cost-value'].textContent = call.credits == null ? '' : String(call.credits);
		refs['submit-cost'].classList.toggle('is-high', isHighCreditCost(call.credits));
		const offer = call.founderCredits;
		refs['founder-price'].hidden = offer == null;
		refs['founder-price'].textContent = offer == null ? '' : 'Founders pay ' + offer + (offer === 1 ? ' credit' : ' credits');
		refs.footer.hidden = false;
		const importPage = outputKey === 'upload';
		const importReady = Boolean(importImage || importLink);
		refs.submit.disabled = sending || needsModelChoice || (importPage ? !importReady : Boolean(call.missingRequirement));
		if (!sending && !refs.error.textContent && (!refs.feedback.textContent || ['requirement', 'ready'].includes(refs.feedback.dataset.kind))) {
			if (needsModelChoice) feedback('Choose an available model.', 'requirement');
			else if (importPage) feedback(importReady ? 'Ready to import' : 'Import an image, video, or audio', importReady ? 'ready' : 'requirement');
			else if (call.missingRequirement) feedback(call.missingRequirement.message, 'requirement');
			else feedback('Ready', 'ready');
		}
	}

	function modelHasField(fields, key) {
		return (fields || []).some((field) => field.key === key || modelHasField(field.options?.flatMap((option) => option.fields || []) || [], key));
	}

	function fieldOptionValues(fields, key) {
		const values = [];
		for (const field of fields || []) {
			if (field.key === key) for (const option of field.options || []) values.push(String(option?.value ?? option));
			values.push(...fieldOptionValues(field.options?.flatMap((option) => option.fields || []) || [], key));
		}
		return values;
	}

	function durationField(model, values) {
		const map = values instanceof Map ? values : values ? new Map(Object.entries(values)) : undefined;
		return visibleFields(model, map).find((field) => field.key === 'duration_seconds') || null;
	}

	function durationFits(field, value) {
		const number = Number(value);
		if (!field || value === '' || value == null || !Number.isFinite(number)) return false;
		if (field.min != null && number < Number(field.min)) return false;
		if (field.max != null && number > Number(field.max)) return false;
		return true;
	}

	function shownDuration(field, value) {
		let number = Number(value);
		if (!Number.isFinite(number)) return '';
		if (field.min != null) number = Math.max(Number(field.min), number);
		if (field.max != null) number = Math.min(Number(field.max), number);
		return String(number);
	}

	function storeDuration(model, raw) {
		if (outputKey !== 'video') return;
		const field = durationField(model);
		if (!field) return;
		const value = raw == null ? '' : String(raw);
		if (!value) {
			if (memory.duration == null || memory.duration === '' || durationFits(field, memory.duration)) memory.duration = '';
			return;
		}
		const shown = memory.duration ? shownDuration(field, memory.duration) : value;
		if (memory.duration == null || memory.duration === '' || durationFits(field, memory.duration) || value !== shown) memory.duration = value;
	}

	function applySharedDuration(model, values) {
		if (outputKey !== 'video' || memory.duration == null || memory.duration === '') return;
		const field = durationField(model, values);
		if (!field) return;
		values.duration_seconds = shownDuration(field, memory.duration);
	}

	function render(inherited = {}) {
		dismissFavoritesMenu();
		const outputEntries = entries(config);
		const list = models();
		if (list.length && !list.some((item) => item.id === modelId)) modelId = list[0].id;
		if (dropMessage) dropMessage.textContent = outputKey === 'upload' ? "Can't drop here" : 'Drop to add';
		refs.status.hidden = true;
		refs.loading.hidden = true;
		refs.outputs.hidden = false;
		refs.overflow.hidden = false;
		refs['model-field'].hidden = list.length === 0;
		clear(refs.outputs);
		for (const [key] of outputEntries) {
			refs.outputs.append(choiceButton(OUTPUT_LABELS[key] || key, key === outputKey, () => {
				remember();
				needsModelChoice = false;
				feedback('');
				outputKey = key;
				modelId = memory.models[key] || '';
				render();
			}));
		}
		const model = selectedModel();
		const modelOptions = list.map((item) => ({ label: item.label, value: item.id, section: item.section }));
		if (!modelSelect) {
			modelSelect = mountListSelect({
				options: modelOptions,
				value: model?.id || '',
				onChange(value) {
					remember();
					needsModelChoice = false;
					feedback('');
					modelId = value;
					render({ aspect_ratio: fieldValue('aspect_ratio') });
				},
			});
			refs.model.replaceChildren(modelSelect.root);
		} else {
			modelSelect.setOptions(modelOptions, model?.id || '');
		}
		if (!list.length) modelSelect.close();
		const saved = memory.setups[setupKey()];
		const next = { ...(saved || inherited) };
		if (modelHasField(model?.fields, 'prompt')) {
			if (Object.hasOwn(inherited, 'prompt')) next.prompt = inherited.prompt;
			else if (memory.prompts && Object.hasOwn(memory.prompts, outputKey)) next.prompt = memory.prompts[outputKey];
		}
		const aspectChoices = fieldOptionValues(model?.fields, 'aspect_ratio');
		if (aspectChoices.length && memory.aspectRatio && aspectChoices.includes(memory.aspectRatio)) next.aspect_ratio = memory.aspectRatio;
		applySharedDuration(model, next);
		renderFields(model, new Map(Object.entries(next)));
		renderRoute(model);
		remember();
		void syncAspectMismatch();
		scheduleFitPrompt();
	}

	function modelHasImage(model) {
		return (model?.fields || []).some((field) => field.type === 'image');
	}

	function modelHoldsMany(model) {
		return (model?.fields || []).some((field) => field.type === 'image' && (field.argument || field.key) === 'input_images');
	}

	function shownQueueUrls() {
		const node = mediaControl('image');
		if (!node) return memory.media?.image?.urls || [];
		const extras = node.holdsMany ? (node.extraImages || []) : (memory.media?.image?.urls || []).slice(1);
		return [node.value, ...extras].map((url) => String(url || '').trim()).filter(Boolean);
	}

	let applyingQueue = false;
	function applyQueueItems(items) {
		const urls = [];
		const sources = { ...memory.sources };
		for (const item of Array.isArray(items) ? items : []) {
			const url = typeof item?.imageUrl === 'string' ? item.imageUrl.trim() : '';
			if (!url) continue;
			urls.push(url);
			sources[url] = {
				sourceId: Number(item.sourceId) > 0 ? Number(item.sourceId) : null,
				groupId: Number(item.groupId) > 0 ? Number(item.groupId) : null,
				published: item.published === true,
			};
		}
		const current = shownQueueUrls();
		if (current.length === urls.length && current.every((url, index) => url === urls[index])) {
			memory.sources = sources;
			return;
		}
		memory.sources = sources;
		memory.media ||= {};
		memory.media.image = { urls };
		const node = mediaControl('image');
		const showOnImage = urls.length && (outputKey !== 'image' || !node);
		if (showOnImage) {
			if (outputKey === 'image') remember();
			const aspect = fieldValue('aspect_ratio');
			if (outputKey !== 'image') {
				outputKey = 'image';
				modelId = memory.models.image || '';
			}
			if (urls.length > 1 && !modelHoldsMany(selectedModel())) {
				const next = models().find(modelHoldsMany);
				if (next) modelId = next.id;
			} else if (!modelHasImage(selectedModel())) {
				const next = models().find(modelHasImage);
				if (next) modelId = next.id;
			}
			memory.extras ||= {};
			memory.extras[setupKey()] = urls.slice(1);
			applyingQueue = true;
			try { render({ aspect_ratio: aspect }); }
			finally { applyingQueue = false; }
			return;
		}
		memory.extras ||= {};
		memory.extras[setupKey()] = urls.slice(1);
		if (!node) return;
		applyingQueue = true;
		try {
			node.value = urls[0] || '';
			node.setExtras?.(urls.slice(1));
			if (node.holdsMany || urls.length <= 1) remember();
			void syncAspectMismatch();
		} finally {
			applyingQueue = false;
		}
	}

	function onQueueUpdated() {
		if (closed || applyingQueue) return;
		applyQueueItems(loadMutateQueue());
	}

	function mediaControl(kind) {
		return root.querySelector(`[data-media-kind="${kind}"]`);
	}

	const imageSizes = new Map();
	let aspectMismatchRevision = 0;

	function imageUrlsForAspect() {
		const urls = [];
		for (const field of visibleFields(selectedModel())) {
			if (field.type !== 'image' || field.role === 'ref') continue;
			const input = refs.form.elements.namedItem(field.key);
			const node = input instanceof HTMLElement ? input.closest('[data-media-kind="image"]') : null;
			const primary = String(node?.value || input?.value || '').trim();
			if (primary) urls.push(primary);
			for (const extra of node?.extraImages || []) {
				const url = String(extra || '').trim();
				if (url && url !== primary) urls.push(url);
			}
		}
		return urls;
	}

	function paintAspectMismatch(count, ratio) {
		const message = count
			? `${count} input image${count === 1 ? '' : 's'} do not match ${ratio}`
			: '';
		for (const option of root.querySelectorAll('.advanced-create__aspect-option')) {
			const on = Boolean(message) && option.classList.contains('is-selected');
			option.classList.toggle('has-aspect-mismatch', on);
			if (on) {
				option.title = message;
				option.setAttribute('aria-description', message);
			} else {
				option.removeAttribute('title');
				option.removeAttribute('aria-description');
			}
		}
	}

	function referenceRoute() {
		try {
			const call = resolveAdvancedCreate(config, {
				output: outputKey,
				family: selectedModel()?.id,
				values: Object.fromEntries(collectValues()),
			}, { validate: false, founder });
			return call.role === 'ref' || isReferenceToVideoMethod(call.methodKey, call.args?.model);
		} catch {
			return false;
		}
	}

	async function syncAspectMismatch() {
		const revision = ++aspectMismatchRevision;
		const ratio = fieldValue('aspect_ratio');
		const urls = root.querySelector('.advanced-create__aspect') && ratio && !referenceRoute() ? imageUrlsForAspect() : [];
		if (!urls.length) {
			paintAspectMismatch(0, ratio);
			return;
		}
		const sizes = await Promise.all(urls.map((url) => {
			if (!imageSizes.has(url)) imageSizes.set(url, readImageUrlDimensions(url).catch(() => null));
			return imageSizes.get(url);
		}));
		if (revision !== aspectMismatchRevision) return;
		const count = sizes.filter((size) => size?.width > 0 && size?.height > 0 && dimensionsMatchAspectRatio(size.width, size.height, ratio) === false).length;
		paintAspectMismatch(count, ratio);
	}

	// An empty image control is not removal. Only the remove button clears the carry.
	function syncMediaCarry() {
		memory.media ||= {};
		const shown = visibleFields(selectedModel());
		const imageField = shown.find((field) => field.type === 'image');
		const imageNode = mediaControl('image');
		if (imageField && imageNode) {
			const primary = imageNode.value || fieldValue(imageField.key);
			if (primary) {
				const previous = memory.media.image?.urls || [];
				const extras = imageNode.holdsMany
					? (imageNode.extraImages || [])
					: (memory.media.image ? previous.slice(1) : (memory.extras?.[setupKey()] || []));
				const urls = [primary, ...extras.filter((url) => url && url !== primary)];
				memory.media.image = { urls };
				if (imageNode.holdsMany) {
					memory.extras ||= {};
					memory.extras[setupKey()] = urls.slice(1);
				}
			}
		}
		const audioNode = mediaControl('audio');
		if (shown.some((field) => field.type === 'audio') && audioNode) {
			const snap = audioNode.mediaSnapshot?.() || { url: audioNode.value || '' };
			if (snap.url || memory.media.audio) memory.media.audio = snap;
		}
		const videoNode = mediaControl('video');
		if (shown.some((field) => field.type === 'video') && videoNode) {
			const snap = videoNode.mediaSnapshot?.() || { url: videoNode.value || '' };
			if (snap.url || snap.file || memory.media.video) memory.media.video = snap;
		}
	}

	function dragRelevant(dt) {
		const types = Array.from(dt?.types || []);
		return types.includes('Files') || dataTransferHasAudioClip(dt) || types.includes(PRSN_FEED_CREATION_DRAG_MIME);
	}

	function fileKind(file) {
		const type = String(file?.type || '').toLowerCase();
		if (type.startsWith('image/')) return 'image';
		if (type.startsWith('audio/')) return 'audio';
		if (type.startsWith('video/')) return 'video';
		return '';
	}

	async function giveFiles(kind, files) {
		if (!files.length) return;
		const control = mediaControl(kind);
		if (!control?.acceptFile) {
			feedback('This selection has no ' + kind + ' field.', 'error');
			return;
		}
		let blocked = false;
		for (const file of files) {
			const added = await control.acceptFile(file);
			if (added === false) blocked = true;
		}
		if (blocked) feedback(kind === 'image' ? 'This model accepts one image.' : 'Remove the current ' + kind + ' before adding another.', 'error');
	}

	function storedMediaUrl(value) {
		const raw = String(value || '').trim();
		if (!raw) return '';
		const absolute = raw.startsWith('/') ? `${window.location.origin}${raw}` : raw;
		try {
			const parsed = new URL(absolute);
			if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
			return absolute;
		} catch {
			return '';
		}
	}

	function rememberSource(url, detail) {
		if (!detail?.creationId || !url) return;
		const source = {
			sourceId: detail.creationId,
			groupId: detail.groupId,
			published: detail.published,
		};
		const keys = new Set([String(url).trim(), storedMediaUrl(url)].filter(Boolean));
		try { keys.add(new URL(url, window.location.origin).href); } catch { /* Relative paths are keyed above. */ }
		for (const key of keys) memory.sources[key] = source;
	}

	function giveCreation(payload) {
		const image = mediaControl('image');
		const audio = mediaControl('audio');
		const video = mediaControl('video');
		const slots = [
			image?.acceptUrl ? 'image' : '',
			audio?.acceptClip ? 'audio' : '',
			video?.acceptUrl ? 'video' : '',
		].filter(Boolean);
		if (!slots.length) {
			feedback('This selection has no media field.', 'error');
			return;
		}
		const offers = {
			image: slots.includes('image') && payload?.imageUrl ? payload.imageUrl : '',
			audio: slots.includes('audio') && payload?.audioUrl ? payload.audioUrl : '',
			video: slots.includes('video') && payload?.videoUrl ? payload.videoUrl : '',
		};
		if (slots.length === 1) {
			const kind = slots[0];
			if (!offers[kind]) {
				feedback('This creation has no ' + kind + ' to use.', 'error');
				return;
			}
		}
		const videoOnly = payload?.mediaType === 'video' && offers.video;
		let added = 0;
		if (offers.image && !videoOnly) {
			rememberSource(offers.image, payload);
			if (image.acceptUrl(offers.image) !== false) added += 1;
		}
		if (offers.audio && !videoOnly) {
			const clip = { audioUrl: offers.audio, title: payload?.title || 'Audio', thumbUrl: payload?.imageUrl || '' };
			if (audio.acceptClip(clip) !== false) added += 1;
		}
		if (offers.video) {
			if (video.acceptUrl(offers.video, payload?.title || 'Video', offers.image) !== false) added += 1;
		}
		if (!added) {
			const filled = slots.some((kind) => offers[kind]);
			feedback(filled ? 'Remove the current media before adding another.' : 'This creation has nothing this model can use.', 'error');
		}
	}

	const dropMessage = root.querySelector('.advanced-create__drop span');
	let dropDialog = null;

	function closeDropDialog() {
		const dialog = dropDialog;
		if (!dialog) return;
		dropDialog = null;
		if (dialog.open && typeof dialog.close === 'function') dialog.close();
		dialog.remove();
	}

	function explainImportDrop() {
		closeDropDialog();
		const titleId = `advanced-create-drop-title-${Math.random().toString(36).slice(2, 8)}`;
		const dialog = document.createElement('dialog');
		dialog.className = 'app-dialog';
		dialog.setAttribute('aria-labelledby', titleId);
		dialog.setAttribute('data-advanced-create-drop-dialog', '');
		const header = document.createElement('header');
		header.className = 'app-dialog__header';
		const title = document.createElement('h2');
		title.id = titleId;
		title.className = 'app-dialog__title';
		title.textContent = "Can't drop here";
		const closeButton = createModalDismissButton();
		header.append(title, closeButton);
		const body = document.createElement('div');
		body.className = 'app-dialog__body';
		const note = document.createElement('p');
		note.className = 'advanced-create__drop-note';
		note.textContent = 'This is already in Parascene, so Import has nothing to do with it. Open Image, Audio, or Video and drop it there.';
		body.append(note);
		const footer = document.createElement('footer');
		footer.className = 'app-dialog__footer';
		const dismiss = document.createElement('button');
		dismiss.type = 'button';
		dismiss.className = 'btn-outlined';
		dismiss.textContent = 'Dismiss';
		footer.append(dismiss);
		dialog.append(header, body, footer);
		const close = () => closeDropDialog();
		closeButton.addEventListener('click', close);
		dismiss.addEventListener('click', close);
		dialog.addEventListener('click', (event) => { if (event.target === dialog) close(); });
		dialog.addEventListener('cancel', (event) => {
			event.preventDefault();
			close();
		});
		document.body.append(dialog);
		dropDialog = dialog;
		if (typeof dialog.showModal === 'function') dialog.showModal();
		dismiss.focus();
	}

	function showDropFrame(blocked) {
		if (dropMessage) dropMessage.textContent = blocked ? "Can't drop here" : 'Drop to add';
		root.classList.toggle('is-drop-blocked', blocked);
		root.classList.toggle('is-drop-target', !blocked);
	}

	function hideDropFrame() {
		root.classList.remove('is-drop-blocked', 'is-drop-target');
	}

	const unbindCreationDrop = bindCreateComposerCreationDropTargets(root, root, {
		isDisabled: () => sending,
		blocked: () => outputKey === 'upload',
		onBlockedDrop: explainImportDrop,
		onAttachCreation: giveCreation,
	});

	root.addEventListener('dragenter', (event) => {
		if (!dragRelevant(event.dataTransfer)) return;
		event.preventDefault();
		showDropFrame(outputKey === 'upload');
	});
	root.addEventListener('dragover', (event) => {
		if (!dragRelevant(event.dataTransfer)) return;
		event.preventDefault();
		if (event.dataTransfer) event.dataTransfer.dropEffect = outputKey === 'upload' ? 'none' : 'copy';
		showDropFrame(outputKey === 'upload');
	});
	root.addEventListener('dragleave', (event) => {
		if (event.relatedTarget instanceof Node && root.contains(event.relatedTarget)) return;
		hideDropFrame();
	});
	root.addEventListener('drop', (event) => {
		if (!dragRelevant(event.dataTransfer)) return;
		event.preventDefault();
		hideDropFrame();
		if (outputKey === 'upload') {
			explainImportDrop();
			return;
		}
		if (sending) return;
		const clip = readAudioClipDrag(event.dataTransfer);
		if (clip) {
			const audio = mediaControl('audio');
			if (!audio?.acceptClip) feedback('This selection has no audio field.', 'error');
			else if (audio.acceptClip(clip) === false) feedback('Remove the current audio before adding another.', 'error');
		}
		const groups = { image: [], audio: [], video: [] };
		for (const file of event.dataTransfer?.files || []) {
			const kind = fileKind(file);
			if (kind) groups[kind].push(file);
		}
		void giveFiles('image', groups.image);
		void giveFiles('audio', groups.audio);
		void giveFiles('video', groups.video);
	});

	refs.form.addEventListener('input', (event) => {
		if (event.target?.name === 'duration_seconds') {
			const fitted = mediaControl('video')?.fitWindow?.(Number(event.target.value));
			if (fitted != null) {
				const field = durationField(selectedModel());
				const shown = field ? shownDuration(field, fitted) : String(fitted);
				if (event.target.value !== shown) event.target.value = shown;
			}
		}
		if (!sending && refs.feedback.dataset.kind !== 'requirement') feedback('');
		for (const control of refs.form.querySelectorAll('[aria-invalid]')) control.removeAttribute('aria-invalid');
		const imageNode = mediaControl('image');
		if (imageNode?.removedByUser) {
			imageNode.removedByUser = false;
			memory.media ||= {};
			delete memory.media.image;
			memory.imageRemoved = true;
		}
		syncMediaCarry();
		const model = selectedModel();
		const field = (model?.fields || []).find((item) => item.key === event.target?.name);
		const changesFields = field?.type === 'select' && ['variant', 'finetune'].includes(field.key);
		const revealsFields = visibleFields(model).some((item) => item.show_when?.field === event.target?.name);
		if (changesFields) {
			const values = Object.fromEntries(collectValues());
			const remembered = memory.variants?.[setupKey() + '/' + (values.variant || values.finetune)];
			const common = Object.fromEntries(model.fields.map(field => [field.key, values[field.key]]));
			const next = { ...remembered, ...common };
			applySharedDuration(model, next);
			renderFields(model, new Map(Object.entries(next)));
		} else if (revealsFields) renderFields(model, collectValues());
		renderRoute(model);
		if (changesFields || revealsFields) scheduleFitPrompt();
		remember();
		const name = event.target?.name;
		if (name === 'aspect_ratio' || name === 'variant' || name === 'finetune' || event.target?.closest?.('[data-media-kind="image"]')) {
			void syncAspectMismatch();
		}
	});

	function generationDuration() {
		const field = durationField(selectedModel());
		const raw = fieldValue('duration_seconds');
		const number = Number(raw);
		if (field && raw !== '' && Number.isFinite(number) && number > 0) return Number(shownDuration(field, number));
		const fallback = Number(field?.placeholder || field?.min || 5);
		return Number.isFinite(fallback) && fallback > 0 ? fallback : 5;
	}

	function writeDuration(seconds) {
		const model = selectedModel();
		const field = durationField(model);
		if (!field) return;
		const shown = shownDuration(field, seconds);
		const input = refs.form.elements.namedItem('duration_seconds');
		if (input && input.value !== shown) input.value = shown;
		memory.duration = shown;
		remember();
		renderRoute(model);
	}

	function openImageInput(node) {
		if (node.imageModal) return;
		const pendingFile = node.pendingFile instanceof File ? node.pendingFile : null;
		const pendingUrl = typeof node.pendingUrl === 'string' ? node.pendingUrl : '';
		const editIndex = Number.isInteger(node.editIndex) ? node.editIndex : -1;
		node.pendingFile = null;
		node.pendingUrl = '';
		node.editIndex = -1;
		let initial = null;
		if (pendingFile) initial = { file: pendingFile, name: pendingFile.name || 'Image', fresh: true };
		else if (pendingUrl) initial = { url: pendingUrl, name: 'Image', fresh: true };
		else if (editIndex >= 0) {
			const url = node.imageAt?.(editIndex);
			if (url) initial = { url, name: 'Image' };
		}
		const ratio = fieldValue('aspect_ratio');
		if (initial && ratio) initial.ratio = ratio;
		const modal = openImportImageModal({
			initial,
			ratio,
			onAttach(next) {
				const picked = String(next?.ratio || '').trim();
				const aspect = refs.form.querySelector('.advanced-create__aspect');
				if (picked && aspect && aspect.value !== picked) {
					aspect.value = picked;
					memory.aspectRatio = picked;
				}
				void attachModelImage(node, next, editIndex);
			},
			onClose() {
				if (node.imageModal === modal) node.imageModal = null;
			},
		});
		node.imageModal = modal;
	}

	async function attachModelImage(node, attached, index) {
		const preview = attached?.url;
		node.setBusy?.(true);
		try {
			const file = await cropImportImageFile(attached);
			const url = await uploadImageFile(file);
			if (!node.isConnected) return;
			const added = node.commitImage?.(url, index);
			if (added === false) feedback(node.holdsMany ? 'That image is already added.' : 'This model accepts one image.', 'error');
		} catch (error) {
			feedback(error?.message || 'Could not add that image.', 'error');
		} finally {
			if (typeof preview === 'string' && preview.startsWith('blob:')) URL.revokeObjectURL(preview);
			node.setBusy?.(false);
		}
	}

	function openVideoInput(node) {
		const pendingFile = node.pendingFile || null;
		const pendingUrl = node.pendingUrl || '';
		const pendingName = node.pendingName || '';
		const pendingPoster = node.pendingPoster || '';
		node.pendingFile = null;
		node.pendingUrl = '';
		node.pendingName = '';
		node.pendingPoster = '';
		const staged = node.stagedSelection?.() || null;
		let initial = null;
		if (pendingFile) initial = { file: pendingFile, name: pendingName || pendingFile.name || 'Video', poster: pendingPoster };
		else if (pendingUrl) initial = { url: pendingUrl, name: pendingName || 'Video', poster: pendingPoster };
		else if (staged?.file || staged?.url) initial = staged;
		openImportLinkModal('video', {
			initial,
			inputDuration: generationDuration(),
			onDuration: writeDuration,
			onAttach(next) {
				node.stageSelection?.({ ...next, poster: next?.poster || pendingPoster || staged?.poster || '' });
			},
		});
	}

	async function stagedVideoBody(staged) {
		const body = new FormData();
		body.append('ratio', staged.ratio || '1:1');
		body.append('pan_x', String(staged.panX ?? 50));
		body.append('pan_y', String(staged.panY ?? 50));
		body.append('start', String(staged.start || 0));
		body.append('end', String(staged.end || 0));
		body.append('frame', String(staged.start || 0));
		if (staged.file) {
			body.append('video', staged.file, staged.name || 'video.mp4');
			return body;
		}
		const url = String(staged.url || '').trim();
		if (!url || url.startsWith('blob:') || url.startsWith('data:')) throw new Error('Choose that video again.');
		body.append('url', url);
		return body;
	}

	async function prepareStagedVideo() {
		const node = mediaControl('video');
		if (!node?.stagedSelection?.()) return;
		node.fitWindow?.(Number(fieldValue('duration_seconds')));
		if (node.preparedMatches?.()) return;
		const staged = node.stagedSelection();
		if (!(Number(staged.end) > Number(staged.start))) throw new Error('Choose the part of the video to use.');
		const body = await stagedVideoBody(staged);
		if (!body) throw new Error('Choose a video.');
		feedback('Preparing video...', 'sending');
		const response = await requestCreate('/api/create/prepare-input-video', { method: 'POST', body });
		const data = await response.json().catch(() => ({}));
		if (!response.ok) throw new Error(data.error || data.message || 'Could not prepare that video.');
		node.usePrepared?.(data.url, data.duration);
		if (Number(data.duration) > 0) writeDuration(data.duration);
	}

	async function submit(event) {
		event.preventDefault();
		if (!config || refs.submit.disabled) return;
		if (root.querySelector('[aria-busy="true"]')) { feedback('Wait for your upload to finish.'); return; }
		sending = true;
		refs.submit.disabled = true;
		feedback('Sending...', 'sending');
		refs.submit.setAttribute('aria-busy', 'true');
		refs.submit.setAttribute('aria-label', 'Submitting creation');
		try {
			if (outputKey === 'upload') {
				if (importLink) {
					const result = await provider.workflow.importMedia({
						provider: importLink.provider,
						url: importLink.url,
						file: importLink.file,
						name: importLink.name,
						ratio: importLink.ratio,
						panX: importLink.panX,
						panY: importLink.panY,
						start: importLink.start,
						end: importLink.end,
						frame: importLink.frame,
						duration: importLink.duration,
						poster: importLink.poster,
						navigate: 'none',
					});
					refreshAfterSubmit({ creationId: result?.id });
					importLink = null;
					if (!closed) render();
					if (result?.warning?.message) feedback(result.warning.message);
					return;
				}
				if (!importImage) return;
				const file = await cropImportImageFile(importImage);
				const url = await uploadImageFile(file);
				await submitAdvancedIntent(provider, {
					output: 'upload',
					family: selectedModel()?.id,
					values: { image_url: url, aspect_ratio: importImage.ratio || '1:1' },
				}, 0);
				releaseImportImage();
				if (!closed) render();
				return;
			}
			await prepareStagedVideo();
			remember();
			const selection = provider.draft.read().advancedSelection;
			await submitAdvancedIntent(provider, selection.intent, selection.credits);
		} catch (error) {
			const cancelled = error.name === 'AbortError' || error.code === 'occupancy_cancelled';
			const message = error.message === 'Server access denied'
				? 'This model requires server membership. Choose another model or join its server.'
				: error.message;
			feedback(cancelled ? 'Submission cancelled.' : message, cancelled ? '' : 'error');
			const input = error.field && refs.form.elements.namedItem(error.field);
			if (input) {
				const details = input.closest('details');
				if (details) details.open = true;
				const control = input.type === 'hidden' ? input.parentElement.querySelector('button:not([hidden])') : input;
				control?.setAttribute('aria-invalid', 'true');
				control?.focus();
			}
		} finally {
			refs.submit.removeAttribute('aria-busy');
			refs.submit.removeAttribute('aria-label');
			sending = false;
			if (!closed) {
				if (refs.feedback.dataset.kind === 'sending') feedback('');
				renderRoute(selectedModel());
			}
		}
	}
	refs.form.addEventListener('submit', submit);

	function quietLoading() {
		window.clearTimeout(loadingTimer);
		loadingTimer = 0;
		refs.loading.hidden = true;
	}

	async function loadFounder() {
		if (!profile?.read || closed) return;
		try {
			const result = await profile.read('/api/profile');
			const plan = result?.data?.plan ?? result?.data?.meta?.plan;
			const next = plan === 'founder';
			if (closed || next === founder) return;
			if (config) remember();
			founder = next;
			if (!config) return;
			render();
		} catch (error) {
			if (error?.name === 'AbortError') return;
		}
	}

	async function load() {
		refs.retry.hidden = true;
		refs.status.hidden = true;
		refs.status.textContent = '';
		quietLoading();
		loadingTimer = window.setTimeout(() => {
			loadingTimer = 0;
			if (!closed && !config) refs.loading.hidden = false;
		}, 2000);
		try {
			const data = await loadAdvancedConfig();
			if (closed) return;
			config = data;
			void loadFounder();
			if (!config?.[outputKey]) outputKey = entries(config)[0]?.[0] || '';
			const preset = matchComposerPreset(config, outputKey, handoff?.preset);
			needsModelChoice = Boolean(handoff?.preset?.model && !preset);
			if (needsModelChoice) feedback('This composer preset is unavailable in Advanced. Choose a model here before creating.');
			modelId = preset?.family || memory.models[outputKey] || '';
			const broughtImages = typeof handoff?.image === 'string' || Array.isArray(handoff?.extraImages);
			if (broughtImages && handoff.extraImages?.length && !modelHoldsMany(selectedModel())) {
				const next = models().find(modelHoldsMany);
				if (next) modelId = next.id;
			} else if (broughtImages && (handoff.image || handoff.extraImages?.length) && !modelHasImage(selectedModel())) {
				const next = models().find(modelHasImage);
				if (next) modelId = next.id;
			}
			if (handoff) {
				handoff = alignHandoffValues(config, outputKey, handoff);
				if (handoff.values && Object.hasOwn(handoff.values, 'prompt')) {
					memory.prompts ||= {};
					memory.prompts[outputKey] = handoff.values.prompt;
				}
				if (outputKey === 'video' && handoff.values && Object.hasOwn(handoff.values, 'duration_seconds')) {
					memory.duration = handoff.values.duration_seconds || '';
				}
				if (handoff.sources && typeof handoff.sources === 'object') {
					memory.sources = { ...memory.sources, ...handoff.sources };
				}
				if (broughtImages) {
					const urls = [handoff.image, ...(handoff.extraImages || [])].filter((url) => typeof url === 'string' && url.trim());
					memory.media ||= {};
					memory.media.image = { urls };
					memory.extras ||= {};
					memory.extras[setupKey()] = urls.slice(1);
				}
				const current = { ...memory.setups[setupKey()], ...preset?.values, ...handoff.values };
				const start = visibleFields(selectedModel(), new Map(Object.entries(current))).find(field => field.role === 'image' && field.type === 'image');
				if (start && broughtImages) current[start.key] = handoff.image || '';
				memory.setups[setupKey()] = current;
			}
			quietLoading();
			render();
		} catch (error) {
			if (closed) return;
			quietLoading();
			refs.status.hidden = false;
			refs.status.textContent = error?.message || 'Could not load create config.';
			refs.retry.hidden = false;
		}
	}
	function formSnapshot() {
		syncMediaCarry();
		return {
			output: outputKey,
			modelId: selectedModel()?.id || '',
			values: Object.fromEntries(collectValues()),
			media: memory.media || {},
		};
	}

	function fieldTreeUses(model, type) {
		for (const field of model?.fields || []) {
			if (field.type === type) return true;
			for (const option of field.options || []) {
				if (fieldTreeUses({ fields: option.fields }, type)) return true;
			}
		}
		return false;
	}

	function resetForm() {
		if (sending) return;
		needsModelChoice = false;
		const prefix = outputKey + '/';
		for (const store of [memory.setups, memory.variants, memory.extras]) {
			if (!store) continue;
			for (const name of Object.keys(store)) {
				if (name.startsWith(prefix)) delete store[name];
			}
		}
		const list = models();
		modelId = list[0]?.id || '';
		memory.models[outputKey] = modelId;
		const model = selectedModel();
		const defaults = {};
		const values = new Map();
		for (const field of visibleFields(model, values)) {
			const value = field.type === 'select'
				? String(field.options?.[0]?.value ?? '')
				: field.type === 'boolean' ? (field.default === true ? 'true' : 'false') : '';
			values.set(field.key, value);
			defaults[field.key] = value;
		}
		memory.setups ||= {};
		memory.setups[setupKey()] = defaults;
		memory.prompts ||= {};
		memory.prompts[outputKey] = '';
		delete memory.aspectRatio;
		delete memory.duration;
		memory.loraStack = [];
		memory.media ||= {};
		const nodes = list.length ? list : [outputNode()].filter(Boolean);
		for (const kind of ['image', 'audio', 'video']) {
			if (nodes.some((item) => fieldTreeUses(item, kind))) delete memory.media[kind];
		}
		feedback('');
		render();
	}

	function applyFavorite(favorite) {
		if (sending || !config?.[favorite.output]) return;
		outputKey = favorite.output;
		const list = models();
		modelId = list.some((model) => model.id === favorite.modelId) ? favorite.modelId : '';
		needsModelChoice = false;
		feedback('');
		const key = setupKey();
		memory.models[outputKey] = selectedModel()?.id || '';
		memory.setups[key] = { ...(favorite.values || {}) };
		memory.prompts ||= {};
		memory.prompts[outputKey] = Object.hasOwn(favorite.values || {}, 'prompt') ? favorite.values.prompt : '';
		if (favorite.values?.aspect_ratio) memory.aspectRatio = favorite.values.aspect_ratio;
		if (outputKey === 'video') memory.duration = favorite.values?.duration_seconds || '';
		memory.media = storedMedia(favorite.media);
		memory.extras ||= {};
		memory.extras[key] = memory.media.image?.urls?.slice(1) || [];
		render();
	}

	const favorites = mountFormFavorites({
		button: refs.overflow,
		busy: () => sending || !config,
		snapshot: formSnapshot,
		apply: applyFavorite,
		reset: resetForm,
	});
	dismissFavoritesMenu = () => favorites.closeMenu();

	refs.retry.addEventListener('click', load);
	document.addEventListener(MUTATE_QUEUE_UPDATED_EVENT, onQueueUpdated);
	window.addEventListener('resize', onPaneResize);
	load();

	return {
		destroy() {
			closed = true;
			window.clearTimeout(loadingTimer);
			document.removeEventListener(MUTATE_QUEUE_UPDATED_EVENT, onQueueUpdated);
			window.removeEventListener('resize', onPaneResize);
			if (fitFrame) cancelAnimationFrame(fitFrame);
			releaseFields();
			unbindCreationDrop();
			closeDropDialog();
			closeImportImage();
			closeImportSoon();
			closeLoraModal();
			favorites.destroy();
			modelSelect?.destroy();
			root.remove();
		},
	};
}
