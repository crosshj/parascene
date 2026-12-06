/**
 * The field a phone can paste into. Paste on mobile is delivered only to the focused
 * editable control, so the empty import pane needs one the person taps.
 */
export function createPasteTarget({ label, placeholder, onText, onImageSrc } = {}) {
	const field = document.createElement('div');
	field.className = 'advanced-create-import-image__paste is-blank';
	field.contentEditable = 'true';
	field.spellcheck = false;
	field.autocapitalize = 'off';
	field.setAttribute('role', 'textbox');
	field.setAttribute('aria-multiline', 'false');
	field.setAttribute('aria-label', label);
	field.dataset.placeholder = placeholder;
	field.setAttribute('enterkeyhint', 'done');

	function text() {
		return field.textContent.replace(/\s+/g, ' ').trim();
	}

	function clear() {
		field.replaceChildren();
		field.classList.add('is-blank');
	}

	function sync() {
		const blank = !text() && !field.querySelector('img');
		field.classList.toggle('is-blank', blank);
		if (blank) field.replaceChildren();
	}

	async function consumeImage() {
		const source = field.querySelector('img')?.getAttribute('src') || '';
		if (!source) return false;
		clear();
		try {
			const blob = await (await fetch(source)).blob();
			if (!blob.type.startsWith('image/')) return false;
			onImageSrc?.(new File([blob], 'Pasted image', { type: blob.type || 'image/png' }));
			return true;
		} catch {
			return false;
		}
	}

	function consumeText() {
		const value = text();
		if (!value) return;
		clear();
		onText?.(value);
	}

	field.addEventListener('keydown', (event) => {
		if (event.key !== 'Enter') return;
		event.preventDefault();
		consumeText();
	});
	field.addEventListener('blur', () => {
		if (!/^https?:\/\//i.test(text())) return;
		consumeText();
	});
	field.addEventListener('input', () => {
		if (field.querySelector('img')) {
			void consumeImage();
			return;
		}
		sync();
	});
	field.addEventListener('paste', () => {
		setTimeout(() => { void consumeImage(); }, 0);
	});
	field.clearPaste = clear;
	return field;
}

/** Phone layout: the paste field, the word “or”, and a Browse button of the same size. */
export function createPasteChoice({ label, placeholder, onText, onImageSrc, onBrowse } = {}) {
	const pasteField = createPasteTarget({ label, placeholder, onText, onImageSrc });
	const stack = document.createElement('div');
	stack.className = 'advanced-create-import-image__stack';
	const or = document.createElement('p');
	or.className = 'advanced-create-import-image__or';
	or.textContent = 'or';
	const browse = document.createElement('button');
	browse.type = 'button';
	browse.className = 'advanced-create-import-image__browse-match';
	browse.textContent = 'Browse for file.';
	browse.addEventListener('click', () => onBrowse?.());
	stack.append(pasteField, or, browse);
	stack.pasteField = pasteField;
	return stack;
}
