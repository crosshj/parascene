/**
 * Add / edit form for daily and weekly challenge pins. Data goes through the
 * promo pins provider. Days follow US Eastern time (the server owns the exact window).
 */

import { segmentedControlHtml } from '../../components/SegmentedControl/SegmentedControl.js';
import { escapeHtml } from '../../utils/dom.js';
import { dateToLocalYmd } from '../../shared.js';
import { renderOrganizeCalendarHtml } from './views/organizeBoardView.js';

const DAY_MS = 86400000;
const PUBLIC_SITE_ORIGIN = 'https://www.parascene.com';

function addDays(ymd, days) {
	return new Date(Date.parse(`${ymd}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

function sundayOf(ymd) {
	return addDays(ymd, -new Date(`${ymd}T00:00:00Z`).getUTCDay());
}

function dayLabel(ymd) {
	return new Date(`${ymd}T12:00:00Z`).toLocaleDateString('en-US', {
		weekday: 'short',
		month: 'short',
		day: 'numeric',
		timeZone: 'UTC'
	});
}

/** @param {'daily' | 'weekly'} kind @param {string} ymd */
function slotFor(kind, ymd) {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null;
	const start = kind === 'weekly' ? sundayOf(ymd) : ymd;
	const last = addDays(start, kind === 'weekly' ? 6 : 1);
	return { id: `${kind}-${start}`, start, last };
}

function thumbHtml(creation) {
	const src = creation?.thumbnail_url ? escapeHtml(creation.thumbnail_url) : '';
	return `<span class="challenges-promo-pin-thumb" aria-hidden="true">${src ? `<img src="${src}" alt="" loading="lazy" />` : ''}</span>`;
}

function pinTitle(pin) {
	return pin.creation?.title || pin.title || `Creation ${pin.creation?.id ?? ''}`.trim();
}

/**
 * Add / edit form, mounted into the organizer's shared challenge modal body.
 * It handles its own submit and calendar clicks and stops them there, so the
 * board's challenge form handlers never see them.
 * @param {HTMLElement} container
 * @param {{
 *   pin?: object | null,
 *   pins?: object[],
 *   today?: string,
 *   lookup: (ref: string, opts?: { signal?: AbortSignal }) => Promise<object | null>,
 *   save: (pin: { kind: string, ymd: string, creation_ref: string, replaces?: string }) => Promise<unknown>,
 *   onSaved?: () => void,
 *   onCancel?: () => void
 * }} opts `pin` opens in edit mode; `pins` drives the calendar dots and replace warning.
 * @returns {{ dispose: () => void, focus: () => void }}
 */
export function mountPromoPinEditor(container, opts) {
	const pin = opts.pin || null;
	const pins = Array.isArray(opts.pins) ? opts.pins : [];
	const today = opts.today || dateToLocalYmd();
	const editingId = pin?.id || null;

	container.innerHTML = `<form class="challenge-pane-admin-config-form challenges-promo-pin-editor" novalidate>
			<div class="challenge-pane-admin-form-main challenges-promo-pin-editor-body">
				<label class="challenge-pane-label">Creation link
					<input type="text" class="challenge-pane-input" name="creation_ref" maxlength="2000" autocomplete="off"
						placeholder="https://www.parascene.com/creations/12345" data-promo-pin-ref />
				</label>
				<div class="challenges-promo-pin-preview" data-promo-pin-preview hidden></div>
				<div class="challenges-promo-pin-when" data-promo-pin-when hidden>
					${segmentedControlHtml({
						label: 'Pin type',
						value: 'daily',
						options: [
							{ id: 'daily', label: 'Daily' },
							{ id: 'weekly', label: 'Weekly' }
						]
					})}
					<div data-promo-pin-calendar></div>
					<p class="challenges-promo-pin-hint" data-promo-pin-hint hidden></p>
				</div>
				<p class="challenges-promo-pin-warning" data-promo-pin-replaces role="status" hidden></p>
			</div>
			<div class="challenge-pane-admin-form-footer">
				<p class="challenge-pane-form-error" data-promo-pin-error role="alert" hidden></p>
				<div class="challenge-pane-admin-form-footer-actions">
					<button type="button" class="challenges-organize-text-btn" data-promo-pin-cancel>Cancel</button>
					<button type="submit" class="btn-primary" data-promo-pin-submit disabled>${pin ? 'Update' : 'Save'}</button>
				</div>
			</div>
		</form>`;

	const form = container.querySelector('form');
	const refInput = container.querySelector('[data-promo-pin-ref]');
	const preview = container.querySelector('[data-promo-pin-preview]');
	const when = container.querySelector('[data-promo-pin-when]');
	const segmented = container.querySelector('[data-segmented-control]');
	const calendar = container.querySelector('[data-promo-pin-calendar]');
	const hint = container.querySelector('[data-promo-pin-hint]');
	const replacesEl = container.querySelector('[data-promo-pin-replaces]');
	const errorEl = container.querySelector('[data-promo-pin-error]');
	const submit = container.querySelector('[data-promo-pin-submit]');

	/** @type {'daily' | 'weekly'} */
	let kind = 'daily';
	let selectedYmd = pin?.slot || today;
	let monthYmd = selectedYmd;
	/** @type {object | null} */
	let creation = null;
	let busy = false;
	let disposed = false;
	let previewTimer = 0;
	/** @type {AbortController | null} */
	let previewAbort = null;

	const showError = (message) => {
		errorEl.textContent = message || '';
		errorEl.hidden = !message;
	};

	const setKind = (next) => {
		kind = next === 'weekly' ? 'weekly' : 'daily';
		for (const btn of segmented?.querySelectorAll('[data-segmented-value]') || []) {
			const on = btn.getAttribute('data-segmented-value') === kind;
			btn.classList.toggle('is-active', on);
			btn.setAttribute('aria-checked', on ? 'true' : 'false');
			btn.tabIndex = on ? 0 : -1;
		}
	};

	const paintWhen = () => {
		when.hidden = !creation;
		const slot = slotFor(kind, selectedYmd);
		if (creation) {
			calendar.innerHTML = renderOrganizeCalendarHtml({
				track: kind === 'weekly' ? 'weekly' : 'monthly',
				monthYmd,
				startYmd: slot?.start || '',
				endYmd: kind === 'weekly' ? slot?.last || '' : slot?.start || '',
				occupied: [],
				pinWindows: pins
					.filter((row) => row.kind === kind && row.id !== editingId)
					.map((row) => ({
						kind: 'open',
						start: row.slot,
						end: kind === 'weekly' ? addDays(row.slot, 6) : row.slot,
						label: `Pinned: ${pinTitle(row)}`
					})),
				hint: kind === 'weekly'
					? 'Click any day to pick its week. Dots mark weeks that already have a weekly pin.'
					: 'Click the day this daily is for. Dots mark days that already have a daily pin.'
			});
		}
		const inSlot = (row) =>
			row.kind === kind && (kind === 'weekly' ? sundayOf(row.slot) === slot.start : row.slot === slot.start);
		const taken = slot && creation ? pins.find((row) => inSlot(row) && row.id !== editingId) : null;
		const moves = pin && slot && pin.id !== slot.id ? `Moves from ${dayLabel(pin.slot)}.` : '';
		hint.textContent = moves;
		hint.hidden = !moves;
		const period = kind === 'weekly' ? 'week' : 'day';
		const warning = !taken
			? ''
			: Number(taken.creation?.id) === Number(creation.id)
				? `This creation is already pinned to this ${period}.`
				: `Replaces “${pinTitle(taken)}”, which is pinned to this ${period}.`;
		replacesEl.textContent = warning;
		replacesEl.hidden = !warning;
		submit.disabled = busy || !creation || !slot;
	};

	const paintPreview = (state) => {
		if (state === 'none') {
			preview.hidden = true;
			preview.innerHTML = '';
			return;
		}
		preview.hidden = false;
		if (state === 'loading') {
			preview.innerHTML = '<span class="challenge-pane-muted">Looking up creation…</span>';
			return;
		}
		if (typeof state === 'string') {
			preview.innerHTML = `<span class="challenge-pane-form-error">${escapeHtml(state)}</span>`;
			return;
		}
		const note = state.unavailable
			? 'No longer available'
			: state.published
				? state.media_type === 'image' ? 'Image' : state.media_type === 'audio' ? 'Song' : 'Video'
				: state.can_publish
					? 'Not published yet. Saving publishes it.'
					: 'Not published. Only its creator can publish it.';
		preview.innerHTML = `${thumbHtml(state)}
			<span class="challenges-promo-pin-row-text">
				<span class="challenges-promo-pin-row-title">${escapeHtml(state.title || `Creation ${state.id}`)}</span>
				<span class="challenge-pane-muted">${escapeHtml(note)}</span>
			</span>`;
	};

	const stopLookup = () => {
		window.clearTimeout(previewTimer);
		previewAbort?.abort();
		previewAbort = null;
	};

	const lookUp = async () => {
		stopLookup();
		creation = null;
		const ref = refInput.value.trim();
		if (!ref) {
			paintPreview('none');
			paintWhen();
			return;
		}
		previewAbort = new AbortController();
		const { signal } = previewAbort;
		paintPreview('loading');
		paintWhen();
		try {
			const found = await opts.lookup(ref, { signal });
			if (signal.aborted || disposed) return;
			creation = found && !found.unavailable && (found.published || found.can_publish) ? found : null;
			paintPreview(found || 'That creation was not found.');
		} catch (err) {
			if (signal.aborted || disposed) return;
			paintPreview(err?.message || 'That creation was not found.');
		}
		paintWhen();
	};

	const save = async () => {
		if (busy) return;
		if (!creation && !refInput.readOnly && refInput.value.trim()) await lookUp();
		if (disposed || busy || submit.disabled || !creation) return;
		busy = true;
		showError('');
		paintWhen();
		try {
			const payload = { kind, ymd: selectedYmd, creation_ref: String(creation.id) };
			if (editingId) payload.replaces = editingId;
			await opts.save(payload);
			if (disposed) return;
			dispose();
			opts.onSaved?.();
		} catch (err) {
			if (!disposed) showError(err?.message || 'Could not save.');
		} finally {
			busy = false;
			if (!disposed) paintWhen();
		}
	};

	const dispose = () => {
		if (disposed) return;
		disposed = true;
		stopLookup();
	};

	refInput.addEventListener('input', () => {
		if (refInput.readOnly) return;
		window.clearTimeout(previewTimer);
		if (creation) {
			creation = null;
			paintWhen();
		}
		previewTimer = window.setTimeout(() => void lookUp(), 300);
	});
	// A disabled Save blocks the browser's Enter-to-submit, so handle Enter here.
	refInput.addEventListener('keydown', (event) => {
		if (event.key !== 'Enter' || event.isComposing) return;
		event.preventDefault();
		void save();
	});
	segmented?.addEventListener('click', (event) => {
		const option = event.target instanceof Element ? event.target.closest('[data-segmented-value]') : null;
		if (!(option instanceof HTMLButtonElement)) return;
		setKind(option.getAttribute('data-segmented-value'));
		paintWhen();
	});
	calendar.addEventListener('click', (event) => {
		event.stopPropagation();
		const target = event.target instanceof Element ? event.target : null;
		const month = target?.closest('[data-organize-cal-month]');
		const day = target?.closest('[data-organize-cal-day]');
		if (month) {
			monthYmd = month.getAttribute('data-organize-cal-month') || monthYmd;
		} else if (day instanceof HTMLButtonElement && !day.disabled) {
			selectedYmd = day.getAttribute('data-organize-cal-day') || selectedYmd;
		} else {
			return;
		}
		paintWhen();
	});
	form.addEventListener('submit', (event) => {
		event.preventDefault();
		event.stopPropagation();
		void save();
	});
	container.querySelector('[data-promo-pin-cancel]')?.addEventListener('click', () => {
		dispose();
		opts.onCancel?.();
	});

	setKind(pin?.kind || 'daily');
	if (pin) {
		refInput.value = pin.creation?.id ? `${PUBLIC_SITE_ORIGIN}/creations/${pin.creation.id}` : '';
		refInput.readOnly = true;
		creation = pin.creation && pin.creation.published && !pin.creation.unavailable ? pin.creation : null;
		paintPreview(pin.creation || 'That creation was not found.');
	} else {
		paintPreview('none');
	}
	paintWhen();

	return {
		dispose,
		focus: () => (pin ? segmented?.querySelector('.is-active') : refInput)?.focus()
	};
}
