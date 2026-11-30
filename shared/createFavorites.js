/** Named Advanced Create favorites stored on the signed-in user. */

const MAX_FAVORITES = 30;
const MAX_NAME = 80;
const MAX_ID = 80;
const MAX_OUTPUT = 40;
const MAX_MODEL = 80;
const MAX_KEYS = 20;
const MAX_VALUE = 4000;
const MAX_URLS = 8;
const MAX_URL = 2000;

function keepUrl(value) {
	const raw = String(value || '').trim();
	if (!raw || raw.startsWith('blob:') || raw.startsWith('data:')) return '';
	if (raw.length > MAX_URL) return '';
	return raw;
}

/** Media snapshot with temporary browser URLs removed. */
export function storedCreateMedia(media) {
	const next = {};
	const urls = [];
	const seen = new Set();
	for (const url of media?.image?.urls || []) {
		const clean = keepUrl(url);
		if (!clean || seen.has(clean)) continue;
		seen.add(clean);
		urls.push(clean);
		if (urls.length >= MAX_URLS) break;
	}
	if (urls.length) next.image = { urls };
	const audioUrl = keepUrl(media?.audio?.url);
	if (audioUrl) {
		next.audio = {
			url: audioUrl,
			title: String(media.audio.title || '').slice(0, MAX_NAME),
			detail: String(media.audio.detail || '').slice(0, MAX_VALUE),
			thumbUrl: keepUrl(media.audio.thumbUrl),
		};
	}
	const videoUrl = keepUrl(media?.video?.url);
	if (videoUrl) next.video = { url: videoUrl, title: String(media.video.title || '').slice(0, MAX_NAME) };
	return next;
}

function storedValues(values) {
	const next = {};
	if (!values || typeof values !== 'object') return next;
	for (const [key, value] of Object.entries(values)) {
		if (typeof value !== 'string') continue;
		const name = String(key || '').slice(0, MAX_ID);
		if (!name) continue;
		next[name] = value.startsWith('blob:') || value.startsWith('data:') ? '' : value.slice(0, MAX_VALUE);
		if (Object.keys(next).length >= MAX_KEYS) break;
	}
	return next;
}

function normalizeOne(item) {
	if (!item || typeof item !== 'object') return null;
	const id = String(item.id || '').trim().slice(0, MAX_ID);
	const name = String(item.name || '').trim().slice(0, MAX_NAME);
	const output = String(item.output || '').trim().slice(0, MAX_OUTPUT);
	if (!id || !name || !output) return null;
	return {
		id,
		name,
		output,
		modelId: String(item.modelId || '').slice(0, MAX_MODEL),
		values: storedValues(item.values),
		media: storedCreateMedia(item.media),
	};
}

/** Drop bad rows, temporary URLs, and anything past the size cap. */
export function normalizeCreateFavorites(list) {
	const out = [];
	const seen = new Set();
	for (const item of Array.isArray(list) ? list : []) {
		const next = normalizeOne(item);
		if (!next || seen.has(next.id)) continue;
		seen.add(next.id);
		out.push(next);
		if (out.length >= MAX_FAVORITES) break;
	}
	return out;
}
