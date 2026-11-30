import { createModeChange, createSourceChange } from '../providers/create/model.js';
import { inputFromLegacyImage, normalizeCreationInput } from '../shared.js';
/**
 * Sync mutate queue ↔ create attachment storage and lineage helpers.
 */

import {
	loadMutateQueue,
	reorderMutateQueueByImageUrls,
	replaceMutateQueueFromImageUrls,
	replaceMutateQueueHead,
	removeMutateQueueHead,
	replaceMutateQueueSingleItem,
} from './mutateQueue.js';
import {
	CREATE_PAGE_SELECTIONS_SESSION_KEY,
	CREATE_SETTINGS_STORAGE_KEYS,
	encodeSharedModelRoute,
	notifyCreateSettingsUpdated,
	persistSharedAspectRatio,
	persistSharedModelRoute,
	persistSharedOutputMode,
	persistSharedPrompt,
	persistSharedStyleSelected,
	persistSavedCreateForm,
	readSavedCreateForm,
} from './createSettingsSync.js';
import {
	MUTATE_DEFAULT_METHOD_KEY,
	MUTATE_DEFAULT_MODEL,
	MUTATE_DEFAULT_SERVER_ID,
	MUTATE_VIDEO_DEFAULT_METHOD_KEY,
	MUTATE_VIDEO_DEFAULT_MODEL,
	MUTATE_VIDEO_LTX_METHOD_KEY,
	MUTATE_VIDEO_LTX_MODEL,
	MUTATE_VIDEO_LTX_SERVER_ID,
} from '../shared.js';
export { MUTATE_QUEUE_UPDATED_EVENT, notifyMutateQueueUpdated } from './mutateQueueEvents.js';

export const MUTATE_QUEUE_STORAGE_KEY = 'mutateQueue:v1';

export const CREATE_ATTACHMENT_STORAGE_KEYS = {
	imageEditSelection: 'create_page_image_edit_selection',
	imageEditCarryover: 'create_page_image_edit_carryover',
};

/**
 * @param {string} a
 * @param {string} b
 * @returns {boolean}
 */
export function mutateQueueImageUrlsMatch(a, b) {
	const left = typeof a === 'string' ? a.trim() : '';
	const right = typeof b === 'string' ? b.trim() : '';
	if (!left || !right) return false;
	if (left === right) return true;
	const normLeft = normalizeMutateQueueImageUrl(left);
	const normRight = normalizeMutateQueueImageUrl(right);
	if (normLeft && normRight && normLeft === normRight) return true;
	try {
		const origin =
			typeof window !== 'undefined' && window.location?.origin ? window.location.origin : 'https://example.invalid';
		const pa = new URL(left, origin);
		const pb = new URL(right, origin);
		return pa.pathname === pb.pathname && pa.search === pb.search && pa.hash === pb.hash;
	} catch {
		return false;
	}
}

/**
 * @param {string} raw
 * @returns {string}
 */
export function normalizeMutateQueueImageUrl(raw) {
	if (typeof raw !== 'string') return '';
	const value = raw.trim();
	if (!value) return '';
	try {
		const origin =
			typeof window !== 'undefined' && window.location?.origin ? window.location.origin : 'https://example.invalid';
		const parsed = new URL(value, origin);
		if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
		return `${parsed.origin}${parsed.pathname}${parsed.search}${parsed.hash}`;
	} catch {
		return '';
	}
}

/**
 * @typedef {object} MutateQueueAttachmentSnapshot
 * @property {string} imageUrl
 * @property {number | null} sourceId
 * @property {boolean | undefined} published
 * @property {boolean | undefined} fromFrame
 * @property {number | undefined} frameTimeSec
 */

/**
 * @param {ReturnType<typeof loadMutateQueue>} [queueItems]
 * @returns {MutateQueueAttachmentSnapshot[]}
 */
export function buildAttachmentSnapshotFromQueue(queueItems = loadMutateQueue()) {
	if (!Array.isArray(queueItems)) return [];
	return queueItems
		.map((item) => {
			const imageUrl = typeof item?.imageUrl === 'string' ? item.imageUrl.trim() : '';
			if (!imageUrl) return null;
			const sourceIdNum = Number(item?.sourceId);
			const groupIdNum = Number(item?.groupId);
			const frameTimeSec = Number(item?.frameTimeSec);
			return {
				imageUrl,
				sourceId: Number.isFinite(sourceIdNum) && sourceIdNum > 0 ? sourceIdNum : null,
				...(Number.isFinite(groupIdNum) && groupIdNum > 0 ? { groupId: groupIdNum } : {}),
				published: item?.published === true ? true : item?.published === false ? false : undefined,
				fromFrame: item?.fromFrame === true ? true : undefined,
				...(Number.isFinite(frameTimeSec) && frameTimeSec >= 0 ? { frameTimeSec } : {}),
			};
		})
		.filter(Boolean);
}

/**
 * @returns {string[]}
 */
export function readPersistedCreateAttachmentUrls() {
	try {
		const raw = window.localStorage?.getItem(CREATE_ATTACHMENT_STORAGE_KEYS.imageEditSelection);
		if (!raw || !String(raw).trim()) return [];
		const trimmed = String(raw).trim();
		if (trimmed.startsWith('[')) {
			const parsed = JSON.parse(trimmed);
			if (!Array.isArray(parsed)) return [];
			return parsed
				.map((v) => (typeof v === 'string' ? v.trim() : ''))
				.filter(Boolean);
		}
		return [trimmed];
	} catch {
		return [];
	}
}

/**
 * @param {string[]} urls
 */
export function persistCreateAttachmentUrls(urls) {
	try {
		const list = Array.isArray(urls)
			? urls.map((v) => (typeof v === 'string' ? v.trim() : '')).filter(Boolean)
			: [];
		if (list.length > 0) {
			window.localStorage?.setItem(
				CREATE_ATTACHMENT_STORAGE_KEYS.imageEditSelection,
				JSON.stringify(list)
			);
		} else {
			window.localStorage?.removeItem(CREATE_ATTACHMENT_STORAGE_KEYS.imageEditSelection);
		}
	} catch {
		// ignore storage errors
	}
}

/**
 * Mirror queue URLs into composer/basic attachment storage.
 * @param {ReturnType<typeof loadMutateQueue>} [queueItems]
 */
export function syncCreateAttachmentStorageFromQueue(queueItems = loadMutateQueue()) {
	const urls = buildAttachmentSnapshotFromQueue(queueItems).map((item) => item.imageUrl);
	persistCreateAttachmentUrls(urls);
}

/**
 * Prefill values for provider image fields from queue (first URL / all URLs).
 * @param {Record<string, { type?: string }>} fields
 * @param {ReturnType<typeof loadMutateQueue>} [queueItems]
 * @returns {Record<string, string | string[]>}
 */
export function getMutateQueuePrefillForProviderFields(fields, queueItems = loadMutateQueue()) {
	if (!fields || typeof fields !== 'object') return {};
	const snapshots = buildAttachmentSnapshotFromQueue(queueItems);
	const urls = snapshots.map((item) => item.imageUrl);
	if (urls.length === 0) return {};

	const prefill = {};
	for (const [fieldKey, field] of Object.entries(fields)) {
		if (!field || typeof field !== 'object') continue;
		if (field.type === 'image_url') {
			prefill[fieldKey] = urls[0];
		} else if (field.type === 'image_url_array') {
			prefill[fieldKey] = [...urls];
		}
	}
	return prefill;
}

/**
 * @param {ReturnType<typeof loadMutateQueue>} [queueItems]
 * @returns {string}
 */
export function getPrimaryQueueImageUrl(queueItems = loadMutateQueue()) {
	const snapshots = buildAttachmentSnapshotFromQueue(queueItems);
	return snapshots[0]?.imageUrl || '';
}

/**
 * Match mutate queue order to an ordered URL list (e.g. advanced create image_url_array).
 * @param {unknown[]} orderedUrls
 */
export function syncMutateQueueOrderFromImageUrls(orderedUrls) {
	reorderMutateQueueByImageUrls(orderedUrls);
}

/**
 * Sync mutate queue from composer attachment strip order (URLs + optional source ids).
 * @param {unknown[]} orderedUrls
 * @param {Array<number | null | undefined>} [sourceIds]
 */
export function syncMutateQueueFromComposerAttachments(orderedUrls, sourceIds = [], groupIds = []) {
	const current = readSavedCreateForm();
	const remaining = [...(current.inputs || [])];
	const queueRemaining = [...loadMutateQueue()];
	const inputs = orderedUrls.map((url, index) => {
		const sourceId = Number(sourceIds[index]) > 0 ? Number(sourceIds[index]) : null;
		const groupId = Number(groupIds[index]) > 0 ? Number(groupIds[index]) : null;
		const match = remaining.findIndex(input => input.preview.url === url &&
			(!sourceId || ((input.source.member?.creationId ?? input.source.creationId ?? input.source.parentCreationId ?? null) === sourceId &&
			(input.source.groupId ?? null) === groupId)));
		const queuedFrameIndex = queueRemaining.findIndex(item => item.imageUrl === url && item.sourceId === sourceId && item.input?.source?.kind === 'derived-still');
		if (queuedFrameIndex >= 0 && (match < 0 || remaining[match].source.kind !== 'derived-still')) return queueRemaining.splice(queuedFrameIndex, 1)[0].input;
		if (match >= 0) return remaining.splice(match, 1)[0];
		const queueIndex = queueRemaining.findIndex(item => item.imageUrl === url && item.sourceId === sourceId && (item.groupId ?? null) === groupId);
		if (queueIndex >= 0) return queueRemaining.splice(queueIndex, 1)[0].input;
		return inputFromLegacyImage(url, { sourceId, groupId });
	});
	persistSavedCreateForm({ imageChange: { type: 'setInputs', inputs }, imageSources: Object.fromEntries(orderedUrls.map((url, index) => [url, { sourceId: Number(sourceIds[index]) > 0 ? Number(sourceIds[index]) : null, groupId: Number(groupIds[index]) > 0 ? Number(groupIds[index]) : null }])) });
	replaceMutateQueueFromImageUrls(orderedUrls, { sourceIds, groupIds, inputs });
}

/**
 * @param {Record<string, unknown> | null | undefined} fieldValues
 * @param {Record<string, { type?: string }> | null | undefined} fields
 * @returns {{ kind: 'full', urls: string[] } | { kind: 'head', url: string } | { kind: 'empty' } | { kind: 'noop' }}
 */
export function planMutateQueueSyncFromProviderFields(fieldValues, fields) {
	if (!fields || typeof fields !== 'object') return { kind: 'noop' };

	let sawArrayField = false;
	/** @type {string[]} */
	const arrayUrls = [];

	for (const [key, field] of Object.entries(fields)) {
		if (!field || field.type !== 'image_url_array') continue;
		sawArrayField = true;
		const val = fieldValues?.[key];
		if (!Array.isArray(val)) continue;
		for (const item of val) {
			if (typeof item === 'string' && item.trim()) arrayUrls.push(item.trim());
		}
	}

	if (sawArrayField) {
		if (arrayUrls.length > 0) return { kind: 'full', urls: arrayUrls };
		return { kind: 'empty' };
	}

	for (const [key, field] of Object.entries(fields)) {
		if (!field || field.type !== 'image_url') continue;
		const val = fieldValues?.[key];
		if (typeof val === 'string' && val.trim()) return { kind: 'head', url: val.trim() };
	}

	const hasImageField = Object.values(fields).some(
		(field) => field?.type === 'image_url' || field?.type === 'image_url_array'
	);
	if (hasImageField) return { kind: 'empty' };
	return { kind: 'noop' };
}

/**
 * Sync mutate queue from advanced create provider image fields.
 * @param {Record<string, unknown> | null | undefined} fieldValues
 * @param {Record<string, { type?: string }> | null | undefined} fields
 */
export function syncMutateQueueFromProviderFieldValues(fieldValues, fields) {
	const plan = planMutateQueueSyncFromProviderFields(fieldValues, fields);
	if (plan.kind === 'full') {
		persistSavedCreateForm({ imageChange: { type: 'replace', images: plan.urls } });
		replaceMutateQueueFromImageUrls(plan.urls);
		return;
	}
	if (plan.kind === 'head') {
		persistSavedCreateForm({ imageChange: { type: 'replaceFirst', image: plan.url } });
		replaceMutateQueueHead(plan.url);
		return;
	}
	if (plan.kind === 'empty') {
		// No visible attachment fields must not silently delete the shared list.
		syncSavedCreateImagesToQueue();
	}
}

/**
 * Resolve server/method/model for mutate submit (image edit or image-to-video).
 * @param {'image-to-image' | 'image-to-video' | string} mode
 * @param {'ltx' | 'wan' | string} [i2vEngine]
 * @returns {{ serverId: number, methodKey: string, model: string, outputMode: 'image' | 'video' }}
 */
export function resolveMutateSubmitRoute(mode, i2vEngine = 'ltx') {
 const { fieldValues, ...route } = createModeChange({ mode: mode || 'mutate', engine: i2vEngine });
 return { serverId: route.serverId, methodKey: route.methodKey, outputMode: route.outputMode, model: fieldValues.model };
}

/**
 * @param {Record<string, unknown> | null | undefined} args
 * @returns {Record<string, string | number | boolean | string[]>}
 */
function serializeCreationArgsForFieldValues(args) {
	const out = {};
	if (!args || typeof args !== 'object' || Array.isArray(args)) return out;
	for (const [key, val] of Object.entries(args)) {
		if (val == null) continue;
		if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
			out[key] = val;
			continue;
		}
		if (Array.isArray(val)) {
			const strings = val.filter((item) => typeof item === 'string' && item.trim());
			if (strings.length > 0 && strings.length === val.length) {
				out[key] = strings;
			}
		}
	}
	return out;
}

/**
 * Persist creation meta (server, method, provider args) so /create advanced opens with the same recipe.
 * Restores provider form fields from meta.args — does not use the mutate image queue (that would
 * mis-route the creation output into image fields).
 *
 * @param {{
 *   serverId?: number | null,
 *   methodKey?: string,
 *   args?: Record<string, unknown> | null,
 *   userPrompt?: string,
 *   outputMode?: 'image' | 'video',
 *   styleKey?: string,
 * }} snapshot
 * @returns {{ serverId: number, methodKey: string, model: string, outputMode: 'image' | 'video', handoff: object } | null}
 */
export function syncCreationDetailToAdvancedCreate(snapshot = {}) {
	const serverId = Number(snapshot.serverId);
	const methodKey = typeof snapshot.methodKey === 'string' ? snapshot.methodKey.trim() : '';
	if (!Number.isFinite(serverId) || serverId < 1 || !methodKey) {
		return null;
	}

	const args =
		snapshot.args && typeof snapshot.args === 'object' && !Array.isArray(snapshot.args)
			? snapshot.args
			: {};
	const userPrompt = typeof snapshot.userPrompt === 'string' ? snapshot.userPrompt.trim() : '';
	const fieldValues = serializeCreationArgsForFieldValues(args);
	if (userPrompt) {
		fieldValues.prompt = userPrompt;
	}
	const images = Array.isArray(fieldValues.input_images) ? fieldValues.input_images
		: typeof fieldValues.image_url === 'string' ? [fieldValues.image_url]
		: typeof fieldValues.image === 'string' ? [fieldValues.image] : [];
	const parentIds = [...new Set((Array.isArray(snapshot.parentIds) && snapshot.parentIds.length ? snapshot.parentIds : [snapshot.mutateOfId]).map(Number).filter(id => Number.isFinite(id) && id > 0))];
	const mutateGroupId = Number(snapshot.mutateGroupId);
	const recipe = snapshot.inputRecipe?.version === 1 ? snapshot.inputRecipe : null;
	if (!recipe && parentIds.length > 1 && images.length) {
		throw new Error('The original inputs cannot be identified from this older recipe. Choose the source images again.');
	}

	const aspect =
		typeof fieldValues.aspect_ratio === 'string' && fieldValues.aspect_ratio.trim()
			? fieldValues.aspect_ratio.trim()
			: '';
	const outputMode = snapshot.outputMode === 'video' || snapshot.outputMode === 'audio' ? snapshot.outputMode : 'image';
	const model = typeof fieldValues.model === 'string' ? fieldValues.model.trim() : '';
	const advancedPrompt =
		userPrompt ||
		(typeof fieldValues.prompt === 'string' ? fieldValues.prompt.trim() : '');

	if (advancedPrompt) {
		persistSharedPrompt(advancedPrompt, { notify: false });
	}
	if (aspect) {
		persistSharedAspectRatio(aspect, { notify: false });
	}
	persistSharedOutputMode(outputMode, { notify: false });
	if (model) {
		persistSharedModelRoute(encodeSharedModelRoute(serverId, methodKey, model), {
			outputMode,
			notify: false,
		});
	}

	const styleKey =
		typeof snapshot.styleKey === 'string' && snapshot.styleKey.trim()
			? snapshot.styleKey.trim()
			: '';
	if (styleKey) {
		persistSharedStyleSelected(styleKey, { notify: false });
	}

 // Reusing a creation's recipe is an explicit replacement of its input images;
 // the creation output is never mistaken for an input attachment.
 let recipeInputs = null;
 if (recipe && Array.isArray(recipe.inputs) && Array.isArray(recipe.bindings)) {
  const urlsById = new Map();
  for (const binding of recipe.bindings) {
   const values = Array.isArray(args[binding.field]) ? args[binding.field] : [args[binding.field]];
   binding.attachmentIds?.forEach((id, index) => urlsById.set(id, values[index]));
  }
  try {
   recipeInputs = recipe.inputs.map(input => normalizeCreationInput({ ...input, media: { ...input.media, ...(input.revision ? { revision: input.revision } : {}) }, preview: { url: urlsById.get(input.id) } }));
  } catch { throw new Error('The original input recipe is unavailable. Choose the source again.'); }
 }
 if (!recipe && images.length === 1 && parentIds.length === 1) {
  recipeInputs = [inputFromLegacyImage(images[0], { sourceId: parentIds[0], groupId: Number.isFinite(mutateGroupId) && mutateGroupId > 0 ? mutateGroupId : null })];
 }
 persistSavedCreateForm({ serverId, methodKey, outputMode, tab: 'basic', fieldValues,
  imageSources: {}, recreateOf: Number(snapshot.recreateOf) > 0 ? Number(snapshot.recreateOf) : null,
  recipeLineage: recipeInputs ? null : { images: [...images], parentIds,
   ...(Number.isFinite(mutateGroupId) && mutateGroupId > 0 ? { groupIds: [mutateGroupId] } : {}) },
  imageChange: recipeInputs ? { type: 'setInputs', inputs: recipeInputs } : { type: 'replace', images } }, { notify: false });
 syncSavedCreateImagesToQueue();

	notifyCreateSettingsUpdated();
	const values = {};
	for (const [key, val] of Object.entries(fieldValues)) {
		if (key === 'image' || key === 'image_url' || key === 'input_images') continue;
		if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') values[key] = String(val);
	}
	const sources = {};
	const sourceOf = (input) => {
		const source = input?.source || {};
		const sourceId = Number(source.member?.creationId ?? source.creationId ?? source.parentCreationId);
		const groupId = Number(source.groupId);
		return {
			sourceId: Number.isFinite(sourceId) && sourceId > 0 ? sourceId : null,
			groupId: Number.isFinite(groupId) && groupId > 0 ? groupId : null,
			published: source.published === true,
		};
	};
	if (recipeInputs) {
		for (const input of recipeInputs) {
			const url = typeof input?.preview?.url === 'string' ? input.preview.url : '';
			if (url) sources[url] = sourceOf(input);
		}
	} else if (images.length === 1 && parentIds.length === 1) {
		sources[images[0]] = {
			sourceId: parentIds[0],
			groupId: Number.isFinite(mutateGroupId) && mutateGroupId > 0 ? mutateGroupId : null,
			published: false,
		};
	}
	return {
		serverId, methodKey, model, outputMode,
		handoff: {
			preset: { serverId, methodKey, model },
			values, styleKey, sources,
			image: images[0] || '',
			extraImages: images.slice(1),
		},
	};
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function looksLikeStoredImageValue(value) {
	if (typeof value !== 'string') return false;
	const t = value.trim();
	if (!t) return false;
	return (
		/^https?:\/\//i.test(t) ||
		t.startsWith('/') ||
		t.startsWith('blob:') ||
		t.startsWith('data:image/')
	);
}

/**
 * Replace any previously saved advanced input images with the mutate source.
 * @param {Record<string, unknown>} fieldValues
 * @param {string} url
 * @returns {Record<string, unknown>}
 */
function overwriteCreateImageFieldValues(fieldValues, url) {
	const next = fieldValues && typeof fieldValues === 'object' ? { ...fieldValues } : {};
	for (const [key, val] of Object.entries(next)) {
		if (Array.isArray(val) && val.some((item) => looksLikeStoredImageValue(item))) {
			next[key] = [url];
			continue;
		}
		if (looksLikeStoredImageValue(val)) next[key] = url;
	}
	next.image_url = url;
	next.image = url;
	next.input_images = [url];
	return next;
}

/** Replace saved input images immediately when a Mutate source is resolved. */
export function syncMutateSourceToCreateStorage({ imageUrl, sourceId, groupId, published } = {}) {
	const url = typeof imageUrl === 'string' ? imageUrl.trim() : '';
	if (!url) return;
	persistSavedCreateForm(createSourceChange({ imageUrl: url, sourceId, groupId, published }), { notify: false });
	persistCreateAttachmentUrls([url]);
	replaceMutateQueueSingleItem({ imageUrl: url, sourceId, groupId, published });
}

/** Mutate edits change the saved form immediately, even without a mode switch. */
export function persistMutateForm(snapshot = {}) {
	const route = resolveMutateSubmitRoute(snapshot.mode, snapshot.i2vEngine);
	const imageUrl = typeof snapshot.imageUrl === 'string' ? snapshot.imageUrl : '';
	const sourceId = Number(snapshot.sourceId);
	const groupId = Number(snapshot.groupId);
	persistSavedCreateForm({ ...route, tab: 'basic', ...(imageUrl ? { imageSources: { [imageUrl]: {
		sourceId: Number.isFinite(sourceId) && sourceId > 0 ? sourceId : null,
		groupId: Number.isFinite(groupId) && groupId > 0 ? groupId : null,
		published: snapshot.published === true,
	} } } : {}), fieldValues: {
		prompt: snapshot.prompt || '', model: route.model, aspect_ratio: snapshot.aspectRatio || '1:1',
		image_url: imageUrl, image: imageUrl, input_images: imageUrl ? [imageUrl] : [],
	} });
	persistCreateAttachmentUrls(readSavedCreateForm().inputImages);
	return route;
}

/**
 * Queue source image and persist create settings so /create opens with the same route + draft.
 * Mirrors part of "Queue for later" plus shared settings sync used by app-route-create.
 *
 * @param {{
 *   mode?: 'image-to-image' | 'image-to-video' | string,
 *   i2vEngine?: 'ltx' | 'wan' | string,
 *   prompt?: string,
 *   aspectRatio?: string,
 *   imageUrl?: string,
 *   sourceId?: number | null,
 *   published?: boolean,
 * }} snapshot
 */
export function syncMutatePageToAdvancedCreate(snapshot = {}) {
 const route = persistMutateForm(snapshot);
 // Switching editors projects the current attachments; it does not replace them.
 const saved = readSavedCreateForm();
 const images = saved.inputImages;
 persistCreateAttachmentUrls(images);
 replaceMutateQueueFromImageUrls(images, { sourceIds: images.map(url => saved.imageSources?.[url]?.sourceId), groupIds: images.map(url => saved.imageSources?.[url]?.groupId) });
 return route;
}

export { replaceMutateQueueHead, removeMutateQueueHead };

/** Mirror all draft attachments, even when the active editor only displays one. */
export function syncSavedCreateImagesToQueue() {
 const saved = readSavedCreateForm();
 const images = saved.inputImages;
 persistCreateAttachmentUrls(images);
	replaceMutateQueueFromImageUrls(images, {
		sourceIds: images.map((url, index) => saved.inputs?.[index]?.source?.member?.creationId ?? saved.inputs?.[index]?.source?.creationId ?? saved.inputs?.[index]?.source?.parentCreationId ?? saved.imageSources?.[url]?.sourceId),
		groupIds: images.map((url, index) => saved.inputs?.[index]?.source?.groupId ?? saved.imageSources?.[url]?.groupId),
		inputs: saved.inputs,
	});
}
