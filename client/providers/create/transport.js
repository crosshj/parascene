import { requestCreate } from './api.js';
import { getCreateWorkflowHost } from '../../shared/createWorkflowHost.js';
import { fetchJsonWithStatusDeduped } from '../../shared/api.js';
import { clearSharedCreatePrompt } from '../../shared/createSettingsSync.js';
import { applyGpuBid, confirmGpuOccupancyIfNeeded } from '../../shared/gpuOccupancy.js';
import { deploymentCdnOrigin } from '../../shared/deploymentHosts.js';

function useCdnGenericUploads() {
	if (typeof window === 'undefined') return false;
	if (new URLSearchParams(window.location.search).get('legacyGenericUploads') === '1') return false;
	try {
		if (window.localStorage?.getItem('parascene:generic-upload-transport') === 'legacy') return false;
	} catch {}
	return true;
}

function genericUploadEndpoint() {
	return useCdnGenericUploads()
		? `${deploymentCdnOrigin()}/api/images/generic`
		: '/api/images/generic';
}

export function generateCreationToken() {
	const ts = Date.now().toString(36);
	const rand = Math.random().toString(36).slice(2, 10);
	return `crt_${ts}_${rand}`;
}

/** Clear composer prompt drafts (localStorage, session selections, synced surfaces). */
export async function clearComposerPromptDraftStorage() {
	clearSharedCreatePrompt({ notify: true });
}

function invalidateRelatedDataCaches() {
	if (typeof navigator === 'undefined' || !navigator.serviceWorker) return;
	const msg = {
		type: 'PRSN_SW_INVALIDATE',
		tags: ['creations', 'feed', 'explore']
	};
	if (navigator.serviceWorker.controller) {
		navigator.serviceWorker.controller.postMessage(msg);
		return;
	}
	navigator.serviceWorker.ready
		.then((registration) => {
			registration?.active?.postMessage(msg);
		})
		.catch(() => {});
}

function safeUploadHeaderFilename(name, fallback = 'upload.bin') {
	const raw = String(name || '').trim();
	if (!raw) return fallback;
	const cleaned = raw
		.replace(/[^\x20-\x7e]/g, '_')
		.replace(/[\r\n]/g, '_')
		.slice(0, 180)
		.trim();
	return cleaned || fallback;
}

/**
 * Edge/CDN body limits (e.g. Vercel serverless) can reject POST bodies below Express `limit`.
 * Keep uploads under that cap so /api/images/generic is reachable.
 */
const CLIENT_IMAGE_UPLOAD_TARGET_BYTES = 3 * 1024 * 1024;

/** Max longest edge before client-side resize (paste/screenshots). */
const CLIENT_IMAGE_UPLOAD_MAX_EDGE_PX = 2048;

/** @type {boolean | null} */
let canvasWebpEncodeSupported = null;

function canvasSupportsWebpEncode() {
	if (canvasWebpEncodeSupported !== null) return canvasWebpEncodeSupported;
	try {
		const c = document.createElement('canvas');
		c.width = 1;
		c.height = 1;
		const u = c.toDataURL('image/webp');
		canvasWebpEncodeSupported = /^data:image\/webp/i.test(u);
	} catch {
		canvasWebpEncodeSupported = false;
	}
	return canvasWebpEncodeSupported;
}

function basenameWithoutExtension(name) {
	const raw = String(name || '').trim();
	const i = raw.lastIndexOf('.');
	if (i <= 0) return raw || 'image';
	return raw.slice(0, i) || 'image';
}

/**
 * @param {HTMLCanvasElement} canvas
 * @param {string} type
 * @param {number} quality
 * @returns {Promise<Blob | null>}
 */
function blobFromCanvas(canvas, type, quality) {
	return new Promise((resolve) => {
		canvas.toBlob((b) => resolve(b || null), type, quality);
	});
}

/**
 * @param {HTMLCanvasElement} src
 * @param {number} targetW
 * @param {number} targetH
 * @returns {HTMLCanvasElement}
 */
function copyCanvasToSize(src, targetW, targetH) {
	const out = document.createElement('canvas');
	out.width = Math.max(1, Math.round(targetW));
	out.height = Math.max(1, Math.round(targetH));
	const ctx = out.getContext('2d');
	ctx.imageSmoothingEnabled = true;
	ctx.imageSmoothingQuality = 'high';
	ctx.drawImage(src, 0, 0, out.width, out.height);
	return out;
}

/**
 * @param {HTMLCanvasElement} canvas
 * @param {number} maxBytes
 * @returns {Promise<{ blob: Blob, type: string } | null>}
 */
async function encodeRasterCanvasUnderByteBudget(canvas, maxBytes) {
	const tries = [];
	if (canvasSupportsWebpEncode()) {
		for (let q = 0.88; q >= 0.42; q -= 0.06) {
			tries.push(['image/webp', q]);
		}
	}
	for (let q = 0.9; q >= 0.46; q -= 0.06) {
		tries.push(['image/jpeg', q]);
	}
	for (const [type, q] of tries) {
		const blob = await blobFromCanvas(canvas, type, q);
		if (blob && blob.size > 0 && blob.size <= maxBytes) {
			return { blob, type };
		}
	}
	return null;
}

/**
 * Downscale / re-encode raster images so POST bodies stay under edge payload limits.
 * HEIC and other undecodable types are returned unchanged.
 *
 * @param {File} file
 * @returns {Promise<File>}
 */
async function shrinkRasterImageFileForGenericUpload(file) {
	if (!file || !(file instanceof File)) return file;
	const mime = String(file.type || '').toLowerCase();
	if (!mime.startsWith('image/') || mime === 'image/svg+xml') return file;

	let bitmap;
	try {
		bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
	} catch {
		return file;
	}

	try {
		const w = bitmap.width;
		const h = bitmap.height;
		const maxEdge = Math.max(w, h);
		const tooBigBytes = file.size > CLIENT_IMAGE_UPLOAD_TARGET_BYTES;
		const tooBigPixels = maxEdge > CLIENT_IMAGE_UPLOAD_MAX_EDGE_PX;
		if (!tooBigBytes && !tooBigPixels) {
			return file;
		}

		const pixelScale = Math.min(1, CLIENT_IMAGE_UPLOAD_MAX_EDGE_PX / maxEdge);
		let cw = Math.max(1, Math.round(w * pixelScale));
		let ch = Math.max(1, Math.round(h * pixelScale));

		let canvas = document.createElement('canvas');
		canvas.width = cw;
		canvas.height = ch;
		const ctx = canvas.getContext('2d');
		ctx.imageSmoothingEnabled = true;
		ctx.imageSmoothingQuality = 'high';
		ctx.drawImage(bitmap, 0, 0, cw, ch);

		const baseName = basenameWithoutExtension(file.name);

		for (let attempt = 0; attempt < 14; attempt += 1) {
			const encoded = await encodeRasterCanvasUnderByteBudget(
				canvas,
				CLIENT_IMAGE_UPLOAD_TARGET_BYTES
			);
			if (encoded) {
				const ext = encoded.type === 'image/webp' ? '.webp' : '.jpg';
				return new File([encoded.blob], `${baseName}${ext}`, { type: encoded.type });
			}
			const nw = Math.max(1, Math.round(canvas.width * 0.82));
			const nh = Math.max(1, Math.round(canvas.height * 0.82));
			if (nw >= canvas.width && nh >= canvas.height) break;
			canvas = copyCanvasToSize(canvas, nw, nh);
		}

		const cap = 320;
		const tinyScale = Math.min(cap / canvas.width, cap / canvas.height, 1);
		const tw = Math.max(1, Math.round(canvas.width * tinyScale));
		const th = Math.max(1, Math.round(canvas.height * tinyScale));
		const tiny = copyCanvasToSize(canvas, tw, th);
		const lastBlob = await blobFromCanvas(tiny, 'image/jpeg', 0.34);
		if (lastBlob && lastBlob.size > 0 && lastBlob.size <= CLIENT_IMAGE_UPLOAD_TARGET_BYTES) {
			return new File([lastBlob], `${baseName}.jpg`, { type: 'image/jpeg' });
		}

		return file;
	} finally {
		bitmap.close();
	}
}

function addPendingCreation({ creationToken, pendingCreationKey }) {
	const pendingId = `pending-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
	const pendingItem = {
		id: pendingId,
		status: 'pending',
		created_at: new Date().toISOString(),
		creation_token: creationToken
	};

	const pendingKey = pendingCreationKey || getCreateWorkflowHost()?.pendingCreations?.key || 'pendingCreations';
 try {
 const stored = JSON.parse(sessionStorage.getItem(pendingKey) || '[]');
 const pendingList = Array.isArray(stored) ? stored : [];
 pendingList.unshift(pendingItem);
 sessionStorage.setItem(pendingKey, JSON.stringify(pendingList));
 } catch { /* Storage must not prevent submission. */ }
	document.dispatchEvent(new CustomEvent('creations-pending-updated'));

	return { pendingKey, pendingId };
}

function removePendingCreation({ pendingKey, pendingId }) {
	try {
		const current = JSON.parse(sessionStorage.getItem(pendingKey) || '[]');
		const next = Array.isArray(current) ? current.filter(item => item?.id !== pendingId) : [];
		sessionStorage.setItem(pendingKey, JSON.stringify(next));
	} catch {
		// ignore
	}
	document.dispatchEvent(new CustomEvent('creations-pending-updated'));
}

function promotePendingCreation({ pendingKey, pendingId, serverId, creationToken, status = 'creating' }) {
	try {
		const current = JSON.parse(sessionStorage.getItem(pendingKey) || '[]');
		if (!Array.isArray(current)) return;
		const sid = Number(serverId);
		const next = current.map((item) => {
			if (item?.id !== pendingId) return item;
			return {
				...item,
				placeholder_id: pendingId,
				id: Number.isFinite(sid) && sid > 0 ? sid : item.id,
				status: status || 'creating',
				creation_token:
					typeof creationToken === 'string' && creationToken.trim()
						? creationToken.trim()
						: item.creation_token,
				created_at: item.created_at || new Date().toISOString(),
			};
		});
		sessionStorage.setItem(pendingKey, JSON.stringify(next));
	} catch {
		// ignore
	}
	document.dispatchEvent(new CustomEvent('creations-pending-updated'));
}

function parseImageListMeta(meta) {
	if (meta && typeof meta === 'object') return meta;
	if (typeof meta === 'string' && meta.trim()) {
		try {
			return JSON.parse(meta);
		} catch {
			return null;
		}
	}
	return null;
}

function imageListIncludesCreation(images, { id, creationToken }) {
	const list = Array.isArray(images) ? images : [];
	const wantId = Number(id);
	const token = typeof creationToken === 'string' ? creationToken.trim() : '';
	for (const img of list) {
		if (Number.isFinite(wantId) && wantId > 0 && Number(img?.id) === wantId) {
			return true;
		}
		const meta = parseImageListMeta(img?.meta);
		if (token && meta?.creation_token === token) {
			return true;
		}
	}
	return false;
}

/**
 * Poll list endpoint until the new row is visible (read-after-write).
 * @returns {Promise<boolean>}
 */
async function waitUntilCreationListed({ id, creationToken, maxAttempts = 50, intervalMs = 300 }) {
	invalidateRelatedDataCaches();

	for (let attempt = 0; attempt < maxAttempts; attempt++) {
		const result = await fetchJsonWithStatusDeduped(
			'/api/create/images?limit=80&offset=0',
			{ credentials: 'include' },
			{ windowMs: 0, dedupeKey: `wait-creation-listed:${id}:${attempt}` }
		);
		if (result?.ok && imageListIncludesCreation(result.data?.images, { id, creationToken })) {
			return true;
		}
		if (attempt < maxAttempts - 1) {
			await new Promise((resolve) => setTimeout(resolve, intervalMs));
		}
	}
	return false;
}

function normalizePathname(pathname) {
	return String(pathname || '').replace(/\/+$/, '') || '/';
}

function isOnCreationsPath() {
	return normalizePathname(window.location.pathname) === '/creations';
}

function isOnChatCreationsPath() {
	const p = normalizePathname(window.location.pathname);
	if (p === '/creations') return true;
	const parts = p.split('/').filter(Boolean);
	return parts.length >= 3 && parts[0] === 'chat' && parts[1] === 'c' && parts[2] === 'creations';
}

/** True when the shell is already showing the My Creations lane. */
export function isOnMyCreationsLane() {
	return isOnCreationsPath() || isOnChatCreationsPath();
}

function stripWorkflowOverlayHistoryState(state) {
	const baseState = state && typeof state === 'object' ? { ...state } : {};
	delete baseState.prsnSpaPageOverlay;
	delete baseState.prsnCreationDetailOverlay;
	delete baseState.prsnCreationDetailId;
	delete baseState.prsnOverlayPage;
	delete baseState.prsnOverlayHref;
	delete baseState.prsnOverlayReturnPath;
	return baseState;
}

function refreshCreationsRoute() {
	try {
		const creationsRoute = document.querySelector('app-route-creations');
		if (creationsRoute && typeof creationsRoute.syncPendingCreationsFromSession === 'function') {
			creationsRoute.syncPendingCreationsFromSession();
			return;
		}
		if (creationsRoute && typeof creationsRoute.loadCreations === 'function') {
			void creationsRoute.loadCreations();
			return;
		}
	} catch {
		// ignore
	}
	document.dispatchEvent(new CustomEvent('creations-pending-updated'));
}

/**
 * Navigate to My Creations when the shell is on another lane.
 * @param {{ creationId?: number, forceFreshFirstPage?: boolean, replace?: boolean, stripOverlayHistory?: boolean }} [options]
 */
export function navigateToMyCreationsIfNeeded({
	creationId = 0,
	forceFreshFirstPage = true,
	replace = false,
	stripOverlayHistory = false,
} = {}) {
	const detail = {
		forceFreshFirstPage: Boolean(forceFreshFirstPage),
		creationId: Number.isFinite(Number(creationId)) ? Number(creationId) : 0,
	};

	if (isOnMyCreationsLane()) {
		refreshCreationsRoute();
		document.dispatchEvent(new CustomEvent('creations-pending-updated'));
		return;
	}

	const onChatPage =
		typeof document !== 'undefined' &&
		document.body?.classList.contains('chat-page') &&
		document.querySelector('[data-chat-page]');
	const path = '/creations';
	const writeHistory = replace ? 'replaceState' : 'pushState';

	if (onChatPage) {
		const curState = window.history?.state;
		const baseState =
			stripOverlayHistory && curState
				? stripWorkflowOverlayHistoryState(curState)
				: curState && typeof curState === 'object'
					? { ...curState }
					: {};
		window.history[writeHistory]({ ...baseState, prsnChat: true }, '', path);
		document.dispatchEvent(
			new CustomEvent('prsn-chat-open-path', {
				bubbles: true,
				detail,
			})
		);
		return;
	}

	const header = document.querySelector('app-navigation');
	if (header && typeof header.handleRouteChange === 'function') {
		const curState = window.history?.state;
		const baseState =
			stripOverlayHistory && curState
				? stripWorkflowOverlayHistoryState(curState)
				: curState && typeof curState === 'object'
					? { ...curState }
					: {};
		window.history[writeHistory]({ ...baseState, route: 'creations' }, '', path);
		header.handleRouteChange();
		return;
	}

	if (replace) {
		window.history.replaceState({}, '', path);
		return;
	}

	window.location.hash = 'creations';
}

/**
 * SPA-navigate to a /chat/* or /challenges* route from an overlay on the chat shell (no full page reload).
 * Dispatches `prsn-chat-open-path` with `{ href }` for chatPage `navigateWithinChatShell`.
 * @param {string} href
 * @returns {boolean} true when handled on chat shell
 */
export function navigateToChatPathFromOverlay(href) {
	const raw = String(href || '').trim();
	if (!raw) return false;
	let url;
	try {
		url = new URL(raw, window.location.origin);
		if (url.origin !== window.location.origin) return false;
	} catch {
		return false;
	}
	const pathOnly = (url.pathname || '/').replace(/\/+$/, '') || '/';
	const isChatPath = pathOnly === '/chat' || pathOnly.startsWith('/chat/');
	const isChallengesShellPath =
		pathOnly === '/challenges' ||
		pathOnly === '/challenges/organize' ||
		pathOnly === '/challenges/details' ||
		pathOnly.startsWith('/challenges/details/');
	if (!isChatPath && !isChallengesShellPath) return false;

	const onChatPage =
		typeof document !== 'undefined' &&
		(document.body?.classList?.contains('chat-page') ||
			document.documentElement?.classList?.contains('chat-page') ||
			document.body?.dataset?.entry === 'chat') &&
		document.querySelector('[data-chat-page]');
	if (!onChatPage) return false;

	const target = url.pathname + url.search + url.hash;
	try {
		document.dispatchEvent(
			new CustomEvent('prsn-chat-open-path', {
				bubbles: true,
				detail: { href: target },
			})
		);
	} catch {
		return false;
	}
	return true;
}

function navigateToCreations({ mode, creationId, forceFreshFirstPage = true }) {
	if (mode === 'full') {
		window.location.href = '/creations';
		return;
	}
	if (mode === 'none') return;

	navigateToMyCreationsIfNeeded({
		creationId,
		forceFreshFirstPage,
		replace: false,
	});
}

/**
 * Same post-create navigation used by generate/submit — also for Suno import.
 * @param {{ mode?: 'spa' | 'full' | 'creations' | 'none', creationId?: number, forceFreshFirstPage?: boolean }} [options]
 */
export function navigateAfterCreateSubmit({
	mode = 'spa',
	creationId = 0,
	forceFreshFirstPage = true,
} = {}) {
	navigateToCreations({
		mode,
		creationId,
		forceFreshFirstPage,
	});
}

/** Backend accepted the job — row exists with status `creating`. */
function isAcceptedCreationResponse(data) {
	const id = Number(data?.id);
	const status = String(data?.status || '').trim().toLowerCase();
	return Number.isFinite(id) && id > 0 && (status === 'creating' || status === 'queued' || status === 'processing');
}

/**
 * @param {File} file
 * @returns {Promise<{ width: number, height: number } | null>}
 */
/**
 * @param {string} url
 * @returns {Promise<{ width: number, height: number } | null>}
 */
export function readImageUrlDimensions(url) {
	const src = typeof url === 'string' ? url.trim() : '';
	if (!src) return Promise.resolve(null);
	return new Promise((resolve) => {
		const img = new Image();
		img.onload = () => {
			const width = img.naturalWidth;
			const height = img.naturalHeight;
			if (width > 0 && height > 0) resolve({ width, height });
			else resolve(null);
		};
		img.onerror = () => resolve(null);
		img.src = src;
	});
}

export async function readRasterFileDimensions(file) {
	if (!file || !(file instanceof File)) return null;
	const mime = String(file.type || '').toLowerCase();
	if (mime === 'image/svg+xml') return null;
	// Empty type is common for drag-drop; still attempt decode.
	if (mime && !mime.startsWith('image/')) return null;

	try {
		const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
		try {
			const width = bitmap.width;
			const height = bitmap.height;
			if (width > 0 && height > 0) return { width, height };
			return null;
		} finally {
			bitmap.close();
		}
	} catch {
		return null;
	}
}

/**
 * Upload a file to the generic image endpoint; returns the image URL path on success (e.g. `/api/images/generic/...`).
 * Large pasted images are downscaled / re-encoded client-side so POST bodies stay under edge payload limits (e.g. Vercel).
 * @param {File} file
 * @param {{ uploadKind?: 'edited' | 'generic', aspectRatio?: string, passthrough?: boolean }} [options]
 *   Default is generic (temp storage, client downscale only). Pass `uploadKind: 'edited'` only when
 *   an explicit server-side aspect transform is required at upload time.
 */
export async function uploadImageFile(file, options = {}) {
	if (!file || !(file instanceof File)) throw new Error('Invalid file');
	const uploadKind =
		options.uploadKind === 'edited' && options.passthrough !== true ? 'edited' : 'generic';
	const prepared = await shrinkRasterImageFileForGenericUpload(file);
	const defaultName = uploadKind === 'generic' ? 'paste.png' : 'image.png';
	const safeName = safeUploadHeaderFilename(prepared.name || file.name, defaultName);
	const aspectRatio =
		uploadKind === 'edited' && typeof options.aspectRatio === 'string'
			? options.aspectRatio.trim()
			: '';
	const res = await fetch(genericUploadEndpoint(), {
		method: 'POST',
		headers: {
			'Content-Type': prepared.type || file.type || 'image/png',
			'X-upload-kind': uploadKind,
			'X-upload-name': safeName,
			...(aspectRatio ? { 'X-upload-aspect-ratio': aspectRatio } : {})
		},
		body: prepared,
		credentials: 'include'
	});
	if (!res.ok) {
		const err = await res.json().catch(() => ({}));
		throw new Error(err.message || err.error || `Upload failed (${res.status})`);
	}
	const data = await res.json();
	if (!data?.url) throw new Error('No URL in response');
	return data.url;
}

/**
 * Upload any file to the CDN Files endpoint and return its signed share URL.
 * Chat stores that URL in the message; the renderer treats pasted share URLs
 * and freshly uploaded files the same way.
 * Raster images are shrunk client-side when needed so uploads clear edge body limits.
 * @param {File} file
 * @returns {Promise<{ url: string, displayAsFile: boolean }>}
 */
export async function uploadChatFile(file) {
	if (!file || !(file instanceof File)) throw new Error('Invalid file');
	const mime = String(file.type || '').toLowerCase();
	const prepared =
		mime.startsWith('image/') ? await shrinkRasterImageFileForGenericUpload(file) : file;
	const safeName = safeUploadHeaderFilename(prepared.name || file.name, 'upload.bin');
	if (!useCdnGenericUploads()) {
		const legacy = await fetch(genericUploadEndpoint(), {
			method: 'POST',
			headers: {
				'Content-Type': prepared.type || file.type || 'application/octet-stream',
				'X-upload-kind': 'generic',
				'X-upload-name': safeName
			},
			body: prepared,
			credentials: 'include'
		});
		if (!legacy.ok) {
			const err = await legacy.json().catch(() => ({}));
			throw new Error(err.message || err.error || `Upload failed (${legacy.status})`);
		}
		const legacyData = await legacy.json();
		if (!legacyData?.url) throw new Error('No URL in response');
		return { url: legacyData.url, displayAsFile: legacyData.display_as_file === true };
	}
	const res = await fetch(`${CDN_GENERIC_UPLOAD_ORIGIN}/api/files?filename=${encodeURIComponent(safeName)}`, {
		method: 'POST',
		headers: {
			'Content-Type': prepared.type || file.type || 'application/octet-stream',
			'X-upload-kind': 'generic',
			'X-upload-name': safeName
		},
		body: prepared,
		credentials: 'include'
	});
	if (!res.ok) {
		const err = await res.json().catch(() => ({}));
		throw new Error(err.message || err.error || `Upload failed (${res.status})`);
	}
	const data = await res.json();
	const rawUrl = String(data?.file?.public_url || '').trim();
	const url = rawUrl && /^https?:\/\//i.test(rawUrl)
		? rawUrl
		: rawUrl.startsWith('//')
			? `https:${rawUrl}`
			: /^cdn\.parascene\.com\//i.test(rawUrl)
				? `https://${rawUrl}`
		: rawUrl.startsWith('/')
			? `${CDN_GENERIC_UPLOAD_ORIGIN}${rawUrl}`
			: `${CDN_GENERIC_UPLOAD_ORIGIN}/${rawUrl}`;
	if (!url) throw new Error('No share URL in response');
	const contentType = String(data?.file?.content_type || prepared.type || file.type || '').toLowerCase();
	return {
		url,
		displayAsFile: !/^(?:image|video|audio)\//.test(contentType)
	};
}

const MENTION_FAILURE_LABELS = {
	user_not_found: 'User not found',
	mention_not_found: 'User or persona not found',
	no_character_description: 'No character description set',
	invalid_username: 'Invalid username',
	profiles_unavailable: 'Profiles unavailable'
};

/**
 * Format mention validation failure for the "submit anyway?" dialog.
 * Returns a single string with newlines; use with white-space: pre-line or in window.confirm.
 */
export function formatMentionsFailureForDialog(data) {
	const failed = Array.isArray(data?.failed_mentions) ? data.failed_mentions : [];
	if (failed.length === 0) {
		const fallback = data?.message || data?.error || 'Mentions could not be validated.';
		return `${fallback}\n\nIf you submit, @mentions will not be expanded or understood by the image generator.`;
	}
	const lines = failed.map((f) => {
		const m = typeof f?.mention === 'string' ? f.mention : '';
		const r = MENTION_FAILURE_LABELS[f?.reason] || f?.reason || 'Unknown';
		return m ? `• ${m} — ${r}` : `• ${r}`;
	}).filter(Boolean);
	return `Some @mentions couldn't be validated:\n\n${lines.join('\n')}\n\nIf you submit, @mentions will not be expanded or understood by the image generator.`;
}

const STYLE_FAILURE_LABELS = {
	style_not_found: 'Style not found',
};

/**
 * Format $style validation failure for alert dialogs (composer blocks submit).
 */
export function formatStylesFailureForDialog(data) {
	const failed = Array.isArray(data?.failed_styles) ? data.failed_styles : [];
	if (failed.length === 0) {
		return data?.message || data?.error || 'Invalid style references';
	}
	const lines = failed.map((f) => {
		const token = typeof f?.token === 'string' ? f.token : '';
		const r = STYLE_FAILURE_LABELS[f?.reason] || f?.reason || 'Unknown';
		return token ? `• ${token} — ${r}` : `• ${r}`;
	}).filter(Boolean);
	return `Some $styles couldn't be found:\n\n${lines.join('\n')}\n\nPick a style from the list or remove the $token.`;
}

/**
 * Shared submit helper for /create and /creations/:id/mutate.
 * - Session pending placeholder while POST runs (promoted to server id + `creating` on success)
 * - Waits until `GET /api/create/images` includes the new row, then navigates/refreshes
 * - Leaves pending in session until the grid merge/poll dedupes it (same as standalone Creations route)
 * - Image fields follow the server method `fields` config; upload via /api/images/generic when needed.
 * @returns {Promise<{ id: number, status: string } | null>}
 */
export async function submitCreationWithPending({
	advancedIntent,
	serverId,
	methodKey,
	args,
	mutateOfId,
	mutateGroupId,
	mutateParentIds,
	inputContractVersion,
	inputs,
	inputBindings,
	destinationGroupId,
	recreateOf,
	creditCost,
	hydrateMentions,
	styleKey,
	navigate = 'spa', // 'spa' | 'full' | 'creations' | 'none'
	onInsufficientCredits,
	onError,
	signal,
	clearPrompt = true,
	confirmOccupancy,
	pendingKey: pendingCreationKey,
	isCurrent = () => true
}) {
	if (!serverId || !methodKey) return null;
	if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');

	const occupancy = await confirmGpuOccupancyIfNeeded({
		serverId,
		method: methodKey,
		args: args || {},
		lane: 'product', signal, confirm: confirmOccupancy
	});
	if (!occupancy.ok) {
		const err = new Error('Cancelled');
		err.code = 'occupancy_cancelled';
		throw err;
	}
	if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
	args = applyGpuBid(args || {}, occupancy.bid, 'product');
	const billedCost =
		Number(occupancy.bid?.charge) > 0
			? occupancy.bid.charge
			: creditCost;

	const creationToken = generateCreationToken();
	const { pendingKey, pendingId } = addPendingCreation({ creationToken, pendingCreationKey });

	let parentIds = [];
	if (Array.isArray(mutateParentIds)) {
		const seen = new Set();
		parentIds = mutateParentIds
			.map((v) => Number(v))
			.filter((n) => {
				if (!Number.isFinite(n) || n <= 0) return false;
				if (seen.has(n)) return false;
				seen.add(n);
				return true;
			});
	}

	const payload = {
		...(advancedIntent ? {
			advanced_intent: advancedIntent,
			credits_boost: args.credits_boost,
			expected_cost: creditCost == null ? undefined : Number(creditCost),
		} : { server_id: serverId, method: methodKey, args: args || {} }),
		creation_token: creationToken,
		...(inputContractVersion !== 1 && Number.isFinite(Number(mutateOfId)) && Number(mutateOfId) > 0 ? { mutate_of_id: Number(mutateOfId) } : {}),
		...(inputContractVersion !== 1 && Number.isFinite(Number(mutateGroupId)) && Number(mutateGroupId) > 0 ? { group_id: Number(mutateGroupId) } : {}),
		...(inputContractVersion === 1 ? { input_contract_version: 1, inputs, input_bindings: inputBindings } : {}),
		...(Number.isFinite(Number(destinationGroupId)) && Number(destinationGroupId) > 0 ? { destination_group_id: Number(destinationGroupId) } : {}),
		...(Number.isFinite(Number(recreateOf)) && Number(recreateOf) > 0 ? { recreate_of: Number(recreateOf) } : {}),
		...(inputContractVersion !== 1 && parentIds.length > 0 ? { mutate_parent_ids: parentIds } : {}),
		...(Number.isFinite(Number(billedCost)) && Number(billedCost) > 0 ? { credit_cost: Number(billedCost) } : {}),
		...(typeof hydrateMentions === 'boolean' ? { hydrate_mentions: hydrateMentions } : {}),
		...(styleKey && typeof styleKey === 'string' && styleKey.trim() ? { style_key: styleKey.trim() } : {})
	};

	try {
		const response = await requestCreate('/api/create', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			credentials: 'include',
			body: JSON.stringify(payload)
		}).catch(error => {
			if (!advancedIntent) throw error;
			throw new Error('The connection closed before we could confirm submission. Check My Creations before trying again.');
		});

		let data = null;
		try {
			data = await response.json();
		} catch {
			data = null;
		}

		if (!response.ok) {
			if (response.status === 402) {
				if (isCurrent()) document.dispatchEvent(new CustomEvent('credits-updated', {
					detail: { count: Number(data?.current ?? 0) }
				}));
				if (typeof onInsufficientCredits === 'function') {
					await onInsufficientCredits(data);
				}
				throw Object.assign(new Error(data?.message || 'Insufficient credits'), { status: 402, code: 'insufficient_credits', details: data });
			}
			throw Object.assign(new Error(data?.message || data?.error || 'Failed to create image'), { status: response.status, code: data?.code || 'create_failed', details: data });
		}

		if (!isAcceptedCreationResponse(data)) {
			throw new Error(data?.meta?.error || 'Create did not start — unexpected response from server');
		}
		if (!isCurrent()) return { id: Number(data.id), status: String(data.status), creationToken: payload.creation_token };
		if (typeof data?.credits_remaining === 'number') {
			document.dispatchEvent(new CustomEvent('credits-updated', {
				detail: { count: data.credits_remaining }
			}));
		}

		const serverId = Number(data.id);
		const creationToken = payload.creation_token;
		promotePendingCreation({
			pendingKey,
			pendingId,
			serverId,
			creationToken,
			status: 'creating',
		});

		if (navigate !== 'none') {
			navigateToCreations({
				mode: navigate,
				creationId: serverId,
				forceFreshFirstPage: !isOnChatCreationsPath() && !isOnCreationsPath(),
			});
		} else {
			refreshCreationsRoute();
			document.dispatchEvent(new CustomEvent('creations-pending-updated'));
		}

		if (advancedIntent) {
			// Admission is complete. The promoted pending card covers list replication lag.
			void waitUntilCreationListed({ id: serverId, creationToken }).then(listed => {
				if (listed && isCurrent()) refreshCreationsRoute();
			}).catch(() => {});
		} else {
			await waitUntilCreationListed({ id: serverId, creationToken });
		}
		if (!isCurrent()) return { id: serverId, status: String(data.status), creationToken };
		invalidateRelatedDataCaches();
		if (clearPrompt) await clearComposerPromptDraftStorage();

		return { id: serverId, status: String(data.status), creationToken };
	} catch (err) {
		removePendingCreation({ pendingKey, pendingId });
		if (typeof onError === 'function') {
			try {
				await onError(err);
			} catch {
				// ignore
			}
		}
		throw err;
	}
}

/**
 * Same session pending → promote → list-wait → navigate path as `submitCreationWithPending`,
 * for sync imports (e.g. Suno) that return a completed creation id.
 *
 * @param {{
 *   runImport: (ctx: { creationToken: string }) => Promise<{ id: number, warning?: object|null, title?: string }>,
 *   navigate?: 'spa' | 'full' | 'creations' | 'none',
 *   onError?: (err: Error) => void | Promise<void>,
 * }} options
 * @returns {Promise<{ id: number, creationToken: string, warning?: object|null, title?: string }>}
 */
export async function importCreationWithPending({
	runImport,
	navigate = 'spa',
	onError,
	signal,
	clearPrompt = true,
	pendingKey: pendingCreationKey,
	isCurrent = () => true,
}) {
	if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
	if (typeof runImport !== 'function') {
		throw new Error('Import function required');
	}

	const creationToken = generateCreationToken();
	const { pendingKey, pendingId } = addPendingCreation({ creationToken, pendingCreationKey });

	try {
		const result = await runImport({ creationToken });
		const serverId = Number(result?.id);
		if (!Number.isFinite(serverId) || serverId <= 0) {
			throw new Error('Import succeeded but no creation id was returned.');
		}

		if (!isCurrent()) return { ...result, id: serverId, creationToken };
		// Keep `creating` until poll sees terminal status — same grid UX as generate.
		promotePendingCreation({
			pendingKey,
			pendingId,
			serverId,
			creationToken,
			status: 'creating',
		});

		if (navigate !== 'none') {
			navigateToCreations({
				mode: navigate,
				creationId: serverId,
				forceFreshFirstPage: !isOnChatCreationsPath() && !isOnCreationsPath(),
			});
		} else {
			refreshCreationsRoute();
			document.dispatchEvent(new CustomEvent('creations-pending-updated'));
		}

		await waitUntilCreationListed({ id: serverId, creationToken });
		if (!isCurrent()) return { ...result, id: serverId, creationToken };
		invalidateRelatedDataCaches();
		if (isCurrent() && clearPrompt) await clearComposerPromptDraftStorage();

		return {
			id: serverId,
			creationToken,
			title: typeof result?.title === 'string' ? result.title : '',
			warning: result?.warning || null,
		};
	} catch (err) {
		removePendingCreation({ pendingKey, pendingId });
		if (typeof onError === 'function') {
			try {
				await onError(err instanceof Error ? err : new Error(String(err)));
			} catch {
				// ignore
			}
		}
		throw err;
	}
}
