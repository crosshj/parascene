import { parseAspectRatioString } from './aspectRatio.js';

/** Same ceiling as the watermark transcode: long edge 1280, H.264 CRF 25, AAC 128k, 200 MB, 5 minutes. */
export const IMPORT_VIDEO_MAX_BYTES = 200 * 1024 * 1024;
export const IMPORT_VIDEO_MAX_SECONDS = 300;
export const IMPORT_VIDEO_LONG_EDGE = 1280;

const BITS_PER_PIXEL = 0.12;
const FPS = 30;
const AUDIO_BYTES_PER_SEC = (128 * 1024) / 8;
const VIDEO_FILE_EXT = /\.(mp4|webm|mov|m4v|ogv)(?=$|[?#])/i;

export function isDirectVideoFileUrl(value) {
	try {
		const parsed = new URL(String(value || '').trim());
		if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
		return VIDEO_FILE_EXT.test(parsed.pathname) || VIDEO_FILE_EXT.test(parsed.search);
	} catch {
		return false;
	}
}

export function transcodedFrame(width, height, ratio) {
	const w = Number(width);
	const h = Number(height);
	const parsed = parseAspectRatioString(ratio) || [1, 1];
	if (!(w > 0) || !(h > 0)) return { width: 0, height: 0 };
	const scale = Math.min(1, IMPORT_VIDEO_LONG_EDGE / w, IMPORT_VIDEO_LONG_EDGE / h);
	const scaledW = w * scale;
	const scaledH = h * scale;
	const target = parsed[0] / parsed[1];
	if (scaledW / scaledH > target) return { width: scaledH * target, height: scaledH };
	return { width: scaledW, height: scaledW / target };
}

/** Longest clip, in seconds, that stays inside the transcoded size budget. */
export function maxImportSpan(width, height, ratio) {
	const frame = transcodedFrame(width, height, ratio);
	const pixels = frame.width * frame.height;
	if (!(pixels > 0)) return IMPORT_VIDEO_MAX_SECONDS;
	const bytesPerSec = (pixels * FPS * BITS_PER_PIXEL) / 8 + AUDIO_BYTES_PER_SEC;
	if (!(bytesPerSec > 0)) return IMPORT_VIDEO_MAX_SECONDS;
	return Math.min(IMPORT_VIDEO_MAX_SECONDS, IMPORT_VIDEO_MAX_BYTES / bytesPerSec);
}

/** `MM:SS.mmm` */
export function formatTimecode(seconds) {
	const ms = Math.max(0, Math.round((Number(seconds) || 0) * 1000));
	const mins = Math.floor(ms / 60000);
	const secs = Math.floor((ms % 60000) / 1000);
	const millis = ms % 1000;
	return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

export function formatClipClock(seconds) {
	const total = Math.max(0, Math.round(Number(seconds) || 0));
	const mins = Math.floor(total / 60);
	const secs = total % 60;
	return `${mins}:${String(secs).padStart(2, '0')}`;
}

/** @returns {number | null} seconds */
export function parseTimecode(value) {
	const match = String(value || '').trim().match(/^(\d+):([0-5]?\d)(?:\.(\d{1,3}))?$/);
	if (!match) return null;
	const mins = Number(match[1]);
	const secs = Number(match[2]);
	if (!Number.isFinite(mins) || !Number.isFinite(secs) || secs > 59) return null;
	const frac = (match[3] || '').padEnd(3, '0');
	const millis = frac ? Number(frac) : 0;
	if (!Number.isFinite(millis)) return null;
	return mins * 60 + secs + millis / 1000;
}

function evenInside(value, limit) {
	const cap = Math.max(2, Math.floor(Number(limit) / 2) * 2);
	let n = Math.floor(Number(value));
	if (!Number.isFinite(n)) n = 2;
	if (n % 2) n -= 1;
	return Math.max(2, Math.min(n, cap));
}

function unit(value) {
	const number = Number(value);
	if (!Number.isFinite(number)) return 50;
	return Math.min(100, Math.max(0, number));
}

/** Cover-crop window in source pixels. pan 0 keeps the start edge; pan 100 keeps the end edge. */
export function coverCrop(width, height, ratio, panX = 50, panY = 50) {
	const w = Math.floor(Number(width));
	const h = Math.floor(Number(height));
	const parsed = parseAspectRatioString(ratio) || [1, 1];
	const target = parsed[0] / parsed[1];
	let cropW = w;
	let cropH = h;
	if (w / h > target) cropW = h * target;
	else cropH = w / target;
	cropW = evenInside(cropW, w);
	cropH = evenInside(cropH, h);
	const maxX = Math.max(0, w - cropW);
	const maxY = Math.max(0, h - cropH);
	let x = Math.round((unit(panX) / 100) * maxX);
	let y = Math.round((unit(panY) / 100) * maxY);
	if (x % 2) x -= 1;
	if (y % 2) y -= 1;
	x = Math.max(0, Math.min(x, maxX));
	y = Math.max(0, Math.min(y, maxY));
	return { width: cropW, height: cropH, x, y };
}

export function outputSize(cropWidth, cropHeight) {
	const w = Number(cropWidth);
	const h = Number(cropHeight);
	const scale = Math.min(1, IMPORT_VIDEO_LONG_EDGE / w, IMPORT_VIDEO_LONG_EDGE / h);
	return {
		width: evenInside(w * scale, IMPORT_VIDEO_LONG_EDGE),
		height: evenInside(h * scale, IMPORT_VIDEO_LONG_EDGE),
	};
}

function clampTime(value, min, max) {
	const number = Number(value);
	if (!Number.isFinite(number)) return min;
	return Math.min(max, Math.max(min, number));
}

/**
 * Resolve the trim, crop, and encode the server will run.
 * @throws {Error} when the clip is empty or longer than the transcode budget
 */
export function planImportedVideo({ width, height, duration, ratio = '1:1', panX = 50, panY = 50, start = 0, end, frame } = {}) {
	const sourceW = Math.floor(Number(width));
	const sourceH = Math.floor(Number(height));
	const sourceDuration = Number(duration);
	if (!(sourceW > 1) || !(sourceH > 1)) {
		const error = new Error('Could not read that video.');
		error.status = 400;
		throw error;
	}
	if (!(sourceDuration > 0)) {
		const error = new Error('Could not read that video.');
		error.status = 400;
		throw error;
	}
	const startSec = clampTime(start, 0, sourceDuration);
	const endSec = clampTime(end == null || end === '' ? sourceDuration : end, 0, sourceDuration);
	if (endSec - startSec < 0.05) {
		const error = new Error('Choose a longer clip.');
		error.status = 400;
		throw error;
	}
	const cap = maxImportSpan(sourceW, sourceH, ratio);
	if (endSec - startSec > cap + 0.05) {
		const error = new Error('That clip is too long.');
		error.status = 400;
		throw error;
	}
	const frameSec = clampTime(frame == null || frame === '' ? startSec : frame, startSec, endSec);
	const crop = coverCrop(sourceW, sourceH, ratio, panX, panY);
	const output = outputSize(crop.width, crop.height);
	return {
		ratio: parseAspectRatioString(ratio) ? String(ratio) : '1:1',
		panX: unit(panX),
		panY: unit(panY),
		start: startSec,
		end: endSec,
		frame: frameSec,
		duration: endSec - startSec,
		crop,
		output,
	};
}

function fixed(value) {
	return Number(value).toFixed(3);
}

export function importedVideoFilters(plan) {
	const { crop, output, start, end } = plan;
	const geometry = `crop=${crop.width}:${crop.height}:${crop.x}:${crop.y},scale=${output.width}:${output.height}:flags=lanczos,setsar=1`;
	const video = `trim=start=${fixed(start)}:end=${fixed(end)},setpts=PTS-STARTPTS,${geometry}`;
	return {
		video: `[0:v]${video}[v]`,
		audio: `[0:a]atrim=start=${fixed(start)}:end=${fixed(end)},asetpts=PTS-STARTPTS[a]`,
		poster: geometry,
	};
}
