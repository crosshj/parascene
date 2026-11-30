export const PRSN_AUDIO_CLIP_DRAG_MIME = 'application/x-parascene-audio-clip+json';

export function dataTransferHasAudioClip(dt) {
	return Array.from(dt?.types || []).includes(PRSN_AUDIO_CLIP_DRAG_MIME);
}

export function readAudioClipDrag(dt) {
	if (!dt) return null;
	try {
		const raw = dt.getData(PRSN_AUDIO_CLIP_DRAG_MIME);
		if (!raw) return null;
		const parsed = JSON.parse(raw);
		const audioUrl = typeof parsed?.audioUrl === 'string' ? parsed.audioUrl.trim() : '';
		if (!audioUrl) return null;
		const id = Number(parsed?.id);
		return {
			...(Number.isFinite(id) && id > 0 ? { id } : {}),
			audioUrl,
			title: typeof parsed?.title === 'string' ? parsed.title.trim() : '',
			durationSec: parsed?.durationSec,
			thumbUrl: typeof parsed?.thumbUrl === 'string' ? parsed.thumbUrl.trim() : '',
		};
	} catch {
		return null;
	}
}
