import { iconMarkup } from '../../components/Icon/Icon.js';
import { avatarMarkup } from '../../components/Avatar/Avatar.js';
import { escapeHtml } from '../../utils/dom.js';
import { formatDateTime, formatRelativeTime } from '../../shared/datetime.js';
import { isDirectMessageMention, notificationDestination } from '../../providers/notifications/preview.js';
import { createModalDismissButton } from '../../shared/modalDismiss.js';
import { setButtonBusy } from '../../shared/buttonBusy.js';
import './SidebarOverlaysView.css';

const NOTIFICATION_PAGE = 25;

function notificationIcon(type) {
	if (type === 'tip' || type === 'credits') return 'credits';
	if (type === 'creation_mention' || type === 'comment_mention' || type === 'chat_mention') return 'megaphone';
	if (type === 'comment' || type === 'comment_thread' || type === 'creation_activity') return 'comments';
	return 'bell';
}

function safeMediaUrl(value) {
	const url = typeof value === 'string' ? value.trim() : '';
	if (url.startsWith('/') && !url.startsWith('//')) return url;
	if (/^https?:\/\//i.test(url)) return url;
	return '';
}

const accountItems = [
	{ label: 'View Profile', icon: 'user', href: '/user' },
	{ label: 'Connections', icon: 'globe', href: '/integrations' },
	{ label: 'Settings', icon: 'settings', action: 'settings' },
	{ label: 'Help', icon: 'help', href: '/help', external: true }
];

function accountMarkup() {
	return accountItems.map((item) => item.separator
		? '<div class="ps-overlay__divider" role="separator"></div>'
		: `<a class="ps-account-item${item.danger ? ' is-danger' : ''}" ${item.href ? `href="${escapeHtml(item.href)}"${item.external ? ' target="_blank" rel="noopener noreferrer"' : ' data-spa-link'}` : `href="#" data-account-action="${escapeHtml(item.action)}"`}>
			${iconMarkup(item.icon, 'ps-account-item__icon')}<span>${escapeHtml(item.label)}</span>
		</a>`).join('');
}

function notificationMarkup(item) {
	const read = Boolean(item.acknowledged_at);
	const href = notificationDestination(item);
	const time = formatRelativeTime(item.created_at);
	const exact = formatDateTime(item.created_at);
	const icon = notificationIcon(item.type);
	const avatarUrl = safeMediaUrl(item.actor?.avatar_url);
	const actorName = String(item.actor?.name || '').trim();
	const face = avatarUrl || actorName
		? avatarMarkup({ label: actorName || 'Someone', avatarUrl, text: actorName }, 'ps-notification__avatar')
		: `<span class="ps-notification__mark">${iconMarkup(icon, 'ps-notification__mark-icon')}</span>`;
	const thumb = safeMediaUrl(item.thumbnail_url);
	return `<button type="button" class="ps-notification ${read ? 'is-read' : 'is-unread'}" data-notification-id="${escapeHtml(item.id)}" ${href ? '' : 'data-notification-static="true"'}>
		<span class="ps-notification__actor">${face}</span>
		<span class="ps-notification__copy"><strong>${escapeHtml(item.title || 'Notification')}</strong><span class="ps-notification__message">${escapeHtml(item.message || '')}</span><time datetime="${escapeHtml(item.created_at || '')}" title="${escapeHtml(exact)}">${escapeHtml(time)}</time></span>
		<span class="ps-notification__thumb">${thumb ? `<img alt="" src="${escapeHtml(thumb)}">` : ''}</span>
	</button>`;
}

/**
 * @param {{ title: string, labelledBy: string, wide?: boolean, bodyClass?: string, footerHtml?: string, bodyHtml: string, modalName: string }} opts
 */
function buildOverlayDialog(opts) {
	const dialog = document.createElement('dialog');
	dialog.className = `app-dialog ps-overlays-dialog${opts.wide ? ' ps-overlays-dialog--wide' : ''}`;
	dialog.setAttribute('data-modal', opts.modalName);
	dialog.setAttribute('aria-labelledby', opts.labelledBy);
	dialog.innerHTML = `
		<header class="app-dialog__header">
			<h2 id="${opts.labelledBy}" class="app-dialog__title">${escapeHtml(opts.title)}</h2>
		</header>
		<div class="app-dialog__body${opts.bodyClass ? ` ${opts.bodyClass}` : ''}">${opts.bodyHtml}</div>
		${opts.footerHtml ? `<footer class="app-dialog__footer">${opts.footerHtml}</footer>` : ''}
	`;
	const dismiss = createModalDismissButton({ attrs: { 'data-close-modal': '' } });
	dialog.querySelector('header')?.append(dismiss);
	return dialog;
}

export function mountSidebarOverlays({ onAction, credits, notifications, onClaimCredits, onRefreshCredits } = {}) {
	const creditsQuery = credits?.query;
	const listQuery = notifications?.listQuery;
	const host = document.createElement('div');
	host.className = 'ps-overlays';
	host.innerHTML = `
		<div class="ps-overlay-popover" data-popover="account" role="menu" aria-label="Account" hidden>${accountMarkup()}</div>
		<div class="ps-notifications-flyout" data-popover="notifications" role="dialog" aria-label="Notifications" hidden>
			<div class="sidebar-view__flyout-head">
				<span class="sidebar-view__flyout-title">Notifications</span>
				<button class="ps-notifications-mark" type="button" data-overlay-action="mark-all-read" disabled>${iconMarkup('listChecks')}<span>Mark Read</span></button>
				<button class="sidebar-view__flyout-close" type="button" data-overlay-action="close-notifications" aria-label="Close">${iconMarkup('close')}</button>
			</div>
			<div class="sidebar-view__flyout-scroll" data-notification-list>
				<div data-notification-rows></div>
				<p class="ps-notification-status" data-notification-status hidden></p>
				<button class="ps-notifications-more btn-outlined" type="button" data-overlay-action="load-more" hidden>Load more</button>
			</div>
		</div>
	`;

	const creditsDialog = buildOverlayDialog({
		modalName: 'credits',
		title: 'Credits',
		labelledBy: 'ps-credits-title',
		bodyClass: 'ps-credits-content',
		bodyHtml: `
			<p class="ps-credits-balance">You have <strong data-credits-balance>—</strong> credits available.</p>
			<section><h3>Claim daily free credits</h3><p>Claim 10 credits once per day.</p><div class="ps-credits-actions"><button class="btn-outlined" data-overlay-action="claim-credits" disabled>Claim 10 credits</button><span data-credits-claim-status aria-live="polite">Checking daily credit availability…</span><button class="ps-credits-retry" data-overlay-action="retry-credits" hidden>Retry</button></div></section>
			<section><h3>Get more credits</h3><p>Buy a credit pack or subscribe on the pricing page.</p><a class="btn-outlined is-green" href="/pricing" data-spa-link>${iconMarkup('credits')}View pricing</a></section>
			<section><h3>Run a server</h3><p>Run a server and earn credits for supporting the community.</p><a class="btn-outlined" href="/servers/new" data-spa-link>${iconMarkup('help')}Learn More</a></section>
		`,
	});
	creditsDialog.querySelector('.app-dialog__body')?.setAttribute('data-credits-content', '');

	host.append(creditsDialog);
	document.body.append(host);
	let anchor = null;
	let activePopover = null;
	let activeModal = null;
	const creditsBalance = host.querySelector('[data-credits-balance]');
	const claimButton = host.querySelector('[data-overlay-action="claim-credits"]');
	const claimStatus = host.querySelector('[data-credits-claim-status]');
	const retryCreditsButton = host.querySelector('[data-overlay-action="retry-credits"]');
	let claiming = false;
	function syncCredits(snapshot = creditsQuery?.getSnapshot?.()) {
		const view = credits?.viewState(snapshot) || { known: false, claimAvailable: false, balanceText: '' };
		const data = snapshot?.data;
		const solid = Boolean(view.claimAvailable || claiming);
		claimButton.classList.toggle('btn-primary', solid);
		claimButton.classList.toggle('btn-outlined', !solid);
		if (!view.known) {
			claimButton.disabled = true;
			retryCreditsButton.hidden = snapshot?.status !== 'error';
			if (snapshot?.status === 'error') claimStatus.textContent = 'Could not load credits.';
			return;
		}
		retryCreditsButton.hidden = true;
		if (creditsBalance.textContent !== view.balanceText) creditsBalance.textContent = view.balanceText;
		claimButton.disabled = !view.claimAvailable || claiming || snapshot.status === 'loading';
		if (!claiming && !claimStatus.dataset.error) {
			claimStatus.textContent = data?.success ? 'Daily credits claimed successfully.' : view.claimAvailable ? 'Available once every UTC day.' : 'Check back tomorrow for more credits.';
		}
	}
	const notificationList = host.querySelector('[data-notification-list]');
	const notificationRowsEl = host.querySelector('[data-notification-rows]');
	const notificationStatus = host.querySelector('[data-notification-status]');
	const loadMoreButton = host.querySelector('[data-overlay-action="load-more"]');
	const markAllButton = host.querySelector('[data-overlay-action="mark-all-read"]');
	let older = [];
	let nextCursor = null;
	let pageSignature = '';
	let renderedIds = '';
	let loadingOlder = false;
	let olderError = false;
	let markingAll = false;
	let listGeneration = 0;
	function firstPage(snapshot = listQuery?.getSnapshot?.()) {
		return (snapshot?.data?.notifications || []).filter((row) => !isDirectMessageMention(row));
	}
	function notificationRows(snapshot = listQuery?.getSnapshot?.()) {
		const seen = new Set(firstPage(snapshot).map((row) => String(row.id)));
		return [...firstPage(snapshot), ...older.filter((row) => !seen.has(String(row.id)) && !isDirectMessageMention(row))];
	}
	function rememberPage(snapshot = listQuery?.getSnapshot?.()) {
		const signature = firstPage(snapshot).map((row) => row.id).join(',');
		if (signature === pageSignature) return;
		pageSignature = signature;
		listGeneration += 1;
		older = [];
		olderError = false;
		const cursor = Number(snapshot?.data?.next?.beforeId);
		nextCursor = Number.isInteger(cursor) && cursor > 0 ? cursor : null;
	}
	function bindThumbs(root) {
		root.querySelectorAll('.ps-notification__thumb img:not([data-thumb-bound])').forEach((image) => {
			image.dataset.thumbBound = 'true';
			image.addEventListener('error', () => image.classList.add('is-missing'), { once: true });
		});
	}
	function syncReadState(rows) {
		for (const row of rows) {
			const el = notificationRowsEl.querySelector(`[data-notification-id="${row.id}"]`);
			if (!el) continue;
			const read = Boolean(row.acknowledged_at);
			el.classList.toggle('is-read', read);
			el.classList.toggle('is-unread', !read);
		}
	}
	function syncMore() {
		const show = Boolean(nextCursor) || loadingOlder;
		loadMoreButton.hidden = !show;
		loadMoreButton.disabled = loadingOlder;
		const label = loadingOlder ? 'Loading…' : (olderError ? 'Couldn’t load more' : 'Load more');
		if (loadMoreButton.textContent !== label) loadMoreButton.textContent = label;
	}
	function syncStatus(snapshot, rows) {
		const message = !rows.length && snapshot?.status === 'error'
			? 'Couldn’t load notifications.'
			: (!rows.length && snapshot?.data ? 'No notifications yet.' : '');
		notificationStatus.hidden = !message;
		if (notificationStatus.textContent !== message) notificationStatus.textContent = message;
	}
	function paintNotifications(snapshot = listQuery?.getSnapshot?.()) {
		rememberPage(snapshot);
		const rows = notificationRows(snapshot);
		const ids = rows.map((row) => String(row.id)).join(',');
		if (ids !== renderedIds) {
			const previous = renderedIds ? renderedIds.split(',') : [];
			const extended = previous.length > 0 && ids.startsWith(`${previous.join(',')},`);
			if (extended) notificationRowsEl.insertAdjacentHTML('beforeend', rows.slice(previous.length).map(notificationMarkup).join(''));
			else {
				const scrollTop = notificationList.scrollTop;
				notificationRowsEl.innerHTML = rows.map(notificationMarkup).join('');
				notificationList.scrollTop = scrollTop;
			}
			bindThumbs(notificationRowsEl);
			renderedIds = ids;
		}
		syncReadState(rows);
		syncStatus(snapshot, rows);
		syncMore();
		const bell = notifications?.viewState?.() || { count: 0 };
		markAllButton.disabled = markingAll || !(bell.count > 0 || rows.some((row) => !row?.acknowledged_at));
	}
	const unsubscribeCredits = creditsQuery?.subscribe(syncCredits);
	const unsubscribeNotifications = listQuery?.subscribe(paintNotifications);
	if (!listQuery) paintNotifications();
	async function claimDailyCredits() {
		if (claiming || !credits?.viewState().claimAvailable) return;
		claiming = true;
		setButtonBusy(claimButton, true);
		claimStatus.dataset.error = '';
		claimStatus.textContent = '';
		try {
			const result = await onClaimCredits?.();
			claimStatus.textContent = result?.message || 'Daily credits claimed successfully.';
		} catch (error) {
			claimStatus.dataset.error = 'true';
			claimStatus.textContent = error?.message || 'Unable to claim credits right now.';
		} finally {
			claiming = false;
			setButtonBusy(claimButton, false);
			syncCredits();
		}
	}
	async function refreshCredits() {
		retryCreditsButton.disabled = true;
		try { await onRefreshCredits?.(); }
		catch { /* State subscription surfaces a retryable error without discarding cached data. */ }
		finally { retryCreditsButton.disabled = false; syncCredits(); }
	}

	function positionPopover() {
		if (!activePopover || activePopover === 'notifications' || !anchor) return;
		const panel = host.querySelector(`[data-popover="${activePopover}"]`);
		const rect = anchor.getBoundingClientRect();
		const width = panel.getBoundingClientRect().width;
		const height = panel.getBoundingClientRect().height;
		const gap = 8;
		const inFooter = Boolean(anchor.closest('.sidebar-view__footer'));
		const leftAnchor = rect.right - width;
		const left = Math.max(8, Math.min(leftAnchor, innerWidth - width - 8));
		let top = inFooter ? rect.top - height - gap : rect.bottom + gap;
		if (!inFooter && top + height > innerHeight - 8) top = rect.top - height - gap;
		top = Math.max(8, Math.min(top, innerHeight - height - 8));
		panel.style.left = `${Math.round(left)}px`;
		panel.style.top = `${Math.round(top)}px`;
	}
	function closePopover() {
		if (!activePopover) return;
		host.querySelector(`[data-popover="${activePopover}"]`).hidden = true;
		anchor?.setAttribute('aria-expanded', 'false');
		anchor = null;
		activePopover = null;
	}
	function closeModal() {
		if (!activeModal) return;
		const panel = host.querySelector(`[data-modal="${activeModal}"]`);
		if (panel instanceof HTMLDialogElement && panel.open) panel.close();
		activeModal = null;
		document.body.classList.remove('ps-modal-open');
	}
	function loadNotificationList() {
		void listQuery?.loadIfNeeded?.().catch(() => undefined);
	}
	function openModal(name) {
		closePopover();
		closeModal();
		activeModal = name;
		const panel = host.querySelector(`[data-modal="${name}"]`);
		if (!(panel instanceof HTMLDialogElement)) return;
		document.body.classList.add('ps-modal-open');
		if (!panel.open) panel.showModal();
		panel.querySelector('[data-close-modal]')?.focus();
	}
	function openPopover(name, nextAnchor) {
		if (activePopover === name && anchor === nextAnchor) { closePopover(); return; }
		closePopover();
		closeModal();
		activePopover = name;
		anchor = nextAnchor;
		if (name === 'notifications') {
			loadNotificationList();
			notificationList.scrollTop = 0;
		}
		anchor?.setAttribute('aria-expanded', 'true');
		const panel = host.querySelector(`[data-popover="${name}"]`);
		panel.hidden = false;
		positionPopover();
		if (name === 'notifications') panel.querySelector('[data-overlay-action="close-notifications"]')?.focus();
	}
	function markLoadedRead(ids) {
		const marked = new Set((Array.isArray(ids) ? ids : [ids]).map(Number));
		const now = new Date().toISOString();
		older = older.map((row) => marked.has(Number(row.id)) && !row.acknowledged_at ? { ...row, acknowledged_at: now } : row);
	}
	async function loadOlder() {
		if (loadingOlder || !nextCursor || !notifications?.api?.list) return;
		const generation = listGeneration;
		const cursor = nextCursor;
		loadingOlder = true;
		olderError = false;
		syncMore();
		try {
			const page = await notifications.api.list({ beforeId: cursor, limit: NOTIFICATION_PAGE });
			if (generation !== listGeneration) return;
			const incoming = (page.notifications || []).filter((row) => !isDirectMessageMention(row));
			const seen = new Set(notificationRows().map((row) => String(row.id)));
			const added = incoming.filter((row) => !seen.has(String(row.id)));
			older = [...older, ...added];
			const next = page.next?.beforeId || null;
			nextCursor = !added.length && next === cursor ? null : next;
		} catch {
			olderError = true;
		} finally {
			loadingOlder = false;
			paintNotifications();
		}
	}
	async function openNotification(id) {
		const row = notificationRows().find((item) => String(item.id) === String(id));
		if (!row) return;
		if (!row.acknowledged_at) {
			try {
				await notifications.acknowledge(row.id);
				markLoadedRead(row.id);
			} catch { /* Follow the link even if marking it read fails. */ }
		}
		const href = notificationDestination(row);
		closePopover();
		closeModal();
		if (href) {
			document.dispatchEvent(new CustomEvent('parascene:navigate', { detail: { href } }));
			return;
		}
		if (row.type === 'tip' || row.type === 'credits') openModal('credits');
	}
	async function markAllRead() {
		if (markAllButton.disabled || markingAll) return;
		markingAll = true;
		markAllButton.disabled = true;
		try {
			await notifications.acknowledgeAll();
			markLoadedRead(notificationRows().map((row) => row.id));
		} finally {
			markingAll = false;
			paintNotifications();
		}
	}
	function onDialogClick(event) {
		const dialog = event.currentTarget;
		if (!(dialog instanceof HTMLDialogElement)) return;
		if (event.target === dialog || event.target.closest('[data-close-modal]')) {
			closeModal();
			return;
		}
		if (event.target.closest('a[data-spa-link]')) {
			closeModal();
			return;
		}
		const action = event.target.closest('[data-overlay-action]')?.dataset.overlayAction;
		if (action === 'claim-credits') void claimDailyCredits();
		else if (action === 'retry-credits') void refreshCredits();
		else if (action) onAction?.({ action });
	}
	function onDialogClose(event) {
		const dialog = event.currentTarget;
		if (!(dialog instanceof HTMLDialogElement)) return;
		if (activeModal && dialog.getAttribute('data-modal') === activeModal) {
			activeModal = null;
			document.body.classList.remove('ps-modal-open');
		}
	}
	function onClick(event) {
		if (event.target.closest('dialog[data-modal]')) return;
		const note = event.target.closest('[data-notification-id]');
		if (note) {
			void openNotification(note.dataset.notificationId);
			return;
		}
		const account = event.target.closest('[data-account-action]');
		if (account) { event.preventDefault(); const action = account.dataset.accountAction; closePopover(); onAction?.({ action }); return; }
		const overlayAction = event.target.closest('[data-overlay-action]')?.dataset.overlayAction;
		if (overlayAction === 'close-notifications') {
			const returnFocus = anchor;
			closePopover();
			returnFocus?.focus?.();
			return;
		}
		if (overlayAction === 'load-more') { void loadOlder(); return; }
		if (overlayAction === 'mark-all-read') { void markAllRead(); return; }
		if (overlayAction) onAction?.({ action: overlayAction });
	}
	function onPointerDown(event) {
		if (activePopover && !host.querySelector(`[data-popover="${activePopover}"]`).contains(event.target) && !anchor?.contains(event.target)) closePopover();
	}
	function onKeydown(event) {
		if (event.key !== 'Escape' || !activePopover) return;
		const returnFocus = anchor;
		closePopover();
		returnFocus?.focus?.();
	}
	creditsDialog.addEventListener('click', onDialogClick);
	creditsDialog.addEventListener('close', onDialogClose);
	host.addEventListener('click', onClick);
	document.addEventListener('pointerdown', onPointerDown, true);
	document.addEventListener('keydown', onKeydown);
	window.addEventListener('resize', positionPopover);
	window.addEventListener('scroll', positionPopover, true);
	return {
		open(name, element) {
			if (name === 'notifications' || name === 'notifications-full') {
				openPopover('notifications', element);
				return;
			}
			if (name === 'credits') {
				openModal('credits');
				if (
					creditsQuery &&
					creditsQuery.status !== 'loading' &&
					creditsQuery.status !== 'refreshing' &&
					(!creditsQuery.data || creditsQuery.isStale())
				) {
					void refreshCredits();
				}
			} else openPopover(name, element);
		},
		destroy() {
			unsubscribeCredits?.();
			unsubscribeNotifications?.();
			creditsDialog.removeEventListener('click', onDialogClick);
			creditsDialog.removeEventListener('close', onDialogClose);
			host.removeEventListener('click', onClick);
			document.removeEventListener('pointerdown', onPointerDown, true);
			document.removeEventListener('keydown', onKeydown);
			window.removeEventListener('resize', positionPopover);
			window.removeEventListener('scroll', positionPopover, true);
			document.body.classList.remove('ps-modal-open');
			host.remove();
		}
	};
}
