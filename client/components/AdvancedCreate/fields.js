import { mountAudioControl, mountImageControl, mountVideoControl } from './media.js';

function optionOf(option) {
	if (typeof option === 'string') return { label: option, value: option };
	const value = String(option?.value ?? '');
	const item = { label: String(option?.label || value), value };
	if (option?.section) item.section = String(option.section);
	return item;
}

const openListSelects = new Set();

function closeListSelects(except) {
	for (const select of openListSelects) {
		if (select !== except) select.close();
	}
}

function onListSelectPointerDown(event) {
	const target = event.target instanceof Node ? event.target : null;
	for (const select of [...openListSelects]) {
		if (target && select.owns(target)) continue;
		select.close();
	}
}

function onListSelectLayout() {
	for (const select of openListSelects) select.position();
}

let listSelectListeners = false;

function ensureListSelectListeners() {
	if (listSelectListeners) return;
	listSelectListeners = true;
	document.addEventListener('pointerdown', onListSelectPointerDown, true);
	window.addEventListener('resize', onListSelectLayout);
	window.addEventListener('scroll', onListSelectLayout, true);
}

/**
 * Composer-style listbox. A hidden input keeps the value in the form.
 * @param {{ options?: { label: string, value: string }[], value?: string, name?: string, onChange?: (value: string) => void }} [args]
 */
export function mountListSelect({ options = [], value = '', name = '', onChange } = {}) {
	ensureListSelectListeners();
	const root = document.createElement('div');
	root.className = 'advanced-create__select';
	const hidden = document.createElement('input');
	hidden.type = 'hidden';
	hidden.name = name;
	const button = document.createElement('button');
	button.type = 'button';
	button.className = 'advanced-create__control advanced-create__select-btn';
	button.setAttribute('aria-haspopup', 'listbox');
	button.setAttribute('aria-expanded', 'false');
	const label = document.createElement('span');
	label.className = 'advanced-create__select-label';
	const chevron = document.createElement('span');
	chevron.className = 'advanced-create__select-chevron';
	chevron.setAttribute('aria-hidden', 'true');
	chevron.textContent = '▾';
	button.append(label, chevron);
	const popover = document.createElement('div');
	popover.className = 'advanced-create__select-popover';
	popover.hidden = true;
	popover.tabIndex = -1;
	popover.setAttribute('role', 'listbox');
	popover.setAttribute('data-advanced-create-select', '');
	popover.setAttribute('aria-hidden', 'true');
	const popoverId = `advanced-create-select-${Math.random().toString(36).slice(2, 8)}`;
	popover.id = popoverId;
	button.setAttribute('aria-controls', popoverId);
	root.append(button, hidden);

	let items = options.map(optionOf);
	let current = value;
	let activeValue = '';

	function selected() {
		return items.find((option) => option.value === current) || items[0] || null;
	}

	function syncLabel() {
		const option = selected();
		current = option?.value || '';
		hidden.value = current;
		label.textContent = option?.label || '';
		button.setAttribute('aria-label', option?.label || 'Choose');
	}

	function optionButtons() {
		return [...popover.querySelectorAll('[data-advanced-create-option]')];
	}

	function setActive(next, scroll = true) {
		activeValue = next;
		let active = null;
		for (const item of optionButtons()) {
			const on = item.getAttribute('data-value') === next;
			item.classList.toggle('is-active', on);
			if (on) active = item;
		}
		if (active) popover.setAttribute('aria-activedescendant', active.id);
		if (scroll && active) {
			const popRect = popover.getBoundingClientRect();
			const optRect = active.getBoundingClientRect();
			if (optRect.top < popRect.top) popover.scrollTop -= popRect.top - optRect.top;
			else if (optRect.bottom > popRect.bottom) popover.scrollTop += optRect.bottom - popRect.bottom;
		}
	}

	function build() {
		popover.replaceChildren();
		let group = null;
		let lastSection = null;
		items.forEach((option, index) => {
			const section = option.section || '';
			if (section !== lastSection) {
				lastSection = section;
				group = null;
				if (section) {
					group = document.createElement('div');
					group.className = 'advanced-create__select-group';
					group.setAttribute('role', 'group');
					group.setAttribute('aria-label', section);
					const heading = document.createElement('div');
					heading.className = 'advanced-create__select-group-label';
					heading.setAttribute('aria-hidden', 'true');
					heading.textContent = section;
					group.append(heading);
					popover.append(group);
				}
			}
			const item = document.createElement('button');
			item.type = 'button';
			item.className = 'advanced-create__select-option';
			item.id = `${popoverId}-opt-${index}`;
			item.setAttribute('role', 'option');
			item.setAttribute('data-advanced-create-option', '');
			item.setAttribute('data-value', option.value);
			const on = option.value === selected()?.value;
			item.setAttribute('aria-selected', on ? 'true' : 'false');
			item.classList.toggle('is-selected', on);
			item.textContent = option.label;
			item.addEventListener('click', () => choose(option.value));
			item.addEventListener('pointerenter', () => setActive(option.value, false));
			(group || popover).append(item);
		});
	}

	function position() {
		if (popover.hidden) return;
		const rect = button.getBoundingClientRect();
		const margin = 8;
		const maxWidth = Math.floor(window.innerWidth - margin * 2);
		popover.style.transform = 'none';
		popover.style.maxHeight = 'none';
		popover.style.overflowY = 'visible';
		popover.style.width = 'max-content';
		popover.style.minWidth = `${Math.round(rect.width)}px`;
		popover.style.maxWidth = `${maxWidth}px`;
		for (const item of optionButtons()) {
			item.style.width = 'max-content';
			item.style.whiteSpace = 'nowrap';
		}
		let width = Math.min(maxWidth, Math.max(Math.round(rect.width), popover.offsetWidth));
		popover.style.width = `${width}px`;
		for (const item of optionButtons()) {
			item.style.width = '';
			item.style.whiteSpace = '';
		}
		const needed = popover.offsetHeight;
		const pageHeight = Math.max(margin, window.innerHeight - margin * 2);
		const height = Math.min(needed, pageHeight);
		if (needed > pageHeight) {
			popover.style.maxHeight = `${pageHeight}px`;
			popover.style.overflowY = 'auto';
		}
		let top = rect.bottom + margin;
		if (top + height > window.innerHeight - margin) top = rect.top - margin - height;
		if (top < margin) top = margin;
		let left = rect.left;
		if (left + width > window.innerWidth - margin) left = window.innerWidth - margin - width;
		if (left < margin) left = margin;
		popover.style.top = `${Math.round(top)}px`;
		popover.style.left = `${Math.round(left)}px`;
	}

	function open() {
		if (!items.length) return;
		closeListSelects(api);
		build();
		document.body.append(popover);
		popover.hidden = false;
		popover.setAttribute('aria-hidden', 'false');
		button.setAttribute('aria-expanded', 'true');
		openListSelects.add(api);
		position();
		setActive(selected()?.value || items[0].value);
		popover.focus({ preventScroll: true });
	}

	function close() {
		openListSelects.delete(api);
		popover.hidden = true;
		popover.setAttribute('aria-hidden', 'true');
		button.setAttribute('aria-expanded', 'false');
		popover.removeAttribute('aria-activedescendant');
		if (popover.isConnected && popover.parentElement !== root) root.append(popover);
	}

	function choose(next) {
		current = next;
		syncLabel();
		close();
		button.focus();
		hidden.dispatchEvent(new Event('input', { bubbles: true }));
		onChange?.(current);
	}

	function moveActive(key) {
		if (!items.length) return;
		const index = items.findIndex((option) => option.value === activeValue);
		let next = index;
		if (key === 'Home') next = 0;
		else if (key === 'End') next = items.length - 1;
		else if (key === 'ArrowDown') next = index < 0 ? 0 : Math.min(items.length - 1, index + 1);
		else if (key === 'ArrowUp') next = index < 0 ? items.length - 1 : Math.max(0, index - 1);
		const option = items[next];
		if (option) setActive(option.value);
	}

	button.addEventListener('click', (event) => {
		event.preventDefault();
		if (popover.hidden) open();
		else close();
	});
	button.addEventListener('keydown', (event) => {
		if (!popover.hidden) return;
		if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
		event.preventDefault();
		open();
	});
	popover.addEventListener('keydown', (event) => {
		if (event.key === 'Escape') {
			event.preventDefault();
			event.stopPropagation();
			close();
			button.focus();
			return;
		}
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Home' || event.key === 'End') {
			event.preventDefault();
			moveActive(event.key);
			return;
		}
		if (event.key === 'Enter' || event.key === ' ') {
			event.preventDefault();
			const option = items.find((item) => item.value === activeValue) || selected();
			if (option) choose(option.value);
		}
	});

	const api = {
		root,
		owns(node) {
			return root.contains(node) || popover.contains(node);
		},
		position,
		close,
		setOptions(nextOptions, nextValue) {
			items = (nextOptions || []).map(optionOf);
			current = nextValue || '';
			syncLabel();
			if (!popover.hidden) build();
		},
		destroy() {
			close();
			popover.remove();
		},
	};
	Object.defineProperty(root, 'value', {
		get() { return hidden.value; },
		set(next) {
			current = String(next ?? '');
			syncLabel();
		},
	});
	root.listSelect = api;
	syncLabel();
	return api;
}


const ASPECT_NAMES = {
	'1:1': 'square',
	'4:5': 'portrait',
	'9:16': 'phone',
	'16:9': 'cinema',
	'3:2': 'landscape',
	'5:4': 'computer',
	'2:3': 'tablet',
};

function parseAspect(value) {
	const match = String(value || '').match(/^(\d+(?:\.\d+)?)\s*:\s*(\d+(?:\.\d+)?)$/);
	if (!match) return null;
	const width = Number(match[1]);
	const height = Number(match[2]);
	if (!width || !height) return null;
	return [width, height];
}

function aspectShape(width, height, max = 28) {
	const minSide = 8;
	if (width >= height) return { width: max, height: Math.max(minSide, Math.round((max * height) / width)) };
	return { width: Math.max(minSide, Math.round((max * width) / height)), height: max };
}

export function mountAspect(field) {
	const options = (field?.options || []).map(optionOf).filter((option) => option.value);
	const root = document.createElement('div');
	root.className = 'advanced-create__aspect';
	root.setAttribute('role', 'radiogroup');
	const hidden = document.createElement('input');
	hidden.type = 'hidden';
	hidden.name = field?.key || 'aspect_ratio';
	root.append(hidden);
	let current = options[0]?.value || '';

	function paint() {
		hidden.value = current;
		for (const button of root.querySelectorAll('[data-advanced-create-aspect]')) {
			const on = button.getAttribute('data-value') === current;
			button.classList.toggle('is-selected', on);
			button.setAttribute('aria-checked', on ? 'true' : 'false');
			button.tabIndex = on ? 0 : -1;
		}
	}

	function choose(next, focus) {
		if (!options.some((option) => option.value === next)) return;
		current = next;
		paint();
		hidden.dispatchEvent(new Event('input', { bubbles: true }));
		if (focus) root.querySelector('[data-value="' + CSS.escape(next) + '"]')?.focus();
	}

	options.forEach((option, index) => {
		const ratio = parseAspect(option.value) || [1, 1];
		const shape = aspectShape(ratio[0], ratio[1]);
		const button = document.createElement('button');
		button.type = 'button';
		button.className = 'advanced-create__aspect-option';
		button.setAttribute('role', 'radio');
		button.setAttribute('data-advanced-create-aspect', '');
		button.setAttribute('data-value', option.value);
		const ratioEl = document.createElement('span');
		ratioEl.className = 'advanced-create__aspect-ratio';
		ratioEl.textContent = option.value;
		const stage = document.createElement('span');
		stage.className = 'advanced-create__aspect-shape';
		stage.setAttribute('aria-hidden', 'true');
		const inner = document.createElement('span');
		inner.className = 'advanced-create__aspect-shape-inner';
		inner.style.width = shape.width + 'px';
		inner.style.height = shape.height + 'px';
		stage.append(inner);
		const name = document.createElement('span');
		name.className = 'advanced-create__aspect-name';
		name.textContent = ASPECT_NAMES[option.value] || option.label;
		button.append(ratioEl, stage, name);
		button.addEventListener('click', () => choose(option.value, false));
		button.addEventListener('keydown', (event) => {
			const keys = ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End'];
			if (!keys.includes(event.key)) return;
			event.preventDefault();
			event.stopPropagation();
			let next = index;
			if (event.key === 'Home') next = 0;
			else if (event.key === 'End') next = options.length - 1;
			else if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % options.length;
			else next = (index - 1 + options.length) % options.length;
			choose(options[next].value, true);
		});
		root.append(button);
	});

	Object.defineProperty(root, 'value', {
		get() { return hidden.value; },
		set(next) {
			const value = String(next ?? '');
			current = options.some((option) => option.value === value) ? value : (options[0]?.value || '');
			paint();
		},
	});
	paint();
	return root;
}

function writingPlaceholder(field) {
	if (field?.key === 'prompt') return 'Describe what you want to create...';
	if (field?.key === 'lyrics') return 'Write the lyrics...';
	if (field?.key === 'style') return 'Describe the speaking style...';
	if (field?.key === 'abc') return 'Paste ABC notation...';
	const name = String(field?.label || 'text').trim().toLowerCase();
	return 'Enter ' + name + '...';
}

function writingSurface(workspace) {
	const field = workspace.parentElement;
	const group = field?.closest('.advanced-create__surface');
	if (group instanceof HTMLElement && field.classList.contains('advanced-create__writing')) return group;
	return field instanceof HTMLElement ? field : workspace;
}

const SURFACE_FLOOR = 96;

function surfaceLimit(surface) {
	const form = surface.closest('.advanced-create__form');
	if (!(form instanceof HTMLElement)) return Math.round(window.innerHeight * 0.7);
	const gap = Number.parseFloat(getComputedStyle(form).rowGap) || 0;
	const children = [...form.children].filter((node) => node instanceof HTMLElement && !node.hidden);
	let used = gap * Math.max(0, children.length - 1);
	for (const child of children) used += child.getBoundingClientRect().height;
	const free = form.clientHeight - used;
	const current = surface.getBoundingClientRect().height;
	return Math.max(0, Math.round(current + (free > 1 ? free : 0)));
}

function applySurfaceHeight(surface, requested) {
	const limit = surfaceLimit(surface);
	const floor = Math.min(SURFACE_FLOOR, limit);
	const height = Math.max(floor, Math.min(requested, limit));
	surface.style.height = height + 'px';
	surface.style.flexGrow = '0';
	surface.style.flexShrink = '1';
	surface.style.flexBasis = 'auto';
	return height;
}

/* Shorten a prompt so `anchor` (the action) starts inside the pane. The pane
   itself still scrolls, so a later keyboard does not crush the field. */
export function fitSurfaceInView(surface, anchor, scroller) {
	if (!(surface instanceof HTMLElement) || !(anchor instanceof HTMLElement) || !(scroller instanceof HTMLElement)) return;
	if (anchor.hidden || scroller.clientHeight < 1) return;
	surface.style.height = '';
	surface.style.flexGrow = '';
	surface.style.flexShrink = '';
	surface.style.flexBasis = '';
	// Sticky reports the pinned spot, not where the action sits in the form.
	const pinned = anchor.style.position;
	anchor.style.position = 'static';
	const contentBottom = anchor.getBoundingClientRect().bottom - scroller.getBoundingClientRect().top + scroller.scrollTop;
	anchor.style.position = pinned;
	const pane = surface.closest('.advanced-create');
	const padding = pane instanceof HTMLElement ? Number.parseFloat(getComputedStyle(pane).paddingBottom) || 0 : 0;
	const gap = Math.max(16, Math.ceil(padding));
	const overflow = Math.ceil(contentBottom + gap - scroller.clientHeight);
	if (overflow <= 1) return;
	const current = surface.getBoundingClientRect().height;
	const writing = surface.querySelector('.advanced-create__prompt-workspace');
	const chrome = writing instanceof HTMLElement ? current - writing.getBoundingClientRect().height : 0;
	const floor = Math.min(current, SURFACE_FLOOR + Math.max(0, chrome));
	const next = Math.max(floor, Math.round(current - overflow));
	surface.style.height = next + 'px';
	surface.style.flexGrow = '0';
	surface.style.flexShrink = '0';
	surface.style.flexBasis = 'auto';
}

function mountWriting(field) {
	const input = document.createElement('textarea');
	input.className = 'advanced-create__control';
	input.rows = 3;
	input.placeholder = writingPlaceholder(field);
	input.name = field?.key || '';
	const workspace = document.createElement('div');
	workspace.className = 'advanced-create__prompt-workspace';
	const resize = document.createElement('button');
	resize.type = 'button';
	resize.className = 'advanced-create__prompt-resize';
	resize.setAttribute('aria-label', 'Resize ' + (field?.label || 'text').toLowerCase() + ' field');
	resize.setAttribute('aria-orientation', 'horizontal');
	resize.setAttribute('role', 'separator');
	resize.tabIndex = 0;
	let pointerOffset = 0;
	resize.addEventListener('mousedown', event => event.preventDefault());
	resize.addEventListener('pointerdown', event => {
		if (event.button !== 0) return;
		event.preventDefault();
		const surface = writingSurface(workspace);
		pointerOffset = surface.getBoundingClientRect().bottom - event.clientY;
		resize.classList.add('is-resizing');
		resize.setPointerCapture(event.pointerId);
	});
	resize.addEventListener('pointermove', event => {
		if (!resize.hasPointerCapture(event.pointerId)) return;
		const surface = writingSurface(workspace);
		const height = applySurfaceHeight(surface, event.clientY + pointerOffset - surface.getBoundingClientRect().top);
		resize.setAttribute('aria-valuenow', String(Math.round(height)));
	});
	const finishResize = event => {
		resize.classList.remove('is-resizing');
		if (resize.hasPointerCapture(event.pointerId)) resize.releasePointerCapture(event.pointerId);
	};
	resize.addEventListener('pointerup', finishResize);
	resize.addEventListener('pointercancel', finishResize);
	resize.addEventListener('keydown', event => {
		if (!['ArrowUp', 'ArrowDown'].includes(event.key)) return;
		event.preventDefault();
		const surface = writingSurface(workspace);
		const height = applySurfaceHeight(surface, surface.getBoundingClientRect().height + (event.key === 'ArrowUp' ? -16 : 16));
		resize.setAttribute('aria-valuenow', String(Math.round(height)));
	});
	workspace.append(input, resize);
	return { input, workspace };
}

function mountSwitch(field) {
	const input = document.createElement('input');
	input.className = 'form-switch-input';
	input.type = 'checkbox';
	input.name = field?.key || '';
	input.setAttribute('role', 'switch');
	const track = document.createElement('span');
	track.className = 'form-switch-track';
	const thumb = document.createElement('span');
	thumb.className = 'form-switch-thumb';
	track.append(thumb);
	const wrap = document.createElement('span');
	wrap.className = 'form-switch';
	wrap.append(input, track);
	return wrap;
}

// Spinner and arrow keys move by `increment`. step="any" keeps a typed value such as 0.11.
function bindDecimalStep(input, increment) {
	const round = (value) => Math.round(value * 1e6) / 1e6;
	const clamp = (value) => {
		const min = input.min === '' ? null : Number(input.min);
		const max = input.max === '' ? null : Number(input.max);
		if (min != null && Number.isFinite(min) && value < min) return min;
		if (max != null && Number.isFinite(max) && value > max) return max;
		return value;
	};
	const format = (value) => String(round(clamp(value)));
	let previous = input.value;
	let typed = false;
	let applying = false;
	const nudge = (direction) => {
		const raw = input.value.trim();
		const base = raw === '' ? 0 : Number(raw);
		if (!Number.isFinite(base)) return;
		applying = true;
		try {
			input.value = format(base + direction * increment);
			previous = input.value;
			input.dispatchEvent(new Event('input', { bubbles: true }));
		} finally {
			applying = false;
		}
	};
	input.step = 'any';
	input.addEventListener('keydown', (event) => {
		if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
			event.preventDefault();
			nudge(event.key === 'ArrowUp' ? 1 : -1);
			return;
		}
		if (event.key.length === 1 || event.key === 'Backspace' || event.key === 'Delete') typed = true;
	});
	input.addEventListener('paste', () => { typed = true; });
	input.addEventListener('input', () => {
		if (applying) return;
		const prior = previous;
		const current = input.value;
		if (typed) {
			typed = false;
			previous = current;
			return;
		}
		const from = Number(prior);
		const to = Number(current);
		const delta = to - from;
		const hitEnd = (input.max !== '' && current === input.max) || (input.min !== '' && current === input.min);
		if (prior !== '' && Number.isFinite(from) && Number.isFinite(to) && (delta === 1 || delta === -1 || (hitEnd && Math.abs(delta) > increment))) {
			input.value = format(from + Math.sign(delta) * increment);
			previous = input.value;
			return;
		}
		previous = current;
	});
}

function mountControl(field) {
	if (field?.key === 'aspect_ratio') return mountAspect(field);
	const type = field?.type;
	if (type === 'select') {
		return mountListSelect({
			name: field.key || '',
			options: (field.options || []).map(optionOf),
		}).root;
	}
	if (type === 'text') {
		const input = document.createElement('input');
		input.className = 'advanced-create__control';
		return input;
	}
	if (type === 'boolean') return mountSwitch(field);
	if (type === 'image') return mountImageControl(field);
	if (type === 'audio') return mountAudioControl(field);
	if (type === 'video') return mountVideoControl(field);
	const input = document.createElement('input');
	input.className = 'advanced-create__control';
	if (type === 'number') {
		input.type = 'number';
		if (field.min != null) input.min = String(field.min);
		if (field.max != null) input.max = String(field.max);
		if (field.key === 'denoise') bindDecimalStep(input, Number(field.step) || 0.1);
		else if (field.step != null) input.step = String(field.step);
		if (field.placeholder) input.placeholder = String(field.placeholder);
	} else input.type = 'text';
	return input;
}

function labelAction(text, name) {
	const button = document.createElement('button');
	button.type = 'button';
	button.className = 'advanced-create__label-action';
	button.textContent = text;
	button.setAttribute('aria-label', name);
	return button;
}

export function mountField(field, value, { writing = false } = {}) {
	const aspect = field?.key === 'aspect_ratio';
	const media = field?.type === 'image' || field?.type === 'audio' || field?.type === 'video';
	const prompt = field?.key === 'prompt';
	const panel = prompt || field?.key === 'negative_prompt';
	const longform = writing || field?.key === 'prompt' || field?.key === 'lyrics';
	const wrap = document.createElement(aspect || media || panel ? 'div' : 'label');
	wrap.className = 'advanced-create__field';
	const label = document.createElement('span');
	label.className = 'advanced-create__label';
	label.textContent = field?.label || field?.key || '';
	const written = longform && field?.type === 'text' ? mountWriting(field) : null;
	const control = written ? written.input : mountControl(field);
	if (control.matches('input, textarea')) control.name = field.key;
	if (aspect || panel) {
		const labelId = `advanced-create-label-${Math.random().toString(36).slice(2, 8)}`;
		label.id = labelId;
		control.setAttribute('aria-labelledby', labelId);
	}
	const toggle = control.matches('.form-switch') ? control.querySelector('.form-switch-input') : control;
	if (toggle instanceof HTMLInputElement && toggle.type === 'checkbox') {
		toggle.checked = value === 'true' || ((value == null || value === '') && field?.default === true);
	} else if (value != null && value !== '' && 'value' in control) control.value = value;
	const body = written ? written.workspace : control;
	if (prompt && 'value' in control) {
		const row = document.createElement('div');
		row.className = 'advanced-create__label-row';
		const actions = document.createElement('span');
		actions.className = 'advanced-create__label-actions';
		const clear = labelAction('clear', 'Clear prompt');
		const copy = labelAction('copy', 'Copy prompt');
		clear.addEventListener('click', () => {
			control.value = '';
			control.dispatchEvent(new Event('input', { bubbles: true }));
			control.focus();
		});
		copy.addEventListener('click', () => {
			const text = String(control.value || '');
			const pending = navigator.clipboard?.writeText(text);
			if (pending?.catch) pending.catch(() => {});
		});
		actions.append(clear, copy);
		row.append(label, actions);
		wrap.append(row, body);
	} else wrap.append(label, body);
	return wrap;
}
