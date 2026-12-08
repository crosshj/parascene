import { createModalDismissButton } from '../../shared/modalDismiss.js';
import { closestAspectRatioPreset, dimensionsMatchAspectRatio } from '../../shared.js';
import { iconMarkup } from '../Icon/Icon.js';
import { extractSunoSongUrl, previewSunoImportFromUrl } from '../../shared/importSuno.js';
import { extractYoutubeVideoUrl } from '../../shared/importYoutube.js';
import { isImportableAudioFile } from '../../shared/importAudioFile.js';
import { buildAudioCardEmbedSrc, sunoCardTitleQuery } from '../../shared/audioCoverWaveform.js';
import { readImageUrlDimensions, readRasterFileDimensions } from '../../providers/create/transport.js';
import { directAudioUrl, directVideoUrl, wrongImportMessage } from '../../shared/importPaste.js';
import { requestCreate } from '../../providers/create/api.js';
import { renderImportCover } from './importImageCrop.js';
import { formatTimecode, maxImportSpan, parseTimecode } from '../../shared/importVideoBudget.js';
import { mountField } from './fields.js';
import { createPasteChoice } from './pasteTarget.js';

const AUDIO_ACCEPT = 'audio/mpeg,audio/mp3,audio/wav,audio/x-wav,audio/flac,audio/ogg,audio/aac,audio/x-m4a,audio/webm,.mp3,.wav,.flac,.m4a,.aac,.ogg,.oga';
const AUDIO_MAX_BYTES = 50 * 1024 * 1024;
const VIDEO_ACCEPT = 'video/mp4,video/webm,video/quicktime,video/ogg,.mp4,.webm,.mov,.m4v,.ogv';
const VIDEO_MAX_BYTES = 1024 * 1024 * 1024;
const RATIOS = ['1:1', '4:5', '9:16', '16:9'];

const KINDS = {
	audio: {
		provider: 'suno',
		title: 'Add audio',
		prompt: 'Paste an audio link, or ',
		reject: 'Paste an audio link or choose an audio file.',
		icon: 'music',
		extract: extractSunoSongUrl,
	},
	video: {
		provider: 'youtube',
		title: 'Add video',
		prompt: 'Paste a video link, or ',
		reject: 'Paste a video link.',
		icon: 'video',
		extract: extractYoutubeVideoUrl,
	},
};

function isVideoFile(file) {
	const type = String(file?.type || '').toLowerCase().split(';')[0];
	if (type.startsWith('video/')) return true;
	return /\.(mp4|webm|mov|m4v|ogv)$/i.test(String(file?.name || ''));
}

function clampUnit(value) {
	const number = Number(value);
	if (!Number.isFinite(number)) return 50;
	return Math.min(100, Math.max(0, number));
}

function clamp(value, min, max) {
	return Math.min(max, Math.max(min, value));
}

function audioTitle(name) {
	const base = String(name || '').split(/[/\\]/).pop() || 'Audio';
	return base.replace(/\.[a-z0-9]{1,8}$/i, '').trim() || 'Audio';
}

function syncsafe(bytes, offset) {
	return ((bytes[offset] & 0x7f) << 21)
		| ((bytes[offset + 1] & 0x7f) << 14)
		| ((bytes[offset + 2] & 0x7f) << 7)
		| (bytes[offset + 3] & 0x7f);
}

function pictureFromFrame(frame, legacy) {
	if (frame.length < 6) return null;
	let index = 1;
	if (legacy) index += 3;
	else {
		while (index < frame.length && frame[index] !== 0) index += 1;
		index += 1;
	}
	if (index >= frame.length) return null;
	index += 1;
	const encoding = frame[0];
	if (encoding === 1 || encoding === 2) {
		while (index + 1 < frame.length && !(frame[index] === 0 && frame[index + 1] === 0)) index += 2;
		index += 2;
	} else {
		while (index < frame.length && frame[index] !== 0) index += 1;
		index += 1;
	}
	if (index >= frame.length) return null;
	const bytes = frame.slice(index);
	const type = bytes[0] === 0x89 && bytes[1] === 0x50 ? 'image/png' : 'image/jpeg';
	return new Blob([bytes], { type });
}

async function readEmbeddedCover(file) {
	try {
		const head = new Uint8Array(await file.slice(0, 10).arrayBuffer());
		if (head[0] !== 0x49 || head[1] !== 0x44 || head[2] !== 0x33) return null;
		const version = head[3];
		if (version < 2 || version > 4) return null;
		const tagSize = syncsafe(head, 6);
		const tag = new Uint8Array(await file.slice(0, 10 + tagSize).arrayBuffer());
		const idLength = version === 2 ? 3 : 4;
		const headerLength = version === 2 ? 6 : 10;
		let offset = 10;
		const end = Math.min(tag.length, 10 + tagSize);
		while (offset + headerLength <= end) {
			const id = String.fromCharCode(...tag.slice(offset, offset + idLength));
			if (!/^[A-Z0-9]+$/.test(id)) break;
			let size = 0;
			if (version === 4) size = syncsafe(tag, offset + 4);
			else if (version === 3) size = (tag[offset + 4] << 24) | (tag[offset + 5] << 16) | (tag[offset + 6] << 8) | tag[offset + 7];
			else size = (tag[offset + 3] << 16) | (tag[offset + 4] << 8) | tag[offset + 5];
			const start = offset + headerLength;
			if (size <= 0 || start + size > tag.length) break;
			if (id === 'APIC' || id === 'PIC') {
				const image = pictureFromFrame(tag.slice(start, start + size), id === 'PIC');
				if (image) return image;
			}
			offset = start + size;
		}
	} catch {
		return null;
	}
	return null;
}

function readAudioDuration(file) {
	return new Promise((resolve) => {
		const url = URL.createObjectURL(file);
		const audio = new Audio();
		audio.preload = 'metadata';
		const done = (value) => {
			URL.revokeObjectURL(url);
			resolve(value);
		};
		audio.onloadedmetadata = () => {
			const duration = Number(audio.duration);
			done(Number.isFinite(duration) && duration > 0 ? duration : 0);
		};
		audio.onerror = () => done(0);
		audio.src = url;
	});
}

function youtubePreview(url) {
	try {
		const parsed = new URL(url);
		const host = parsed.hostname.toLowerCase();
		const pathname = parsed.pathname || '';
		let videoId = '';
		let short = false;
		if (host === 'youtube.com' || host === 'www.youtube.com' || host === 'm.youtube.com') {
			if (pathname === '/watch') videoId = parsed.searchParams.get('v') || '';
			const shorts = pathname.match(/^\/shorts\/([a-zA-Z0-9_-]{6,})\/?$/);
			if (shorts?.[1]) {
				videoId = shorts[1];
				short = true;
			}
		} else if (host === 'youtu.be' || host === 'www.youtu.be') {
			videoId = (pathname.match(/^\/([a-zA-Z0-9_-]{6,})\/?$/) || [])[1] || '';
		}
		if (!/^[a-zA-Z0-9_-]{6,}$/.test(videoId)) return null;
		return { videoId, short };
	} catch {
		return null;
	}
}

function sunoSongId(url) {
	try {
		const match = new URL(url).pathname.match(/^\/(?:song|embed)\/([a-f0-9-]{36})\/?$/i);
		return match?.[1] ? match[1].toLowerCase() : '';
	} catch {
		return '';
	}
}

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

function labelFromUrl(url) {
	try {
		const parsed = new URL(url);
		const last = decodeURIComponent(parsed.pathname.split('/').filter(Boolean).pop() || '');
		return last || parsed.hostname;
	} catch {
		return url;
	}
}

/**
 * Paste a Suno song link, an audio file link, a YouTube link, or a video file link, then attach it to Import.
 * @param {'audio' | 'video'} kind
 * @param {{ initial?: { url?: string } | null, onAttach?: (link: object) => void, onClose?: () => void, inputDuration?: number, onDuration?: (seconds: number) => void }} [options]
 */
export function openImportLinkModal(kind, { initial = null, onAttach, onClose, inputDuration = 0, onDuration } = {}) {
	const lockedDuration = Number(inputDuration);
	const durationLocked = kind === 'video' && Number.isFinite(lockedDuration) && lockedDuration > 0;
	const spec = KINDS[kind] || KINDS.audio;
	const dialog = document.createElement('dialog');
	dialog.className = 'app-dialog advanced-create-import-soon';
	if (kind === 'video') dialog.classList.add('is-video');
	if (durationLocked) dialog.classList.add('is-input');
	dialog.setAttribute('data-import-soon-dialog', '');
	const titleId = `import-link-title-${Math.random().toString(36).slice(2, 8)}`;
	dialog.setAttribute('aria-labelledby', titleId);

	const header = document.createElement('header');
	header.className = 'app-dialog__header';
	const title = document.createElement('h2');
	title.id = titleId;
	title.className = 'app-dialog__title';
	title.textContent = spec.title;
	header.append(title, createModalDismissButton());

	const body = document.createElement('div');
	body.className = 'app-dialog__body';
	const stage = document.createElement('div');
	stage.className = 'advanced-create-import-soon__stage';
	const frame = document.createElement('div');
	frame.className = 'advanced-create-import-soon__frame';
	const picker = document.createElement('div');
	picker.className = 'advanced-create-import-soon__picker';
	const mark = document.createElement('span');
	mark.className = 'advanced-create-import-soon__mark';
	mark.setAttribute('aria-hidden', 'true');
	mark.innerHTML = iconMarkup(spec.icon);
	const intro = document.createElement('p');
	intro.className = 'advanced-create-import-soon__note';
	const file = document.createElement('input');
	file.type = 'file';
	file.accept = kind === 'video' ? VIDEO_ACCEPT : AUDIO_ACCEPT;
	file.hidden = true;
	intro.append(spec.prompt);
	const browse = document.createElement('button');
	browse.type = 'button';
	browse.className = 'advanced-create-import-soon__browse';
	browse.textContent = 'browse';
	intro.append(browse, '.');
	const pasteChoice = createPasteChoice({
		label: kind === 'video' ? 'Paste a video link' : 'Paste an audio link',
		placeholder: kind === 'video' ? 'Paste a video link' : 'Paste an audio link',
		onText(value) { takeText(value); },
		onBrowse() { openFileChooser(); },
	});
	browse.addEventListener('click', openFileChooser);
	const block = document.createElement('p');
	block.className = 'advanced-create-import-block';
	block.setAttribute('role', 'alert');
	block.hidden = true;
	const dismiss = document.createElement('button');
	dismiss.type = 'button';
	dismiss.className = 'btn-outlined advanced-create-import-dismiss';
	dismiss.textContent = 'Dismiss';
	dismiss.hidden = true;
	const chosen = document.createElement('p');
	chosen.className = 'advanced-create-import-soon__link';
	chosen.hidden = true;
	const player = document.createElement('div');
	player.className = 'advanced-create-import-soon__suno';
	player.hidden = true;
	const iframe = document.createElement('iframe');
	iframe.className = 'advanced-create-import-soon__suno-frame';
	iframe.setAttribute('allow', 'autoplay; encrypted-media; fullscreen');
	iframe.setAttribute('referrerpolicy', 'no-referrer-when-downgrade');
	player.append(iframe);
	const clear = document.createElement('button');
	clear.type = 'button';
	clear.className = 'advanced-create-import-image__clear';
	clear.setAttribute('aria-label', kind === 'video' ? 'Remove video' : 'Remove link');
	clear.hidden = true;
	clear.innerHTML = iconMarkup('trash');
	picker.append(mark, intro, pasteChoice, block, dismiss, file);
	const clip = kind === 'video' ? document.createElement('video') : null;
	const probe = kind === 'audio' ? document.createElement('audio') : null;
	if (probe) {
		probe.className = 'advanced-create-import-soon__probe';
		probe.preload = 'metadata';
		probe.hidden = true;
	}
	if (clip) {
		clip.className = 'advanced-create-import-soon__clip';
		clip.playsInline = true;
		clip.preload = 'auto';
		clip.hidden = true;
	}
	const frameTime = document.createElement('span');
	frameTime.className = 'advanced-create-import-soon__frame-time';
	frameTime.hidden = true;
	const loading = document.createElement('div');
	loading.className = 'advanced-create__loading';
	loading.hidden = true;
	const spinner = document.createElement('div');
	spinner.className = 'advanced-create__spinner';
	spinner.setAttribute('role', 'status');
	spinner.setAttribute('aria-label', 'Loading');
	loading.append(spinner);
	const thumbLink = document.createElement('button');
	thumbLink.type = 'button';
	thumbLink.className = 'advanced-create-import-soon__thumb';
	thumbLink.textContent = 'Add thumbnail';
	thumbLink.hidden = true;
	frame.append(picker, chosen, player, thumbLink, loading, clear);
	if (clip) frame.append(clip, frameTime);
	if (probe) frame.append(probe);
	stage.append(frame);
	body.append(stage);

	let coverWrap = null;
	let coverFrame = null;
	let coverPicker = null;
	let coverIntro = null;
	let coverChoice = null;
	let coverBlockEl = null;
	let coverDismiss = null;
	let coverFile = null;
	let coverPhoto = null;
	let coverClear = null;
	let coverAspect = null;
	if (kind === 'audio') {
		coverWrap = document.createElement('div');
		coverWrap.className = 'advanced-create-import-soon__cover advanced-create-import-image';
		coverWrap.hidden = true;
		const coverStage = document.createElement('div');
		coverStage.className = 'advanced-create-import-image__stage';
		coverFrame = document.createElement('div');
		coverFrame.className = 'advanced-create-import-image__frame';
		coverPicker = document.createElement('div');
		coverPicker.className = 'advanced-create-import-image__picker';
		coverFile = document.createElement('input');
		coverFile.type = 'file';
		coverFile.accept = 'image/png,image/jpeg,image/gif,image/webp,image/avif,image/bmp,image/heic,image/heif,.png,.jpg,.jpeg,.gif,.webp,.avif,.bmp,.heic,.heif';
		coverFile.hidden = true;
		const coverMark = document.createElement('span');
		coverMark.className = 'advanced-create-import-image__mark';
		coverMark.setAttribute('aria-hidden', 'true');
		coverMark.innerHTML = iconMarkup('picture');
		coverIntro = document.createElement('p');
		coverIntro.className = 'advanced-create-import-image__intro';
		coverIntro.append('Paste image, image url, or ');
		const coverBrowse = document.createElement('button');
		coverBrowse.type = 'button';
		coverBrowse.className = 'advanced-create-import-image__browse';
		coverBrowse.textContent = 'browse';
		coverIntro.append(coverBrowse, '.');
		coverChoice = createPasteChoice({
			label: 'Paste image, image url',
			placeholder: 'Paste image, image url',
			onText(value) { takeCoverUrl(value); },
			onImageSrc(file) { takeCoverFile(file); },
			onBrowse() { coverBrowse.click(); },
		});
		coverBlockEl = document.createElement('p');
		coverBlockEl.className = 'advanced-create-import-block';
		coverBlockEl.setAttribute('role', 'alert');
		coverBlockEl.hidden = true;
		coverDismiss = document.createElement('button');
		coverDismiss.type = 'button';
		coverDismiss.className = 'btn-outlined advanced-create-import-dismiss';
		coverDismiss.textContent = 'Dismiss';
		coverDismiss.hidden = true;
		coverPicker.append(coverMark, coverIntro, coverChoice, coverBlockEl, coverDismiss, coverFile);
		coverPhoto = document.createElement('img');
		coverPhoto.className = 'advanced-create-import-image__photo';
		coverPhoto.alt = '';
		coverPhoto.draggable = false;
		coverClear = document.createElement('button');
		coverClear.type = 'button';
		coverClear.className = 'advanced-create-import-image__clear';
		coverClear.setAttribute('aria-label', 'Remove image');
		coverClear.innerHTML = iconMarkup('trash');
		coverFrame.append(coverPicker, coverPhoto, coverClear);
		coverStage.append(coverFrame);
		const coverAspectField = mountField({
			key: 'aspect_ratio',
			label: 'Aspect ratio',
			options: RATIOS.map((value) => ({ label: value, value })),
		}, '1:1');
		coverAspect = coverAspectField.querySelector('.advanced-create__aspect');
		coverAspectField.querySelector('.advanced-create__label')?.remove();
		coverAspect.removeAttribute('aria-labelledby');
		coverAspect.setAttribute('aria-label', 'Aspect ratio');
		const coverControls = document.createElement('div');
		coverControls.className = 'advanced-create-import-image__controls';
		coverControls.append(coverAspectField);
		coverWrap.append(coverStage, coverControls);
		body.append(coverWrap);
		coverBrowse.addEventListener('click', () => {
			fileChooser = true;
			coverFile.click();
			window.addEventListener('focus', function releaseCoverChooser() {
				window.removeEventListener('focus', releaseCoverChooser);
				setTimeout(() => { fileChooser = false; }, 300);
			});
		});
	}

	const error = document.createElement('p');
	error.className = 'advanced-create__media-error';
	error.setAttribute('role', 'alert');
	error.hidden = true;
	body.append(error);

	let aspect = null;
	let aspectField = null;
	let editor = null;
	let channel = null;
	let range = null;
	let cursor = null;
	let startInput = null;
	let durationInput = null;
	let endInput = null;
	if (kind === 'video') {
		aspectField = mountField({
			key: 'aspect_ratio',
			label: 'Aspect ratio',
			options: RATIOS.map((value) => ({ label: value, value })),
		}, RATIOS.includes(initial?.ratio) ? initial.ratio : '1:1');
		aspect = aspectField.querySelector('.advanced-create__aspect');
		aspectField.querySelector('.advanced-create__label')?.remove();
		aspect.removeAttribute('aria-labelledby');
		aspect.setAttribute('aria-label', 'Aspect ratio');
		const controls = document.createElement('div');
		controls.className = 'advanced-create-import-soon__controls';
		controls.append(aspectField);
		editor = document.createElement('div');
		editor.className = 'advanced-create-import-soon__editor';
		channel = document.createElement('div');
		channel.className = 'advanced-create-import-soon__channel';
		range = document.createElement('div');
		range.className = 'advanced-create-import-soon__range';
		const startHandle = document.createElement('button');
		startHandle.type = 'button';
		startHandle.className = 'advanced-create-import-soon__handle is-start';
		startHandle.dataset.clipDrag = 'start';
		startHandle.setAttribute('aria-label', 'Clip start');
		cursor = document.createElement('button');
		cursor.type = 'button';
		cursor.className = 'advanced-create-import-soon__cursor';
		cursor.dataset.clipDrag = 'frame';
		cursor.setAttribute('aria-label', 'Frame');
		const endHandle = document.createElement('button');
		endHandle.type = 'button';
		endHandle.className = 'advanced-create-import-soon__handle is-end';
		endHandle.dataset.clipDrag = 'end';
		endHandle.setAttribute('aria-label', 'Clip end');
		range.append(startHandle, cursor, endHandle);
		const track = document.createElement('div');
		track.className = 'advanced-create-import-soon__track';
		track.append(range);
		channel.append(track);
		const times = document.createElement('div');
		times.className = 'advanced-create-import-soon__times';
		const timeField = (label, role) => {
			const wrap = document.createElement('label');
			wrap.className = `advanced-create-import-soon__time-field is-${role}`;
			const name = document.createElement('span');
			name.textContent = label;
			const input = document.createElement('input');
			input.type = 'text';
			input.inputMode = 'decimal';
			input.spellcheck = false;
			input.autocomplete = 'off';
			input.setAttribute('aria-label', label);
			input.value = '00:00.000';
			wrap.append(name, input);
			return { wrap, input };
		};
		const startField = timeField('Start', 'start');
		const durationField = timeField('Duration', 'duration');
		const endField = timeField('End', 'end');
		startInput = startField.input;
		durationInput = durationField.input;
		endInput = endField.input;
		if (durationLocked) {
			durationInput.readOnly = true;
			durationInput.tabIndex = -1;
			durationInput.setAttribute('aria-readonly', 'true');
			if (cursor) cursor.hidden = true;
		}
		times.append(startField.wrap, durationField.wrap, endField.wrap);
		editor.append(channel, times);
		body.append(controls, editor);
	}

	const footer = document.createElement('footer');
	footer.className = 'app-dialog__footer';
	const cancel = document.createElement('a');
	cancel.href = '#';
	cancel.className = 'publish-cancel-link';
	cancel.textContent = 'Cancel';
	const attach = document.createElement('button');
	attach.type = 'button';
	attach.className = 'btn-primary';
	attach.textContent = initial ? 'Update' : 'Attach';
	attach.disabled = true;
	footer.append(cancel, attach);
	dialog.append(header, body, footer);

	let link = null;
	let audioFile = null;
	let audioPreview = null;
	let audioRemote = false;
	let audioReady = false;
	let audioTicket = 0;
	let song = null;
	let songPreview = 0;
	let embedReady = false;
	let embedTicket = 0;
	let previewFailed = false;
	let blockMessage = '';
	let closed = false;
	let fileChooser = false;
	let clipFile = null;
	let clipUrl = '';
	let clipName = '';
	let clipReady = false;
	let clipToken = 0;
	let directVideo = false;
	let clipWidth = 0;
	let clipHeight = 0;
	let clipDuration = 0;
	let clipStart = 0;
	let clipEnd = 0;
	let clipFrame = 0;
	let ratioTouched = RATIOS.includes(initial?.ratio);
	let panX = clampUnit(initial?.panX ?? 50);
	let panY = clampUnit(initial?.panY ?? 50);
	let pendingSpan = null;
	let clipDrag = null;
	let panDrag = null;
	let coverMode = false;
	let coverSaved = initial?.cover ? { ...initial.cover, poster: initial.poster || initial.cover.poster || '' } : null;
	let coverImage = null;
	let coverPanX = clampUnit(initial?.cover?.panX ?? 50);
	let coverPanY = clampUnit(initial?.cover?.panY ?? 50);
	let coverRatioTouched = RATIOS.includes(initial?.cover?.ratio);
	let coverDrag = null;
	let coverMessage = '';
	let coverBusy = false;
	let coverGen = 0;
	let coverPending = false;

	function setError(message) {
		error.textContent = message || '';
		error.hidden = !message;
	}

	function paint() {
		const showClip = Boolean(clip && clipReady);
		const picked = Boolean(link || audioFile || clipFile || clipUrl);
		const showSuno = Boolean(song?.songId) && !audioFile && !showClip;
		const showAudio = Boolean(audioPreview && (audioFile || audioReady));
		const youtube = !showClip && !clipFile && !directVideo && spec.provider === 'youtube' && link && !audioFile ? youtubePreview(link) : null;
		const showYoutube = Boolean(youtube);
		const showPlayer = showSuno || showAudio || showYoutube;
		player.classList.toggle('is-youtube', showYoutube);
		player.classList.toggle('is-short', Boolean(youtube?.short));
		if (showSuno) {
			const title = sunoCardTitleQuery(song.title || '');
			const cover = song.cover_url ? `&img=${encodeURIComponent(song.cover_url)}` : '';
			const titled = title ? `&t=${encodeURIComponent(title)}` : '';
			useEmbed(`/suno-card.html?id=${encodeURIComponent(song.songId)}${titled}${cover}`, title || 'Suno song', 'autoplay; encrypted-media; fullscreen', 'no-referrer-when-downgrade', false);
		} else if (showAudio && !coverMode) {
			const rawCover = coverSaved?.poster || audioPreview.img || '';
			useEmbed(buildAudioCardEmbedSrc({
				title: audioPreview.title,
				coverUrl: rawCover.startsWith('data:') ? '' : rawCover,
				audioUrl: audioPreview.src,
				durationSec: audioPreview.duration,
			}), audioPreview.title || 'Audio', 'autoplay; encrypted-media; fullscreen', 'no-referrer-when-downgrade', false, rawCover.startsWith('data:') ? rawCover : '');
		} else if (showYoutube) {
			useEmbed(
				`https://www.youtube-nocookie.com/embed/${encodeURIComponent(youtube.videoId)}?rel=0`,
				youtube.short ? 'YouTube Short' : 'YouTube video',
				'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share',
				'strict-origin-when-cross-origin',
				true,
			);
		} else if (!showClip) releaseEmbed();
		const showSpinner = !showClip && !blockMessage && !previewFailed && ((picked && !showPlayer) || (showPlayer && !embedReady));
		dialog.classList.toggle('has-link', showPlayer && !coverMode);
		dialog.classList.toggle('has-player', showPlayer && embedReady && !coverMode);
		dialog.classList.toggle('has-clip', showClip);
		dialog.classList.toggle('is-short', Boolean(youtube?.short));
		dialog.classList.toggle('is-audio', showAudio && !coverMode);
		dialog.classList.toggle('is-cover', coverMode);
		dialog.classList.toggle('is-loading', showSpinner && !coverMode);
		dialog.classList.toggle('is-blocked', !coverMode && (Boolean(blockMessage) || Boolean(error.textContent)));
		thumbLink.hidden = coverMode || !showAudio || !embedReady;
		thumbLink.textContent = coverSaved ? 'Change thumbnail' : 'Add thumbnail';
		if (coverWrap) {
			coverWrap.hidden = !coverMode;
			paintCover();
		}
		picker.hidden = picked;
		intro.hidden = Boolean(blockMessage);
		pasteChoice.hidden = Boolean(blockMessage);
		if (picked || blockMessage) pasteChoice.pasteField.clearPaste();
		block.hidden = !blockMessage;
		block.textContent = blockMessage;
		dismiss.hidden = !blockMessage;
		chosen.hidden = !picked || showPlayer || showSpinner || showClip;
		player.hidden = !showPlayer;
		loading.hidden = !showSpinner;
		clear.hidden = !picked || showSpinner || Boolean(blockMessage) || Boolean(error.textContent);
		if (clip) clip.hidden = !showClip;
		frameTime.hidden = !showClip;
		if (showClip) {
			const ratio = aspect.value || '1:1';
			const [frameW, frameH] = ratio.split(':').map(Number);
			frame.style.setProperty('--frame-w', String(frameW || 1));
			frame.style.setProperty('--frame-h', String(frameH || 1));
			const matched = dimensionsMatchAspectRatio(clipWidth, clipHeight, ratio);
			frame.classList.toggle('is-exact', matched === true);
			const message = matched === false ? `1 input video does not match ${ratio}` : '';
			for (const option of aspect.querySelectorAll('.advanced-create__aspect-option')) {
				const on = Boolean(message) && option.classList.contains('is-selected');
				option.classList.toggle('has-aspect-mismatch', on);
				if (on) {
					option.title = message;
					option.setAttribute('aria-description', message);
				} else {
					option.removeAttribute('title');
					option.removeAttribute('aria-description');
				}
			}
			paintTimeline();
			requestAnimationFrame(placeClip);
		} else frame.classList.remove('is-exact');
		chosen.textContent = audioFile?.name || clipName || (link ? labelFromUrl(link) : '');
		const clipPending = Boolean((clipFile || directVideo) && !clipReady && !blockMessage);
		const audioPending = Boolean(audioRemote && !audioReady && !blockMessage);
		if (coverMode) {
			cancel.textContent = 'Back';
			attach.textContent = 'Use thumbnail';
			attach.disabled = coverBusy || !coverImage || coverDraftUnchanged();
		} else {
			cancel.textContent = 'Cancel';
			attach.textContent = initial ? 'Update' : 'Attach';
			attach.disabled = !picked || clipPending || audioPending || attachmentUnchanged();
		}
	}

	function attachmentUnchanged() {
		if (!initial) return false;
		if (clipReady && (clipFile || directVideo)) {
			const sameSource = clipFile ? clipFile === initial.file : link === (initial.url || '');
			const ratio = aspect?.value || '1:1';
			const savedRatio = RATIOS.includes(initial.ratio) ? initial.ratio : '1:1';
			const millis = (value) => Math.round((Number(value) || 0) * 1000);
			return sameSource
				&& ratio === savedRatio
				&& Math.round(clampUnit(panX) * 1000) === Math.round(clampUnit(initial.panX ?? 50) * 1000)
				&& Math.round(clampUnit(panY) * 1000) === Math.round(clampUnit(initial.panY ?? 50) * 1000)
				&& millis(clipStart) === millis(initial.start)
				&& millis(clipEnd) === millis(initial.end)
				&& millis(clipFrame) === millis(initial.frame);
		}
		if (audioFile) return audioFile === initial.file && coverSame(coverSaved, initial.cover || null);
		if (link) return link === initial.url && coverSame(coverSaved, initial.cover || null);
		return false;
	}

	function coverSame(next, saved) {
		if (!next && !saved) return true;
		if (!next || !saved) return false;
		const sameSource = next.file
			? next.file === saved.file
			: (next.url || next.previewUrl || '') === (saved.url || saved.previewUrl || '');
		const ratio = RATIOS.includes(next.ratio) ? next.ratio : '1:1';
		const savedRatio = RATIOS.includes(saved.ratio) ? saved.ratio : '1:1';
		const millis = (value) => Math.round(clampUnit(value) * 1000);
		return sameSource
			&& ratio === savedRatio
			&& millis(next.panX) === millis(saved.panX ?? 50)
			&& millis(next.panY) === millis(saved.panY ?? 50);
	}

	function coverDraftUnchanged() {
		if (!coverImage) return true;
		return coverSame({
			file: coverImage.file,
			url: coverImage.file ? '' : coverImage.previewUrl,
			previewUrl: coverImage.previewUrl,
			ratio: coverAspect?.value || '1:1',
			panX: coverPanX,
			panY: coverPanY,
		}, coverSaved);
	}

	function revokeCoverUrl(url) {
		if (typeof url === 'string' && url.startsWith('blob:') && url !== initial?.cover?.previewUrl) URL.revokeObjectURL(url);
	}

	function dropCover() {
		if (!coverSaved) return;
		revokeCoverUrl(coverSaved.previewUrl);
		coverSaved = null;
	}

	function releaseCoverDraft() {
		if (coverImage?.previewUrl && coverImage.previewUrl !== coverSaved?.previewUrl) revokeCoverUrl(coverImage.previewUrl);
		coverImage = null;
	}

	function paintCover() {
		if (!coverWrap || !coverFrame) return;
		const ratio = coverAspect?.value || '1:1';
		const [frameW, frameH] = ratio.split(':').map(Number);
		coverFrame.style.setProperty('--frame-w', String(frameW || 1));
		coverFrame.style.setProperty('--frame-h', String(frameH || 1));
		const picked = Boolean(coverImage);
		const matched = picked && coverImage.width && coverImage.height
			? dimensionsMatchAspectRatio(coverImage.width, coverImage.height, ratio)
			: null;
		if (matched === true) {
			coverPanX = 50;
			coverPanY = 50;
		}
		coverWrap.classList.toggle('has-image', picked);
		coverFrame.classList.toggle('is-exact', matched === true);
		coverPicker.hidden = picked;
		coverIntro.hidden = Boolean(coverMessage);
		if (coverChoice) {
			coverChoice.hidden = Boolean(coverMessage);
			if (picked || coverMessage) coverChoice.pasteField.clearPaste();
		}
		coverBlockEl.hidden = !coverMessage;
		coverBlockEl.textContent = coverMessage;
		coverDismiss.hidden = !coverMessage;
		coverPhoto.hidden = !picked;
		coverClear.hidden = !picked;
		if (picked) coverPhoto.src = coverImage.previewUrl;
		else coverPhoto.removeAttribute('src');
		const message = matched === false ? `1 input image does not match ${ratio}` : '';
		for (const option of coverAspect.querySelectorAll('.advanced-create__aspect-option')) {
			const on = Boolean(message) && option.classList.contains('is-selected');
			option.classList.toggle('has-aspect-mismatch', on);
			if (on) {
				option.title = message;
				option.setAttribute('aria-description', message);
			} else {
				option.removeAttribute('title');
				option.removeAttribute('aria-description');
			}
		}
		if (coverMode && picked) requestAnimationFrame(placeCover);
	}

	function placedCover() {
		const fw = coverFrame?.clientWidth || 0;
		const fh = coverFrame?.clientHeight || 0;
		const iw = coverPhoto?.naturalWidth || coverImage?.width || 0;
		const ih = coverPhoto?.naturalHeight || coverImage?.height || 0;
		if (!fw || !fh || !iw || !ih) return null;
		const cover = Math.max(fw / iw, fh / ih);
		const dw = iw * cover;
		const dh = ih * cover;
		return { dw, dh, maxX: Math.max(0, dw - fw), maxY: Math.max(0, dh - fh) };
	}

	function placeCover() {
		if (!coverImage || !coverPhoto) return;
		const box = placedCover();
		if (!box) return;
		coverPanX = clampUnit(coverPanX);
		coverPanY = clampUnit(coverPanY);
		coverPhoto.style.width = `${box.dw}px`;
		coverPhoto.style.height = `${box.dh}px`;
		coverPhoto.style.left = `${-coverPanX / 100 * box.maxX}px`;
		coverPhoto.style.top = `${-coverPanY / 100 * box.maxY}px`;
	}

	function rememberCoverSize(width, height, token) {
		if (!coverImage || coverImage.previewUrl !== token || !width || !height) return;
		coverImage.width = width;
		coverImage.height = height;
		if (!coverRatioTouched && coverAspect) coverAspect.value = closestAspectRatioPreset(width, height);
		paint();
	}

	function takeCoverFile(next) {
		if (coverBusy) return;
		const type = String(next?.type || '').toLowerCase();
		const name = String(next?.name || '').toLowerCase();
		if (!next || type === 'image/svg+xml' || name.endsWith('.svg') || !type.startsWith('image/')) {
			setError('Choose an image file.');
			return;
		}
		setError('');
		coverMessage = '';
		releaseCoverDraft();
		const previewUrl = URL.createObjectURL(next);
		coverImage = {
			file: next,
			previewUrl,
			name: next.name || 'Image',
			origin: 'device',
			mime: next.type || '',
			width: 0,
			height: 0,
		};
		coverPanX = 50;
		coverPanY = 50;
		paint();
		void readRasterFileDimensions(next).then((size) => rememberCoverSize(size?.width, size?.height, previewUrl));
	}

	function showCoverBlock(message) {
		coverMessage = message;
		setError('');
		releaseCoverDraft();
		coverPanX = 50;
		coverPanY = 50;
		paint();
	}

	function takeCoverUrl(raw) {
		if (coverBusy) return;
		const blocked = wrongImportMessage('image', raw);
		if (blocked) {
			showCoverBlock(blocked);
			return;
		}
		const url = httpUrl(raw);
		if (!url) {
			setError('Enter an image URL (http:// or https://).');
			return;
		}
		setError('');
		coverMessage = '';
		releaseCoverDraft();
		coverImage = {
			file: null,
			previewUrl: url,
			name: labelFromUrl(url),
			origin: 'link',
			mime: '',
			width: 0,
			height: 0,
		};
		coverPanX = 50;
		coverPanY = 50;
		paint();
		void readImageUrlDimensions(url).then((size) => {
			if (closed || !coverImage || coverImage.previewUrl !== url) return;
			if (!size?.width || !size?.height) {
				showCoverBlock("Can't import that link here.");
				return;
			}
			rememberCoverSize(size.width, size.height, url);
		});
	}

	function openCover() {
		coverMode = true;
		coverMessage = '';
		setError('');
		releaseCoverDraft();
		if (coverSaved && (coverSaved.file || coverSaved.url || coverSaved.previewUrl)) {
			const file = coverSaved.file instanceof File ? coverSaved.file : null;
			const previewUrl = file
				? (coverSaved.previewUrl || URL.createObjectURL(file))
				: (coverSaved.url || coverSaved.previewUrl);
			coverImage = {
				file,
				previewUrl,
				name: coverSaved.name || 'Image',
				origin: coverSaved.origin || (file ? 'device' : 'link'),
				mime: coverSaved.mime || file?.type || '',
				width: coverSaved.width || 0,
				height: coverSaved.height || 0,
			};
			if (coverSaved.previewUrl !== previewUrl) coverSaved = { ...coverSaved, previewUrl };
			coverPanX = clampUnit(coverSaved.panX ?? 50);
			coverPanY = clampUnit(coverSaved.panY ?? 50);
			coverRatioTouched = true;
			if (coverAspect && RATIOS.includes(coverSaved.ratio)) coverAspect.value = coverSaved.ratio;
			if (!coverImage.width || !coverImage.height) {
				const read = file ? readRasterFileDimensions(file) : readImageUrlDimensions(previewUrl);
				void read.then((size) => rememberCoverSize(size?.width, size?.height, previewUrl));
			}
		} else {
			coverPanX = 50;
			coverPanY = 50;
			coverRatioTouched = false;
			if (coverAspect) coverAspect.value = '1:1';
		}
		paint();
	}

	function leaveCover() {
		coverMode = false;
		coverMessage = '';
		setError('');
		releaseCoverDraft();
		coverDrag = null;
		paint();
	}

	async function useCover() {
		if (!coverImage || coverBusy || coverDraftUnchanged()) return;
		coverBusy = true;
		paint();
		try {
			const rendered = await renderImportCover({
				file: coverImage.file,
				url: coverImage.file ? '' : coverImage.previewUrl,
				ratio: coverAspect?.value || '1:1',
				panX: coverPanX,
				panY: coverPanY,
			});
			const previous = coverSaved;
			coverSaved = {
				file: coverImage.file,
				url: coverImage.file ? '' : coverImage.previewUrl,
				previewUrl: coverImage.previewUrl,
				name: coverImage.name,
				origin: coverImage.origin,
				mime: coverImage.mime,
				width: coverImage.width,
				height: coverImage.height,
				ratio: coverAspect?.value || '1:1',
				panX: coverPanX,
				panY: coverPanY,
				poster: rendered.dataUrl,
			};
			coverImage = null;
			if (previous?.previewUrl && previous.previewUrl !== coverSaved.previewUrl) revokeCoverUrl(previous.previewUrl);
			coverMode = false;
			coverMessage = '';
		} catch (err) {
			setError(err?.message || 'Could not prepare that image.');
		} finally {
			coverBusy = false;
			paint();
		}
	}

	function spanLimit() {
		return Math.min(clipDuration || 0, maxImportSpan(clipWidth, clipHeight, aspect?.value || '1:1'));
	}

	function windowLength() {
		return Math.min(lockedDuration, clipDuration || 0, maxImportSpan(clipWidth, clipHeight, aspect?.value || '1:1'));
	}

	function reportLockedLength() {
		if (!durationLocked || !(clipDuration > 0)) return;
		const length = windowLength();
		if (length + 0.05 < lockedDuration) onDuration?.(length);
	}

	function clampSpan(hold) {
		if (!(clipDuration > 0)) return;
		if (durationLocked) {
			const length = windowLength();
			if (!(length > 0)) return;
			if (hold === 'end') {
				clipEnd = clamp(clipEnd, length, clipDuration);
				clipStart = clipEnd - length;
			} else {
				clipStart = clamp(clipStart, 0, Math.max(0, clipDuration - length));
				clipEnd = clipStart + length;
			}
			clipFrame = clipStart;
			return;
		}
		const minLen = Math.min(0.5, clipDuration);
		const cap = Math.max(minLen, Math.min(spanLimit(), clipDuration));
		if (hold === 'end') {
			clipEnd = clamp(clipEnd, minLen, clipDuration);
			clipStart = clamp(clipStart, Math.max(0, clipEnd - cap), Math.max(0, clipEnd - minLen));
		} else {
			clipStart = clamp(clipStart, 0, Math.max(0, clipDuration - minLen));
			clipEnd = clamp(clipEnd, Math.min(clipDuration, clipStart + minLen), Math.min(clipDuration, clipStart + cap));
		}
		clipFrame = clamp(clipFrame, clipStart, clipEnd);
	}

	function paintTimeline() {
		if (!range || !(clipDuration > 0)) return;
		const left = (clipStart / clipDuration) * 100;
		const width = ((clipEnd - clipStart) / clipDuration) * 100;
		range.style.left = `${left}%`;
		range.style.width = `${Math.max(width, 0)}%`;
		const selected = Math.max(clipEnd - clipStart, 0.001);
		if (cursor) cursor.style.left = `${((clipFrame - clipStart) / selected) * 100}%`;
		frameTime.textContent = formatTimecode(clipFrame);
		const fields = [[startInput, clipStart], [durationInput, clipEnd - clipStart], [endInput, clipEnd]];
		for (const [input, value] of fields) {
			if (input && document.activeElement !== input) input.value = formatTimecode(value);
		}
	}

	function placeClip() {
		if (!clip || !clipReady) return;
		const fw = frame.clientWidth;
		const fh = frame.clientHeight;
		const iw = clip.videoWidth || clipWidth || 0;
		const ih = clip.videoHeight || clipHeight || 0;
		if (!fw || !fh || !iw || !ih) return;
		const cover = Math.max(fw / iw, fh / ih);
		const dw = iw * cover;
		const dh = ih * cover;
		const maxX = Math.max(0, dw - fw);
		const maxY = Math.max(0, dh - fh);
		panX = clampUnit(panX);
		panY = clampUnit(panY);
		clip.style.width = `${dw}px`;
		clip.style.height = `${dh}px`;
		clip.style.left = `${-panX / 100 * maxX}px`;
		clip.style.top = `${-panY / 100 * maxY}px`;
	}

	function seekFrame() {
		if (!clip || !clipReady) return;
		const next = clipFrame;
		if (Math.abs((clip.currentTime || 0) - next) < 0.001) return;
		try { clip.currentTime = next; } catch { /* metadata may still be settling */ }
	}

	function releaseClipUrl() {
		if (clipUrl.startsWith('blob:')) URL.revokeObjectURL(clipUrl);
		clipUrl = '';
	}

	function resetClip() {
		clipToken += 1;
		if (clip) {
			clip.onloadedmetadata = null;
			clip.onerror = null;
			clip.removeAttribute('src');
		}
		releaseClipUrl();
		clipFile = null;
		directVideo = false;
		clipReady = false;
		clipName = '';
		clipWidth = 0;
		clipHeight = 0;
		clipDuration = 0;
		clipStart = 0;
		clipEnd = 0;
		clipFrame = 0;
	}

	function armClip({ src, file: nextFile = null, name = '', remote = '' }) {
		const token = ++clipToken;
		setError('');
		previewFailed = false;
		blockMessage = '';
		releaseAudioPreview();
		audioFile = null;
		song = null;
		songPreview += 1;
		releaseEmbed();
		releaseClipUrl();
		clipFile = nextFile;
		directVideo = Boolean(remote);
		link = remote || null;
		clipName = name || nextFile?.name || 'Video';
		clipReady = false;
		clipUrl = src;
		paint();
		clip.onloadedmetadata = () => {
			if (closed || token !== clipToken) return;
			clipWidth = clip.videoWidth || 0;
			clipHeight = clip.videoHeight || 0;
			clipDuration = Number.isFinite(clip.duration) ? clip.duration : 0;
			if (!clipWidth || !clipHeight || !(clipDuration > 0)) {
				const failedFile = Boolean(nextFile);
				resetClip();
				link = null;
				if (failedFile) setError('Use a video file (mp4, webm, mov).');
				else showBlock("Can't import that link here.");
				return;
			}
			if (!ratioTouched && aspect) aspect.value = closestAspectRatioPreset(clipWidth, clipHeight);
			if (pendingSpan) {
				clipStart = pendingSpan.start;
				clipEnd = pendingSpan.end;
				clipFrame = pendingSpan.frame;
				pendingSpan = null;
			} else if (durationLocked) {
				const length = windowLength();
				clipStart = 0;
				clipEnd = length;
				clipFrame = 0;
			} else {
				clipStart = 0;
				clipEnd = Math.min(clipDuration, Math.max(Math.min(0.5, clipDuration), spanLimit()));
				clipFrame = clipStart + (clipEnd - clipStart) / 2;
			}
			clampSpan('start');
			if (durationLocked) reportLockedLength();
			clipReady = true;
			seekFrame();
			paint();
		};
		clip.onerror = () => {
			if (closed || token !== clipToken) return;
			const failedFile = Boolean(nextFile);
			resetClip();
			link = null;
			if (failedFile) {
				setError('Use a video file (mp4, webm, mov).');
				paint();
			} else showBlock("Can't import that link here.");
		};
		clip.src = src;
	}

	let embedCover = '';

	function pushEmbedCover() {
		if (!embedCover.startsWith('data:image/') || !iframe.contentWindow) return;
		try {
			iframe.contentWindow.postMessage(
				{ type: 'prsn-audio-cover', img: embedCover },
				window.location.origin,
			);
		} catch {
			/* The player still loads when the cover cannot be handed across. */
		}
	}

	function useEmbed(src, title, allow, referrer, fullscreen, cover) {
		embedCover = typeof cover === 'string' ? cover : '';
		const absolute = new URL(src, window.location.origin).toString();
		iframe.title = title;
		iframe.setAttribute('allow', allow);
		iframe.setAttribute('referrerpolicy', referrer);
		if (fullscreen) iframe.setAttribute('allowfullscreen', '');
		else iframe.removeAttribute('allowfullscreen');
		if (iframe.src === absolute) {
			if (embedReady) pushEmbedCover();
			return;
		}
		embedReady = false;
		const ticket = ++embedTicket;
		iframe.onload = () => {
			if (closed || ticket !== embedTicket) return;
			embedReady = true;
			pushEmbedCover();
			paint();
		};
		iframe.src = absolute;
	}

	function releaseEmbed() {
		embedReady = false;
		embedTicket += 1;
		iframe.onload = null;
		iframe.removeAttribute('src');
	}

	function rememberSong(url, preview) {
		song = {
			songId: String(preview?.songId || sunoSongId(url) || '').toLowerCase(),
			title: preview?.title || '',
			cover_url: preview?.cover_url || '',
		};
		if (!song.songId) song = null;
	}

	function openFileChooser() {
		fileChooser = true;
		file.click();
		window.addEventListener('focus', function releaseChooser() {
			window.removeEventListener('focus', releaseChooser);
			setTimeout(() => { fileChooser = false; }, 300);
		});
	}

	function releaseAudioPreview() {
		if (audioPreview?.src?.startsWith('blob:')) URL.revokeObjectURL(audioPreview.src);
		if (audioPreview?.img?.startsWith('blob:')) URL.revokeObjectURL(audioPreview.img);
		audioPreview = null;
		audioRemote = false;
		audioReady = false;
		if (probe) {
			probe.onloadedmetadata = null;
			probe.onerror = null;
			probe.removeAttribute('src');
		}
	}

	function rememberGeneratedCover(title, poster, origin, width, height) {
		coverSaved = {
			file: null,
			url: '',
			previewUrl: poster,
			name: title || 'Audio',
			origin,
			mime: 'image/jpeg',
			width: width || 1024,
			height: height || 1024,
			ratio: '1:1',
			panX: 50,
			panY: 50,
			poster,
		};
	}

	function queueGeneratedCover(title) {
		if (coverSaved?.poster || coverPending) return;
		const token = coverGen;
		coverPending = true;
		void requestCreate('/api/create/import-audio/cover', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
			body: JSON.stringify({ title: title || 'Audio' }),
		}).then(async (response) => {
			const data = await response.json().catch(() => null);
			if (closed || token !== coverGen || coverSaved?.poster) return;
			const poster = typeof data?.poster === 'string' ? data.poster.trim() : '';
			if (!response.ok || !poster.startsWith('data:image/')) return;
			rememberGeneratedCover(title, poster, 'generated', data.width, data.height);
			paint();
		}).catch(() => {
			/* The import still receives a cover from the server if this preview fails. */
		}).finally(() => {
			if (token === coverGen) coverPending = false;
		});
	}

	function forgetCoverForSource(nextFile, nextUrl) {
		const sameFile = Boolean(nextFile) && initial?.file === nextFile;
		const sameUrl = Boolean(nextUrl) && (initial?.url || '') === nextUrl;
		if (sameFile || sameUrl) return;
		coverGen += 1;
		coverPending = false;
		releaseCoverDraft();
		dropCover();
		coverMode = false;
		coverMessage = '';
	}

	function armAudioUrl(url, known = {}) {
		const ticket = ++audioTicket;
		const trusted = Boolean(known.trusted);
		forgetCoverForSource(null, url);
		setError('');
		previewFailed = false;
		blockMessage = '';
		resetClip();
		releaseAudioPreview();
		audioFile = null;
		song = null;
		songPreview += 1;
		releaseEmbed();
		link = url;
		audioRemote = true;
		const title = known.title || audioTitle(labelFromUrl(url));
		const knownDuration = Number(known.duration);
		if (trusted) {
			audioPreview = {
				src: url,
				img: '',
				title,
				duration: Number.isFinite(knownDuration) && knownDuration > 0 ? knownDuration : 0,
				remote: true,
			};
			audioReady = true;
			if (!coverSaved?.poster) queueGeneratedCover(title);
		}
		paint();
		if (!probe) return;
		probe.onloadedmetadata = () => {
			if (closed || ticket !== audioTicket || link !== url) return;
			const next = Number(probe.duration);
			audioPreview = {
				src: url,
				img: '',
				title,
				duration: Number.isFinite(next) && next > 0 ? next : (Number.isFinite(knownDuration) && knownDuration > 0 ? knownDuration : 0),
				remote: true,
			};
			audioRemote = true;
			audioReady = true;
			if (!coverSaved?.poster) queueGeneratedCover(title);
			paint();
		};
		probe.onerror = () => {
			if (closed || ticket !== audioTicket || link !== url) return;
			if (trusted) return;
			link = null;
			showBlock("Can't import that link here.");
		};
		probe.src = url;
	}

	async function takeFile(next) {
		if (!next) return;
		if (String(next.name || '').toLowerCase().endsWith('.mp4') || String(next.type || '').toLowerCase() === 'video/mp4') {
			setError('Use an audio file (mp3, wav, flac, m4a, ogg, aac).');
			return;
		}
		if (!isImportableAudioFile(next)) {
			setError('Use an audio file (mp3, wav, flac, m4a, ogg, aac).');
			return;
		}
		if (next.size > AUDIO_MAX_BYTES) {
			setError('Audio files must be 50 MB or smaller.');
			return;
		}
		forgetCoverForSource(next, '');
		const ticket = ++audioTicket;
		setError('');
		previewFailed = false;
		blockMessage = '';
		link = null;
		song = null;
		releaseAudioPreview();
		audioFile = next;
		paint();
		const [cover, duration] = await Promise.all([readEmbeddedCover(next), readAudioDuration(next)]);
		if (closed || ticket !== audioTicket || audioFile !== next) return;
		const title = audioTitle(next.name);
		let poster = '';
		if (cover) {
			poster = await new Promise((resolve) => {
				const reader = new FileReader();
				reader.onload = () => resolve(String(reader.result || ''));
				reader.onerror = () => resolve('');
				reader.readAsDataURL(cover);
			});
		}
		if (closed || ticket !== audioTicket || audioFile !== next) return;
		audioPreview = {
			src: URL.createObjectURL(next),
			img: '',
			title,
			duration,
		};
		if (poster.startsWith('data:image/')) rememberGeneratedCover(title, poster, 'embedded');
		else queueGeneratedCover(title);
		paint();
	}

	function showBlock(message) {
		blockMessage = message;
		setError('');
		previewFailed = false;
		forgetCoverForSource(null, '');
		releaseAudioPreview();
		audioFile = null;
		link = null;
		song = null;
		songPreview += 1;
		resetClip();
		releaseEmbed();
		paint();
	}

	function takeVideoFile(next) {
		if (!isVideoFile(next)) {
			setError('Use a video file (mp4, webm, mov).');
			return;
		}
		if (next.size <= 0) {
			setError('That file is empty.');
			return;
		}
		if (next.size > VIDEO_MAX_BYTES) {
			setError('Video files must be 1 GB or smaller.');
			return;
		}
		armClip({ src: URL.createObjectURL(next), file: next, name: next.name || 'Video' });
	}

	function pastedVideo(event) {
		const items = event.clipboardData?.items;
		if (items) {
			for (const item of items) {
				if (!String(item.type || '').startsWith('video/')) continue;
				const pasted = item.getAsFile();
				if (pasted) return pasted;
			}
		}
		return Array.from(event.clipboardData?.files || []).find((item) => isVideoFile(item)) || null;
	}

	function takeText(value) {
		const raw = String(value || '').trim();
		if (!raw) return;
		const blocked = wrongImportMessage(kind, raw);
		if (blocked) {
			showBlock(blocked);
			return;
		}
		const extracted = spec.extract(raw);
		const direct = kind === 'video' ? directVideoUrl(raw) : '';
		const audioLink = kind === 'audio' ? directAudioUrl(raw) : '';
		if (durationLocked && extracted && !direct) {
			setError('Use a video file or a video file link.');
			return;
		}
		const url = extracted || direct || audioLink;
		if (!url) {
			setError(spec.reject);
			return;
		}
		if (direct && !extracted) {
			armClip({ src: direct, name: labelFromUrl(direct), remote: direct });
			return;
		}
		if (audioLink && !extracted) {
			armAudioUrl(audioLink);
			return;
		}
		resetClip();
		setError('');
		previewFailed = false;
		blockMessage = '';
		forgetCoverForSource(null, url);
		releaseAudioPreview();
		audioFile = null;
		releaseEmbed();
		link = url;
		rememberSong(url, null);
		paint();
		if (spec.provider !== 'suno') return;
		const ticket = ++songPreview;
		void previewSunoImportFromUrl(url).then((preview) => {
			if (closed || ticket !== songPreview || link !== url) return;
			link = preview.url || url;
			rememberSong(link, preview);
			if (!song?.songId) {
				previewFailed = true;
				setError('Could not resolve that Suno song.');
			}
			paint();
		}).catch((err) => {
			if (closed || ticket !== songPreview || link !== url || song?.songId) return;
			previewFailed = true;
			setError(err?.message || 'Could not resolve that Suno song.');
			paint();
		});
	}

	function close() {
		if (closed) return;
		closed = true;
		releaseCoverDraft();
		if (coverSaved?.previewUrl !== initial?.cover?.previewUrl) revokeCoverUrl(coverSaved?.previewUrl);
		releaseAudioPreview();
		resetClip();
		if (dialog.open && typeof dialog.close === 'function') dialog.close();
		dialog.remove();
		onClose?.();
	}

	function commitTime(input, apply, hold) {
		if (!clipReady) return;
		const parsed = parseTimecode(input.value);
		if (parsed == null) {
			paint();
			return;
		}
		apply(parsed);
		clampSpan(hold);
		seekFrame();
		paint();
	}

	function watchTime(input, apply, hold) {
		const commit = () => commitTime(input, apply, hold);
		input.addEventListener('change', commit);
		input.addEventListener('blur', commit);
		input.addEventListener('keydown', (event) => {
			if (event.key !== 'Enter') return;
			event.preventDefault();
			input.blur();
		});
		input.addEventListener('focus', () => input.select());
		input.addEventListener('input', () => {
			if (/^\d+:\d{2}\.\d{3}$/.test(input.value.trim())) commit();
		});
	}

	clear.addEventListener('click', () => {
		link = null;
		previewFailed = false;
		blockMessage = '';
		forgetCoverForSource(null, '');
		releaseAudioPreview();
		audioFile = null;
		song = null;
		songPreview += 1;
		resetClip();
		setError('');
		paint();
	});
	file.addEventListener('cancel', (event) => {
		event.stopPropagation();
	});
	file.addEventListener('change', () => {
		fileChooser = false;
		const next = file.files?.[0];
		file.value = '';
		if (!next) return;
		if (kind === 'video') takeVideoFile(next);
		else void takeFile(next);
	});
	dialog.addEventListener('paste', (event) => {
		if (coverMode) {
			const items = event.clipboardData?.items;
			let pasted = null;
			if (items) {
				for (const item of items) {
					if (!String(item.type || '').startsWith('image/')) continue;
					pasted = item.getAsFile();
					if (pasted) break;
				}
			}
			if (!pasted) pasted = Array.from(event.clipboardData?.files || []).find((item) => String(item.type || '').startsWith('image/')) || null;
			if (pasted) {
				event.preventDefault();
				takeCoverFile(pasted);
				return;
			}
			const text = event.clipboardData?.getData('text') || '';
			if (httpUrl(text)) {
				event.preventDefault();
				takeCoverUrl(text);
			}
			return;
		}
		if (kind === 'video') {
			const pasted = pastedVideo(event);
			if (pasted) {
				event.preventDefault();
				takeVideoFile(pasted);
				return;
			}
		}
		const text = event.clipboardData?.getData('text') || '';
		if (!text.trim()) return;
		event.preventDefault();
		takeText(text);
	});
	if (channel) {
		const timeAt = (clientX) => {
			const box = channel.querySelector('.advanced-create-import-soon__track').getBoundingClientRect();
			if (!box.width || !(clipDuration > 0)) return 0;
			return clamp((clientX - box.left) / box.width, 0, 1) * clipDuration;
		};
		const applyDrag = (mode, time) => {
			if (mode?.kind === 'span') {
				const start = clamp(time - mode.offset, 0, Math.max(0, clipDuration - mode.length));
				clipStart = start;
				clipEnd = start + mode.length;
				clipFrame = clamp(start + mode.frameOffset, start, start + mode.length);
			} else if (mode === 'frame') clipFrame = clamp(time, clipStart, clipEnd);
			else if (mode === 'start') {
				clipStart = time;
				clampSpan(durationLocked ? 'start' : 'end');
			} else {
				clipEnd = time;
				clampSpan(durationLocked ? 'end' : 'start');
			}
			seekFrame();
			paint();
		};
		channel.addEventListener('pointerdown', (event) => {
			if (!clipReady || event.button !== 0) return;
			const handle = event.target.closest('[data-clip-drag]');
			const time = timeAt(event.clientX);
			const mode = handle?.dataset.clipDrag || (time < clipStart ? 'start' : time > clipEnd ? 'end' : 'span');
			clipDrag = mode === 'span'
				? { kind: 'span', offset: time - clipStart, length: Math.max(0, clipEnd - clipStart), frameOffset: clipFrame - clipStart }
				: mode;
			channel.setPointerCapture?.(event.pointerId);
			applyDrag(clipDrag, time);
			event.preventDefault();
		});
		channel.addEventListener('pointermove', (event) => {
			if (!clipDrag || !channel.hasPointerCapture?.(event.pointerId)) return;
			applyDrag(clipDrag, timeAt(event.clientX));
		});
		const endDrag = () => { clipDrag = null; };
		channel.addEventListener('pointerup', endDrag);
		channel.addEventListener('pointercancel', endDrag);
	}
	if (startInput) {
		watchTime(startInput, (value) => { clipStart = value; }, durationLocked ? 'start' : 'end');
		if (!durationLocked) watchTime(durationInput, (value) => { clipEnd = clipStart + value; }, 'start');
		watchTime(endInput, (value) => { clipEnd = value; }, durationLocked ? 'end' : 'start');
	}
	aspectField?.addEventListener('input', () => {
		ratioTouched = true;
		if (clipReady) clampSpan('start');
		if (durationLocked) reportLockedLength();
		seekFrame();
		paint();
	});
	frame.addEventListener('pointerdown', (event) => {
		if (!clipReady || event.button !== 0 || frame.classList.contains('is-exact')) return;
		if (event.target.closest('button')) return;
		event.preventDefault();
		frame.setPointerCapture?.(event.pointerId);
		panDrag = { x: event.clientX, y: event.clientY, panX, panY };
	});
	frame.addEventListener('pointermove', (event) => {
		if (!panDrag || !frame.hasPointerCapture?.(event.pointerId) || !clip) return;
		const fw = frame.clientWidth;
		const fh = frame.clientHeight;
		const iw = clip.videoWidth || clipWidth || 0;
		const ih = clip.videoHeight || clipHeight || 0;
		if (!fw || !fh || !iw || !ih) return;
		const cover = Math.max(fw / iw, fh / ih);
		const maxX = Math.max(0, iw * cover - fw);
		const maxY = Math.max(0, ih * cover - fh);
		if (maxX) panX = clampUnit(panDrag.panX - ((event.clientX - panDrag.x) / maxX) * 100);
		if (maxY) panY = clampUnit(panDrag.panY - ((event.clientY - panDrag.y) / maxY) * 100);
		placeClip();
	});
	const endPan = (event) => {
		if (!panDrag) return;
		panDrag = null;
		if (frame.hasPointerCapture?.(event.pointerId)) frame.releasePointerCapture(event.pointerId);
	};
	frame.addEventListener('pointerup', endPan);
	frame.addEventListener('pointercancel', endPan);
	if (kind === 'video') {
		frame.addEventListener('dragover', (event) => {
			const types = Array.from(event.dataTransfer?.types || []);
			if (!types.includes('Files')) return;
			event.preventDefault();
			frame.classList.add('is-file-over');
		});
		frame.addEventListener('dragleave', () => frame.classList.remove('is-file-over'));
		frame.addEventListener('drop', (event) => {
			const next = Array.from(event.dataTransfer?.files || []).find((item) => isVideoFile(item));
			frame.classList.remove('is-file-over');
			if (!next) return;
			event.preventDefault();
			takeVideoFile(next);
		});
	}
	thumbLink.addEventListener('click', openCover);
	if (coverFile) {
		coverFile.addEventListener('cancel', (event) => {
			event.stopPropagation();
		});
		coverFile.addEventListener('change', () => {
			fileChooser = false;
			const next = coverFile.files?.[0];
			coverFile.value = '';
			if (next) takeCoverFile(next);
		});
		coverClear.addEventListener('click', () => {
			if (coverBusy) return;
			setError('');
			coverMessage = '';
			releaseCoverDraft();
			coverPanX = 50;
			coverPanY = 50;
			paint();
		});
		coverDismiss.addEventListener('click', () => {
			coverMessage = '';
			paint();
		});
		coverAspect?.addEventListener('input', () => {
			coverRatioTouched = true;
			setError('');
			paint();
		});
		coverPhoto.addEventListener('load', placeCover);
		coverFrame.addEventListener('pointerdown', (event) => {
			if (!coverImage || event.button !== 0 || coverFrame.classList.contains('is-exact')) return;
			if (event.target.closest('.advanced-create-import-image__clear')) return;
			event.preventDefault();
			coverFrame.setPointerCapture?.(event.pointerId);
			coverDrag = { x: event.clientX, y: event.clientY, panX: coverPanX, panY: coverPanY };
		});
		coverFrame.addEventListener('pointermove', (event) => {
			if (!coverDrag || !coverFrame.hasPointerCapture?.(event.pointerId)) return;
			const box = placedCover();
			if (!box) return;
			if (box.maxX) coverPanX = clampUnit(coverDrag.panX - ((event.clientX - coverDrag.x) / box.maxX) * 100);
			if (box.maxY) coverPanY = clampUnit(coverDrag.panY - ((event.clientY - coverDrag.y) / box.maxY) * 100);
			setError('');
			placeCover();
		});
		const endCoverDrag = (event) => {
			if (!coverDrag) return;
			coverDrag = null;
			if (coverFrame.hasPointerCapture?.(event.pointerId)) coverFrame.releasePointerCapture(event.pointerId);
			paint();
		};
		coverFrame.addEventListener('pointerup', endCoverDrag);
		coverFrame.addEventListener('pointercancel', endCoverDrag);
		coverFrame.addEventListener('dragover', (event) => {
			if (!coverMode) return;
			const types = Array.from(event.dataTransfer?.types || []);
			if (!types.includes('Files')) return;
			event.preventDefault();
			coverFrame.classList.add('is-file-over');
		});
		coverFrame.addEventListener('dragleave', () => coverFrame.classList.remove('is-file-over'));
		coverFrame.addEventListener('drop', (event) => {
			if (!coverMode) return;
			const next = Array.from(event.dataTransfer?.files || []).find((item) => String(item.type || '').startsWith('image/'));
			coverFrame.classList.remove('is-file-over');
			if (!next) return;
			event.preventDefault();
			takeCoverFile(next);
		});
	}
	header.querySelector('.modal-dismiss').addEventListener('click', () => {
		if (coverMode) leaveCover();
		else close();
	});
	cancel.addEventListener('click', (event) => {
		event.preventDefault();
		if (coverMode) leaveCover();
		else close();
	});
	dismiss.addEventListener('click', () => {
		blockMessage = '';
		paint();
	});
	function captureClipStill() {
		if (!clip || !clipWidth || !clipHeight) return '';
		const longest = Math.max(clipWidth, clipHeight);
		const scale = Math.min(1, 480 / longest);
		const canvas = document.createElement('canvas');
		canvas.width = Math.max(1, Math.round(clipWidth * scale));
		canvas.height = Math.max(1, Math.round(clipHeight * scale));
		const context = canvas.getContext('2d');
		if (!context) return '';
		context.drawImage(clip, 0, 0, canvas.width, canvas.height);
		return canvas.toDataURL('image/jpeg', 0.82);
	}

	attach.addEventListener('click', () => {
		if (coverMode) {
			void useCover();
			return;
		}
		if (attachmentUnchanged()) return;
		if (clipReady && (clipFile || directVideo)) {
			const nextFile = clipFile;
			let poster = '';
			try { poster = captureClipStill(); } catch { poster = ''; }
			const sameFile = Boolean(nextFile) && nextFile === initial?.file;
			const previewUrl = poster ? '' : (nextFile ? (sameFile && initial?.previewUrl ? initial.previewUrl : URL.createObjectURL(nextFile)) : '');
			onAttach?.({
				provider: nextFile ? 'video_file' : 'video_url',
				kind: 'video',
				file: nextFile,
				url: directVideo ? link : '',
				name: clipName || nextFile?.name || 'Video',
				ratio: aspect?.value || '1:1',
				panX,
				panY,
				start: clipStart,
				end: clipEnd,
				frame: clipFrame,
				width: clipWidth,
				height: clipHeight,
				duration: clipDuration,
				poster,
				previewUrl,
			});
			clipFile = null;
			close();
			return;
		}
		if (audioFile) {
			const handed = coverSaved;
			const poster = handed?.poster || audioPreview?.img || (audioFile === initial?.file ? initial?.poster || '' : '');
			if (audioPreview?.img && audioPreview.img === poster) audioPreview.img = '';
			coverSaved = null;
			coverImage = null;
			onAttach?.({
				provider: 'audio_file',
				kind: 'audio',
				file: audioFile,
				name: audioFile.name || 'Audio',
				duration: Number(audioPreview?.duration) || 0,
				poster,
				cover: handed,
				ratio: handed?.ratio || '1:1',
			});
			close();
			return;
		}
		if (audioRemote && audioReady && link) {
			const handed = coverSaved;
			coverSaved = null;
			coverImage = null;
			onAttach?.({
				provider: 'audio_url',
				kind: 'audio',
				url: link,
				name: audioPreview?.title || audioTitle(labelFromUrl(link)),
				duration: Number(audioPreview?.duration) || 0,
				poster: handed?.poster || '',
				cover: handed,
				ratio: handed?.ratio || '1:1',
			});
			close();
			return;
		}
		if (!link) return;
		const youtube = spec.provider === 'youtube' ? youtubePreview(link) : null;
		onAttach?.({
			provider: spec.provider,
			kind,
			url: link,
			name: song?.title || labelFromUrl(link),
			songId: song?.songId || '',
			title: song?.title || '',
			cover_url: song?.cover_url || '',
			poster: youtube
				? `https://i.ytimg.com/vi/${youtube.videoId}/hqdefault.jpg`
				: (song?.cover_url || ''),
			ratio: youtube ? (youtube.short ? '9:16' : '16:9') : (song?.cover_url ? '1:1' : ''),
		});
		close();
	});
	let pressedBackdrop = false;
	dialog.addEventListener('pointerdown', (event) => {
		pressedBackdrop = event.target === dialog;
	});
	dialog.addEventListener('click', (event) => {
		if (event.target === dialog && pressedBackdrop) {
			if (coverMode) leaveCover();
			else close();
		}
		pressedBackdrop = false;
	});
	dialog.addEventListener('cancel', (event) => {
		event.preventDefault();
		if (fileChooser) {
			fileChooser = false;
			return;
		}
		if (coverMode) leaveCover();
		else close();
	});

	function rememberInitialSpan(source) {
		if (!source) return;
		if (RATIOS.includes(source.ratio) && aspect) {
			aspect.value = source.ratio;
			ratioTouched = true;
		}
		panX = clampUnit(source.panX ?? panX);
		panY = clampUnit(source.panY ?? panY);
		const start = Number(source.start);
		const end = Number(source.end);
		if (Number.isFinite(start) && Number.isFinite(end)) {
			pendingSpan = {
				start,
				end,
				frame: Number.isFinite(Number(source.frame)) ? Number(source.frame) : (start + end) / 2,
			};
		}
	}

	if (kind === 'video' && initial?.file instanceof File && isVideoFile(initial.file)) {
		rememberInitialSpan(initial);
		takeVideoFile(initial.file);
	} else if (kind === 'audio' && initial?.file instanceof File && isImportableAudioFile(initial.file)) void takeFile(initial.file);
	else if (kind === 'audio' && directAudioUrl(initial?.url || '')) {
		const remote = directAudioUrl(initial.url);
		armAudioUrl(remote, { title: initial.name, duration: initial.duration, trusted: true });
	} else if (kind === 'video' && directVideoUrl(initial?.url || '')) {
		rememberInitialSpan(initial);
		const remote = directVideoUrl(initial.url);
		armClip({ src: remote, name: initial.name || labelFromUrl(remote), remote });
	} else if (durationLocked && initial?.url) {
		setError('Use a video file or a video file link.');
	} else if (initial?.url && spec.extract(initial.url)) {
		link = spec.extract(initial.url);
		rememberSong(link, initial);
		if (spec.provider === 'suno') {
			const ticket = ++songPreview;
			const opened = link;
			void previewSunoImportFromUrl(opened).then((preview) => {
				if (closed || ticket !== songPreview || link !== opened) return;
				link = preview.url || opened;
				rememberSong(link, preview);
				if (!song?.songId) previewFailed = true;
				paint();
			}).catch(() => {
				if (closed || ticket !== songPreview || link !== opened || song?.songId) return;
				previewFailed = true;
				paint();
			});
		}
	}

	document.body.append(dialog);
	paint();
	if (typeof dialog.showModal === 'function') dialog.showModal();
	return { close };
}
