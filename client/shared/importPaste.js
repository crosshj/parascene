import { extractSunoSongUrl } from './importSuno.js';
import { extractYoutubeVideoUrl } from './importYoutube.js';

function httpUrl(value) {
	const raw = String(value || '').trim();
	if (!raw) return '';
	try {
		const parsed = new URL(raw);
		if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
		return parsed.toString();
	} catch {
		return '';
	}
}

function looksLikeImageUrl(value) {
	const url = httpUrl(value);
	if (!url) return false;
	try {
		return /\.(png|jpe?g|gif|webp|avif|bmp|heic|heif)$/i.test(new URL(url).pathname);
	} catch {
		return false;
	}
}

/**
 * A pasted link that does not belong in this Import modal.
 * @param {'image' | 'audio' | 'video'} kind
 * @param {string} text
 * @returns {string}
 */
export function wrongImportMessage(kind, text) {
	const raw = String(text || '').trim();
	const suno = Boolean(extractSunoSongUrl(raw));
	const youtube = Boolean(extractYoutubeVideoUrl(raw));
	const image = looksLikeImageUrl(raw);
	const page = Boolean(httpUrl(raw)) && !suno && !youtube && !image;
	if (kind === 'image' && suno) return "Can't import a Suno link here.";
	if (kind === 'image' && youtube) return "Can't import a YouTube link here.";
	if (kind === 'image' && page) return "Can't import that link here.";
	if (kind === 'audio' && youtube) return "Can't import a YouTube link here.";
	if (kind === 'audio' && image) return "Can't import an image here.";
	if (kind === 'audio' && page) return "Can't import that link here.";
	if (kind === 'video' && suno) return "Can't import a Suno link here.";
	if (kind === 'video' && image) return "Can't import an image here.";
	if (kind === 'video' && page) return "Can't import that link here.";
	return '';
}
