import { requestCreate } from '../providers/create/api.js';
import { directAudioUrl } from './importPaste.js';

async function readJsonSafe(res) {
	try {
		return await res.json();
	} catch {
		return null;
	}
}

/**
 * Import a public audio file URL. The server downloads it and stores the bytes.
 * @param {{ url?: string, name?: string, duration?: number, onStatus?: (status: string) => void }} intent
 * @param {{ creationToken?: string }} [options]
 */
export async function importAudioUrl(intent, options = {}) {
	const report = (status) => {
		if (typeof options.onStatus === 'function') options.onStatus(status);
		else if (typeof intent?.onStatus === 'function') intent.onStatus(status);
	};
	const url = directAudioUrl(intent?.url);
	if (!url) throw new Error('Paste an audio link.');
	report('Importing…');
	const duration = Number(intent?.duration);
	const body = {
		url,
		title: typeof intent?.name === 'string' ? intent.name.trim().slice(0, 200) : '',
	};
	if (Number.isFinite(duration) && duration > 0) body.duration_sec = duration;
	if (typeof intent?.poster === 'string' && intent.poster.startsWith('data:image/')) {
		body.cover_base64 = intent.poster;
	}
	if (typeof options.creationToken === 'string' && options.creationToken.trim()) {
		body.creation_token = options.creationToken.trim();
	}
	const response = await requestCreate('/api/create/import-audio/url', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
		body: JSON.stringify(body),
	});
	const data = await readJsonSafe(response);
	if (!response.ok) {
		const message = (typeof data?.error === 'string' && data.error.trim())
			|| (response.status === 401 ? 'Sign in to import audio.' : 'Could not import that audio.');
		throw new Error(message);
	}
	const id = Number(data?.id);
	if (!Number.isFinite(id) || id <= 0) throw new Error('Import succeeded but no creation id was returned.');
	return {
		id,
		title: typeof data?.title === 'string' ? data.title : '',
		warning: data?.warning || null,
	};
}
