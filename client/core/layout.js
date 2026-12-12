import './layout.css';
import { mobilePresentation } from './mobilePresentation.js';
import { createRightSidebar } from './rightSidebar.js';
import { createPopupMenu } from '../components/PopupMenu/PopupMenu.js';
import { iconMarkup } from '../components/Icon/Icon.js';
import { createSearchComposerElement } from '../components/SearchComposer/SearchComposer.js';
import { createMessageComposerElement } from '../components/Messages/Composer.js';
import { mountCreateComposer } from '../components/CreateComposer/CreateComposer.js';
import { mountAdvancedCreate } from '../components/AdvancedCreate/AdvancedCreate.js';
import { advancedCreatePaneEnabled, queueHandoff } from '../components/AdvancedCreate/open.js';
import '../components/CreateComposer/CreateComposer.css';
import { refreshAutoGrowTextareas } from '../shared/autogrow.js';
import { attachCreateComposerSuggest, isTriggeredSuggestPopupOpen } from '../shared/triggeredSuggest.js';
import { CHAT_PAGE_BACK_ICON_HTML } from '../shared/chatPageHeader.js';
import { bindConversationVisualViewport } from './conversationViewport.js';
import { afterNextPaint } from '../shared/afterPaint.js';

function getRegion(root, name) {
	const region = root.querySelector(`[data-layout-region="${name}"]`);
	if (!region) throw new Error(`Missing layout region: ${name}`);
	return region;
}

function destroyHandle(handle) {
	if (typeof handle === 'function') handle();
	else handle?.destroy?.();
}

export function createLayout({ root, views, services } = {}) {
	if (!(root instanceof HTMLElement)) throw new Error('Missing application shell');

	const sidebarRegion = getRegion(root, 'sidebar');
	const pageRegion = getRegion(root, 'page');
	const mobileRegion = getRegion(root, 'mobile-navigation');
	const mobileHeaderRegion = document.createElement('div');
	mobileHeaderRegion.dataset.layoutRegion = 'mobile-header';
	root.prepend(mobileHeaderRegion);
	pageRegion.classList.add('app-outlet');
	pageRegion.innerHTML = `
		<div class="app-outlet__frame">
			<div class="app-outlet__thread-body">
			<header class="app-outlet__header">
				<a class="app-outlet__action app-outlet__mobile-back" href="/chat#channels" data-spa-link aria-label="Back to Chat">${CHAT_PAGE_BACK_ICON_HTML}</a>
				<div class="app-outlet__identity"><span class="app-outlet__icon"></span><h1 class="app-outlet__title"></h1></div>
				<div class="app-outlet__actions">
					<button class="app-outlet__action app-outlet__more" type="button" aria-label="More options" aria-haspopup="menu" aria-expanded="false">${iconMarkup('more')}</button>
				</div>
			</header>
			<div class="app-outlet__scroll"><div class="app-outlet__content"></div></div>
			</div>
			<div class="app-outlet__creation-composer" data-layout-creation-composer hidden><div class="chat-page-create-composer-host" data-create-composer-host></div></div>
		</div>`;

	const outletRegion = pageRegion.querySelector('.app-outlet__content');
	const scrollRegion = pageRegion.querySelector('.app-outlet__scroll');
	const pageTitle = pageRegion.querySelector('.app-outlet__title');
	const pageIcon = pageRegion.querySelector('.app-outlet__icon');
	const composer = createMessageComposerElement();
	const frame = pageRegion.querySelector('.app-outlet__frame');
	const conversationViewport = bindConversationVisualViewport({ frame, root });
	const searchComposer = createSearchComposerElement();
	const challengeNav = document.createElement('div');
	challengeNav.className = 'app-outlet__composer app-outlet__challenge-nav';
	challengeNav.hidden = true;
	challengeNav.setAttribute('data-challenge-detail-nav', '');
	frame.append(composer, searchComposer, challengeNav);
	const creationComposer = pageRegion.querySelector('[data-layout-creation-composer]');
	const creationComposerHost = creationComposer.querySelector('[data-create-composer-host]');
	const measureComposer = () => frame.style.setProperty('--creation-composer-height', `${creationComposer.hidden ? 0 : creationComposer.getBoundingClientRect().height}px`);
	const composerResize = new ResizeObserver(measureComposer);
	composerResize.observe(creationComposer);
	const measureMessageComposer = () => frame.style.setProperty('--message-composer-height', `${composer.hidden ? 0 : composer.getBoundingClientRect().height}px`);
	const messageComposerResize = new ResizeObserver(measureMessageComposer);
	messageComposerResize.observe(composer);
	const searchComposerResize = new ResizeObserver(() => frame.style.setProperty('--search-composer-height', `${searchComposer.hidden ? 0 : searchComposer.getBoundingClientRect().height}px`));
	searchComposerResize.observe(searchComposer);
	const measureChallengeNav = () => frame.style.setProperty('--challenge-nav-height', `${challengeNav.hidden ? 0 : challengeNav.getBoundingClientRect().height}px`);
	const challengeNavResize = new ResizeObserver(measureChallengeNav);
	challengeNavResize.observe(challengeNav);
	const menuButton = pageRegion.querySelector('.app-outlet__more');
	const pageActions = pageRegion.querySelector('.app-outlet__actions');
	const pageHeader = pageRegion.querySelector('.app-outlet__header');
	const mobileMenuButton = document.createElement('button');
	mobileMenuButton.type = 'button';
	mobileMenuButton.className = 'app-outlet__mobile-menu';
	mobileMenuButton.hidden = true;
	mobileMenuButton.setAttribute('aria-label', 'Open page menu');
	mobileMenuButton.setAttribute('aria-haspopup', 'menu');
	mobileMenuButton.setAttribute('aria-expanded', 'false');
	mobileMenuButton.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
	pageHeader.insertBefore(mobileMenuButton, pageActions);
	const mobileMenuSheet = document.createElement('div');
	mobileMenuSheet.className = 'app-outlet__mobile-menu-sheet';
	mobileMenuSheet.hidden = true;
	mobileMenuSheet.innerHTML = '<button class="app-outlet__mobile-menu-scrim" type="button" aria-label="Dismiss page menu"></button><div class="app-outlet__mobile-menu-panel"><div class="app-outlet__mobile-menu-items" role="menu"></div></div>';
	root.append(mobileMenuSheet);
	const mobileMenuItems = mobileMenuSheet.querySelector('.app-outlet__mobile-menu-items');
	let mobileSwitcherConfig = null;
	let mobileMenuConfig = null;
	let sidebarMobileMenuButton = null;
	function closeMobileMenu() {
		mobileMenuSheet.hidden = true;
		mobileMenuButton.setAttribute('aria-expanded', 'false');
		sidebarMobileMenuButton?.setAttribute('aria-expanded', 'false');
		document.body.classList.remove('app-mobile-menu-open');
	}
	function renderMobileMenu() {
		mobileMenuItems.replaceChildren();
		const appendItem = (item, onSelect) => {
			if (item.section) {
				const section = document.createElement('div'); section.className = 'app-outlet__mobile-menu-section'; section.textContent = item.section; mobileMenuItems.append(section); return;
			}
			if (item.separator) {
				const separator = document.createElement('div'); separator.className = 'app-outlet__mobile-menu-separator'; separator.setAttribute('role', 'separator'); mobileMenuItems.append(separator); return;
			}
			const button = item.href ? document.createElement('a') : document.createElement('button');
			if (!item.href) button.type = 'button';
			else { button.href = item.href; button.dataset.spaLink = ''; }
			button.className = `app-outlet__mobile-menu-item${item.current ? ' is-current' : ''}`;
			button.setAttribute('role', 'menuitem');
			button.textContent = item.label;
			button.addEventListener('click', () => { closeMobileMenu(); if (!item.href) onSelect?.(item); });
			mobileMenuItems.append(button);
		};
		if (mobileSwitcherConfig?.items?.length) {
			for (const item of mobileSwitcherConfig.items) appendItem(item, (selected) => mobileSwitcherConfig?.onSelect?.(selected.id));
		}
		if (mobileMenuConfig?.items?.length) {
			if (mobileSwitcherConfig?.items?.length) {
				const separator = document.createElement('div'); separator.className = 'app-outlet__mobile-menu-separator'; separator.setAttribute('role', 'separator'); mobileMenuItems.append(separator);
			}
			for (const item of mobileMenuConfig.items) appendItem(item, (selected) => mobileMenuConfig?.onSelect?.(selected));
		}
		const mobileContext = root.dataset.mobileMode !== 'primary' && root.dataset.mobileMode !== 'roster';
		mobileMenuButton.hidden = !mobileMedia.matches || !mobileContext || !mobileMenuItems.childElementCount;
		if (sidebarMobileMenuButton) sidebarMobileMenuButton.hidden = mobileMenuButton.hidden;
		mobileMenuButton.setAttribute('aria-label', mobileSwitcherConfig?.items?.length && mobileMenuConfig?.items?.length ? 'Channel and page menu' : mobileSwitcherConfig?.items?.length ? 'Channel and canvases' : (mobileMenuConfig?.label || 'Page actions'));
	}
	function setHeaderSwitcher(config = null) {
		mobileSwitcherConfig = config;
		renderMobileMenu();
	}
	mobileMenuButton.addEventListener('click', () => {
		if (!mobileMenuItems.childElementCount) return;
		if (mobileMenuSheet.hidden) {
			mobileMenuSheet.hidden = false;
			mobileMenuButton.setAttribute('aria-expanded', 'true');
			sidebarMobileMenuButton?.setAttribute('aria-expanded', 'true');
			document.body.classList.add('app-mobile-menu-open');
		} else closeMobileMenu();
	});
	mobileMenuSheet.querySelector('.app-outlet__mobile-menu-scrim').addEventListener('click', closeMobileMenu);
	document.addEventListener('keydown', (event) => { if (event.key === 'Escape' && !mobileMenuSheet.hidden) closeMobileMenu(); });
	const mobileMedia = window.matchMedia('(max-width: 768px)');
	function syncMobileActions() {
		// WWW's app header owns only global actions (notifications, credits, account).
		// Route actions such as the three-dot menu belong to the page header, which
		// is hidden while app chrome is active and remains visible in contextual views.
		if (pageActions.parentElement !== pageHeader) pageHeader.append(pageActions);
		menuButton.hidden = !menu || mobileMedia.matches;
	}
	function syncMobileScrollPolicy(composition = appliedComposition) {
		const mobile = mobilePresentation(composition || {});
		const documentScroll = mobileMedia.matches && mobile.backgroundScrollOwner === 'document';
		const owner = documentScroll ? 'document' : 'outlet';
		const changed = scrollRegion.dataset.scrollOwner !== owner;
		scrollRegion.dataset.scrollOwner = owner;
		document.documentElement.classList.toggle('app-mobile-document-scroll', documentScroll);
		document.body.classList.toggle('app-mobile-document-scroll', documentScroll);
		root.dataset.mobileScrollOwner = owner;
		return changed;
	}
	function onMobileBreakpointChange() {
		syncMobileActions();
		renderMobileMenu();
		syncMobileScrollPolicy();
		document.dispatchEvent(new CustomEvent('app-mobile-scroll-owner-changed'));
		syncAdvancedCreateForViewport();
		syncBackgroundSuppressed();
	}
	mobileMedia.addEventListener('change', onMobileBreakpointChange);
	let menu = null;
	let actions = {};
	let appliedComposition = null;
	let applyingComposition = null;
	let overlayVisible = false;
	let backgroundRevision = 0;
	let viewportResizeTimer = 0;
	let sidebarLayoutReady = false;
	let creationComposerHandle = null;
	let advancedCreateOpen = false;
	let advancedCreateLease = 0;
	let layoutClosing = false;
	const advancedCreateStorageKey = 'prsn-advanced-create-open';

	function readAdvancedCreateOutput() {
		try {
			const raw = localStorage.getItem(advancedCreateStorageKey);
			if (!raw) return null;
			const saved = JSON.parse(raw);
			return saved && typeof saved.output === 'string' ? saved.output : 'image';
		} catch {
			return null;
		}
	}

	function writeAdvancedCreateOpen(output) {
		try {
			localStorage.setItem(advancedCreateStorageKey, JSON.stringify({ output: output || 'image' }));
		} catch { /* The pane still works if storage is blocked. */ }
	}

	function clearAdvancedCreateOpen() {
		try { localStorage.removeItem(advancedCreateStorageKey); } catch { /* Ignore storage failures. */ }
	}

	function syncCreationComposer() {
		creationComposer.hidden = frame.dataset.composer !== 'creation' || advancedCreateOpen;
		document.body.classList.toggle('advanced-create-open', advancedCreateOpen);
		syncBackgroundSuppressed();
		measureComposer();
	}
	let mobileDocumentScrollLockTop = null;
	let mobileDocumentScrollLockStyles = null;

	const overlayHost = document.createElement('div');
	overlayHost.className = 'app-overlay-host';
	overlayHost.hidden = true;
	overlayHost.innerHTML = `
		<section class="app-overlay">
			<div class="app-overlay__chrome">
				<button type="button" class="app-overlay__back" aria-label="Back">
					<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5"></path><path d="M11 6 5 12l6 6"></path></svg>
				</button>
				<h1 id="app-overlay-title" class="app-overlay__title" data-overlay-title></h1>
				<button type="button" class="app-overlay__close" aria-label="Close">
					<svg class="app-overlay__close-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
				</button>
			</div>
			<div class="app-overlay__content" data-overlay-content></div>
		</section>`;
	root.append(overlayHost);
	const overlaySection = overlayHost.querySelector('.app-overlay');
	const overlayContent = overlayHost.querySelector('[data-overlay-content]');
	const overlayTitle = overlayHost.querySelector('[data-overlay-title]');
	const overlayBack = overlayHost.querySelector('.app-overlay__back');
	const overlayClose = overlayHost.querySelector('.app-overlay__close');

	const rightSidebar = createRightSidebar({ root });
	sidebarMobileMenuButton = mobileMenuButton.cloneNode(true);
	sidebarMobileMenuButton.classList.add('app-right-sidebar__menu');
	rightSidebar.header.insertBefore(sidebarMobileMenuButton, rightSidebar.header.querySelector('.app-right-sidebar__close'));
	sidebarMobileMenuButton.addEventListener('click', () => mobileMenuButton.click());
	const headerAccessories = document.createElement('span');
	headerAccessories.className = 'app-outlet__accessories';
	menuButton.before(headerAccessories);
	function setHeaderAccessories(items = []) {
		headerAccessories.replaceChildren();
		for (const item of items) {
			const button = document.createElement('button');
			button.type = 'button'; button.className = 'app-outlet__pin';
			button.textContent = item.label; button.setAttribute('aria-label', item.ariaLabel || item.label);
			button.addEventListener('click', item.onClick); headerAccessories.append(button);
		}
	}

	const overlayRestoreStates = new Map();
	const mounted = {
		sidebar: null,
		mobile: null,
		mobileHeader: null,
		outlet: null,
		overlay: null,
	};

	function setHeaderMenu({ label = 'Page actions', items = [], onSelect } = {}) {
		mobileMenuConfig = items.length ? { label, items, onSelect } : null;
		menu?.destroy();
		menu = items.length ? createPopupMenu({ label, items, onSelect, placement: 'below-end' }) : null;
		menuButton.hidden = !menu || mobileMedia.matches;
		menuButton.setAttribute('aria-expanded', 'false');
		renderMobileMenu();
	}

	function setPageTitle(chrome = {}) {
		pageTitle.replaceChildren();
		if (chrome.breadcrumb) {
			const breadcrumb = document.createElement('span');
			breadcrumb.className = 'app-outlet__title-text app-outlet__title-text--breadcrumb';
			const parent = document.createElement('a');
			parent.className = 'app-outlet__breadcrumb-link';
			parent.href = chrome.breadcrumb.href;
			parent.dataset.spaLink = '';
			parent.textContent = chrome.breadcrumb.parent;
			const separator = document.createElement('span');
			separator.className = 'app-outlet__breadcrumb-sep';
			separator.setAttribute('aria-hidden', 'true');
			separator.textContent = '›';
			const current = document.createElement('span');
			current.className = 'app-outlet__breadcrumb-current';
			current.textContent = chrome.breadcrumb.current;
			breadcrumb.append(parent, separator, current);
			pageTitle.append(breadcrumb);
		} else {
			pageTitle.textContent = chrome.title ?? 'Feed';
		}
	}

	function setPage(chrome = {}) {
		if (mobileMedia.matches && root.dataset.mobileMode === 'challenge-subpage' && chrome.breadcrumb) {
			setPageTitle({ title: chrome.breadcrumb.current });
		} else {
			setPageTitle(chrome);
		}
		pageIcon.innerHTML = iconMarkup(chrome.icon || 'home');
		composer.hidden = chrome.composer !== 'message';
		creationComposer.hidden = chrome.composer !== 'creation' || advancedCreateOpen;
		searchComposer.hidden = chrome.composer !== 'search';
		challengeNav.hidden = chrome.composer !== 'challenge';
		frame.dataset.composer = chrome.composer || 'none';
		measureComposer();
		measureMessageComposer();
		measureChallengeNav();
	}

	const advancedCreateHistoryKey = 'advanced-create';
	let advancedCreateHistoryPending = false;
	function setAdvancedCreateHistory(open) {
		// Opening from /create dismisses that overlay by replacing its entry, so the
		// marker waits for a composition without an overlay.
		advancedCreateHistoryPending = open && Boolean((applyingComposition || appliedComposition)?.overlay);
		if (open && advancedCreateHistoryPending) return;
		document.dispatchEvent(new CustomEvent('parascene:dialog-history', { detail: { key: advancedCreateHistoryKey, open } }));
	}
	function flushAdvancedCreateHistory(composition) {
		if (!advancedCreateHistoryPending || composition.overlay || !advancedCreateOpen) return;
		setAdvancedCreateHistory(true);
	}
	function onDialogDismiss(event) {
		if (event.detail?.key === advancedCreateHistoryKey && advancedCreateOpen) rightSidebar.close();
	}

	function openAdvancedCreate({ output = 'image', handoff } = {}) {
		if (!advancedCreatePaneEnabled()) return;
		const lease = ++advancedCreateLease;
		const wasOpen = advancedCreateOpen;
		advancedCreateOpen = true;
		writeAdvancedCreateOpen(output);
		// Show the pane before history or pinning the body. Those updates in the
		// same turn as the reveal keep iOS from painting it until the next touch.
		const deferMobileLock = mobileMedia.matches && !wasOpen;
		if (deferMobileLock) {
			creationComposer.hidden = frame.dataset.composer !== 'creation' || advancedCreateOpen;
			document.body.classList.toggle('advanced-create-open', advancedCreateOpen);
		} else {
			syncCreationComposer();
		}
		rightSidebar.open({
			key: 'advanced-create',
			title: 'Create',
			remember: false,
			sticky: true,
			mobileBack: true,
			onMounted() {
				if (!deferMobileLock) return;
				void afterNextPaint().then(() => {
					if (lease !== advancedCreateLease || !advancedCreateOpen) return;
					syncBackgroundSuppressed();
					measureComposer();
					setAdvancedCreateHistory(true);
				});
			},
			onClose() {
				if (lease !== advancedCreateLease) return;
				advancedCreateOpen = false;
				advancedCreateLease = 0;
				if (!layoutClosing) setAdvancedCreateHistory(false);
				creationComposerHandle?.restoreAdvanced?.();
				// Page unload destroys the sidebar. That is not the person closing the pane.
				if (!layoutClosing) clearAdvancedCreateOpen();
				syncCreationComposer();
			},
			mount({ outlet }) {
				return mountAdvancedCreate({ outlet, output, handoff, provider: services.providers.create, profile: services.providers.profile });
			},
		});
	}

	async function reconcileCreationComposer(chrome, revision) {
		const wants = chrome?.composer === 'creation';
		if (!wants) {
			if (creationComposerHandle) destroyHandle(creationComposerHandle);
			creationComposerHandle = null;
			creationComposerHost.replaceChildren();
			return;
		}
		if (creationComposerHandle) return;
		const result = mountCreateComposer(creationComposerHost, {
			refreshAutoGrowTextareas,
			attachPromptSuggest: attachCreateComposerSuggest,
			isTriggeredSuggestPopupOpen,
			createProvider: services.providers.create,
			openAdvanced(options) {
				openAdvancedCreate(options);
			},
		});
		creationComposerHandle = result && typeof result.then === 'function' ? await result : result;
		if (revision !== backgroundRevision) {
			destroyHandle(creationComposerHandle);
			creationComposerHandle = null;
			creationComposerHost.replaceChildren();
		}
	}

	function mountContext(extra = {}) {
		return {
			services,
			actions,
			setHeaderMenu,
			setHeaderAccessories,
			setHeaderSwitcher,
			setHeaderBreadcrumb(breadcrumb) {
				if (mobileMedia.matches && root.dataset.mobileMode === 'challenge-subpage') {
					setPageTitle({ title: breadcrumb?.current || 'Challenge Details' });
					return;
				}
				setPageTitle({ breadcrumb });
			},
			setHeaderTitle(title) { setPageTitle({ title }); },
			rightSidebar,
			setConversationIdentity({ title, avatarHtml, href, isFounder = false }) {
				pageTitle.replaceChildren();
				pageIcon.classList.toggle('has-founder-flair', Boolean(isFounder));
				if (typeof avatarHtml === 'string') pageIcon.innerHTML = avatarHtml;
				const titleNode = (() => {
					if (!isFounder) return document.createTextNode(title ?? '');
					const name = document.createElement('span');
					name.className = 'founder-name';
					name.textContent = title ?? '';
					return name;
				})();
				if (href) {
					const titleLink = document.createElement('a');
					titleLink.className = 'app-outlet__profile-link';
					titleLink.href = href;
					titleLink.dataset.profileLink = '';
					titleLink.append(titleNode);
					pageTitle.append(titleLink);
					const avatarLink = document.createElement('a');
					avatarLink.className = 'app-outlet__profile-avatar-link';
					avatarLink.href = href;
					avatarLink.dataset.profileLink = '';
					avatarLink.setAttribute('aria-label', `View ${title} profile`);
					while (pageIcon.firstChild) avatarLink.append(pageIcon.firstChild);
					pageIcon.append(avatarLink);
				} else {
					pageTitle.append(titleNode);
				}
				services.providers.document.setTitle(`${title} - parascene`);
			},
			composer,
			searchComposer,
			challengeNav,
			...extra,
		};
	}

	function unmount(name, host) {
		const record = mounted[name];
		if (!record) return;
		if (name === 'overlay' && record.handle?.getRestoreState) {
			overlayRestoreStates.set(record.key, { state: record.handle.getRestoreState(), scrollTop: host.scrollTop });
		}
		record.active = false;
		destroyHandle(record.handle);
		record.handle = null;
		host.replaceChildren();
		mounted[name] = null;
	}

	async function reconcileRegion(name, host, descriptor, extra = {}) {
		const current = mounted[name];
		if (!descriptor) {
			unmount(name, host);
			if (name === 'outlet') rightSidebar.close({ forget: false });
			return false;
		}
		if (current?.key === descriptor.key) {
			current.handle?.update?.({ ...descriptor.props, ...mountContext(extra) });
			return false;
		}
		if (name === 'outlet') rightSidebar.prepare(extra.sidebarRoute);
		unmount(name, host);
		if (name === 'overlay') host.scrollTop = 0;
		const record = { key: descriptor.key, handle: null, active: true };
		mounted[name] = record;
		const restoreOverlayScroll = name === 'overlay' && descriptor.key !== 'overlay:/create:';
		const restored = restoreOverlayScroll ? overlayRestoreStates.get(descriptor.key) : null;
		const result = descriptor.view.mount({
			outlet: host,
			restoreState: restored?.state,
			...mountContext(extra),
			...(descriptor.props || {}),
		});
		const handle = result && typeof result.then === 'function' ? await result : result;
		if (!record.active || mounted[name] !== record) {
			destroyHandle(handle);
			return true;
		}
		record.handle = typeof handle === 'function' ? { destroy: handle } : handle || { destroy() {} };
		if (restored) {
			void Promise.resolve(record.handle.backgroundReady).then(() => {
				if (record.active && mounted[name] === record) host.scrollTop = restored.scrollTop;
			});
		}
		return true;
	}

	function setBackgroundSuppressed(suppressed) {
		const lockDocumentScroll = suppressed && document.body.classList.contains('app-mobile-document-scroll');
		if (lockDocumentScroll && mobileDocumentScrollLockTop === null) {
			mobileDocumentScrollLockTop = window.scrollY || document.documentElement.scrollTop || 0;
			mobileDocumentScrollLockStyles = {
				position: document.body.style.getPropertyValue('position'),
				top: document.body.style.getPropertyValue('top'),
				width: document.body.style.getPropertyValue('width'),
			};
			document.body.style.position = 'fixed';
			document.body.style.setProperty('top', '-' + mobileDocumentScrollLockTop + 'px');
			document.body.style.width = '100%';
		}
		document.body.classList.toggle('app-creation-overlay-open', suppressed);
		document.documentElement.classList.toggle('app-mobile-document-scroll-locked', suppressed && document.body.classList.contains('app-mobile-document-scroll'));
		if (!suppressed && mobileDocumentScrollLockTop !== null) {
			const top = mobileDocumentScrollLockTop;
			mobileDocumentScrollLockTop = null;
			for (const [property, value] of Object.entries(mobileDocumentScrollLockStyles || {})) {
				if (value) document.body.style.setProperty(property, value);
				else document.body.style.removeProperty(property);
			}
			mobileDocumentScrollLockStyles = null;
			window.scrollTo(0, top);
		}
	}

	// The create pane covers the whole app on mobile, so it locks the background like an overlay.
	function syncBackgroundSuppressed() {
		setBackgroundSuppressed(overlayVisible || (advancedCreateOpen && mobileMedia.matches));
	}

	function setSidebarLayoutReady(ready) {
		sidebarLayoutReady = Boolean(ready);
		document.documentElement.classList.toggle('app-sidebar-layout-pending', !sidebarLayoutReady);
	}

	function onViewportResize() {
		document.body.classList.add('is-resizing-viewport');
		window.clearTimeout(viewportResizeTimer);
		viewportResizeTimer = window.setTimeout(() => {
			viewportResizeTimer = 0;
			document.body.classList.remove('is-resizing-viewport');
		}, 180);
	}

	function showOverlay(descriptor, changed, { deferLock = false } = {}) {
		const visible = Boolean(descriptor);
		overlayHost.hidden = !visible;
		overlayVisible = visible;
		// A reveal paints before the scroll lock. Pinning the body in the same
		// turn can drop that paint until the next touch.
		if (!deferLock) syncBackgroundSuppressed();
		overlaySection.classList.toggle('app-overlay--bare', visible && descriptor.chrome === false);
		if (visible) {
			overlayTitle.textContent = descriptor.title || 'Detail';
			if (mounted.overlay) document.documentElement.classList.remove('app-overlay-route-pending');
		}
		if (!visible) overlayContent.scrollTop = 0;
	}

	function onDocumentKeydown(event) {
		if (overlayHost.hidden || event.key !== 'Escape' || event.defaultPrevented) return;
		if (mounted.overlay?.handle?.hasOpenEscapeTarget?.()) return;
		queueMicrotask(() => {
			// Let any target/document-level dialog handler consume Escape first.
			if (event.defaultPrevented || event.cancelBubble || overlayHost.hidden) return;
			event.preventDefault();
			actions.dismissOverlay?.();
		});
	}

	async function prepareBackground(composition, revision) {
		if (revision !== backgroundRevision) return;
		const appShell = composition.shell === 'app';
		setSidebarLayoutReady(!appShell);
		await reconcileRegion('sidebar', sidebarRegion, appShell ? { key: 'app:sidebar', view: views.Sidebar, props: {} } : null);
		if (revision !== backgroundRevision) return;
		// Sidebar mount reads the saved width and applies it before returning.
		setSidebarLayoutReady(true);
		await reconcileRegion('mobileHeader', mobileHeaderRegion, appShell ? { key: 'app:mobile-header', view: views.MobileHeader, props: {} } : null,
			{ onShellAction: (action) => mounted.sidebar?.handle?.handleShellAction?.(action) });
		if (revision !== backgroundRevision) return;
		await reconcileRegion('mobile', mobileRegion, appShell ? { key: 'app:mobile', view: views.MobileNavigation, props: { navigation: composition } } : null);
		syncMobileActions();
		if (revision !== backgroundRevision) return;

		const outletChanged = mounted.outlet?.key !== composition.outlet?.key;
		if (outletChanged) {
			setHeaderAccessories();
			setHeaderMenu();
			setHeaderSwitcher();
			setPage(composition.outlet?.chrome);
		}
		await reconcileCreationComposer(composition.outlet?.chrome, revision);
		if (revision !== backgroundRevision) return;
		await reconcileRegion('outlet', outletRegion, composition.outlet, { sidebarRoute: composition.backgroundUrl || composition.url });
		if (revision !== backgroundRevision) return;
		if (outletChanged) {
			if (scrollRegion.dataset.scrollOwner === 'document') window.scrollTo({ top: 0, behavior: 'auto' });
			else scrollRegion.scrollTo(0, 0);
			outletRegion.scrollTop = 0;
		}
	}

	function prepareColdOverlayBackground(composition, revision) {
		const ready = mounted.overlay?.handle?.backgroundReady;
		if (!ready || typeof ready.then !== 'function') {
			console.error('[layout] cold overlay did not provide a backgroundReady signal');
			return;
		}
		void ready.then(
			() => prepareBackground(composition, revision),
			() => prepareBackground(composition, revision)
		).then(() => {
			if (revision !== backgroundRevision) return;
			mounted.overlay?.handle?.applyDocumentTitle?.();
		}).catch((error) => console.error('[layout] background preparation failed', error));
	}

	async function apply(composition, nextActions = {}) {
		actions = nextActions;
		applyingComposition = composition;
		const mobile = mobilePresentation(composition);
		const backgroundMobile = mobilePresentation({ url: composition.backgroundUrl || composition.url });
		root.dataset.mobileMode = mobile.mode;
		conversationViewport.sync();
		if (mobile.mode === 'primary' || mobile.mode === 'roster') closeMobileMenu();
		const mobileBack = pageRegion.querySelector('.app-outlet__mobile-back');
		if (mobileBack) {
			mobileBack.href = mobile.backHref || '/chat#channels';
			mobileBack.setAttribute('aria-label', mobile.backLabel || 'Back');
		}
		root.dataset.mobileBack = String(mobile.backButton);
		renderMobileMenu();
		root.dataset.mobileFooter = String(mobile.footer);
		root.dataset.mobileHeader = String(mobile.appHeader);
		root.dataset.mobileBackgroundFooter = String(backgroundMobile.footer);
		root.dataset.mobileBackgroundHeader = String(backgroundMobile.appHeader);
		syncMobileActions();
		// Mounted background routes bind paging and media observers to the scroll owner.
		if (syncMobileScrollPolicy(composition)) document.dispatchEvent(new CustomEvent('app-mobile-scroll-owner-changed'));
		mounted.mobile?.handle?.update?.({ navigation: composition, actions });
		const revision = ++backgroundRevision;
		const overlayChanged = mounted.overlay?.key !== composition.overlay?.key;
		if (composition.overlay) {
			// Leave the history turn, paint the chrome, then mount. Scroll lock waits
			// until that paint so it cannot hold the overlay off screen.
			await afterNextPaint();
			if (revision !== backgroundRevision) return;
			showOverlay(composition.overlay, overlayChanged, { deferLock: true });
			if (overlayChanged) overlayContent.replaceChildren();
			await afterNextPaint();
			if (revision !== backgroundRevision) return;
			await reconcileRegion('overlay', overlayContent, composition.overlay);
			if (revision !== backgroundRevision) return;
			await afterNextPaint();
			if (revision !== backgroundRevision) return;
			showOverlay(composition.overlay, false);
			appliedComposition = composition;

			if (!mounted.outlet) {
				// A cold overlay owns startup. Its resolved background remains dormant
				// until detail reports a terminal ready state or navigation dismisses it.
				prepareColdOverlayBackground(composition, revision);
				return;
			}
		}

		if (!composition.overlay && mounted.overlay) {
			// Destroy the detail as soon as the route closes. Waiting for the
			// background left its videos mounted and still playing.
			await reconcileRegion('overlay', overlayContent, null);
		}

		await prepareBackground(composition, revision);
		if (revision === backgroundRevision && composition.overlay) {
			mounted.overlay?.handle?.applyDocumentTitle?.();
		}

		if (!composition.overlay) showOverlay(null, overlayChanged);
		if (!composition.overlay) overlayRestoreStates.clear();
		appliedComposition = composition;
		if (applyingComposition === composition) applyingComposition = null;
		flushAdvancedCreateHistory(composition);
	}

	function onEmbeddedCreationNavigate(event) {
		if (event.origin !== location.origin || event.data?.type !== 'prsn-creation-detail-overlay-navigate') return;
		const player = [...root.querySelectorAll('iframe')].find((frame) => frame.contentWindow === event.source);
		if (!player) return;
		const url = new URL(player.src, location.href);
		if (url.origin !== location.origin || url.pathname !== '/audio-card.html') return;
		const id = Number(event.data.creationId);
		if (!Number.isSafeInteger(id) || id <= 0) return;
		void actions.navigate?.(`/creations/${id}`);
	}
	function onComposerNavigate(event) {
		const href = event.detail?.href;
		if (typeof href === 'string') actions.navigate?.(href);
	}
	function syncAdvancedCreateForViewport() {
		// On mobile the pane covers the app, so a remembered pane waits for desktop.
		if (advancedCreateOpen || mobileMedia.matches) return;
		const saved = readAdvancedCreateOutput();
		if (saved) openAdvancedCreate({ output: saved });
	}
	function onOpenAdvancedCreate(event) {
		if (!advancedCreatePaneEnabled()) return;
		const detail = event.detail || {};
		openAdvancedCreate({ output: detail.output, handoff: detail.handoff });
		if (detail.dismissOverlay) actions.dismissOverlay?.();
	}
	function onPresentCreateQueue(event) {
		if (!advancedCreatePaneEnabled()) return;
		if (!advancedCreateOpen) openAdvancedCreate({ output: event.detail?.output || 'image', handoff: queueHandoff() });
		if (event.detail?.dismissOverlay) actions.dismissOverlay?.();
	}

	function destroy() {
		layoutClosing = true;
		conversationViewport.destroy();
		mobileMedia.removeEventListener('change', onMobileBreakpointChange);
		pageHeader.append(pageActions);
		delete root.dataset.mobileMode;
		delete root.dataset.mobileFooter;
		delete root.dataset.mobileHeader;
		delete root.dataset.mobileBackgroundFooter;
		delete root.dataset.mobileBackgroundHeader;
		document.documentElement.classList.remove('app-mobile-document-scroll-locked');
		delete root.dataset.mobileScrollOwner;
		document.documentElement.classList.remove('app-mobile-document-scroll');
		document.body.classList.remove('app-mobile-document-scroll');
		unmount('mobileHeader', mobileHeaderRegion);
		mobileHeaderRegion.remove();
		composerResize.disconnect();
		messageComposerResize.disconnect();
		searchComposerResize.disconnect();
		challengeNavResize.disconnect();
		backgroundRevision++;
		setHeaderAccessories();
		setHeaderSwitcher();
		unmount('overlay', overlayContent);
		overlayRestoreStates.clear();
		unmount('outlet', outletRegion);
		destroyHandle(creationComposerHandle);
		creationComposerHandle = null;
		rightSidebar.destroy();
		unmount('mobile', mobileRegion);
		unmount('sidebar', sidebarRegion);
		setHeaderMenu();
		setHeaderSwitcher();
		setBackgroundSuppressed(false);
		setSidebarLayoutReady(true);
		document.removeEventListener('keydown', onDocumentKeydown);
		window.removeEventListener('resize', onViewportResize);
		window.removeEventListener('message', onEmbeddedCreationNavigate);
		window.removeEventListener('prsn:navigate', onComposerNavigate);
		window.removeEventListener('prsn:open-advanced-create', onOpenAdvancedCreate);
		window.removeEventListener('prsn:present-create-queue', onPresentCreateQueue);
		document.removeEventListener('parascene:dialog-dismiss', onDialogDismiss);
		window.clearTimeout(viewportResizeTimer);
		viewportResizeTimer = 0;
		document.documentElement.classList.remove('app-overlay-route-pending');
		overlayHost.remove();
		document.body.classList.remove('app-layout', 'advanced-create-open', 'is-resizing-sidebar', 'is-resizing-viewport');
		document.body.style.removeProperty('--app-sidebar-width');
		appliedComposition = null;
	}

	menuButton.hidden = true;
	menuButton.addEventListener('click', (event) => menu?.toggle(event.currentTarget));
	composer.addEventListener('submit', (event) => event.preventDefault());
	overlayClose.addEventListener('click', () => actions.dismissOverlay?.());
	overlayBack.addEventListener('click', () => (actions.backOverlay || actions.dismissOverlay)?.());
	document.addEventListener('keydown', onDocumentKeydown);
	window.addEventListener('resize', onViewportResize, { passive: true });
	window.addEventListener('message', onEmbeddedCreationNavigate);
	window.addEventListener('prsn:navigate', onComposerNavigate);
	window.addEventListener('prsn:open-advanced-create', onOpenAdvancedCreate);
	window.addEventListener('prsn:present-create-queue', onPresentCreateQueue);
	document.body.classList.add('app-layout');
	setSidebarLayoutReady(false);
	document.addEventListener('parascene:dialog-dismiss', onDialogDismiss);
	const savedAdvancedOutput = readAdvancedCreateOutput();
	if (savedAdvancedOutput && !mobileMedia.matches) openAdvancedCreate({ output: savedAdvancedOutput });

	return {
		apply,
		destroy,
		rightSidebar,
		get composition() { return appliedComposition; },
	};
}
