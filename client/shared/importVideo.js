import { requestCreate } from '../providers/create/api.js';

async function readJsonSafe(res) {
	try {
		return await res.json();
	} catch {
		return null;
	}
}

/**
 * Send a video and its clip/crop settings. The server trims, crops, and encodes it.
 * @param {{ provider?: string, file?: File, url?: string, name?: string, ratio?: string, panX?: number, panY?: number, start?: number, end?: number, frame?: number, onStatus?: (status: string) => void }} intent
 * @param {{ creationToken?: string }} [options]
 */
export async function importVideo(intent, options = {}) {
	const report = (status) => {
		if (typeof options.onStatus === 'function') options.onStatus(status);
		else if (typeof intent.onStatus === 'function') intent.onStatus(status);
	};
	const file = intent?.file instanceof File ? intent.file : null;
	const url = typeof intent?.url === 'string' ? intent.url.trim() : '';
	if (!file && !url) throw new Error('Choose a video.');
	report('Importing…');
	const body = new FormData();
	if (file) body.append('video', file, file.name || 'video.mp4');
	if (url) body.append('url', url);
	body.append('ratio', intent.ratio || '1:1');
	body.append('pan_x', String(intent.panX ?? 50));
	body.append('pan_y', String(intent.panY ?? 50));
	body.append('start', String(intent.start ?? 0));
	body.append('end', String(intent.end ?? ''));
	body.append('frame', String(intent.frame ?? intent.start ?? 0));
	body.append('filename', file?.name || intent.name || 'video.mp4');
	if (typeof options.creationToken === 'string' && options.creationToken.trim()) {
		body.append('creation_token', options.creationToken.trim());
	}
	const response = await requestCreate('/api/create/import-video', { method: 'POST', body, headers: { Accept: 'application/json' } });
	const data = await readJsonSafe(response);
	if (!response.ok) {
		const message = (typeof data?.error === 'string' && data.error.trim())
			|| (response.status === 401 ? 'Sign in to import a video.' : 'Could not import that video.');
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
