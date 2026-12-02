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

/**
 * A pasted link that belongs to a different Import modal.
 * @param {'image' | 'audio' | 'video'} kind
 * @param {string} text
 * @returns {string}
 */
export function wrongImportMessage(kind, text) {
	const raw = String(text || '').trim();
	const suno = Boolean(extractSunoSongUrl(raw));
	const youtube = Boolean(extractYoutubeVideoUrl(raw));
	const image = Boolean(httpUrl(raw)) && !suno && !youtube;
	if (kind === 'image' && suno) return "Can't import a Suno link here.";
	if (kind === 'image' && youtube) return "Can't import a YouTube link here.";
	if (kind === 'audio' && youtube) return "Can't import a YouTube link here.";
	if (kind === 'audio' && image) return "Can't import an image here.";
	if (kind === 'video' && suno) return "Can't import a Suno link here.";
	if (kind === 'video' && image) return "Can't import an image here.";
	return '';
}
