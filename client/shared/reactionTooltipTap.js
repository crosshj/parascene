import { setupFloatingWhoTooltips, hideFloatingWhoTooltip, hoverTooltipsEnabled } from './whoLabels.js';

/**
 * Who-tooltips on mobile:
 * - Tap (no conflict): chips/counts with data-who-tap="1" or readonly reaction chips
 * - Long-press: interactive pills / comment buttons / like buttons with data-tooltip
 *
 * Safe to call multiple times; only attaches once per container.
 */

const WHO_TOOLTIP_SEL =
	'.comment-reaction-chip[data-tooltip], .comment-reaction-pill[data-tooltip], .who-tooltip[data-tooltip], [data-tooltip].who-tooltip';

const TAP_SHOW_SEL =
	'.comment-reaction-chip[data-tooltip], .comment-reactions-readonly .comment-reaction-pill[data-tooltip], .who-tooltip[data-tooltip][data-who-tap="1"]';

const LONG_PRESS_SEL =
	'.comment-reaction-pill[data-tooltip], [data-tooltip][data-who-longpress="1"], button[data-like-button][data-tooltip], button[data-comment-button][data-tooltip], a[data-chat-doom-comments][data-tooltip]';

const LONG_PRESS_MS = 450;
const LONG_PRESS_MOVE_PX = 20;
const LONG_PRESS_MOVE_SQ = LONG_PRESS_MOVE_PX * LONG_PRESS_MOVE_PX;

function closeTooltipsIn(container, onOutsidePointerDown) {
	container.querySelectorAll(`${WHO_TOOLTIP_SEL}.is-tooltip-visible, [data-tooltip].is-tooltip-visible`).forEach((el) => {
		el.classList.remove('is-tooltip-visible');
	});
	document.removeEventListener('pointerdown', onOutsidePointerDown, true);
	hideFloatingWhoTooltip();
}

/**
 * Tap-to-show for readonly chips and like counts (data-who-tap="1").
 * Dismiss: tap again on the chip, or tap anywhere else.
 */
export function setupReactionTooltipTap(container, { signal } = {}) {
	if (!container || container.dataset.reactionTooltipAttached === 'true') return;
	container.dataset.reactionTooltipAttached = 'true';

	const onDismissTap = (e) => {
		const chip = e?.target?.closest?.(TAP_SHOW_SEL);
		if (chip && container.contains(chip)) return;
		closeTooltipsIn(container, onDismissTap);
	};

	container.addEventListener('click', (e) => {
		const chip = e.target?.closest?.(TAP_SHOW_SEL);
		if (!chip || !container.contains(chip)) {
			closeTooltipsIn(container, onDismissTap);
			return;
		}
		// Don't steal clicks on interactive pills (those use long-press).
		if (chip.matches('.comment-reaction-pill') && !chip.closest('.comment-reactions-readonly')) {
			return;
		}
		e.preventDefault();
		e.stopPropagation();
		const wasVisible = chip.classList.contains('is-tooltip-visible');
		closeTooltipsIn(container, onDismissTap);
		if (!wasVisible) {
			chip.classList.add('is-tooltip-visible');
			requestAnimationFrame(() => {
				if (!signal?.aborted && container.isConnected) document.addEventListener('pointerdown', onDismissTap, true);
			});
		}
	});
	signal?.addEventListener('abort', onDismissTap, { once: true });
}

/**
 * Long-press to show who on interactive reaction pills, comment buttons, etc.
 * Short tap is left to existing handlers (toggle / navigate).
 * Dismiss: tap anywhere after it opens. Scroll keeps it glued to the control.
 */
export function setupReactionTooltipLongPress(container, { signal } = {}) {
	if (!container || container.dataset.reactionLongPressAttached === 'true') return;
	container.dataset.reactionLongPressAttached = 'true';

	const onDismissTap = (e) => {
		const node = e?.target instanceof Element ? e.target : e?.target?.parentElement;
		const open = node?.closest?.('[data-tooltip].is-tooltip-visible');
		// This pointerdown would also start a new long-press and a like click.
		if (open && container.contains(open)) {
			open.dataset.whoLongPressSuppressClick = '1';
			e.stopPropagation();
		}
		closeTooltipsIn(container, onDismissTap);
	};

	const armDismiss = () => {
		requestAnimationFrame(() => {
			if (signal?.aborted || !container.isConnected) return;
			document.addEventListener('pointerdown', onDismissTap, true);
		});
	};

	let timer = null;
	let targetEl = null;
	let activePointerId = null;
	let startX = 0;
	let startY = 0;
	let didLongPress = false;

	const clearTimer = () => {
		if (timer) {
			clearTimeout(timer);
			timer = null;
		}
	};

	const onStart = (e) => {
		if (e.pointerType === 'mouse' || e.button !== 0) return;
		const el = e.target?.closest?.(LONG_PRESS_SEL);
		if (!el || !container.contains(el) || !el.hasAttribute('data-tooltip')) return;
		if (el.closest('.comment-reactions-readonly')) return;
		clearTimer();
		didLongPress = false;
		targetEl = el;
		activePointerId = e.pointerId;
		startX = e.clientX;
		startY = e.clientY;
		timer = setTimeout(() => {
			timer = null;
			if (!targetEl) return;
			didLongPress = true;
			closeTooltipsIn(container, onDismissTap);
			targetEl.classList.add('is-tooltip-visible');
			armDismiss();
			try {
				if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(10);
			} catch {
				// ignore
			}
		}, LONG_PRESS_MS);
	};

	const onMove = (e) => {
		if (activePointerId === null || e.pointerId !== activePointerId) return;
		const dx = e.clientX - startX;
		const dy = e.clientY - startY;
		if (dx * dx + dy * dy > LONG_PRESS_MOVE_SQ) clearTimer();
	};

	const onEnd = (e) => {
		if (activePointerId !== null && e.pointerId !== activePointerId) return;
		const wasLong = didLongPress;
		const el = targetEl;
		clearTimer();
		activePointerId = null;
		targetEl = null;
		if (wasLong) {
			e.preventDefault();
			if (el) {
				el.dataset.whoLongPressSuppressClick = '1';
				setTimeout(() => {
					delete el.dataset.whoLongPressSuppressClick;
				}, 700);
			}
		}
		didLongPress = false;
	};

	container.addEventListener(
		'click',
		(e) => {
			const el = e.target?.closest?.(LONG_PRESS_SEL);
			if (el?.dataset?.whoLongPressSuppressClick === '1') {
				e.preventDefault();
				e.stopPropagation();
				delete el.dataset.whoLongPressSuppressClick;
			}
		},
		true
	);

	container.addEventListener('pointerdown', onStart);
	container.addEventListener('pointermove', onMove);
	container.addEventListener('pointerup', onEnd);
	container.addEventListener('pointercancel', onEnd);
	container.addEventListener('contextmenu', (e) => {
		if (hoverTooltipsEnabled()) return;
		if (e.target?.closest?.(LONG_PRESS_SEL)) e.preventDefault();
	});
	signal?.addEventListener('abort', () => { clearTimer(); onDismissTap(); }, { once: true });
}

/**
 * Attach both tap and long-press who-tooltip handlers + floating hover layer.
 */
export function setupWhoTooltips(container, options = {}) {
	setupReactionTooltipTap(container, options);
	setupReactionTooltipLongPress(container, options);
	setupFloatingWhoTooltips(container, options);
}
