import { createModalDismissButton } from '../../shared/modalDismiss.js';
import { iconMarkup } from '../Icon/Icon.js';
import { extractSunoSongUrl, previewSunoImportFromUrl } from '../../shared/importSuno.js';
import { extractYoutubeVideoUrl } from '../../shared/importYoutube.js';
import { isImportableAudioFile } from '../../shared/importAudioFile.js';
import { buildAudioCardEmbedSrc } from '../../shared/audioCoverWaveform.js';
import { wrongImportMessage } from '../../shared/importPaste.js';

const AUDIO_ACCEPT = 'audio/mpeg,audio/mp3,audio/wav,audio/x-wav,audio/flac,audio/ogg,audio/aac,audio/x-m4a,audio/webm,.mp3,.wav,.flac,.m4a,.aac,.ogg,.oga';
const AUDIO_MAX_BYTES = 50 * 1024 * 1024;

const KINDS = {
	audio: {
		provider: 'suno',
		title: 'Add audio',
		prompt: 'Paste a Suno link, or ',
		reject: 'Paste a Suno link or choose an audio file.',
		icon: 'music',
		extract: extractSunoSongUrl,
	},
	video: {
		provider: 'youtube',
		title: 'Add video',
		prompt: 'Paste a YouTube link.',
		reject: 'Paste a YouTube link.',
		icon: 'video',
		extract: extractYoutubeVideoUrl,
	},
};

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
 * Paste a Suno song link or a YouTube video link, then attach it to Import.
 * @param {'audio' | 'video'} kind
 * @param {{ initial?: { url?: string } | null, onAttach?: (link: object) => void, onClose?: () => void }} [options]
 */
export function openImportLinkModal(kind, { initial = null, onAttach, onClose } = {}) {
	const spec = KINDS[kind] || KINDS.audio;
	const dialog = document.createElement('dialog');
	dialog.className = 'app-dialog advanced-create-import-soon';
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
	file.accept = AUDIO_ACCEPT;
	file.hidden = true;
	if (kind === 'audio') {
		intro.append(spec.prompt);
		const browse = document.createElement('button');
		browse.type = 'button';
		browse.className = 'advanced-create-import-soon__browse';
		browse.textContent = 'browse';
		intro.append(browse, '.');
		browse.addEventListener('click', openFileChooser);
	} else intro.textContent = spec.prompt;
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
	clear.setAttribute('aria-label', 'Remove link');
	clear.hidden = true;
	clear.innerHTML = iconMarkup('trash');
	picker.append(mark, intro, block, dismiss, file);
	const loading = document.createElement('div');
	loading.className = 'advanced-create__loading';
	loading.hidden = true;
	const spinner = document.createElement('div');
	spinner.className = 'advanced-create__spinner';
	spinner.setAttribute('role', 'status');
	spinner.setAttribute('aria-label', 'Loading');
	loading.append(spinner);
	frame.append(picker, chosen, player, loading, clear);
	body.append(frame);

	const error = document.createElement('p');
	error.className = 'advanced-create__media-error';
	error.setAttribute('role', 'alert');
	error.hidden = true;
	body.append(error);

	const footer = document.createElement('footer');
	footer.className = 'app-dialog__footer';
	const cancel = document.createElement('a');
	cancel.href = '#';
	cancel.className = 'publish-cancel-link';
	cancel.textContent = 'Cancel';
	const attach = document.createElement('button');
	attach.type = 'button';
	attach.className = 'btn-primary';
	attach.textContent = 'Attach';
	attach.disabled = true;
	footer.append(cancel, attach);
	dialog.append(header, body, footer);

	let link = null;
	let audioFile = null;
	let audioPreview = null;
	let audioTicket = 0;
	let song = null;
	let songPreview = 0;
	let embedReady = false;
	let embedTicket = 0;
	let previewFailed = false;
	let blockMessage = '';
	let closed = false;
	let fileChooser = false;

	function setError(message) {
		error.textContent = message || '';
		error.hidden = !message;
	}

	function paint() {
		const picked = Boolean(link || audioFile);
		const showSuno = Boolean(song?.songId) && !audioFile;
		const showAudio = Boolean(audioFile && audioPreview);
		const youtube = spec.provider === 'youtube' && link && !audioFile ? youtubePreview(link) : null;
		const showYoutube = Boolean(youtube);
		const showPlayer = showSuno || showAudio || showYoutube;
		player.classList.toggle('is-youtube', showYoutube);
		player.classList.toggle('is-short', Boolean(youtube?.short));
		if (showSuno) {
			const title = song.title || `suno ${song.songId.slice(0, 8)}`;
			const cover = song.cover_url ? `&img=${encodeURIComponent(song.cover_url)}` : '';
			useEmbed(`/suno-card.html?id=${encodeURIComponent(song.songId)}&t=${encodeURIComponent(title)}${cover}`, title, 'autoplay; encrypted-media; fullscreen', 'no-referrer-when-downgrade', false);
		} else if (showAudio) {
			useEmbed(buildAudioCardEmbedSrc({
				title: audioPreview.title,
				coverUrl: audioPreview.img,
				audioUrl: audioPreview.src,
				durationSec: audioPreview.duration,
			}), audioPreview.title || 'Audio', 'autoplay; encrypted-media; fullscreen', 'no-referrer-when-downgrade', false);
		} else if (showYoutube) {
			useEmbed(
				`https://www.youtube-nocookie.com/embed/${encodeURIComponent(youtube.videoId)}?rel=0`,
				youtube.short ? 'YouTube Short' : 'YouTube video',
				'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share',
				'strict-origin-when-cross-origin',
				true,
			);
		} else releaseEmbed();
		const showSpinner = !blockMessage && !previewFailed && ((picked && !showPlayer) || (showPlayer && !embedReady));
		dialog.classList.toggle('has-link', showPlayer);
		dialog.classList.toggle('has-player', showPlayer && embedReady);
		dialog.classList.toggle('is-short', Boolean(youtube?.short));
		dialog.classList.toggle('is-loading', showSpinner);
		dialog.classList.toggle('is-blocked', Boolean(blockMessage) || Boolean(error.textContent));
		picker.hidden = picked;
		intro.hidden = Boolean(blockMessage);
		block.hidden = !blockMessage;
		block.textContent = blockMessage;
		dismiss.hidden = !blockMessage;
		chosen.hidden = !picked || showPlayer || showSpinner;
		player.hidden = !showPlayer;
		loading.hidden = !showSpinner;
		clear.hidden = !picked || showSpinner || Boolean(blockMessage) || Boolean(error.textContent);
		chosen.textContent = audioFile?.name || (link ? labelFromUrl(link) : '');
		attach.disabled = !picked;
	}

	function useEmbed(src, title, allow, referrer, fullscreen) {
		const absolute = new URL(src, window.location.origin).toString();
		iframe.title = title;
		iframe.setAttribute('allow', allow);
		iframe.setAttribute('referrerpolicy', referrer);
		if (fullscreen) iframe.setAttribute('allowfullscreen', '');
		else iframe.removeAttribute('allowfullscreen');
		if (iframe.src === absolute) return;
		embedReady = false;
		const ticket = ++embedTicket;
		iframe.onload = () => {
			if (closed || ticket !== embedTicket) return;
			embedReady = true;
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
		if (audioPreview?.src) URL.revokeObjectURL(audioPreview.src);
		if (audioPreview?.img?.startsWith('blob:')) URL.revokeObjectURL(audioPreview.img);
		audioPreview = null;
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
		const img = cover ? URL.createObjectURL(cover) : '';
		audioPreview = {
			src: URL.createObjectURL(next),
			img,
			title: audioTitle(next.name),
			duration,
		};
		paint();
	}

	function showBlock(message) {
		blockMessage = message;
		setError('');
		previewFailed = false;
		releaseAudioPreview();
		audioFile = null;
		link = null;
		song = null;
		songPreview += 1;
		releaseEmbed();
		paint();
	}

	function takeText(value) {
		const raw = String(value || '').trim();
		if (!raw) return;
		const blocked = wrongImportMessage(kind, raw);
		if (blocked) {
			showBlock(blocked);
			return;
		}
		const url = spec.extract(raw);
		if (!url) {
			setError(spec.reject);
			return;
		}
		setError('');
		previewFailed = false;
		blockMessage = '';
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
		releaseAudioPreview();
		if (dialog.open && typeof dialog.close === 'function') dialog.close();
		dialog.remove();
		onClose?.();
	}

	clear.addEventListener('click', () => {
		link = null;
		previewFailed = false;
		blockMessage = '';
		releaseAudioPreview();
		audioFile = null;
		song = null;
		songPreview += 1;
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
		if (next) takeFile(next);
	});
	dialog.addEventListener('paste', (event) => {
		const text = event.clipboardData?.getData('text') || '';
		if (!text.trim()) return;
		event.preventDefault();
		takeText(text);
	});
	header.querySelector('.modal-dismiss').addEventListener('click', close);
	cancel.addEventListener('click', (event) => {
		event.preventDefault();
		close();
	});
	dismiss.addEventListener('click', () => {
		blockMessage = '';
		paint();
	});
	attach.addEventListener('click', () => {
		if (audioFile) {
			onAttach?.({
				provider: 'audio_file',
				kind: 'audio',
				file: audioFile,
				name: audioFile.name || 'Audio',
			});
			close();
			return;
		}
		if (!link) return;
		onAttach?.({
			provider: spec.provider,
			kind,
			url: link,
			name: song?.title || labelFromUrl(link),
			songId: song?.songId || '',
			title: song?.title || '',
			cover_url: song?.cover_url || '',
		});
		close();
	});
	dialog.addEventListener('click', (event) => {
		if (event.target === dialog) close();
	});
	dialog.addEventListener('cancel', (event) => {
		event.preventDefault();
		if (fileChooser) {
			fileChooser = false;
			return;
		}
		close();
	});

	if (kind === 'audio' && initial?.file instanceof File && isImportableAudioFile(initial.file)) void takeFile(initial.file);
	else if (initial?.url && spec.extract(initial.url)) {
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
