import { closestAspectRatioPreset, dimensionsMatchAspectRatio } from '../../shared.js';
import { readImageUrlDimensions, readRasterFileDimensions } from '../../providers/create/transport.js';
import { createModalDismissButton } from '../../shared/modalDismiss.js';
import { iconMarkup } from '../Icon/Icon.js';
import { mountField } from './fields.js';
import { wrongImportMessage } from '../../shared/importPaste.js';
import { createPasteChoice } from './pasteTarget.js';

const RATIOS = ['1:1', '4:5', '9:16', '16:9'];
const IMAGE_ACCEPT = 'image/png,image/jpeg,image/gif,image/webp,image/avif,image/bmp,image/heic,image/heif,.png,.jpg,.jpeg,.gif,.webp,.avif,.bmp,.heic,.heif';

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

function nameFromUrl(url) {
	try {
		const parsed = new URL(url);
		const last = decodeURIComponent(parsed.pathname.split('/').filter(Boolean).pop() || '');
		return last || parsed.hostname;
	} catch {
		return 'Image';
	}
}

function clampUnit(value) {
	const number = Number(value);
	if (!Number.isFinite(number)) return 50;
	return Math.min(100, Math.max(0, number));
}

/**
 * Add-image workspace. With no picture, the frame holds the picker.
 * After a picture is chosen, the frame covers the aspect ratio and the picture can be dragged along the side that overflows.
 * @param {{ initial?: object, ratio?: string, onAttach: (image: object) => void, onClose?: () => void }} options
 */
export function openImportImageModal({ initial = null, ratio = '', onAttach, onClose } = {}) {
	const dialog = document.createElement('dialog');
	dialog.className = 'app-dialog advanced-create-import-image';
	dialog.setAttribute('data-import-image-dialog', '');
	const titleId = `import-image-title-${Math.random().toString(36).slice(2, 8)}`;
	dialog.setAttribute('aria-labelledby', titleId);

	const header = document.createElement('header');
	header.className = 'app-dialog__header';
	const title = document.createElement('h2');
	title.id = titleId;
	title.className = 'app-dialog__title';
	title.textContent = 'Add image';
	header.append(title, createModalDismissButton());

	const body = document.createElement('div');
	body.className = 'app-dialog__body';
	const frame = document.createElement('div');
	frame.className = 'advanced-create-import-image__frame';
	const picker = document.createElement('div');
	picker.className = 'advanced-create-import-image__picker';
	picker.setAttribute('data-import-image-pane', '');
	const file = document.createElement('input');
	file.type = 'file';
	file.accept = IMAGE_ACCEPT;
	file.hidden = true;
	const mark = document.createElement('span');
	mark.className = 'advanced-create-import-image__mark';
	mark.setAttribute('aria-hidden', 'true');
	mark.innerHTML = iconMarkup('picture');
	const intro = document.createElement('p');
	intro.className = 'advanced-create-import-image__intro';
	intro.append('Paste image, image url, or ');
	const browse = document.createElement('button');
	browse.type = 'button';
	browse.className = 'advanced-create-import-image__browse';
	browse.textContent = 'browse';
	intro.append(browse, '.');
	const pasteChoice = createPasteChoice({
		label: 'Paste image, image url',
		placeholder: 'Paste image, image url',
		onText(value) { takeUrl(value); },
		onImageSrc(file) { takeFile(file, 'paste'); },
		onBrowse() { openFileChooser(); },
	});
	const block = document.createElement('p');
	block.className = 'advanced-create-import-block';
	block.setAttribute('role', 'alert');
	block.hidden = true;
	const dismiss = document.createElement('button');
	dismiss.type = 'button';
	dismiss.className = 'btn-outlined advanced-create-import-dismiss';
	dismiss.textContent = 'Dismiss';
	dismiss.hidden = true;
	picker.append(mark, intro, pasteChoice, block, dismiss, file);
	const photo = document.createElement('img');
	photo.className = 'advanced-create-import-image__photo';
	photo.alt = '';
	photo.draggable = false;
	const clear = document.createElement('button');
	clear.type = 'button';
	clear.className = 'advanced-create-import-image__clear';
	clear.setAttribute('aria-label', 'Remove image');
	clear.innerHTML = iconMarkup('trash');
	frame.append(picker, photo, clear);
	const stage = document.createElement('div');
	stage.className = 'advanced-create-import-image__stage';
	stage.append(frame);
	const error = document.createElement('p');
	error.className = 'advanced-create__media-error';
	error.setAttribute('role', 'alert');
	error.hidden = true;
	const note = document.createElement('p');
	note.className = 'advanced-create-import-image__note';
	note.setAttribute('role', 'status');
	note.hidden = true;

	const chosenRatio = RATIOS.includes(ratio) ? ratio : (RATIOS.includes(initial?.ratio) ? initial.ratio : '1:1');
	const fresh = !initial || initial.fresh === true;
	const startingRatio = chosenRatio;
	const aspectField = mountField({
		key: 'aspect_ratio',
		label: 'Aspect ratio',
		options: RATIOS.map((value) => ({ label: value, value })),
	}, startingRatio);
	const aspect = aspectField.querySelector('.advanced-create__aspect');
	aspectField.querySelector('.advanced-create__label')?.remove();
	aspect.removeAttribute('aria-labelledby');
	aspect.setAttribute('aria-label', 'Aspect ratio');
	const controls = document.createElement('div');
	controls.className = 'advanced-create-import-image__controls';
	controls.append(aspectField);
	body.append(stage, error, note, controls);

	const footer = document.createElement('footer');
	footer.className = 'app-dialog__footer';
	const cancel = document.createElement('a');
	cancel.href = '#';
	cancel.className = 'publish-cancel-link';
	cancel.textContent = 'Cancel';
	const attach = document.createElement('button');
	attach.type = 'button';
	attach.className = 'btn-primary';
	attach.textContent = fresh ? 'Attach' : 'Update';
	attach.disabled = true;
	footer.append(cancel, attach);
	dialog.append(header, body, footer);

	let image = null;
	let ratioTouched = RATIOS.includes(ratio) || RATIOS.includes(initial?.ratio);
	let panX = clampUnit(initial?.panX ?? 50);
	let panY = clampUnit(initial?.panY ?? 50);
	let busy = false;
	let closed = false;
	let blockMessage = '';
	let drag = null;

	function setError(message) {
		error.textContent = message || '';
		error.hidden = !message;
	}

	function revokePreview() {
		if (image?.previewUrl?.startsWith('blob:')) URL.revokeObjectURL(image.previewUrl);
	}

	function placed() {
		const fw = frame.clientWidth;
		const fh = frame.clientHeight;
		const iw = photo.naturalWidth || image?.width || 0;
		const ih = photo.naturalHeight || image?.height || 0;
		if (!fw || !fh || !iw || !ih) return null;
		const cover = Math.max(fw / iw, fh / ih);
		const dw = iw * cover;
		const dh = ih * cover;
		return { dw, dh, maxX: Math.max(0, dw - fw), maxY: Math.max(0, dh - fh) };
	}

	function placePhoto() {
		if (!image) return;
		const box = placed();
		if (!box) return;
		panX = clampUnit(panX);
		panY = clampUnit(panY);
		photo.style.width = `${box.dw}px`;
		photo.style.height = `${box.dh}px`;
		photo.style.left = `${-panX / 100 * box.maxX}px`;
		photo.style.top = `${-panY / 100 * box.maxY}px`;
	}

	function paint() {
		const ratio = aspect.value || '1:1';
		const [frameW, frameH] = ratio.split(':').map(Number);
		frame.style.setProperty('--frame-w', String(frameW || 1));
		frame.style.setProperty('--frame-h', String(frameH || 1));
		const picked = Boolean(image);
		const matched = picked && image.width && image.height ? dimensionsMatchAspectRatio(image.width, image.height, ratio) : null;
		const fits = matched === true;
		if (fits) {
			panX = 50;
			panY = 50;
		}
		dialog.classList.toggle('has-image', picked);
		dialog.classList.toggle('is-blocked', Boolean(blockMessage));
		frame.classList.toggle('is-exact', fits);
		picker.hidden = picked;
		intro.hidden = Boolean(blockMessage);
		pasteChoice.hidden = Boolean(blockMessage);
		if (picked || blockMessage) pasteChoice.pasteField.clearPaste();
		block.hidden = !blockMessage;
		block.textContent = blockMessage;
		dismiss.hidden = !blockMessage;
		photo.hidden = !picked;
		clear.hidden = !picked;
		if (picked) photo.src = image.previewUrl;
		else photo.removeAttribute('src');
		const message = matched === false ? `This image does not match ${ratio}.` : '';
		note.hidden = !message;
		note.textContent = message;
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
		attach.textContent = fresh ? 'Attach' : 'Update';
		attach.disabled = busy || !picked || imageUnchanged();
		requestAnimationFrame(placePhoto);
	}

	function imageUnchanged() {
		if (fresh || !initial || !image) return false;
		const sameSource = image.file ? image.file === initial.file : image.previewUrl === initial.url;
		const ratio = aspect.value || '1:1';
		const savedRatio = RATIOS.includes(initial.ratio) ? initial.ratio : '1:1';
		return sameSource
			&& ratio === savedRatio
			&& Math.round(clampUnit(panX) * 1000) === Math.round(clampUnit(initial.panX ?? 50) * 1000)
			&& Math.round(clampUnit(panY) * 1000) === Math.round(clampUnit(initial.panY ?? 50) * 1000);
	}

	function rememberSize(width, height, token) {
		if (!image || image.previewUrl !== token || !width || !height) return;
		image.width = width;
		image.height = height;
		if (!ratioTouched) aspect.value = closestAspectRatioPreset(width, height);
		paint();
	}

	function isSvg(file) {
		const type = String(file?.type || '').toLowerCase();
		const name = String(file?.name || '').toLowerCase();
		return type === 'image/svg+xml' || name.endsWith('.svg');
	}

	function takeFile(next, origin) {
		if (busy) return;
		if (!next || isSvg(next) || !String(next.type || '').startsWith('image/')) {
			setError('Choose an image file.');
			return;
		}
		setError('');
		blockMessage = '';
		revokePreview();
		const previewUrl = URL.createObjectURL(next);
		image = {
			file: next,
			previewUrl,
			name: next.name || (origin === 'paste' ? 'Pasted image' : 'Image'),
			origin,
			mime: next.type || '',
			width: 0,
			height: 0,
		};
		panX = 50;
		panY = 50;
		paint();
		void readRasterFileDimensions(next).then((size) => rememberSize(size?.width, size?.height, previewUrl));
	}

	function showBlock(message) {
		blockMessage = message;
		setError('');
		revokePreview();
		image = null;
		panX = 50;
		panY = 50;
		paint();
	}

	function takeUrl(raw) {
		if (busy) return;
		const blocked = wrongImportMessage('image', raw);
		if (blocked) {
			showBlock(blocked);
			return;
		}
		const url = httpUrl(raw);
		if (!url) {
			setError('Enter an image URL (http:// or https://).');
			return;
		}
		setError('');
		blockMessage = '';
		revokePreview();
		image = {
			file: null,
			previewUrl: url,
			name: nameFromUrl(url),
			origin: 'link',
			mime: '',
			width: 0,
			height: 0,
		};
		panX = 50;
		panY = 50;
		paint();
		void readImageUrlDimensions(url).then((size) => {
			if (closed || !image || image.previewUrl !== url) return;
			if (!size?.width || !size?.height) {
				showBlock("Can't import that link here.");
				return;
			}
			rememberSize(size.width, size.height, url);
		});
	}

	function clearImage() {
		if (busy) return;
		setError('');
		revokePreview();
		image = null;
		panX = 50;
		panY = 50;
		paint();
	}

	function close() {
		if (closed) return;
		closed = true;
		revokePreview();
		if (dialog.open && typeof dialog.close === 'function') dialog.close();
		dialog.remove();
		onClose?.();
	}

	function commit() {
		if (!image || busy || imageUnchanged()) return;
		const attached = {
			url: image.previewUrl,
			file: image.file,
			name: image.name,
			origin: image.origin,
			mime: image.mime,
			width: image.width,
			height: image.height,
			ratio: aspect.value || '1:1',
			panX,
			panY,
		};
		image = null;
		onAttach?.(attached);
		close();
	}

	function pastedImage(event) {
		const items = event.clipboardData?.items;
		if (items) {
			for (const item of items) {
				if (!String(item.type || '').startsWith('image/')) continue;
				const pasted = item.getAsFile();
				if (pasted) return pasted;
			}
		}
		return Array.from(event.clipboardData?.files || []).find((item) => String(item.type || '').startsWith('image/')) || null;
	}

	function onPaste(event) {
		const pasted = pastedImage(event);
		if (pasted) {
			event.preventDefault();
			takeFile(pasted, 'paste');
			return;
		}
		const text = event.clipboardData?.getData('text') || '';
		if (httpUrl(text)) {
			event.preventDefault();
			takeUrl(text);
		}
	}

	let fileChooser = false;
	function openFileChooser() {
		fileChooser = true;
		file.click();
		window.addEventListener('focus', function releaseChooser() {
			window.removeEventListener('focus', releaseChooser);
			setTimeout(() => { fileChooser = false; }, 300);
		});
	}
	browse.addEventListener('click', openFileChooser);
	file.addEventListener('cancel', (event) => {
		event.stopPropagation();
	});
	file.addEventListener('change', () => {
		fileChooser = false;
		const next = file.files?.[0];
		file.value = '';
		if (next) takeFile(next, 'device');
	});
	dialog.addEventListener('paste', onPaste);
	frame.addEventListener('dragover', (event) => {
		const types = Array.from(event.dataTransfer?.types || []);
		if (!types.includes('Files')) return;
		event.preventDefault();
		frame.classList.add('is-file-over');
	});
	frame.addEventListener('dragleave', () => frame.classList.remove('is-file-over'));
	frame.addEventListener('drop', (event) => {
		const next = Array.from(event.dataTransfer?.files || []).find((item) => String(item.type || '').startsWith('image/'));
		frame.classList.remove('is-file-over');
		if (!next) return;
		event.preventDefault();
		takeFile(next, 'device');
	});
	clear.addEventListener('click', clearImage);
	dismiss.addEventListener('click', () => {
		blockMessage = '';
		paint();
	});
	aspectField.addEventListener('input', () => {
		ratioTouched = true;
		setError('');
		paint();
	});
	photo.addEventListener('load', placePhoto);
	frame.addEventListener('pointerdown', (event) => {
		if (!image || event.button !== 0 || frame.classList.contains('is-exact')) return;
		if (event.target.closest('.advanced-create-import-image__clear')) return;
		event.preventDefault();
		if (frame.setPointerCapture) frame.setPointerCapture(event.pointerId);
		drag = { x: event.clientX, y: event.clientY, panX, panY };
	});
	frame.addEventListener('pointermove', (event) => {
		if (!drag || !frame.hasPointerCapture?.(event.pointerId)) return;
		const box = placed();
		if (!box) return;
		if (box.maxX) panX = clampUnit(drag.panX - ((event.clientX - drag.x) / box.maxX) * 100);
		if (box.maxY) panY = clampUnit(drag.panY - ((event.clientY - drag.y) / box.maxY) * 100);
		setError('');
		placePhoto();
	});
	const endDrag = (event) => {
		if (!drag) return;
		drag = null;
		if (frame.hasPointerCapture?.(event.pointerId)) frame.releasePointerCapture(event.pointerId);
	};
	frame.addEventListener('pointerup', endDrag);
	frame.addEventListener('pointercancel', endDrag);
	header.querySelector('.modal-dismiss').addEventListener('click', close);
	cancel.addEventListener('click', (event) => {
		event.preventDefault();
		close();
	});
	attach.addEventListener('click', () => { void commit(); });
	let pressedBackdrop = false;
	dialog.addEventListener('pointerdown', (event) => {
		pressedBackdrop = event.target === dialog;
	});
	dialog.addEventListener('click', (event) => {
		if (event.target === dialog && pressedBackdrop) close();
		pressedBackdrop = false;
	});
	dialog.addEventListener('cancel', (event) => {
		event.preventDefault();
		if (fileChooser) {
			fileChooser = false;
			return;
		}
		close();
	});

	if (initial?.file instanceof File || initial?.url) {
		const file = initial.file instanceof File ? initial.file : null;
		const previewUrl = file ? URL.createObjectURL(file) : initial.url;
		image = {
			file,
			previewUrl,
			name: initial.name || (file ? file.name : nameFromUrl(initial.url)),
			origin: initial.origin || (file ? 'device' : 'link'),
			mime: initial.mime || file?.type || '',
			width: initial.width || 0,
			height: initial.height || 0,
		};
		if (!image.width || !image.height) {
			const read = file ? readRasterFileDimensions(file) : readImageUrlDimensions(previewUrl);
			void read.then((size) => rememberSize(size?.width, size?.height, previewUrl));
		}
	}

	document.body.append(dialog);
	paint();
	if (typeof dialog.showModal === 'function') dialog.showModal();
	return { close };
}
