import { uploadChatFile, uploadImageFile } from '../../providers/create/transport.js';
import { maxImportSpan } from '../../shared/importVideoBudget.js';

function httpUrl(value) {
	const raw = String(value || '').trim();
	if (!raw) return '';
	try {
		const parsed = new URL(raw);
		if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
		return raw;
	} catch {
		return '';
	}
}

function absoluteUrl(value) {
	const raw = String(value || '').trim();
	if (!raw) return '';
	if (raw.startsWith('http://') || raw.startsWith('https://')) return raw;
	if (raw.startsWith('/') && typeof window !== 'undefined') return `${window.location.origin}${raw}`;
	return raw;
}

function clipDuration(seconds) {
	const total = Math.round(Number(seconds));
	if (!Number.isFinite(total) || total <= 0) return '';
	return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

function mountShell(title) {
	const overlay = document.createElement('div');
	overlay.className = 'advanced-create__picker';
	overlay.hidden = true;
	overlay.setAttribute('data-advanced-create-picker', '');
	overlay.setAttribute('aria-hidden', 'true');
	const panel = document.createElement('div');
	panel.className = 'advanced-create__picker-panel';
	panel.setAttribute('role', 'dialog');
	panel.setAttribute('aria-modal', 'true');
	panel.setAttribute('aria-label', title);
	const header = document.createElement('div');
	header.className = 'advanced-create__picker-header';
	const heading = document.createElement('h3');
	heading.textContent = title;
	const closeBtn = document.createElement('button');
	closeBtn.type = 'button';
	closeBtn.className = 'advanced-create__picker-close';
	closeBtn.setAttribute('aria-label', 'Close');
	closeBtn.textContent = '×';
	header.append(heading, closeBtn);
	const body = document.createElement('div');
	body.className = 'advanced-create__picker-body';
	const alert = document.createElement('p');
	alert.className = 'advanced-create__media-error';
	alert.hidden = true;
	panel.append(header, body, alert);
	overlay.append(panel);

	function onKey(event) {
		if (event.key !== 'Escape' || overlay.hidden) return;
		event.preventDefault();
		event.stopPropagation();
		close();
	}

	function show() {
		document.body.append(overlay);
		overlay.hidden = false;
		overlay.classList.add('open');
		overlay.setAttribute('aria-hidden', 'false');
		document.addEventListener('keydown', onKey, true);
	}

	function close() {
		document.removeEventListener('keydown', onKey, true);
		overlay.classList.remove('open');
		overlay.hidden = true;
		overlay.setAttribute('aria-hidden', 'true');
	}

	closeBtn.addEventListener('click', close);
	overlay.addEventListener('click', (event) => {
		if (event.target === overlay) close();
	});
	panel.addEventListener('click', (event) => event.stopPropagation());

	function setError(message) {
		alert.textContent = message || '';
		alert.hidden = !message;
	}

	return {
		overlay,
		body,
		setError,
		open() {
			setError('');
			show();
		},
		close,
		destroy() {
			close();
			overlay.remove();
		},
	};
}

function bindValue(root, hidden, apply) {
	Object.defineProperty(root, 'value', {
		get() { return hidden.value; },
		set(next) { apply(String(next ?? '').trim(), false); },
	});
}

function addMark() {
	const mark = document.createElement('span');
	mark.className = 'advanced-create__media-add-mark';
	mark.setAttribute('aria-hidden', 'true');
	mark.textContent = '+';
	return mark;
}

function addPhrase(kind) {
	if (kind === 'image') return 'Add an image';
	if (kind === 'video') return 'Add a video';
	if (kind === 'audio') return 'Add audio';
	return 'Add ' + (kind || 'file');
}

function chooseButton(phrase) {
	const choose = document.createElement('button');
	choose.type = 'button';
	choose.className = 'advanced-create__media-choose';
	choose.setAttribute('aria-label', phrase);
	const chooseLabel = document.createElement('span');
	chooseLabel.textContent = phrase;
	choose.append(chooseLabel, addMark());
	return { choose, chooseLabel };
}

function removeButton(name) {
	const remove = document.createElement('button');
	remove.type = 'button';
	remove.className = 'advanced-create__media-remove';
	remove.setAttribute('aria-label', 'Remove ' + name);
	const mark = document.createElement('span');
	mark.className = 'advanced-create__media-add-mark';
	mark.setAttribute('aria-hidden', 'true');
	mark.textContent = '×';
	remove.append(mark);
	return remove;
}

function acceptsMany(field) {
	return (field?.argument || field?.key) === 'input_images';
}

export function mountImageControl(field) {
	const many = acceptsMany(field);
	const root = document.createElement('div');
	root.holdsMany = many;
	root.className = 'advanced-create__media';
	root.setAttribute('data-advanced-create-media', '');
	root.setAttribute('data-media-kind', 'image');
	root.classList.add('is-empty');
	const hidden = document.createElement('input');
	hidden.type = 'hidden';
	hidden.name = field?.key || 'input_images';
	const phrase = addPhrase('image');
	const { choose, chooseLabel } = chooseButton(phrase);
	const list = document.createElement('div');
	list.className = 'advanced-create__media-list';
	const error = document.createElement('p');
	error.className = 'advanced-create__media-error';
	error.setAttribute('role', 'status');
	error.hidden = true;
	root.append(hidden, list, choose, error);

	const shell = mountShell('Image');
	const row = document.createElement('div');
	row.className = 'advanced-create__picker-row';
	const file = document.createElement('input');
	file.type = 'file';
	file.accept = 'image/*';
	file.hidden = true;
	const add = document.createElement('button');
	add.type = 'button';
	add.className = 'advanced-create__picker-add';
	add.setAttribute('aria-label', 'Choose image file');
	add.textContent = '+';
	const input = document.createElement('input');
	input.type = 'text';
	input.className = 'advanced-create__picker-input';
	input.placeholder = 'Paste image or enter URL';
	input.setAttribute('aria-label', 'Paste image or enter image URL');
	const send = document.createElement('button');
	send.type = 'button';
	send.className = 'advanced-create__picker-send';
	send.textContent = 'Use';
	send.hidden = true;
	row.append(add, input, send, file);
	const hint = document.createElement('p');
	hint.className = 'advanced-create__picker-hint';
	hint.textContent = 'Use + to upload, paste an image, or enter an image URL.';
	shell.body.append(row, hint);

	function showError(message) {
		error.textContent = message || '';
		error.hidden = !message;
	}

	function setBusy(busy) {
		root.uploading = Boolean(busy);
		if (busy) root.setAttribute('aria-busy', 'true');
		else root.removeAttribute('aria-busy');
		chooseLabel.textContent = busy ? 'Uploading…' : phrase;
		choose.disabled = busy;
		for (const button of list.querySelectorAll('button')) button.disabled = busy;
	}

	let items = [];

	function render(notify) {
		hidden.value = items[0] || '';
		root.extraImages = items.slice(1);
		root.classList.toggle('is-empty', items.length === 0);
		choose.hidden = !many && items.length > 0;
		list.replaceChildren();
		items.forEach((url, index) => {
			const row = document.createElement('div');
			row.className = 'advanced-create__media-selected';
			const open = document.createElement('button');
			open.type = 'button';
			open.className = 'advanced-create__media-thumb-open';
			open.setAttribute('aria-label', 'Edit image');
			const thumb = document.createElement('img');
			thumb.className = 'advanced-create__media-thumb';
			thumb.alt = '';
			thumb.src = url;
			open.append(thumb);
			open.addEventListener('click', () => openEditor(index));
			const remove = removeButton('image');
			remove.addEventListener('click', () => {
				showError('');
				items = items.filter((_, itemIndex) => itemIndex !== index);
				if (!items.length) root.removedByUser = true;
				render(true);
			});
			row.append(open, remove);
			list.append(row);
		});
		if (notify) hidden.dispatchEvent(new Event('input', { bubbles: true }));
	}

	function setItems(next, notify) {
		const seen = new Set();
		items = [];
		for (const url of next) {
			const clean = String(url || '').trim();
			if (!clean || seen.has(clean)) continue;
			seen.add(clean);
			items.push(clean);
			if (!many) break;
		}
		render(notify);
	}

	function addUrl(url, notify) {
		const clean = String(url || '').trim();
		if (!clean || items.includes(clean)) return false;
		if (!many && items.length) return false;
		setItems([...items, clean], notify);
		return true;
	}

	function openEditor(index) {
		if (root.uploading) return;
		if (typeof root.openWorkspace === 'function') {
			if (root.imageModal) return;
			root.pendingFile = null;
			root.pendingUrl = '';
			root.editIndex = index;
			root.openWorkspace();
			return;
		}
		input.value = many && items.length ? '' : hidden.value;
		syncSend();
		showError('');
		shell.open();
		input.focus();
	}

	async function useFile(next) {
		if (!many && items.length) return false;
		if (!next || !String(next.type || '').startsWith('image/')) {
			showError('Choose an image file.');
			return null;
		}
		if (root.uploading) return null;
		showError('');
		if (typeof root.openWorkspace === 'function') {
			if (root.imageModal) return null;
			root.pendingFile = next;
			root.pendingUrl = '';
			root.editIndex = -1;
			root.openWorkspace();
			return true;
		}
		setBusy(true);
		shell.close();
		try {
			const added = addUrl(await uploadImageFile(next), true);
			if (added) return true;
			return !many && items.length ? false : null;
		} catch (err) {
			showError(err?.message || 'Upload failed.');
			return null;
		} finally {
			setBusy(false);
			file.value = '';
		}
	}

	function useUrl(raw) {
		const url = httpUrl(raw);
		if (!url) {
			shell.setError('Enter an image URL (http:// or https://).');
			return false;
		}
		if (!addUrl(url, true)) {
			shell.setError(many ? 'That image is already added.' : 'This model accepts one image.');
			return false;
		}
		showError('');
		shell.close();
		return true;
	}

	function syncSend() {
		const raw = input.value.trim();
		send.hidden = !raw;
		send.disabled = !httpUrl(raw);
	}

	add.addEventListener('click', () => file.click());
	input.addEventListener('input', syncSend);
	input.addEventListener('keydown', (event) => {
		if (event.key !== 'Enter') return;
		event.preventDefault();
		useUrl(input.value);
	});
	input.addEventListener('paste', (event) => {
		const items = event.clipboardData?.items;
		if (!items) return;
		for (const item of items) {
			if (!item.type.startsWith('image/')) continue;
			event.preventDefault();
			const pasted = item.getAsFile();
			if (pasted) useFile(pasted);
			return;
		}
	});
	send.addEventListener('click', () => useUrl(input.value));
	choose.addEventListener('click', () => openEditor(-1));
	bindValue(root, hidden, (url) => setItems(url ? [url, ...items.slice(1)] : [], false));
	root.setExtras = (urls) => {
		if (!many) return;
		setItems([items[0], ...(Array.isArray(urls) ? urls : [])], false);
	};
	root.acceptUrl = (raw) => {
		const url = httpUrl(absoluteUrl(raw));
		if (!url) return false;
		if (!many && items.length) return false;
		if (items.includes(url)) return false;
		showError('');
		if (typeof root.openWorkspace === 'function') {
			if (root.imageModal || root.uploading) return null;
			root.pendingFile = null;
			root.pendingUrl = url;
			root.editIndex = -1;
			root.openWorkspace();
			return true;
		}
		return addUrl(url, true);
	};
	root.imageAt = (index) => items[index] || '';
	root.commitImage = (url, index) => {
		const clean = String(url || '').trim();
		if (!clean) return false;
		if (index >= 0 && index < items.length) {
			const next = items.slice();
			next[index] = clean;
			setItems(next, true);
			return true;
		}
		return addUrl(clean, true);
	};
	root.setBusy = setBusy;
	root.acceptFile = useFile;
	file.multiple = many;
	file.addEventListener('change', () => {
		const files = [...(file.files || [])];
		file.value = '';
		void (async () => {
			for (const next of files) {
				const added = await useFile(next);
				if (added === false && !many) break;
			}
		})();
	});
	setItems([], false);
	root.mediaPicker = shell;
	return root;
}

export function mountAudioControl(field) {
	const root = document.createElement('div');
	root.className = 'advanced-create__media is-empty';
	root.setAttribute('data-advanced-create-media', '');
	root.setAttribute('data-media-kind', 'audio');
	const hidden = document.createElement('input');
	hidden.type = 'hidden';
	hidden.name = field?.key || 'input_audio_urls';
	const phrase = addPhrase('audio');
	const { choose, chooseLabel } = chooseButton(phrase);
	const selected = document.createElement('div');
	selected.className = 'advanced-create__media-selected';
	selected.hidden = true;
	const thumb = document.createElement('img');
	thumb.className = 'advanced-create__media-thumb';
	thumb.alt = '';
	thumb.hidden = true;
	const copy = document.createElement('span');
	copy.className = 'advanced-create__media-copy';
	const chip = document.createElement('button');
	chip.type = 'button';
	chip.className = 'advanced-create__audio-chip';
	const title = document.createElement('span');
	title.className = 'advanced-create__audio-title';
	const meta = document.createElement('span');
	meta.className = 'advanced-create__audio-meta';
	chip.append(title, meta);
	copy.append(chip);
	const remove = removeButton('audio');
	selected.append(thumb, copy, remove);
	const error = document.createElement('p');
	error.className = 'advanced-create__media-error';
	error.setAttribute('role', 'status');
	error.hidden = true;
	root.append(hidden, choose, selected, error);

	const shell = mountShell('Audio');
	const search = document.createElement('input');
	search.type = 'search';
	search.className = 'advanced-create__picker-input';
	search.placeholder = 'Search clips';
	search.setAttribute('aria-label', 'Search audio clips');
	const list = document.createElement('div');
	list.className = 'advanced-create__clip-list';
	list.setAttribute('role', 'listbox');
	list.setAttribute('aria-label', 'Audio clips');
	const urlToggle = document.createElement('button');
	urlToggle.type = 'button';
	urlToggle.className = 'advanced-create__clip-toggle';
	urlToggle.textContent = 'Paste URL instead';
	const urlPanel = document.createElement('div');
	urlPanel.className = 'advanced-create__picker-row';
	urlPanel.hidden = true;
	const urlInput = document.createElement('input');
	urlInput.type = 'text';
	urlInput.className = 'advanced-create__picker-input';
	urlInput.placeholder = 'Audio URL';
	urlInput.setAttribute('aria-label', 'Audio URL');
	const urlUse = document.createElement('button');
	urlUse.type = 'button';
	urlUse.className = 'advanced-create__picker-send';
	urlUse.textContent = 'Use';
	urlUse.disabled = true;
	urlPanel.append(urlInput, urlUse);
	shell.body.append(search, list, urlToggle, urlPanel);

	let clips = [];
	let label = 'Custom URL';
	let detail = 'Pasted link';

	function showError(message) {
		error.textContent = message || '';
		error.hidden = !message;
	}

	let thumbUrl = '';

	function apply(url, notify) {
		hidden.value = url;
		const on = Boolean(url);
		root.classList.toggle('is-empty', !on);
		choose.hidden = on;
		selected.hidden = !on;
		title.textContent = label;
		meta.textContent = detail;
		meta.hidden = !detail;
		thumb.hidden = !thumbUrl;
		if (thumbUrl) thumb.src = thumbUrl;
		else thumb.removeAttribute('src');
		if (notify) hidden.dispatchEvent(new Event('input', { bubbles: true }));
	}

	function selectUrl(raw, nextLabel, nextDetail) {
		const url = httpUrl(absoluteUrl(raw));
		if (!url) {
			shell.setError('Enter an audio URL (http:// or https://).');
			return;
		}
		label = nextLabel;
		detail = nextDetail;
		showError('');
		shell.close();
		apply(url, true);
	}

	function renderList() {
		const query = search.value.trim().toLowerCase();
		const rows = query ? clips.filter((clip) => String(clip.title || '').toLowerCase().includes(query)) : clips;
		list.replaceChildren();
		if (!rows.length) {
			const empty = document.createElement('p');
			empty.className = 'advanced-create__clip-empty';
			empty.textContent = clips.length ? 'No clips match your search.' : 'No clips yet. Paste an audio URL instead.';
			list.append(empty);
			return;
		}
		for (const clip of rows) {
			const button = document.createElement('button');
			button.type = 'button';
			button.className = 'advanced-create__clip';
			button.setAttribute('role', 'option');
			const name = document.createElement('span');
			name.className = 'advanced-create__audio-title';
			name.textContent = String(clip.title || '').trim() || `Clip #${clip.id}`;
			const info = document.createElement('span');
			info.className = 'advanced-create__audio-meta';
			info.textContent = [clipDuration(clip.duration_sec), String(clip.source_type || '').replace(/_/g, ' ')].filter(Boolean).join(' · ');
			info.hidden = !info.textContent;
			button.append(name, info);
			button.addEventListener('click', () => selectUrl(clip.audio_url, name.textContent, info.textContent));
			list.append(button);
		}
	}

	async function loadClips() {
		list.textContent = 'Loading clips…';
		try {
			const params = new URLSearchParams({ limit: '100', offset: '0', sort: 'last_used_at' });
			const response = await fetch(`/api/audio-clips?${params}`, { credentials: 'include' });
			const data = await response.json().catch(() => ({}));
			if (!response.ok) throw new Error(data.message || data.error || 'Could not load clips.');
			clips = Array.isArray(data.items) ? data.items : [];
			renderList();
		} catch (err) {
			list.textContent = '';
			shell.setError(err?.message || 'Could not load clips.');
		}
	}

	search.addEventListener('input', () => {
		if (clips.length) renderList();
	});
	urlToggle.addEventListener('click', () => {
		urlPanel.hidden = !urlPanel.hidden;
		urlToggle.textContent = urlPanel.hidden ? 'Paste URL instead' : 'Hide URL';
		if (!urlPanel.hidden) urlInput.focus();
	});
	urlInput.addEventListener('input', () => {
		urlUse.disabled = !httpUrl(urlInput.value);
	});
	urlUse.addEventListener('click', () => selectUrl(urlInput.value, 'Custom URL', 'Pasted link'));
	urlInput.addEventListener('keydown', (event) => {
		if (event.key !== 'Enter' || urlUse.disabled) return;
		event.preventDefault();
		selectUrl(urlInput.value, 'Custom URL', 'Pasted link');
	});
	function open() {
		showError('');
		shell.open();
		search.focus();
		loadClips();
	}
	choose.addEventListener('click', open);
	chip.addEventListener('click', open);
	remove.addEventListener('click', () => {
		label = 'Custom URL';
		detail = '';
		thumbUrl = '';
		showError('');
		apply('', true);
	});
	bindValue(root, hidden, (url) => {
		if (!url) {
			label = 'Custom URL';
			detail = '';
			thumbUrl = '';
			apply('', false);
			return;
		}
		label = 'Custom URL';
		detail = 'Pasted link';
		apply(url, false);
	});
	root.mediaSnapshot = () => ({
		url: hidden.value,
		title: hidden.value ? label : '',
		detail: hidden.value ? detail : '',
		thumbUrl: hidden.value ? thumbUrl : '',
	});
	root.restoreClip = (clip) => {
		if (!clip?.url) return;
		label = clip.title || 'Custom URL';
		detail = clip.detail || '';
		thumbUrl = clip.thumbUrl || '';
		apply(clip.url, false);
	};
	root.acceptClip = (clip) => {
		if (hidden.value) return false;
		const url = httpUrl(absoluteUrl(clip?.audioUrl || clip?.url));
		if (!url) return false;
		label = clip?.title || 'Audio clip';
		detail = clip?.detail || (clipDuration(clip?.durationSec) ? clipDuration(clip.durationSec) : 'Audio clip');
		thumbUrl = String(clip?.thumbUrl || '').trim();
		showError('');
		apply(url, true);
		return true;
	};
	root.acceptFile = async (file) => {
		if (hidden.value) return false;
		if (!file || !String(file.type || '').startsWith('audio/')) {
			showError('Choose an audio file.');
			return null;
		}
		if (root.uploading) return null;
		root.uploading = true;
		chooseLabel.textContent = 'Uploading…';
		choose.disabled = true;
		showError('');
		try {
			const uploaded = await uploadChatFile(file);
			return root.acceptClip({ audioUrl: uploaded.url, title: file.name || 'Audio', detail: 'Uploaded file' });
		} catch (err) {
			showError(err?.message || 'Upload failed.');
			return null;
		} finally {
			chooseLabel.textContent = phrase;
			root.uploading = false;
			choose.disabled = false;
		}
	};
	root.mediaPicker = shell;
	return root;
}

export function mountVideoControl(field) {
	const root = document.createElement('div');
	root.className = 'advanced-create__media is-empty';
	root.setAttribute('data-advanced-create-media', '');
	root.setAttribute('data-media-kind', 'video');
	const hidden = document.createElement('input');
	hidden.type = 'hidden';
	hidden.name = field?.key || 'input_video_urls';
	const phrase = addPhrase('video');
	const { choose, chooseLabel } = chooseButton(phrase);
	const selected = document.createElement('div');
	selected.className = 'advanced-create__media-selected';
	selected.hidden = true;
	const open = document.createElement('button');
	open.type = 'button';
	open.className = 'advanced-create__import-summary';
	const frame = document.createElement('span');
	frame.className = 'advanced-create__import-summary-frame';
	frame.hidden = true;
	const copy = document.createElement('span');
	copy.className = 'advanced-create__media-copy';
	const title = document.createElement('span');
	title.className = 'advanced-create__audio-title';
	const kindLabel = document.createElement('span');
	kindLabel.className = 'advanced-create__audio-meta';
	kindLabel.textContent = 'Video';
	const measure = document.createElement('span');
	measure.className = 'advanced-create__audio-meta advanced-create__import-measure';
	copy.append(title, kindLabel, measure);
	open.append(frame, copy);
	const remove = removeButton('video');
	selected.append(open, remove);
	const error = document.createElement('p');
	error.className = 'advanced-create__media-error';
	error.setAttribute('role', 'status');
	error.hidden = true;
	root.append(hidden, choose, selected, error);

	const shell = mountShell('Video');
	const row = document.createElement('div');
	row.className = 'advanced-create__picker-row';
	const input = document.createElement('input');
	input.type = 'text';
	input.className = 'advanced-create__picker-input';
	input.placeholder = 'Video URL';
	input.setAttribute('aria-label', 'Video URL');
	const send = document.createElement('button');
	send.type = 'button';
	send.className = 'advanced-create__picker-send';
	send.textContent = 'Use';
	send.disabled = true;
	row.append(input, send);
	shell.body.append(row);

	let caption = 'Video';
	let staged = null;

	function showError(message) {
		error.textContent = message || '';
		error.hidden = !message;
	}

	function friendlyDuration(seconds) {
		const total = Number(seconds);
		if (!Number.isFinite(total) || total <= 0) return '';
		if (total < 60) {
			const rounded = Math.round(total * 10) / 10;
			const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
			return `${text}s`;
		}
		const whole = Math.round(total);
		const minutes = Math.floor(whole / 60);
		const rem = whole % 60;
		return rem > 0 ? `${minutes}m ${rem}s` : `${minutes}m`;
	}

	function selectionKey(item) {
		if (!item) return '';
		const fileKey = item.file ? `${item.file.name}:${item.file.size}:${item.file.lastModified}` : (item.url || '');
		return [fileKey, item.start, item.end, item.panX, item.panY, item.ratio].join('|');
	}

	function occupied() {
		return Boolean(staged || (hidden.value && hidden.value !== 'staged'));
	}

	function paint(notify) {
		const on = Boolean(staged || hidden.value);
		root.classList.toggle('is-empty', !on);
		choose.hidden = on;
		selected.hidden = !on;
		title.textContent = staged?.name || caption || 'Video';
		const length = staged ? Math.max(0, Number(staged.end) - Number(staged.start)) : 0;
		const ratio = staged?.ratio || '';
		measure.textContent = [ratio, friendlyDuration(length)].filter(Boolean).join(' · ');
		measure.hidden = !measure.textContent;
		open.setAttribute('aria-label', `Edit ${title.textContent}`);
		showFrame(staged);
		if (notify) hidden.dispatchEvent(new Event('input', { bubbles: true }));
	}

	function showFrame(item) {
		frame.replaceChildren();
		const poster = item?.poster || '';
		const source = item?.previewUrl || item?.url || '';
		if (!item || (!poster && !source && !item.file)) {
			frame.hidden = true;
			return;
		}
		frame.hidden = false;
		const thumb = document.createElement(poster ? 'img' : 'video');
		thumb.className = 'advanced-create__import-summary-photo';
		thumb.style.objectPosition = `${item.panX ?? 50}% ${item.panY ?? 50}%`;
		if (poster) {
			thumb.alt = '';
			thumb.src = poster;
		} else {
			thumb.muted = true;
			thumb.playsInline = true;
			thumb.preload = 'metadata';
			thumb.src = source || item.previewUrl;
			const time = Number(item.frameTime ?? item.frame) || Number(item.start) || 0;
			thumb.addEventListener('loadeddata', () => {
				try { thumb.currentTime = time; } catch { /* The still is optional. */ }
			});
		}
		frame.append(thumb);
	}

	function apply(url, notify) {
		hidden.value = url;
		if (!url) staged = null;
		paint(notify);
	}

	function stageSelection(next, notify) {
		const start = Number(next?.start) || 0;
		const end = Number(next?.end);
		staged = {
			file: next?.file || null,
			url: String(next?.url || '').trim(),
			name: String(next?.name || next?.title || 'Video').trim() || 'Video',
			start,
			end: Number.isFinite(end) && end > start ? end : start,
			panX: next?.panX ?? 50,
			panY: next?.panY ?? 50,
			ratio: next?.ratio || '1:1',
			sourceDuration: Number(next?.sourceDuration || next?.duration) || 0,
			poster: next?.poster || '',
			previewUrl: next?.previewUrl || '',
			frameTime: Number(next?.frame) || Number(next?.start) || 0,
			width: Number(next?.width) || 0,
			height: Number(next?.height) || 0,
			preparedUrl: next?.preparedUrl || '',
			preparedKey: next?.preparedKey || '',
		};
		caption = staged.name;
		hidden.value = staged.preparedUrl || 'staged';
		showError('');
		paint(notify);
	}

	function useUrl(raw, nextCaption, poster) {
		const url = httpUrl(absoluteUrl(raw));
		if (!url) {
			shell.setError('Enter a video URL (http:// or https://).');
			return false;
		}
		if (occupied()) return false;
		caption = nextCaption || 'Video';
		showError('');
		shell.close();
		if (typeof root.openWorkspace === 'function') {
			root.pendingUrl = url;
			root.pendingName = caption;
			root.pendingPoster = typeof poster === 'string' ? poster : '';
			root.openWorkspace();
			return true;
		}
		apply(url, true);
		return true;
	}

	function openChooser() {
		if (typeof root.openWorkspace === 'function') {
			root.openWorkspace();
			return;
		}
		input.value = '';
		send.disabled = true;
		showError('');
		shell.open();
		input.focus();
	}

	input.addEventListener('input', () => {
		send.disabled = !httpUrl(input.value);
	});
	input.addEventListener('keydown', (event) => {
		if (event.key !== 'Enter' || send.disabled) return;
		event.preventDefault();
		useUrl(input.value);
	});
	send.addEventListener('click', () => useUrl(input.value));
	choose.addEventListener('click', openChooser);
	open.addEventListener('click', openChooser);
	remove.addEventListener('click', () => {
		caption = 'Video';
		staged = null;
		showError('');
		apply('', true);
	});
	bindValue(root, hidden, (url) => {
		if (!url || url === 'staged') {
			if (!staged) apply('', false);
			return;
		}
		if (staged?.preparedUrl === url || staged?.url === url) {
			paint(false);
			return;
		}
		caption = 'Video';
		stageSelection({ url, name: caption, ratio: '1:1', start: 0, end: 0 }, false);
	});
	root.mediaSnapshot = () => {
		if (!staged) return { url: hidden.value && hidden.value !== 'staged' ? hidden.value : '', title: hidden.value ? caption : '' };
		return {
			url: staged.url,
			title: staged.name,
			file: staged.file,
			name: staged.name,
			start: staged.start,
			end: staged.end,
			panX: staged.panX,
			panY: staged.panY,
			ratio: staged.ratio,
			sourceDuration: staged.sourceDuration,
			duration: staged.sourceDuration,
			poster: staged.poster,
			previewUrl: staged.previewUrl,
			frame: staged.frameTime,
			width: staged.width,
			height: staged.height,
			preparedUrl: staged.preparedUrl,
			preparedKey: staged.preparedKey,
		};
	};
	root.restoreClip = (clip) => {
		if (!clip) return;
		if (clip.file || clip.preparedUrl || clip.poster || clip.start != null) {
			stageSelection(clip, false);
			return;
		}
		if (!clip.url) return;
		caption = clip.title || 'Video';
		stageSelection({ url: clip.url, name: caption, ratio: '1:1', start: 0, end: 0 }, false);
	};
	root.stageSelection = (next) => stageSelection(next, true);
	root.stagedSelection = () => staged;
	root.preparedMatches = () => Boolean(
		staged?.preparedUrl &&
		/^https:\/\//i.test(staged.preparedUrl) &&
		staged.preparedKey === selectionKey(staged)
	);
	root.fitWindow = (duration) => {
		if (!staged || !(staged.sourceDuration > 0)) return null;
		const wanted = Number(duration);
		if (!(wanted > 0)) return null;
		const budget = staged.width > 0 && staged.height > 0 ? maxImportSpan(staged.width, staged.height, staged.ratio || '1:1') : wanted;
		const length = Math.min(wanted, staged.sourceDuration, budget);
		let start = Number(staged.start) || 0;
		if (start + length > staged.sourceDuration + 0.001) start = Math.max(0, staged.sourceDuration - length);
		const end = start + length;
		const moved = Math.abs(start - staged.start) > 0.001 || Math.abs(end - staged.end) > 0.001;
		staged.start = start;
		staged.end = end;
		if (moved) {
			staged.preparedUrl = '';
			staged.preparedKey = '';
			hidden.value = 'staged';
		}
		paint(false);
		return length + 0.05 < wanted ? length : null;
	};
	root.usePrepared = (url, duration) => {
		if (!staged || !url) return;
		const length = Number(duration);
		if (Number.isFinite(length) && length > 0) staged.end = staged.start + length;
		staged.preparedUrl = url;
		staged.preparedKey = selectionKey(staged);
		hidden.value = url;
		paint(false);
	};
	root.acceptUrl = (raw, nextCaption) => useUrl(raw, nextCaption);
	root.acceptFile = async (file) => {
		if (occupied()) return false;
		if (!file || !String(file.type || '').startsWith('video/')) {
			showError('Choose a video file.');
			return null;
		}
		if (typeof root.openWorkspace === 'function') {
			root.pendingFile = file;
			root.pendingName = file.name || 'Video';
			showError('');
			root.openWorkspace();
			return true;
		}
		if (root.uploading) return null;
		root.uploading = true;
		chooseLabel.textContent = 'Uploading…';
		choose.disabled = true;
		showError('');
		try {
			const uploaded = await uploadChatFile(file);
			return useUrl(uploaded.url, file.name || 'Video');
		} catch (err) {
			showError(err?.message || 'Upload failed.');
			return null;
		} finally {
			chooseLabel.textContent = phrase;
			root.uploading = false;
			choose.disabled = false;
		}
	};
	root.mediaPicker = shell;
	return root;
}
