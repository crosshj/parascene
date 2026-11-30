import { closeIcon, moreHorizontalIcon, pencilIcon, plusIcon, refreshCwIcon, rotateCcwIcon, trashIcon } from '../../icons/svg-strings.js';
import { normalizeCreateFavorites, storedCreateMedia } from '../../../shared/createFavorites.js';

export const FAVORITES_STORAGE_KEY = 'prsn-advanced-create-favorites';
export const FAVORITES_CHANGED_EVENT = 'prsn:create-favorites';
const SYNCED_KEY = 'prsn-advanced-create-favorites-synced';
const FAVORITES_PATH = '/api/profile/create-favorites';
const PUSH_DELAY_MS = 600;

export const storedMedia = storedCreateMedia;

function normalize(item) {
	return normalizeCreateFavorites([item])[0] || null;
}

function writeLocal(list) {
	const next = normalizeCreateFavorites(list);
	try {
		localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(next));
	} catch {
		/* Quota or private mode. The menu still works for this page view. */
	}
	return next;
}

export function loadFavorites() {
	try {
		const raw = localStorage.getItem(FAVORITES_STORAGE_KEY);
		const parsed = raw ? JSON.parse(raw) : [];
		return normalizeCreateFavorites(parsed);
	} catch {
		return [];
	}
}

let revision = 0;
let acked = 0;
let pushTimer = 0;
let started = false;
let paused = false;

function notify() {
	window.dispatchEvent(new CustomEvent(FAVORITES_CHANGED_EVENT));
}

function hasSynced() {
	try {
		return localStorage.getItem(SYNCED_KEY) === '1';
	} catch {
		return false;
	}
}

function markSynced() {
	try {
		localStorage.setItem(SYNCED_KEY, '1');
	} catch {
		/* The next visit will try the first merge again. */
	}
}

function sameList(left, right) {
	return JSON.stringify(left) === JSON.stringify(right);
}

function mergeFirst(local, remote) {
	const seen = new Set();
	const out = [];
	for (const item of [...remote, ...local]) {
		if (!item || seen.has(item.id)) continue;
		seen.add(item.id);
		out.push(item);
	}
	return normalizeCreateFavorites(out);
}

function schedulePush() {
	clearTimeout(pushTimer);
	pushTimer = setTimeout(() => { void push(); }, PUSH_DELAY_MS);
}

async function push() {
	clearTimeout(pushTimer);
	if (paused) return;
	const rev = revision;
	const favorites = loadFavorites();
	try {
		const response = await fetch(FAVORITES_PATH, {
			method: 'PUT',
			credentials: 'include',
			cache: 'no-store',
			keepalive: true,
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ favorites }),
		});
		if (response.status === 401 || response.status === 403) {
			paused = true;
			return;
		}
		if (!response.ok) return;
		const data = await response.json().catch(() => null);
		if (revision !== rev) {
			schedulePush();
			return;
		}
		acked = rev;
		markSynced();
		const remote = normalizeCreateFavorites(data?.favorites);
		if (!remote.length && favorites.length) return;
		if (!sameList(remote, favorites)) {
			writeLocal(remote);
			notify();
		}
	} catch {
		/* The local copy stays. The next wake tries again. */
	}
}

async function pull() {
	if (paused || revision !== acked) return;
	const rev = revision;
	let data;
	try {
		const response = await fetch(FAVORITES_PATH, { credentials: 'include', cache: 'no-store' });
		if (response.status === 401 || response.status === 403) {
			paused = true;
			return;
		}
		if (!response.ok) return;
		data = await response.json().catch(() => null);
	} catch {
		return;
	}
	if (revision !== rev) return;
	const remote = normalizeCreateFavorites(data?.favorites);
	const local = loadFavorites();
	if (!hasSynced()) {
		const merged = mergeFirst(local, remote);
		if (sameList(merged, remote)) {
			if (!sameList(local, remote)) {
				writeLocal(remote);
				notify();
			}
			markSynced();
			return;
		}
		writeLocal(merged);
		notify();
		revision += 1;
		schedulePush();
		return;
	}
	if (!remote.length && local.length) {
		schedulePush();
		return;
	}
	if (!sameList(remote, local)) {
		writeLocal(remote);
		notify();
	}
}

function onWake() {
	if (paused) return;
	if (revision !== acked) void push();
	else void pull();
}

/** Load the account copy, and keep later edits written back, without blocking the form. */
export function startCreateFavoritesSync() {
	if (started || typeof fetch !== 'function') return;
	started = true;
	void pull();
	window.addEventListener('focus', onWake);
	window.addEventListener('pagehide', () => {
		if (revision !== acked) void push();
	});
	document.addEventListener('visibilitychange', () => {
		if (document.visibilityState === 'visible') onWake();
	});
}

export function saveFavorites(list) {
	writeLocal(list);
	revision += 1;
	schedulePush();
	notify();
}

function svgSpan(className, svg) {
	const span = document.createElement('span');
	span.className = className;
	span.setAttribute('aria-hidden', 'true');
	span.innerHTML = svg;
	return span;
}

function rule() {
	const line = document.createElement('div');
	line.className = 'advanced-create__menu-rule';
	line.setAttribute('role', 'separator');
	return line;
}

/**
 * Overflow menu for resetting the form and keeping named favorites.
 * @param {{ button: HTMLButtonElement, busy: () => boolean, snapshot: () => { output: string, modelId: string, values: Record<string, string>, media: object }, apply: (favorite: object) => void, reset: () => void }} args
 */
export function mountFormFavorites({ button, busy, snapshot, apply, reset }) {
	startCreateFavoritesSync();
	const menuId = `advanced-create-menu-${Math.random().toString(36).slice(2, 8)}`;
	const titleId = `advanced-create-favorite-title-${Math.random().toString(36).slice(2, 8)}`;
	const menu = document.createElement('div');
	menu.id = menuId;
	menu.className = 'advanced-create__menu';
	menu.hidden = true;
	menu.tabIndex = -1;
	menu.setAttribute('role', 'menu');
	menu.setAttribute('data-advanced-create-menu', '');
	menu.setAttribute('aria-hidden', 'true');
	menu.setAttribute('aria-label', 'Form options');
	button.setAttribute('aria-controls', menuId);
	button.append(svgSpan('advanced-create__overflow-icon', moreHorizontalIcon()));

	const dialog = document.createElement('div');
	dialog.className = 'advanced-create__favorite-dialog';
	dialog.hidden = true;
	dialog.setAttribute('role', 'dialog');
	dialog.setAttribute('aria-modal', 'true');
	dialog.setAttribute('aria-labelledby', titleId);
	dialog.setAttribute('data-advanced-create-favorite-dialog', '');
	dialog.setAttribute('aria-hidden', 'true');
	const card = document.createElement('div');
	card.className = 'advanced-create__favorite-card';
	const header = document.createElement('div');
	header.className = 'advanced-create__favorite-header';
	const title = document.createElement('h2');
	title.id = titleId;
	title.className = 'advanced-create__favorite-title';
	const closeButton = document.createElement('button');
	closeButton.type = 'button';
	closeButton.className = 'advanced-create__favorite-close';
	closeButton.setAttribute('aria-label', 'Close');
	closeButton.append(svgSpan('advanced-create__favorite-close-icon', closeIcon()));
	header.append(title, closeButton);
	const nameLabel = document.createElement('label');
	nameLabel.className = 'advanced-create__favorite-name';
	const nameCaption = document.createElement('span');
	nameCaption.textContent = 'Name';
	const nameInput = document.createElement('input');
	nameInput.type = 'text';
	nameInput.maxLength = 80;
	nameInput.autocomplete = 'off';
	nameInput.spellcheck = false;
	nameLabel.append(nameCaption, nameInput);
	const replaceButton = document.createElement('button');
	replaceButton.type = 'button';
	replaceButton.className = 'advanced-create__favorite-replace';
	replaceButton.setAttribute('aria-pressed', 'false');
	replaceButton.append(svgSpan('advanced-create__favorite-replace-icon', refreshCwIcon()), document.createTextNode('Replace with current form settings'));
	const divider = document.createElement('div');
	divider.className = 'advanced-create__favorite-rule';
	divider.setAttribute('role', 'separator');
	const footer = document.createElement('div');
	footer.className = 'advanced-create__favorite-footer';
	const deleteButton = document.createElement('button');
	deleteButton.type = 'button';
	deleteButton.className = 'advanced-create__favorite-delete';
	deleteButton.append(svgSpan('advanced-create__favorite-delete-icon', trashIcon()), document.createTextNode('Delete'));
	const cancelButton = document.createElement('button');
	cancelButton.type = 'button';
	cancelButton.className = 'advanced-create__favorite-cancel';
	cancelButton.textContent = 'Cancel';
	const saveButton = document.createElement('button');
	saveButton.type = 'button';
	saveButton.className = 'advanced-create__favorite-save entry-action';
	saveButton.textContent = 'Save';
	footer.append(deleteButton, cancelButton, saveButton);
	card.append(header, nameLabel, replaceButton, divider, footer);
	dialog.append(card);

	let disposed = false;
	let editing = null;
	let replacement = null;

	function closeMenu({ restoreFocus = false } = {}) {
		const wasOpen = !menu.hidden;
		menu.hidden = true;
		menu.setAttribute('aria-hidden', 'true');
		button.setAttribute('aria-expanded', 'false');
		menu.remove();
		if (restoreFocus && wasOpen && !disposed && button.isConnected) button.focus();
	}

	function positionMenu() {
		const rect = button.getBoundingClientRect();
		const margin = 8;
		const width = menu.offsetWidth || 272;
		const height = menu.offsetHeight;
		let left = rect.right - width;
		if (left < margin) left = margin;
		if (left + width > window.innerWidth - margin) left = Math.max(margin, window.innerWidth - margin - width);
		let top = rect.bottom + 6;
		if (height && top + height > window.innerHeight - margin) top = Math.max(margin, rect.top - 6 - height);
		menu.style.top = `${Math.round(top)}px`;
		menu.style.left = `${Math.round(left)}px`;
	}

	function command(svg, label, action) {
		const item = document.createElement('button');
		item.type = 'button';
		item.className = 'advanced-create__menu-item';
		item.setAttribute('role', 'menuitem');
		item.append(svgSpan('advanced-create__menu-icon', svg), document.createTextNode(label));
		item.addEventListener('click', () => {
			closeMenu();
			if (!busy()) action();
		});
		return item;
	}

	function fillMenu() {
		menu.replaceChildren();
		menu.append(command(rotateCcwIcon(), 'Reset to defaults', reset));
		menu.append(rule());
		const label = document.createElement('div');
		label.className = 'advanced-create__menu-label';
		label.textContent = 'Favorites';
		menu.append(label);
		for (const favorite of loadFavorites()) {
			const row = document.createElement('div');
			row.className = 'advanced-create__menu-favorite';
			const applyItem = document.createElement('button');
			applyItem.type = 'button';
			applyItem.className = 'advanced-create__menu-item';
			applyItem.setAttribute('role', 'menuitem');
			applyItem.title = favorite.name;
			applyItem.textContent = favorite.name;
			applyItem.addEventListener('click', () => {
				closeMenu();
				if (!busy()) apply(favorite);
			});
			const edit = document.createElement('button');
			edit.type = 'button';
			edit.className = 'advanced-create__menu-edit';
			edit.setAttribute('aria-label', `Edit ${favorite.name}`);
			edit.append(svgSpan('advanced-create__menu-edit-icon', pencilIcon()));
			edit.addEventListener('click', () => {
				closeMenu();
				openDialog('edit', favorite);
			});
			row.append(applyItem, edit);
			menu.append(row);
		}
		menu.append(rule());
		menu.append(command(plusIcon(), 'Save as favorite...', () => openDialog('save')));
	}

	function openMenu() {
		if (busy()) return;
		fillMenu();
		document.body.append(menu);
		menu.hidden = false;
		menu.setAttribute('aria-hidden', 'false');
		button.setAttribute('aria-expanded', 'true');
		positionMenu();
		const first = menu.querySelector('[role="menuitem"]');
		if (first instanceof HTMLElement) first.focus();
	}

	function syncSave() {
		saveButton.disabled = !nameInput.value.trim() || busy();
	}

	function closeDialog() {
		const wasOpen = !dialog.hidden;
		dialog.hidden = true;
		dialog.setAttribute('aria-hidden', 'true');
		dialog.classList.remove('open');
		editing = null;
		replacement = null;
		dialog.remove();
		if (wasOpen && !disposed && button.isConnected) button.focus();
	}

	function openDialog(kind, favorite) {
		editing = favorite || null;
		replacement = null;
		title.textContent = kind === 'edit' ? 'Edit favorite' : 'Save as favorite';
		nameInput.value = favorite?.name || '';
		const editingFavorite = kind === 'edit';
		replaceButton.hidden = !editingFavorite;
		divider.hidden = !editingFavorite;
		deleteButton.hidden = !editingFavorite;
		replaceButton.setAttribute('aria-pressed', 'false');
		syncSave();
		document.body.append(dialog);
		dialog.hidden = false;
		dialog.setAttribute('aria-hidden', 'false');
		dialog.classList.add('open');
		nameInput.focus();
		if (editingFavorite) nameInput.select();
	}

	function onSave() {
		const name = nameInput.value.trim().slice(0, 80);
		if (!name || busy()) return;
		const list = loadFavorites();
		if (editing) {
			const index = list.findIndex((item) => item.id === editing.id);
			const base = index >= 0 ? list[index] : normalize(editing);
			if (!base) return;
			const next = {
				id: base.id,
				name,
				output: replacement?.output ?? base.output,
				modelId: replacement?.modelId ?? base.modelId,
				values: replacement ? replacement.values : base.values,
				media: replacement ? storedMedia(replacement.media) : base.media,
			};
			if (index >= 0) list[index] = next;
			else list.push(next);
		} else {
			const snap = snapshot();
			const id = globalThis.crypto?.randomUUID?.() || `fav-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
			list.push({
				id,
				name,
				output: snap.output,
				modelId: snap.modelId || '',
				values: snap.values,
				media: storedMedia(snap.media),
			});
		}
		saveFavorites(list);
		closeDialog();
	}

	function onReplace() {
		if (busy()) return;
		replacement = snapshot();
		replaceButton.setAttribute('aria-pressed', 'true');
	}

	function onDelete() {
		if (!editing) return;
		saveFavorites(loadFavorites().filter((item) => item.id !== editing.id));
		closeDialog();
	}

	function onPointerDown(event) {
		if (menu.hidden) return;
		const target = event.target instanceof Node ? event.target : null;
		if (target && (menu.contains(target) || button.contains(target))) return;
		closeMenu();
	}

	function onKeydown(event) {
		if (event.key !== 'Escape') return;
		if (!dialog.hidden) {
			event.preventDefault();
			event.stopPropagation();
			closeDialog();
			return;
		}
		if (!menu.hidden) {
			event.preventDefault();
			event.stopPropagation();
			closeMenu({ restoreFocus: true });
		}
	}

	function onMenuKeydown(event) {
		const items = [...menu.querySelectorAll('[role="menuitem"]')];
		const index = items.indexOf(document.activeElement);
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			event.preventDefault();
			if (!items.length) return;
			const next = event.key === 'ArrowDown'
				? (index + 1) % items.length
				: (index - 1 + items.length) % items.length;
			items[next].focus();
			return;
		}
		if (event.key === 'Home' || event.key === 'End') {
			event.preventDefault();
			items[event.key === 'Home' ? 0 : items.length - 1]?.focus();
		}
	}

	function onDialogKeydown(event) {
		if (event.key !== 'Tab' || dialog.hidden) return;
		const nodes = [...dialog.querySelectorAll('button, input')].filter((node) => node instanceof HTMLElement && !node.hidden);
		if (!nodes.length) return;
		const first = nodes[0];
		const last = nodes[nodes.length - 1];
		if (event.shiftKey && document.activeElement === first) {
			event.preventDefault();
			last.focus();
		} else if (!event.shiftKey && document.activeElement === last) {
			event.preventDefault();
			first.focus();
		}
	}

	function onLayout() {
		if (!menu.hidden) positionMenu();
	}

	function onRemoteFavorites() {
		if (!disposed && !menu.hidden) fillMenu();
	}

	button.addEventListener('click', () => {
		if (menu.hidden) openMenu();
		else closeMenu({ restoreFocus: true });
	});
	closeButton.addEventListener('click', closeDialog);
	cancelButton.addEventListener('click', closeDialog);
	saveButton.addEventListener('click', onSave);
	replaceButton.addEventListener('click', onReplace);
	deleteButton.addEventListener('click', onDelete);
	nameInput.addEventListener('input', syncSave);
	nameInput.addEventListener('keydown', (event) => {
		if (event.key !== 'Enter') return;
		event.preventDefault();
		onSave();
	});
	dialog.addEventListener('click', (event) => {
		if (event.target === dialog) closeDialog();
	});
	dialog.addEventListener('keydown', onDialogKeydown);
	menu.addEventListener('keydown', onMenuKeydown);
	document.addEventListener('pointerdown', onPointerDown, true);
	document.addEventListener('keydown', onKeydown, true);
	window.addEventListener('resize', onLayout);
	window.addEventListener('scroll', onLayout, true);
	window.addEventListener(FAVORITES_CHANGED_EVENT, onRemoteFavorites);

	return {
		closeMenu() { closeMenu(); },
		destroy() {
			disposed = true;
			document.removeEventListener('pointerdown', onPointerDown, true);
			document.removeEventListener('keydown', onKeydown, true);
			window.removeEventListener('resize', onLayout);
			window.removeEventListener('scroll', onLayout, true);
			window.removeEventListener(FAVORITES_CHANGED_EVENT, onRemoteFavorites);
			menu.remove();
			dialog.remove();
		},
	};
}
