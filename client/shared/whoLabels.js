/**
 * Shared who-list formatting + body-level float tooltips.
 * Shape: ["@a", "@b", 3] → "@a, @b, and 3 others"
 *
 * Float is required because overflow:hidden parents (feed strips, chat scroller,
 * creation-detail action strip, profile lists) clip CSS ::after tooltips.
 */

export function formatWhoTooltip(arr) {
	if (!Array.isArray(arr) || arr.length === 0) return '';
	const last = arr[arr.length - 1];
	const others = typeof last === 'number' ? last : 0;
	const strings = (typeof last === 'number' ? arr.slice(0, -1) : arr).filter((s) => typeof s === 'string' && s);
	if (strings.length === 0 && others <= 0) return '';
	// People without a username are only counted, so a list can be all count and no names.
	if (strings.length === 0) return `${others} ${others === 1 ? 'person' : 'people'}`;
	const parts = [...strings];
	if (others > 0) {
		parts.push(`and ${others} ${others === 1 ? 'other' : 'others'}`);
	}
	return parts.join(', ');
}

export function whoListCount(arr) {
	if (!Array.isArray(arr) || arr.length === 0) return 0;
	const last = arr[arr.length - 1];
	const others = typeof last === 'number' ? last : 0;
	const strings = (typeof last === 'number' ? arr.slice(0, -1) : arr).filter((s) => typeof s === 'string');
	return strings.length + others;
}

/**
 * Apply or clear data-tooltip on an element from a who-list array.
 */
export function applyWhoTooltipAttr(el, whoList) {
	if (!(el instanceof HTMLElement)) return;
	const tip = formatWhoTooltip(whoList);
	el.classList.add('who-tooltip');
	if (tip) {
		el.setAttribute('data-tooltip', tip);
	} else {
		el.removeAttribute('data-tooltip');
		el.classList.remove('is-tooltip-visible');
		if (floatAnchor === el) hideFloatingWhoTooltip();
	}
}

const FLOAT_ANCHOR_SEL =
	'.who-tooltip[data-tooltip], .comment-reaction-pill[data-tooltip], .comment-reaction-chip[data-tooltip]';

const TOP_CHROME_SEL = '.mobile-header-view, .app-overlay__chrome, .app-outlet__header, .chat-doom-comments-head';
const BOTTOM_CHROME_SEL = '.mobile-bottom-nav-wrap, .app-outlet__composer, .app-outlet__search-composer, .app-outlet__challenge-nav';

/** @type {HTMLElement | null} */
let floatEl = null;
/** @type {HTMLElement | null} */
let floatAnchor = null;

/**
 * Phones synthesize mouseover for a tap or for whatever lands under the finger
 * when a scroll ends, and that hover sticks. Who-lists on those devices open
 * only from an explicit tap or long-press.
 */
export function hoverTooltipsEnabled() {
	return typeof window !== 'undefined'
		&& typeof window.matchMedia === 'function'
		&& window.matchMedia('(hover: hover) and (pointer: fine)').matches;
}

let lastTouchAt = 0;
let touchWatchAttached = false;

function noteTouch(event) {
	if (event.pointerType === 'touch') lastTouchAt = Date.now();
}

function recentTouch() {
	return Date.now() - lastTouchAt < 800;
}

function watchTouchHover() {
	if (touchWatchAttached || typeof window === 'undefined') return;
	touchWatchAttached = true;
	window.addEventListener('pointerdown', noteTouch, true);
	window.addEventListener('pointerup', noteTouch, true);
	window.addEventListener('pointercancel', noteTouch, true);
}

/**
 * anchor/tooltip/insets are visual-viewport coordinates (getBoundingClientRect).
 * Returned left/top are layout-viewport coordinates for position:fixed.
 * Null means the anchor is under the header, past the bottom chrome, or off screen.
 */
export function whoTooltipPosition({ anchor, tooltip, viewport, topInset = 0, bottomInset = null }) {
	const margin = 8;
	const gap = 8;
	const offsetLeft = viewport.offsetLeft || 0;
	const offsetTop = viewport.offsetTop || 0;
	const viewLeft = offsetLeft + margin;
	const viewRight = offsetLeft + viewport.width - margin;
	const viewTop = offsetTop + Math.max(margin, (topInset || 0) + gap);
	const floor = bottomInset == null
		? viewport.height - margin
		: Math.min(viewport.height - margin, bottomInset - gap);
	const viewBottom = offsetTop + floor;

	const anchorLeft = anchor.left + offsetLeft;
	const anchorRight = (anchor.right ?? anchor.left) + offsetLeft;
	const anchorTop = anchor.top + offsetTop;
	const anchorBottom = (anchor.bottom ?? anchor.top) + offsetTop;
	if (anchorBottom <= viewTop || anchorTop >= viewBottom) return null;
	if (anchorRight <= viewLeft || anchorLeft >= viewRight) return null;

	const width = tooltip.width || 0;
	const height = tooltip.height || 0;
	const maxLeft = Math.max(viewLeft, viewRight - width);
	const left = Math.min(Math.max((anchorLeft + anchorRight) / 2 - width / 2, viewLeft), maxLeft);

	const aboveTop = anchorTop - gap - height;
	const belowTop = anchorBottom + gap;
	const fitsAbove = aboveTop >= viewTop;
	const fitsBelow = belowTop + height <= viewBottom;
	const placement = fitsAbove || !fitsBelow ? 'above' : 'below';
	let top = placement === 'above' ? aboveTop : belowTop;
	const maxTop = Math.max(viewTop, viewBottom - height);
	top = Math.min(Math.max(top, viewTop), maxTop);
	return { left: Math.round(left), top: Math.round(top), placement };
}

function ensureFloatEl() {
	if (typeof document === 'undefined') return null;
	if (floatEl && floatEl.isConnected) return floatEl;
	floatEl = document.createElement('div');
	floatEl.className = 'who-tooltip-float';
	floatEl.setAttribute('role', 'tooltip');
	floatEl.hidden = true;
	(document.body || document.documentElement).appendChild(floatEl);
	return floatEl;
}

function viewportBox() {
	const viewport = window.visualViewport;
	return {
		offsetLeft: viewport?.offsetLeft || 0,
		offsetTop: viewport?.offsetTop || 0,
		width: viewport?.width || window.innerWidth || 0,
		height: viewport?.height || window.innerHeight || 0,
	};
}

function chromeRect(el, viewportWidth) {
	if (!(el instanceof HTMLElement) || el.hidden) return null;
	const style = getComputedStyle(el);
	if (style.display === 'none' || style.visibility === 'hidden') return null;
	const rect = el.getBoundingClientRect();
	if (rect.height < 8 || rect.width < Math.min(160, viewportWidth * 0.4)) return null;
	return rect;
}

function chromeInsets(anchorRect) {
	const box = viewportBox();
	let top = 0;
	let bottom = null;
	for (const el of document.querySelectorAll(TOP_CHROME_SEL)) {
		const rect = chromeRect(el, box.width);
		if (!rect || rect.bottom <= 0 || rect.top >= anchorRect.top) continue;
		if (rect.left > anchorRect.right || rect.right < anchorRect.left) continue;
		top = Math.max(top, rect.bottom);
	}
	for (const el of document.querySelectorAll(BOTTOM_CHROME_SEL)) {
		const rect = chromeRect(el, box.width);
		if (!rect || rect.top >= box.height || rect.bottom <= anchorRect.bottom) continue;
		if (rect.left > anchorRect.right || rect.right < anchorRect.left) continue;
		bottom = bottom == null ? rect.top : Math.min(bottom, rect.top);
	}
	return { top, bottom };
}

function positionFloatingWhoTooltip(anchor) {
	const el = ensureFloatEl();
	if (!(anchor instanceof HTMLElement) || !el) return;
	if (!anchor.isConnected) {
		hideFloatingWhoTooltip();
		return;
	}
	const tip = anchor.getAttribute('data-tooltip') || '';
	if (!tip) {
		hideFloatingWhoTooltip();
		return;
	}

	el.textContent = tip;
	// [hidden] is display:none and measures as 0. visibility keeps the box.
	el.hidden = false;
	el.style.visibility = 'hidden';

	const anchorRect = anchor.getBoundingClientRect();
	const tipRect = el.getBoundingClientRect();
	const insets = chromeInsets(anchorRect);
	const placed = whoTooltipPosition({
		anchor: anchorRect,
		tooltip: { width: tipRect.width || 160, height: tipRect.height || 40 },
		viewport: viewportBox(),
		topInset: insets.top,
		bottomInset: insets.bottom,
	});
	if (!placed) {
		// Keep the anchor so a scroll back into the safe band can show it again.
		el.hidden = true;
		el.style.visibility = '';
		return;
	}

	el.style.visibility = '';
	el.style.left = `${placed.left}px`;
	el.style.top = `${placed.top}px`;
	el.dataset.placement = placed.placement;
}

export function showFloatingWhoTooltip(anchor) {
	if (!(anchor instanceof HTMLElement)) return;
	if (!anchor.getAttribute('data-tooltip')) return;
	floatAnchor = anchor;
	positionFloatingWhoTooltip(anchor);
}

export function hideFloatingWhoTooltip() {
	floatAnchor = null;
	if (floatEl) {
		floatEl.hidden = true;
		floatEl.style.visibility = '';
		floatEl.textContent = '';
		delete floatEl.dataset.placement;
	}
}

/**
 * Desktop hover + sync with `.is-tooltip-visible` (mobile tap/long-press).
 * Safe to call multiple times; attaches once per container.
 */
export function setupFloatingWhoTooltips(container, { signal } = {}) {
	const root =
		container instanceof Document
			? container.body || container.documentElement
			: container instanceof HTMLElement
				? container
				: null;
	if (!root) return;

	if (root.dataset.whoFloatAttached === 'true') {
		ensureFloatEl();
		return;
	}
	root.dataset.whoFloatAttached = 'true';
	ensureFloatEl();
	watchTouchHover();

	const onScrollOrResize = () => {
		if (floatAnchor) positionFloatingWhoTooltip(floatAnchor);
	};
	window.addEventListener('scroll', onScrollOrResize, { capture: true, signal });
	window.addEventListener('resize', onScrollOrResize, { signal });
	window.visualViewport?.addEventListener('scroll', onScrollOrResize, { signal });
	window.visualViewport?.addEventListener('resize', onScrollOrResize, { signal });

	const showFromEvent = (e) => {
		if (!hoverTooltipsEnabled() || recentTouch()) return;
		const anchor = e.target?.closest?.(FLOAT_ANCHOR_SEL);
		if (!anchor || !root.contains(anchor)) return;
		showFloatingWhoTooltip(anchor);
	};

	const hideFromEvent = (e) => {
		if (!hoverTooltipsEnabled()) return;
		const anchor = e.target?.closest?.(FLOAT_ANCHOR_SEL);
		if (!anchor || !root.contains(anchor)) return;
		// Tap/long-press owns this one until an outside tap clears the class.
		if (anchor.classList.contains('is-tooltip-visible')) return;
		const next = e.relatedTarget;
		if (next instanceof Node && (anchor.contains(next) || (floatEl && floatEl.contains(next)))) return;
		if (floatAnchor === anchor) hideFloatingWhoTooltip();
	};

	// pointer*: mouse and pen. Touch uses tap/long-press; phones also emit mouseover.
	root.addEventListener('pointerover', (e) => {
		if (e.pointerType && e.pointerType !== 'mouse') return;
		showFromEvent(e);
	}, { signal });
	root.addEventListener('pointerout', (e) => {
		if (e.pointerType && e.pointerType !== 'mouse') return;
		hideFromEvent(e);
	}, { signal });

	// mouse*: backup for environments that don't fire pointer events on hover.
	root.addEventListener('mouseover', showFromEvent, { signal });
	root.addEventListener('mouseout', hideFromEvent, { signal });

	const mo = new MutationObserver((mutations) => {
		for (const m of mutations) {
			if (m.type !== 'attributes' || m.attributeName !== 'class') continue;
			const el = m.target;
			if (!(el instanceof HTMLElement) || !el.matches?.(FLOAT_ANCHOR_SEL)) continue;
			if (el.classList.contains('is-tooltip-visible') && el.hasAttribute('data-tooltip')) {
				showFloatingWhoTooltip(el);
			} else if (floatAnchor === el) {
				hideFloatingWhoTooltip();
			}
		}
	});
	mo.observe(root, { attributes: true, subtree: true, attributeFilter: ['class'] });
	signal?.addEventListener('abort', () => { mo.disconnect(); delete root.dataset.whoFloatAttached; hideFloatingWhoTooltip(); }, { once: true });
}
