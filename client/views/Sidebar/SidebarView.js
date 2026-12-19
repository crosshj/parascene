import { mountAssistantLibrary } from './AssistantLibrary.js';
import { canUseAssistant } from '../../providers/assistant/index.js';
import { avatarMarkup } from '../../components/Avatar/Avatar.js';
import { normalizeAvatarUrl } from '../../shared/avatar.js';
import { iconMarkup } from '../../components/Icon/Icon.js';
import { createPopupMenu } from '../../components/PopupMenu/PopupMenu.js';
import { bindRefs, escapeHtml, htmlFragment, mountTemplate } from '../../utils/dom.js';
import { formatCredits } from '../../utils/format.js';
import { sidebarRowMenuItems } from '../../config/sidebar.js';
import { isSidebarRouteActive } from '../../utils/sidebarRoutes.js';
import { createSidebarController } from './SidebarController.js';
import { SIDEBAR_CHAT_LIST_CAP } from './SidebarModel.js';
import { originStoryMarkup } from './SidebarOriginStory.js';
import template from './SidebarView.html';
import './SidebarView.css';

const COLLAPSED_ROW_COUNT = SIDEBAR_CHAT_LIST_CAP;

function navigationMarkup(items) {
	return items.map((item) => `<a class="sidebar-view__menu-item" href="${escapeHtml(item.path)}" data-spa-link data-sidebar-item="${escapeHtml(item.id)}">
		<span class="sidebar-view__route-icon" aria-hidden="true">${iconMarkup(item.icon, 'sidebar-view__route-icon-svg')}</span>
		<span class="sidebar-view__row-label">${escapeHtml(item.label)}</span>
		${Number(item.unread) > 0 ? `<span class="sidebar-view__nav-badge-slot"><span class="sidebar-view__unread" aria-label="${Number(item.unread)} unread">${Number(item.unread)}</span></span>` : ''}
	</a>`).join('');
}

function rosterRowMarkup(item, kind) {
	const presenceClass = kind === 'dm' ? (item.online ? ' is-online' : ' is-offline') : '';
	const unread = Number(item.unread) || 0;
	const unreadClass = unread > 0 ? ' has-unread' : '';
	const labelClass = item.isFounder ? 'sidebar-view__row-label founder-name' : 'sidebar-view__row-label';
	return `<div class="sidebar-view__row${presenceClass}${unreadClass}" data-sidebar-item="${escapeHtml(item.id)}">
		<a class="sidebar-view__row-link" href="${escapeHtml(item.path)}" data-spa-link>
			${item.avatarHtml || avatarMarkup({ ...item, kind }, 'sidebar-view__row-avatar')}
			<span class="sidebar-view__row-body"><span class="sidebar-view__row-title-line">
				<span class="${labelClass}">${escapeHtml(item.label)}</span>
			</span></span>
		</a>
		<span class="sidebar-view__row-controls">
			<button class="sidebar-view__row-menu" type="button" data-row-menu data-row-id="${escapeHtml(item.id)}" aria-label="${escapeHtml(item.label)} options" aria-haspopup="menu" aria-expanded="false">${iconMarkup('gear', 'sidebar-view__row-menu-icon')}</button>
			<span class="sidebar-view__badge-slot">${unread > 0 ? `<span class="sidebar-view__unread" aria-label="${unread} unread">${unread}</span>` : ''}</span>
		</span>
	</div>`;
}

function collapsibleRowsMarkup(items, kind, sectionKey) {
	const visible = items.slice(0, COLLAPSED_ROW_COUNT).map((item) => rosterRowMarkup(item, kind)).join('');
	if (items.length <= COLLAPSED_ROW_COUNT) return visible;
	const rest = items.slice(COLLAPSED_ROW_COUNT).map((item) => rosterRowMarkup(item, kind)).join('');
	return `<div class="sidebar-view__collapsible" data-collapsible="${escapeHtml(sectionKey)}">
		<div>${visible}</div>
		<div class="sidebar-view__expander-wrap sidebar-view__expander-wrap--more">
			<button class="sidebar-view__expander" type="button" data-expand="more" aria-expanded="false">Show more</button>
		</div>
		<div class="sidebar-view__collapsible-rest" data-collapsible-rest hidden>${rest}
			<div class="sidebar-view__expander-wrap">
				<button class="sidebar-view__expander" type="button" data-expand="less" aria-expanded="true">Show less</button>
			</div>
		</div>
	</div>`;
}

function patchRosterRow(current, next) {
	const activeClass = current.classList.contains('is-active');
	const nextClassName = `${next.className}${activeClass ? ' is-active' : ''}`;
	if (current.className !== nextClassName) current.className = nextClassName;
	if (current.dataset.sidebarItem !== next.dataset.sidebarItem) current.dataset.sidebarItem = next.dataset.sidebarItem;
	const liveLink = current.querySelector('.sidebar-view__row-link');
	const nextLink = next.querySelector('.sidebar-view__row-link');
	if (liveLink.getAttribute('href') !== nextLink.getAttribute('href')) liveLink.setAttribute('href', nextLink.getAttribute('href'));
	const liveLabel = current.querySelector('.sidebar-view__row-label');
	const nextLabelEl = next.querySelector('.sidebar-view__row-label');
	const nextLabel = nextLabelEl?.textContent || '';
	if (liveLabel && nextLabelEl) {
		if (liveLabel.textContent !== nextLabel) liveLabel.textContent = nextLabel;
		if (liveLabel.className !== nextLabelEl.className) liveLabel.className = nextLabelEl.className;
	}
	const liveUnread = current.querySelector('.sidebar-view__unread');
	const nextUnread = next.querySelector('.sidebar-view__unread');
	if (!nextUnread) liveUnread?.remove();
	else if (liveUnread) {
		if (liveUnread.textContent !== nextUnread.textContent) liveUnread.textContent = nextUnread.textContent;
		if (liveUnread.getAttribute('aria-label') !== nextUnread.getAttribute('aria-label')) liveUnread.setAttribute('aria-label', nextUnread.getAttribute('aria-label') || 'Unread');
	} else current.querySelector('.sidebar-view__badge-slot')?.append(nextUnread.cloneNode(true));
	const liveAvatar = current.querySelector('.ps-avatar, .comment-avatar');
	const nextAvatar = next.querySelector('.ps-avatar, .comment-avatar');
	if (liveAvatar && nextAvatar) {
		if (liveAvatar.className !== nextAvatar.className) liveAvatar.className = nextAvatar.className;
		if (liveAvatar.style.cssText !== nextAvatar.style.cssText) liveAvatar.style.cssText = nextAvatar.style.cssText;
		if (liveAvatar.getAttribute('aria-label') !== nextAvatar.getAttribute('aria-label')) liveAvatar.setAttribute('aria-label', nextAvatar.getAttribute('aria-label') || '');
		const liveImage = liveAvatar.querySelector('img');
		const nextImage = nextAvatar.querySelector('img');
		if (nextImage && liveImage) {
			const nextSource = nextImage.getAttribute('data-avatar-src');
			if (nextSource && liveImage.getAttribute('data-avatar-src') !== nextSource) {
				liveImage.removeAttribute('src');
				liveImage.setAttribute('data-avatar-src', nextSource);
			}
		} else if (nextImage || liveImage) liveAvatar.replaceChildren(...[...nextAvatar.childNodes].map((node) => node.cloneNode(true)));
		else if (liveAvatar.innerHTML !== nextAvatar.innerHTML) liveAvatar.replaceChildren(...[...nextAvatar.childNodes].map(node => node.cloneNode(true)));
	}
	const liveButton = current.querySelector('.sidebar-view__row-menu');
	const nextButton = next.querySelector('.sidebar-view__row-menu');
	if (liveButton.dataset.rowId !== nextButton.dataset.rowId) liveButton.dataset.rowId = nextButton.dataset.rowId;
	if (liveButton.getAttribute('aria-label') !== nextButton.getAttribute('aria-label')) liveButton.setAttribute('aria-label', nextButton.getAttribute('aria-label') || 'Options');
	return current;
}

function mountSidebarPresentation({ outlet, model = {}, onAction }) {
	const root = mountTemplate(outlet, template);
	// Template icon slots are intentional so static sidebar markup stays readable;
	// replace them with the shared SVG icon system as soon as the view mounts.
	for (const placeholder of root.querySelectorAll('[data-icon]')) {
		placeholder.outerHTML = iconMarkup(placeholder.dataset.icon, 'sidebar-view__control-icon');
	}
	const refs = bindRefs(root);
	const minWidth = 220;
	const maxWidth = 460;
	const defaultWidth = 272;
	const railWidth = 72;
	const clampWidth = (value) => Math.min(maxWidth, Math.max(minWidth, Number(value) || defaultWidth));
	let sidebarWidth = defaultWidth;
	let collapsed = false;
	let resizing = false;
	let pointerOffset = 0;
	let panelLeft = 0;
	let pendingWidth = defaultWidth;
	let resizeFrame = 0;
	let currentModel = model;
	let currentPath = location.pathname;
	const assistantLibrary = mountAssistantLibrary(refs.assistantChats, onAction, syncAssistantLinks);
	let routeItems = new Map();
	let activeMenuRow = null;
	const rowMenu = createPopupMenu({
		placement: 'below-end',
		onSelect(item) {
			onAction?.({ action: item?.action, row: activeMenuRow });
		}
	});
	let footerResizeObserver = null;

	try { sidebarWidth = clampWidth(localStorage.getItem('prsn-chat-sidebar-width-px')); } catch { /* Storage may be unavailable. */ }
	try { collapsed = localStorage.getItem('prsn-sidebar-collapsed') === '1'; } catch { /* Storage may be unavailable. */ }
	const chatSections = [...refs.scroll.querySelectorAll(':scope > .sidebar-view__section')];

	function savedMenuMode() {
		try {
			const saved = localStorage.getItem('prsn-sidebar-menu-v2');
			if (saved === 'assistant') return 'assistant';
			return sessionStorage.getItem('prsn-sidebar-menu') === 'chat' ? 'chat' : 'root';
		}
		catch { return 'root'; }
	}

	function rememberMenuMode(mode) {
		try {
			if (mode === 'assistant') localStorage.setItem('prsn-sidebar-menu-v2', 'assistant');
			else if (localStorage.getItem('prsn-sidebar-menu-v2') === 'assistant') localStorage.removeItem('prsn-sidebar-menu-v2');
			if (mode === 'chat') sessionStorage.setItem('prsn-sidebar-menu', 'chat');
			else sessionStorage.removeItem('prsn-sidebar-menu');
		} catch { /* Storage may be unavailable. */ }
	}

	function applyFrameWidth() {
		document.body.style.setProperty('--app-sidebar-width', `${collapsed ? railWidth : sidebarWidth}px`);
	}

	function setSidebarWidth(value, { persist = true, announce = true } = {}) {
		sidebarWidth = clampWidth(value);
		applyFrameWidth();
		if (announce) refs.resizeHandle.setAttribute('aria-valuenow', String(sidebarWidth));
		if (persist) {
			try { localStorage.setItem('prsn-chat-sidebar-width-px', String(sidebarWidth)); } catch { /* Ignore storage failures. */ }
		}
	}

	function parkChatSections(host) {
		for (const section of chatSections) host.append(section);
	}

	let flyoutTrigger = null;

	function closeChatFlyout() {
		if (!flyoutTrigger) return;
		if (flyoutTrigger === refs.assistant) {
			assistantLibrary.closeMenu();
			refs.back.after(refs.assistantPanel);
		} else {
			rowMenu.close();
			parkChatSections(refs.scroll);
		}
		refs.flyout.hidden = true;
		delete root.dataset.chatFlyout;
		flyoutTrigger.setAttribute('aria-expanded', 'false');
		flyoutTrigger = null;
	}

	function toggleChatFlyout(trigger) {
		if (!collapsed || !desktopRail.matches) return;
		const wasOpen = flyoutTrigger === trigger;
		closeChatFlyout();
		if (wasOpen) return;
		hideTip();
		closeOnlineFlyout();
		flyoutTrigger = trigger;
		refs.flyoutHeading.textContent = trigger.querySelector('.sidebar-view__row-label').textContent;
		if (trigger === refs.assistant) {
			refs.flyoutScroll.append(refs.assistantPanel);
			assistantLibrary.revealSelected(currentPath);
		} else parkChatSections(refs.flyoutScroll);
		refs.flyout.hidden = false;
		root.dataset.chatFlyout = 'open';
		trigger.setAttribute('aria-expanded', 'true');
		refs.flyoutScroll.scrollTop = 0;
	}

	const tipSelector = '.sidebar-view__menu-item, .sidebar-view__chat, .sidebar-view__collapse, .sidebar-view__user, .sidebar-view__footer-action, .sidebar-view__logout';

	function hideTip() {
		refs.tip.hidden = true;
		refs.tip.textContent = '';
	}

	function tipText(control) {
		if (control === refs.collapse) return refs.collapse.getAttribute('aria-label') || '';
		if (control.dataset.tip) return control.dataset.tip;
		if (control.classList.contains('sidebar-view__user')) return refs.account.textContent.trim() || 'Account';
		if (control.dataset.menuKey === 'notifications') return 'Notifications';
		if (control.dataset.menuKey === 'credits') return 'Credits';
		return control.querySelector('.sidebar-view__row-label')?.textContent.trim() || control.getAttribute('aria-label') || '';
	}

	function showTip(control) {
		if (root.dataset.collapsed !== 'true' || !refs.panel.contains(control)) return hideTip();
		const text = tipText(control);
		if (!text) return hideTip();
		refs.tip.textContent = text;
		refs.tip.hidden = false;
		const rect = control.getBoundingClientRect();
		const tipRect = refs.tip.getBoundingClientRect();
		const gap = 10;
		let left = rect.right + gap;
		let top = rect.top + (rect.height - tipRect.height) / 2;
		if (left + tipRect.width > window.innerWidth - 8) left = Math.max(8, rect.left - tipRect.width - gap);
		top = Math.max(8, Math.min(top, window.innerHeight - tipRect.height - 8));
		refs.tip.style.left = `${Math.round(left)}px`;
		refs.tip.style.top = `${Math.round(top)}px`;
	}

	function tipControl(event) {
		const control = event.target.closest?.(tipSelector);
		if (!control || !refs.panel.contains(control)) return null;
		if (control.contains(event.relatedTarget)) return null;
		return control;
	}

	function onTipOver(event) {
		const control = tipControl(event);
		if (control) showTip(control);
	}

	function onTipOut(event) {
		if (tipControl(event)) hideTip();
	}

	// Phones show the sidebar as the full-screen chat roster, so the desktop
	// collapse preference is kept but never drawn there.
	const phone = window.matchMedia('(max-width: 768px)');
	function setCollapsed(next, { persist = true } = {}) {
		hideTip();
		const drawn = next && !phone.matches;
		if ((drawn && root.dataset.menu !== 'root') || (phone.matches && root.dataset.menu === 'assistant')) {
			root.dataset.menu = 'root';
			rememberMenuMode('root');
		}
		collapsed = next;
		root.dataset.collapsed = drawn ? 'true' : 'false';
		syncOnline();
		refs.collapse.setAttribute('aria-pressed', String(next));
		refs.collapse.setAttribute('aria-label', next ? 'Expand sidebar' : 'Collapse sidebar');
		applyFrameWidth();
		if (persist) {
			try { localStorage.setItem('prsn-sidebar-collapsed', next ? '1' : '0'); } catch { /* Ignore storage failures. */ }
		}
		closeChatFlyout();
	}

	function flushPendingWidth({ persist = false, announce = false } = {}) {
		if (resizeFrame) {
			cancelAnimationFrame(resizeFrame);
			resizeFrame = 0;
		}
		setSidebarWidth(pendingWidth, { persist, announce });
	}

	function schedulePendingWidth() {
		if (resizeFrame) return;
		resizeFrame = requestAnimationFrame(() => {
			resizeFrame = 0;
			setSidebarWidth(pendingWidth, { persist: false, announce: false });
		});
	}

	function stopResize(event) {
		if (!resizing) return;
		if (event?.type === 'pointerup' && Number.isFinite(event.clientX)) pendingWidth = event.clientX - panelLeft - pointerOffset;
		flushPendingWidth({ persist: true, announce: true });
		resizing = false;
		refs.resizeHandle.classList.remove('is-resizing');
		document.body.classList.remove('is-resizing-sidebar');
	}

	function onPointerDown(event) {
		if (collapsed || event.button !== 0) return;
		const panelBounds = refs.panel.getBoundingClientRect();
		resizing = true;
		panelLeft = panelBounds.left;
		pointerOffset = event.clientX - panelBounds.right;
		pendingWidth = sidebarWidth;
		refs.resizeHandle.classList.add('is-resizing');
		document.body.classList.add('is-resizing-sidebar');
		refs.resizeHandle.setPointerCapture?.(event.pointerId);
		event.preventDefault();
	}

	function onPointerMove(event) {
		if (!resizing) return;
		pendingWidth = event.clientX - panelLeft - pointerOffset;
		schedulePendingWidth();
	}

	function onKeyDown(event) {
		if (collapsed) return;
		if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
			event.preventDefault();
			setSidebarWidth(sidebarWidth + (event.key === 'ArrowRight' ? 8 : -8));
		}
		if (event.key === 'Home') { event.preventDefault(); setSidebarWidth(minWidth); }
		if (event.key === 'End') { event.preventDefault(); setSidebarWidth(maxWidth); }
	}

	function syncRoute(pathname = location.pathname, { closeMenus = true } = {}) {
		currentPath = pathname;
		if (closeMenus) rowMenu.close();
		const activeSection = /^\/(?:chat|ch|dm)(?:\/|$)/.test(currentPath) ? refs.chat
			: currentPath.startsWith('/assistant/') ? refs.assistant : null;
		for (const button of [refs.chat, refs.assistant]) {
			button.classList.toggle('is-active', button === activeSection);
			if (button === activeSection) button.setAttribute('aria-current', 'location');
			else button.removeAttribute('aria-current');
		}
		assistantLibrary.syncRoute(currentPath);
		syncAssistantLinks();
		for (const [element, item] of routeItems) {
			const active = isSidebarRouteActive(item, currentPath);
			element.classList.toggle('is-active', active);
			const link = element.matches('a') ? element : element.querySelector('a[data-spa-link]');
			if (active) link?.setAttribute('aria-current', 'page');
			else link?.removeAttribute('aria-current');
		}
	}

	function syncAssistantLinks() {
		for (const link of refs.assistantChats.parentElement.querySelectorAll('a')) {
			const active = link.pathname === currentPath;
			link.classList.toggle('is-active', active);
			if (active) link.setAttribute('aria-current', 'page');
			else link.removeAttribute('aria-current');
		}
	}

	function syncScrollEdges() {
		const hasScrollAbove = refs.scroll.scrollTop > 1;
		const hasScrollBelow = refs.scroll.scrollTop + refs.scroll.clientHeight < refs.scroll.scrollHeight - 1;
		refs.panel.classList.toggle('has-scroll-above', hasScrollAbove);
		refs.panel.classList.toggle('has-scroll-below', hasScrollBelow);
		refs.panel.classList.add('scroll-state-ready');
	}

	function syncFooterHeight() {
		const height = Math.ceil(refs.footer.getBoundingClientRect().height);
		refs.panel.style.setProperty('--sidebar-footer-height', `${height}px`);
		syncScrollEdges();
	}

	function reconcileRows(host, items, kind, existingRows) {
		const desired = [];
		for (const item of items) {
			const templateRow = htmlFragment(rosterRowMarkup(item, kind)).firstElementChild;
			const prior = existingRows.get(item.id);
			desired.push(prior ? patchRosterRow(prior, templateRow) : templateRow);
			existingRows.delete(item.id);
		}
		for (let index = 0; index < desired.length; index++) {
			const current = host.children[index];
			if (current !== desired[index]) host.insertBefore(desired[index], current || null);
		}
		for (const child of [...host.children].slice(desired.length)) child.remove();
	}

	function closeMenuForRemovedRow(existingRows) {
		if (!activeMenuRow || !existingRows.has(activeMenuRow)) return;
		rowMenu.close();
		activeMenuRow = null;
	}

	function renderRosterSection(container, items, kind, sectionKey) {
		const existingRows = new Map([...container.querySelectorAll('[data-sidebar-item]')].map((row) => [row.dataset.sidebarItem, row]));
		if (items.length <= COLLAPSED_ROW_COUNT) {
			if (container.querySelector('[data-collapsible]')) {
				const host = document.createElement('div');
				container.replaceChildren(host);
				reconcileRows(host, items, kind, existingRows);
			} else reconcileRows(container, items, kind, existingRows);
			closeMenuForRemovedRow(existingRows);
			return;
		}
		let collapsible = container.querySelector('[data-collapsible]');
		if (!collapsible) {
			container.innerHTML = `<div class="sidebar-view__collapsible" data-collapsible="${escapeHtml(sectionKey)}"><div data-row-host="top"></div><div class="sidebar-view__expander-wrap sidebar-view__expander-wrap--more"><button class="sidebar-view__expander" type="button" data-expand="more" aria-expanded="false">Show more</button></div><div class="sidebar-view__collapsible-rest" data-collapsible-rest hidden><div data-row-host="rest"></div><div class="sidebar-view__expander-wrap"><button class="sidebar-view__expander" type="button" data-expand="less" aria-expanded="true">Show less</button></div></div></div>`;
			collapsible = container.querySelector('[data-collapsible]');
		}
		const expanded = collapsible.classList.contains('is-expanded');
		const rest = collapsible.querySelector('[data-collapsible-rest]');
		rest.hidden = !expanded;
		const moreButton = collapsible.querySelector('[data-expand="more"]');
		if (moreButton) moreButton.setAttribute('aria-expanded', String(expanded));
		const lessButton = collapsible.querySelector('[data-expand="less"]');
		if (lessButton) lessButton.setAttribute('aria-expanded', String(expanded));
		reconcileRows(collapsible.querySelector('[data-row-host="top"]'), items.slice(0, COLLAPSED_ROW_COUNT), kind, existingRows);
		reconcileRows(collapsible.querySelector('[data-row-host="rest"]'), items.slice(COLLAPSED_ROW_COUNT), kind, existingRows);
		closeMenuForRemovedRow(existingRows);
	}

	function renderModel(nextModel) {
		const priorMenuRow = activeMenuRow ? root.querySelector(`[data-sidebar-item="${CSS.escape(activeMenuRow)}"]`) : null;
		const priorMenuHost = priorMenuRow?.parentElement;
		const priorMenuIndex = priorMenuHost ? [...priorMenuHost.children].indexOf(priorMenuRow) : -1;
		currentModel = nextModel;
		const navItems = currentModel.navigation || [];
		const oldNav = new Map([...refs.menu.children].map((item) => [item.dataset.sidebarItem, item]));
		const navNodes = navItems.map((item) => {
			const fresh = htmlFragment(navigationMarkup([item])).firstElementChild;
			const old = oldNav.get(item.id);
			oldNav.delete(item.id);
			if (!old) return fresh;
			if (old.getAttribute('href') !== fresh.getAttribute('href')) old.setAttribute('href', fresh.getAttribute('href'));
			const oldLabel = old.querySelector('.sidebar-view__row-label');
			if (oldLabel.textContent !== item.label) oldLabel.textContent = item.label;
			const liveUnread = old.querySelector('.sidebar-view__unread');
			const nextUnread = fresh.querySelector('.sidebar-view__unread');
			const liveBadgeSlot = old.querySelector('.sidebar-view__nav-badge-slot');
			const nextBadgeSlot = fresh.querySelector('.sidebar-view__nav-badge-slot');
			if (!nextUnread) liveBadgeSlot?.remove();
			else if (liveUnread) {
				if (liveUnread.textContent !== nextUnread.textContent) liveUnread.textContent = nextUnread.textContent;
				if (liveUnread.getAttribute('aria-label') !== nextUnread.getAttribute('aria-label')) liveUnread.setAttribute('aria-label', nextUnread.getAttribute('aria-label') || 'Unread');
			}
			else if (nextBadgeSlot) old.append(nextBadgeSlot.cloneNode(true));
			return old;
		});
		for (let index = 0; index < navNodes.length; index++) if (refs.menu.children[index] !== navNodes[index]) refs.menu.insertBefore(navNodes[index], refs.menu.children[index] || null);
		for (const old of oldNav.values()) old.remove();
		renderRosterSection(refs.directMessages, currentModel.directMessages || [], 'dm', 'directMessages');
		renderRosterSection(refs.servers, currentModel.servers || [], 'server', 'servers');
		renderRosterSection(refs.channels, currentModel.channels || [], 'channel', 'channels');
		const creditsView = currentModel.footer?.creditsView;
		const creditsButton = refs.credits.closest('button');
		if (creditsView?.known && refs.credits.textContent !== creditsView.balanceText) refs.credits.textContent = creditsView.balanceText;
		creditsButton.classList.toggle('attention', creditsView?.claimAvailable === true);
		if (creditsView?.label && creditsButton.getAttribute('aria-label') !== creditsView.label) creditsButton.setAttribute('aria-label', creditsView.label);
		const notificationsView = currentModel.footer?.notificationsView;
		const notificationsButton = refs.notificationsBadge.closest('button');
		const notificationCount = Math.max(0, Math.floor(Number(notificationsView?.count) || 0));
		const notificationText = notificationCount > 0 ? String(notificationCount) : '';
		if (refs.notificationsBadge.textContent !== notificationText) refs.notificationsBadge.textContent = notificationText;
		if (notificationsView?.label && notificationsButton.getAttribute('aria-label') !== notificationsView.label) notificationsButton.setAttribute('aria-label', notificationsView.label);
		routeItems = new Map();
		const allItems = [...(currentModel.navigation || []), ...(currentModel.directMessages || []), ...(currentModel.servers || []), ...(currentModel.channels || [])];
		for (const item of allItems) {
			const element = root.querySelector(`[data-sidebar-item="${CSS.escape(item.id)}"]`);
			if (element) routeItems.set(element, item);
		}
		if (activeMenuRow) {
			const nextMenuRow = root.querySelector(`[data-sidebar-item="${CSS.escape(activeMenuRow)}"]`);
			const nextHost = nextMenuRow?.parentElement;
			const nextIndex = nextHost ? [...nextHost.children].indexOf(nextMenuRow) : -1;
			if (!nextMenuRow || priorMenuHost !== nextHost || priorMenuIndex !== nextIndex) {
				rowMenu.close();
				activeMenuRow = null;
			}
		}
		syncChatCount();
		syncOnline();
		syncRoute(currentPath, { closeMenus: false });
		syncScrollEdges();
	}

	function syncChatCount() {
		const total = ['directMessages', 'servers', 'channels'].reduce((sum, key) => (
			sum + (currentModel[key] || []).reduce((count, item) => count + (Number(item.unread) || 0), 0)
		), 0);
		const slot = refs.chatUnread;
		if (total <= 0) {
			slot.hidden = true;
			slot.replaceChildren();
			return;
		}
		slot.hidden = false;
		const text = String(total);
		let badge = slot.firstElementChild;
		if (!badge) {
			badge = document.createElement('span');
			badge.className = 'sidebar-view__unread';
			slot.append(badge);
		}
		if (badge.textContent !== text) badge.textContent = text;
		const label = `${total} unread`;
		if (badge.getAttribute('aria-label') !== label) badge.setAttribute('aria-label', label);
	}

	function syncOnline() {
		const people = currentModel.online?.people || [];
		const overflow = root.dataset.collapsed === 'true' && people.length > 9;
		const text = overflow ? '∞' : String(people.length);
		refs.onlineCount.hidden = people.length === 0;
		refs.onlineCount.classList.toggle('is-overflow', overflow);
		if (refs.onlineCount.textContent !== text) refs.onlineCount.textContent = text;
		refs.onlineButton.setAttribute('aria-label', people.length ? `Online, ${people.length}` : 'Online');
		if (!onlineOpen()) return;
		const markup = people.length
			? people.map((item) => `<a class="sidebar-view__online-row" href="${escapeHtml(item.path)}" data-spa-link>
				${item.avatarHtml || avatarMarkup({ ...item, kind: 'dm' }, 'sidebar-view__row-avatar')}
				<span class="${item.isFounder ? 'sidebar-view__online-name founder-name' : 'sidebar-view__online-name'}">${escapeHtml(item.label)}</span>
			</a>`).join('')
			: `<div class="sidebar-view__online-empty">
				<span class="sidebar-view__online-empty-icon" aria-hidden="true">${iconMarkup('users')}</span>
				<p class="sidebar-view__online-empty-title">Nobody's around right now</p>
				<p class="sidebar-view__online-empty-copy">People you chat with show up here when they're online.</p>
			</div>`;
		if (refs.onlineList.dataset.markup !== markup) {
			refs.onlineList.dataset.markup = markup;
			refs.onlineList.innerHTML = markup;
		}
	}

	function onlineOpen() {
		return !refs.onlineFlyout.hidden;
	}

	function closeOnlineFlyout() {
		if (!onlineOpen()) return;
		refs.onlineFlyout.hidden = true;
		refs.onlineButton.setAttribute('aria-expanded', 'false');
		refs.onlineButton.classList.remove('is-open');
	}

	function openOnlineFlyout() {
		closeChatFlyout();
		hideTip();
		refs.onlineFlyout.hidden = false;
		refs.onlineButton.setAttribute('aria-expanded', 'true');
		refs.onlineButton.classList.add('is-open');
		refs.onlineList.scrollTop = 0;
		syncOnline();
	}

	function setMenuMode(next) {
		if (root.dataset.menu === next) return;
		if (next === 'assistant') {
			try { localStorage.setItem('prsn-sidebar-menu-v2', 'assistant'); } catch {}
		} else {
			try { localStorage.removeItem('prsn-sidebar-menu-v2'); } catch {}
		}
		const focusTarget = next === 'root'
			? (root.dataset.menu === 'assistant' ? refs.assistant : refs.chat)
			: refs.back;
		rememberMenuMode(next);
		if (next === 'assistant') assistantLibrary.revealSelected(currentPath);
		const apply = () => {
			if (next === 'assistant' && (refs.assistant.hidden || phone.matches || root.dataset.collapsed === 'true')) return;
			root.dataset.menu = next;
			refs.scroll.scrollTop = 0;
			syncScrollEdges();
		};
		const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		if (reduced || typeof document.startViewTransition !== 'function') {
			apply();
			if (root.dataset.menu === next) focusTarget.focus();
			return;
		}
		document.documentElement.dataset.sidebarShift = next === 'root' ? 'back' : 'forward';
		const clearShift = () => { delete document.documentElement.dataset.sidebarShift; };
		try {
			const transition = document.startViewTransition(apply);
			transition.finished.then(() => {
				clearShift();
				if (root.dataset.menu === next) focusTarget.focus();
			}, clearShift);
		} catch {
			clearShift();
			apply();
		}
	}

	function onRootClick(event) {
		if (event.target.closest('[data-ref="collapse"]')) {
			setCollapsed(!collapsed);
			return;
		}
		const originButton = event.target.closest('[data-origin-open]');
		if (originButton) {
			hideTip();
			onAction?.({ action: 'origin-open', step: originButton.dataset.originOpen });
			return;
		}
		if (event.target.closest('[data-ref="logout"]')) {
			onAction?.({ action: 'logout' });
			return;
		}
		const drill = event.target.closest('[data-sidebar-drill]');
		if (drill) {
			if (drill.dataset.sidebarDrill === 'assistant') {
				if (refs.assistant.hidden || phone.matches) return;
				if (root.dataset.collapsed === 'true') return toggleChatFlyout(refs.assistant);
				closeOnlineFlyout();
				setMenuMode('assistant');
				return;
			}
			if (root.dataset.collapsed === 'true') {
				if (drill.dataset.sidebarDrill === 'open') toggleChatFlyout(refs.chat);
				return;
			}
			closeChatFlyout();
			setMenuMode(drill.dataset.sidebarDrill === 'open' ? 'chat' : 'root');
			return;
		}
		const expandButton = event.target.closest('[data-expand]');
		if (expandButton) {
			const collapsible = expandButton.closest('[data-collapsible]');
			const rest = collapsible?.querySelector('[data-collapsible-rest]');
			const shouldExpand = expandButton.dataset.expand === 'more';
			if (rest) rest.hidden = !shouldExpand;
			collapsible?.classList.toggle('is-expanded', shouldExpand);
			collapsible?.querySelectorAll('[data-expand]').forEach((button) => button.setAttribute('aria-expanded', String(shouldExpand)));
			if (!shouldExpand) collapsible?.scrollIntoView({ block: 'nearest' });
			return;
		}
		const addButton = event.target.closest('[data-sidebar-add]');
		if (addButton) {
			event.preventDefault();
			event.stopPropagation();
			rowMenu.close();
			onAction?.({ action: 'open-section', section: addButton.dataset.sidebarAdd });
			return;
		}
		const rowMenuButton = event.target.closest('[data-row-menu]');
		if (rowMenuButton) {
			event.preventDefault();
			event.stopPropagation();
			const row = rowMenuButton.closest('[data-sidebar-item]');
			const item = row ? routeItems.get(row) : null;
			if (!item) return;
			activeMenuRow = item.id;
			rowMenu.setItems(sidebarRowMenuItems(item));
			rowMenu.toggle(rowMenuButton);
			return;
		}
		const menuButton = event.target.closest('[data-menu-key]');
		if (menuButton) {
			event.preventDefault();
			event.stopPropagation();
			rowMenu.close();
			if (['account', 'notifications', 'credits'].includes(menuButton.dataset.menuKey)) {
				onAction?.({ action: 'open-overlay', overlay: menuButton.dataset.menuKey, anchor: menuButton });
			}
			return;
		}
		if (event.target.closest('[data-ref="onlineButton"]')) {
			rowMenu.close();
			if (refs.onlineButton.hidden) return;
			if (onlineOpen()) closeOnlineFlyout();
			else openOnlineFlyout();
			return;
		}
		if (event.target.closest('[data-ref="onlineClose"]')) {
			closeOnlineFlyout();
			refs.onlineButton.focus();
			return;
		}
		const link = event.target.closest('a[data-spa-link]');
		if (link) {
			if (refs.flyout.contains(link)) closeChatFlyout();
			if (refs.onlineFlyout.contains(link)) closeOnlineFlyout();
			syncRoute(new URL(link.href, location.href).pathname);
		}
	}

	function onDocumentPointerDown(event) {
		if (onlineOpen() && !refs.onlineFlyout.contains(event.target) && !refs.onlineButton.contains(event.target)) closeOnlineFlyout();
		if (!flyoutTrigger) return;
		if (refs.flyout.contains(event.target) || flyoutTrigger.contains(event.target) || event.target.closest('.ps-popup-menu')) return;
		closeChatFlyout();
	}

	function onFlyoutKey(event) {
		if (event.key !== 'Escape') return;
		if (onlineOpen()) {
			closeOnlineFlyout();
			refs.onlineButton.focus();
		}
		if (flyoutTrigger && !event.defaultPrevented) {
			const trigger = flyoutTrigger;
			closeChatFlyout();
			trigger.focus();
		}
	}

	const desktopRail = window.matchMedia('(min-width: 1024px)');
	function onDesktopRailChange() {
		if (desktopRail.matches) return;
		closeChatFlyout();
		closeOnlineFlyout();
	}

	root.dataset.menu = savedMenuMode();
	setCollapsed(collapsed, { persist: false });
	setSidebarWidth(sidebarWidth, { persist: false });
	renderModel(currentModel);
	refs.resizeHandle.addEventListener('pointerdown', onPointerDown);
	refs.resizeHandle.addEventListener('pointermove', onPointerMove);
	refs.resizeHandle.addEventListener('pointerup', stopResize);
	refs.resizeHandle.addEventListener('pointercancel', stopResize);
	refs.resizeHandle.addEventListener('keydown', onKeyDown);
	refs.scroll.addEventListener('scroll', syncScrollEdges, { passive: true });
	root.addEventListener('click', onRootClick);
	refs.panel.addEventListener('pointerover', onTipOver);
	refs.panel.addEventListener('pointerout', onTipOut);
	refs.panel.addEventListener('focusin', onTipOver);
	refs.panel.addEventListener('focusout', onTipOut);
	refs.scroll.addEventListener('scroll', hideTip, { passive: true });
	document.addEventListener('pointerdown', onDocumentPointerDown);
	document.addEventListener('keydown', onFlyoutKey);
	desktopRail.addEventListener('change', onDesktopRailChange);
	const onPhoneChange = () => setCollapsed(collapsed, { persist: false });
	phone.addEventListener('change', onPhoneChange);
	footerResizeObserver = new ResizeObserver(syncFooterHeight);
	footerResizeObserver.observe(refs.footer);
	// Set the initial fade/edge state before first paint so overflowing items
	// don't flash unobscured while waiting for the next animation frame.
	syncFooterHeight();

	return {
		root,
		accountElement: refs.account,
		avatarElement: refs.avatar,
		avatarInitial: refs.avatarInitial,
		avatarImage: refs.avatarImage,
		logoutButton: refs.logout,
		syncRoute,
		update: renderModel,
		updateCredits(value) {
			const next = formatCredits(value);
			if (refs.credits.textContent !== next) refs.credits.textContent = next;
		},
		updateOriginStory(story) {
			const markup = story ? originStoryMarkup(story) : '';
			if (refs.origin.dataset.markup !== markup) {
				refs.origin.dataset.markup = markup;
				refs.origin.innerHTML = markup;
			}
			if (story && refs.origin.hidden) {
				for (const element of [refs.origin, refs.originRail]) {
					element.classList.add('is-entering');
					element.addEventListener('animationend', () => element.classList.remove('is-entering'), { once: true });
				}
			}
			refs.origin.hidden = !story;
			refs.originRail.hidden = !story;
			refs.logout.hidden = !story;
			refs.user.hidden = Boolean(story);
			refs.onlineButton.hidden = Boolean(story);
			if (story) closeOnlineFlyout();
			if (story) {
				refs.originRail.dataset.originOpen = 'help';
				refs.originRail.setAttribute('aria-label', `Your origin story, ${story.done} of ${story.total}`);
				const steps = story.steps.map((step) => `<span class="sidebar-view__origin-rail-step${step.done ? ' is-done' : ''}"></span>`).join('');
				if (refs.originRailSteps.innerHTML !== steps) refs.originRailSteps.innerHTML = steps;
			}
		},
		updateAssistantChats(library) {
			const count = Number(library.unread) || 0;
			refs.agentUnread.hidden = !count;
			refs.agentUnread.firstElementChild.textContent = String(count);
			refs.assistant.setAttribute('aria-label',count ? 'Agent, ' + count + ' unread' : 'Agent');
			assistantLibrary.update(library);
			syncScrollEdges();
		},
		updateAccount(user) {
			const profile = user?.profile || {};
			refs.assistant.hidden = !canUseAssistant(user);
			if (refs.assistant.hidden && flyoutTrigger === refs.assistant) closeChatFlyout();
			if (refs.assistant.hidden && root.dataset.menu === 'assistant') {
				root.dataset.menu = 'root';
				refs.scroll.scrollTop = 0;
				syncScrollEdges();
			}
			const label = profile.display_name || profile.user_name || user?.email || 'Signed in';
			const avatarUrl = normalizeAvatarUrl(profile.avatar_url);
			refs.account.textContent = label;
			refs.avatar.setAttribute('aria-label', label);
			refs.avatar.classList.toggle('is-founder', user?.plan === 'founder' || user?.meta?.plan === 'founder');
			const avatarColor = profile.avatar_color || '#7c3aed';
			refs.avatar.style.setProperty('--avatar-bg', avatarColor);
			refs.avatar.style.setProperty('--avatar-color', avatarColor);
			refs.avatarInitial.textContent = (label.trim().slice(0, 1) || '?').toUpperCase();
			refs.avatarInitial.hidden = false;
			refs.avatarImage.hidden = !avatarUrl;
			// Session/profile refreshes can arrive while the sidebar is mounted. Avoid
			// reassigning an unchanged src: browsers may restart/repaint the image even
			// when the response is already in the HTTP cache.
			if (!avatarUrl) {
				refs.avatarImage.removeAttribute('data-avatar-src');
				refs.avatarImage.removeAttribute('src');
				delete refs.avatarImage.dataset.avatarResolved;
			} else if (refs.avatarImage.dataset.avatarSrc !== avatarUrl) {
				refs.avatarImage.dataset.avatarSrc = avatarUrl;
			}
		},
		destroy() {
			delete document.documentElement.dataset.sidebarShift;
			if (resizeFrame) cancelAnimationFrame(resizeFrame);
			footerResizeObserver?.disconnect();
			assistantLibrary.destroy();
			rowMenu.destroy();
			document.body.classList.remove('is-resizing-sidebar');
			refs.resizeHandle.removeEventListener('pointerdown', onPointerDown);
			refs.resizeHandle.removeEventListener('pointermove', onPointerMove);
			refs.resizeHandle.removeEventListener('pointerup', stopResize);
			refs.resizeHandle.removeEventListener('pointercancel', stopResize);
			refs.resizeHandle.removeEventListener('keydown', onKeyDown);
			refs.scroll.removeEventListener('scroll', syncScrollEdges);
			root.removeEventListener('click', onRootClick);
			refs.panel.removeEventListener('pointerover', onTipOver);
			refs.panel.removeEventListener('pointerout', onTipOut);
			refs.panel.removeEventListener('focusin', onTipOver);
			refs.panel.removeEventListener('focusout', onTipOut);
			refs.scroll.removeEventListener('scroll', hideTip);
			hideTip();
			document.removeEventListener('pointerdown', onDocumentPointerDown);
			document.removeEventListener('keydown', onFlyoutKey);
			desktopRail.removeEventListener('change', onDesktopRailChange);
			phone.removeEventListener('change', onPhoneChange);
			closeChatFlyout();
			closeOnlineFlyout();
			root.remove();
		}
	};
}

export function mountSidebarView({ outlet, services, actions } = {}) {
	let controller = null;
	const view = mountSidebarPresentation({
		outlet,
		onAction: (action) => controller?.handleAction(action),
	});
	controller = createSidebarController({ view, services, actions });
	return {
		root: view.root,
		handleShellAction: (action) => controller.handleAction(action),
		update() {},
		destroy() {
			controller.destroy();
			view.destroy();
		},
	};
}
