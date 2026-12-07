const BOOK_PATH = 'M12 6.04A8.97 8.97 0 0 0 6 3.75c-1.05 0-2.06.18-3 .51v14.25A8.99 8.99 0 0 1 6 18c2.3 0 4.41.87 6 2.29m0-14.25a8.97 8.97 0 0 1 6-2.29c1.05 0 2.06.18 3 .51v14.25A8.99 8.99 0 0 0 18 18a8.97 8.97 0 0 0-6 2.29m0-14.25v14.25';

export function pendingOriginStep() {
	if (typeof document === 'undefined') return '';
	const step = document.documentElement?.dataset?.originStep || '';
	return step === 'username' || step === 'avatar' ? step : '';
}

/** Read-only stand-in for an input while the origin story is unfinished. Shown only under :root[data-origin-step]. */
export function originGateHtml(label, className = '') {
	return `<button type="button" class="origin-gate${className ? ` ${className}` : ''}" data-origin-open="next"><svg class="origin-gate__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${BOOK_PATH}"/></svg>${label}</button>`;
}
