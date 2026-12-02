const AUDIO_FILE_EXT = /\.(mp3|wav|flac|m4a|aac|ogg|oga|webm)(?=$|[?#&])/i;

const TYPE_BY_EXT = {
	mp3: 'audio/mpeg',
	wav: 'audio/wav',
	flac: 'audio/flac',
	m4a: 'audio/mp4',
	aac: 'audio/aac',
	ogg: 'audio/ogg',
	oga: 'audio/ogg',
	webm: 'audio/webm',
};

const ALLOWED_AUDIO_TYPES = new Set([
	'audio/mpeg',
	'audio/mp3',
	'audio/wav',
	'audio/x-wav',
	'audio/flac',
	'audio/ogg',
	'audio/mp4',
	'audio/aac',
	'audio/x-m4a',
	'audio/webm',
]);

function audioFileExtension(value) {
	const match = String(value || '').match(AUDIO_FILE_EXT);
	return match ? match[1].toLowerCase() : '';
}

/** http(s) URL whose path or query names an audio file. */
export function isDirectAudioFileUrl(value) {
	try {
		const parsed = new URL(String(value || '').trim());
		if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
		return AUDIO_FILE_EXT.test(parsed.pathname) || AUDIO_FILE_EXT.test(parsed.search);
	} catch {
		return false;
	}
}

export function contentTypeForAudioUrl(value) {
	return TYPE_BY_EXT[audioFileExtension(value)] || '';
}

/**
 * Content type to store for a downloaded audio URL.
 * Empty when the response is clearly not audio.
 * Extension is taken from the URL the user pasted, so a CDN redirect can drop the suffix.
 */
export function contentTypeForImportedAudio(header, url) {
	const raw = String(header || '').trim().toLowerCase().split(';')[0].trim();
	const ext = audioFileExtension(url);
	if (raw.startsWith('text/') || raw.startsWith('image/')) return '';
	if (raw.startsWith('video/') && ext !== 'm4a' && ext !== 'aac') return '';
	if (raw === 'video/mp4' && (ext === 'm4a' || ext === 'aac')) return 'audio/mp4';
	if (ALLOWED_AUDIO_TYPES.has(raw)) return raw;
	return TYPE_BY_EXT[ext] || '';
}

export function filenameForAudioUrl(value) {
	try {
		const parsed = new URL(String(value || '').trim());
		const fromPath = decodeURIComponent(parsed.pathname.split('/').filter(Boolean).pop() || '');
		if (AUDIO_FILE_EXT.test(fromPath)) return fromPath.slice(0, 200);
		const fromQuery = decodeURIComponent(parsed.search).match(/[^/?#\\]+?\.(?:mp3|wav|flac|m4a|aac|ogg|oga|webm)(?=$|[&#])/i);
		if (fromQuery) return fromQuery[0].slice(0, 200);
	} catch {
		/* fall through */
	}
	const ext = audioFileExtension(value) || 'mp3';
	return `audio.${ext}`;
}
