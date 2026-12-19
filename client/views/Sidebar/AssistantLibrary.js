import { assistantChatPath } from '../../providers/assistant/index.js';
import { iconMarkup } from '../../components/Icon/Icon.js';
import { createPopupMenu } from '../../components/PopupMenu/PopupMenu.js';
import { escapeHtml } from '../../utils/dom.js';
import { dialogShell } from './SidebarSectionModals.js';
import './AssistantLibrary.css';

const icon = name => iconMarkup(name, 'sidebar-view__row-menu-icon');
const previewSize = 5;

export function mountAssistantLibrary(host, dispatch, syncLinks) {
	let library = { chats: [], folders: [] };
	let selected;
	let modal;
	let selectedPath = location.pathname;
	let revealedChatId;
	const expanded = new Set(['recent']);
	const menu = createPopupMenu({ onSelect: item => act(item.type, selected) });

	function pathOf(href) {
		try { return new URL(href, location.origin).pathname.replace(/\/+$/, '') || '/'; }
		catch { return href; }
	}

	function revealSelectedFolder(force = false) {
		const chat = library.chats.find(item => pathOf(assistantChatPath(item.id)) === pathOf(selectedPath));
		if (!chat?.folderId || chat.archived || (!force && revealedChatId === chat.id)) return false;
		revealedChatId = chat.id;
		const alreadyOpen = expanded.has(chat.folderId);
		expanded.add(chat.folderId);
		const children = library.chats.filter(item => !item.archived && item.folderId === chat.folderId);
		const moreKey = 'more-' + chat.folderId;
		const needsMore = children.findIndex(item => item.id === chat.id) >= previewSize && !expanded.has(moreKey);
		if (needsMore) expanded.add(moreKey);
		return !alreadyOpen || needsMore;
	}

	function act(type, entry = {}) {
		const folder = type.endsWith('Folder');
		const change = folder ? { type, folderId: entry.id } : { type, chatId: entry.id };
		if (['rename', 'renameFolder', 'createFolder', 'move'].includes(type)) {
			edit(change, entry);
		} else {
			dispatch({ action: 'assistant', change, label: entry.title });
		}
	}

	function edit(change, entry) {
		const moving = change.type === 'move';
		const title = { rename: 'Rename chat', renameFolder: 'Rename folder', createFolder: 'New folder', move: 'Move to folder' }[change.type];
		const shell = dialogShell({ title });
		modal = shell.dialog;
		const form = document.createElement('form');
		const field = document.createElement(moving ? 'select' : 'input');
		field.className = 'sidebar-section-dialog__input';
		field.setAttribute('aria-label', title);
		if (moving) {
			field.add(new Option('No folder', ''));
			for (const folder of library.folders) field.add(new Option(folder.title, folder.id));
			field.add(new Option('New folder…', 'new'));
			field.value = entry.folderId || (library.folders.length ? '' : 'new');
		} else {
			field.required = true;
			field.maxLength = 100;
			field.value = entry.title || '';
			field.placeholder = 'Folder name';
		}
		const footer = document.createElement('footer');
		footer.className = 'app-dialog__footer';
		footer.innerHTML = '<button class="btn-secondary" type="button">Cancel</button><button class="btn-primary" type="submit">Save</button>';
		footer.firstChild.onclick = shell.close;
		footer.lastChild.textContent = moving ? 'Move' : change.type === 'createFolder' ? 'Create' : 'Save';
		form.append(field);
		const newFolder = document.createElement('input');
		if (moving) {
			newFolder.className = 'sidebar-section-dialog__input';
			newFolder.placeholder = 'Folder name';
			newFolder.setAttribute('aria-label', 'Folder name');
			newFolder.maxLength = 100;
			field.onchange = () => {
				newFolder.hidden = field.value !== 'new';
				newFolder.required = !newFolder.hidden;
			};
			field.onchange();
			form.append(newFolder);
		}
		form.append(footer);
		shell.body.append(form);
		form.onsubmit = async event => {
			event.preventDefault();
			if (footer.lastChild.disabled) return;
			footer.lastChild.disabled = true;
			if (moving) {
				change.folderId = field.value === 'new' ? null : field.value || null;
				change.title = field.value === 'new' ? newFolder.value.trim() : undefined;
				if (change.folderId) expanded.add(change.folderId);
			} else change.title = field.value.trim();
			try {
				await dispatch({ action: 'assistant', change });
				shell.close();
			} catch (error) {
				shell.setStatus(error.message);
				footer.lastChild.disabled = false;
			}
		};
		shell.dialog.onclose = () => shell.dialog.remove();
		shell.show();
		field.focus();
		field.select?.();
	}

	function row(entry, kind) {
		const name = escapeHtml(entry.title);
		const folder = kind === 'folder';
		const id = escapeHtml(entry.id);
		const label = '<span class="sidebar-view__row-label">' + name + '</span>';
		const pin = entry.pinned ? 'Unpin' : 'Pin';
		const link = folder
			? `<button type="button" class="sidebar-view__menu-item" data-fold="${id}" aria-expanded="${expanded.has(entry.id)}">${icon('chevronRight')}${icon('files')}${label}</button>`
			: `<a class="sidebar-view__menu-item" data-spa-link href="${escapeHtml(assistantChatPath(entry.id))}">${kind === 'pinned' ? icon('comments') : ''}${label}${entry.unread ? '<span class="sidebar-view__unread" aria-label="Unread">1</span>' : ''}</a>`;
		return `<div class="assistant-library-row" data-kind="${kind}" data-entry="${id}" title="${name}">${link}
			<div class="assistant-library-actions">
				${folder || entry.archived ? '' : `<button type="button" data-quick-pin aria-label="${pin} ${name}" title="${pin}">${icon('pin')}</button>`}
				<button type="button" data-options aria-label="Options for ${name}" aria-haspopup="menu" aria-expanded="false" title="Options">${icon('more')}</button>
			</div></div>`;
	}

	function group(key, title, chats) {
		if (!chats.length) return '';
		return `<button type="button" class="sidebar-view__section-head" data-fold="${key}" aria-expanded="${expanded.has(key)}"><span>${title}</span>${icon('chevronRight')}</button>`
			+ (expanded.has(key) ? chats.map(chat => row(chat, key)).join('') : '');
	}

	function render() {
		const active = library.chats.filter(chat => !chat.archived);
		const pinned = active.filter(chat => chat.pinned);
		let html = pinned.length ? '<div class="sidebar-view__section-head"><h2>Pinned</h2></div>' + pinned.map(chat => row(chat, 'pinned')).join('') : '';
		if (library.chats.length || library.folders.length) {
			html += `<div class="sidebar-view__section-head"><h2>Folders</h2><button type="button" data-new-folder aria-label="New folder" title="New folder">${icon('plus')}</button></div>`;
		}
		for (const folder of library.folders) {
			html += row(folder, 'folder');
			if (!expanded.has(folder.id)) continue;
			const children = active.filter(chat => chat.folderId === folder.id);
			const more = expanded.has('more-' + folder.id);
			html += children.slice(0, more ? undefined : previewSize).map(chat => row(chat, 'child')).join('');
			if (!children.length) html += '<p class="assistant-library-note">No chats yet</p>';
			if (children.length > previewSize) html += `<button type="button" class="sidebar-view__menu-item assistant-library-note" data-fold="more-${escapeHtml(folder.id)}" aria-expanded="${more}">${more ? 'Show less' : 'Show more'}</button>`;
		}
		html += group('recent', 'Recents', active.filter(chat => !chat.pinned && !chat.folderId));
		html += group('archive', 'Archived', library.chats.filter(chat => chat.archived));
		menu.close();
		host.innerHTML = html;
		syncLinks();
	}

	host.onclick = event => {
		const button = event.target.closest('button');
		if (!button) return;
		if (button.hasAttribute('data-new-folder')) return act('createFolder');
		const key = button.dataset.fold;
		if (key) {
			if (expanded.has(key)) expanded.delete(key);
			else expanded.add(key);
			render();
			host.querySelector('[data-fold="' + CSS.escape(key) + '"]')?.focus({ preventScroll: true });
			return;
		}
		const container = button.closest('[data-entry]');
		const folder = container.dataset.kind === 'folder';
		selected = (folder ? library.folders : library.chats).find(item => item.id === container.dataset.entry);
		const pin = selected.pinned ? 'unpin' : 'pin';
		if (button.hasAttribute('data-quick-pin')) return act(pin, selected);
		const items = folder ? [
			{ type: 'renameFolder', label: 'Rename folder', icon: 'pencil' },
			{ type: 'deleteFolder', label: 'Delete folder', icon: 'trash', danger: true },
		] : [
			...selected.archived ? [] : [{ type: pin, label: selected.pinned ? 'Unpin' : 'Pin', icon: 'pin' }],
			{ type: 'rename', label: 'Rename', icon: 'pencil' },
			{ type: 'copy', label: 'Copy transcript', icon: 'copy' },
			{ type: 'move', label: 'Move to folder', icon: 'files' },
			{ type: selected.archived ? 'restore' : 'archive', label: selected.archived ? 'Restore' : 'Archive', icon: 'archive' },
			{ type: 'delete', label: 'Delete', icon: 'trash', danger: true },
		];
		menu.setItems(items);
		menu.toggle(button);
	};
	return {
		closeMenu: menu.close,
		syncRoute(path = location.pathname) {
			selectedPath = path;
			if (revealSelectedFolder()) render();
		},
		revealSelected(path = selectedPath) {
			selectedPath = path;
			if (revealSelectedFolder(true)) render();
		},
		update(next) {
			if (host.childElementCount && JSON.stringify(library) === JSON.stringify(next)) return;
			library = next;
			revealSelectedFolder();
			render();
		},
		destroy() {
			host.onclick = null;
			menu.destroy();
			modal?.remove();
		},
	};
}
