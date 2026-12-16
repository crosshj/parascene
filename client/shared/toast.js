/**
 * Show confirmations at the bottom and errors at the top of the viewport.
 * @param {string} message - Text to show
 * @param {{ durationMs?: number, error?: boolean }} [opts] - durationMs defaults to 2000
 */
export function showToast(message, opts = {}) {
	const durationMs = Number.isFinite(opts.durationMs) ? opts.durationMs : 2000;

	const error = opts.error === true;
	let container = document.querySelector(error ? '.app-toast-errors' : '.app-toast-container:not(.app-toast-errors)');
	if (!container) {
		container = document.createElement('div');
		container.className = 'app-toast-container';
		if (error) container.classList.add('app-toast-errors');
		container.setAttribute('aria-live', error ? 'assertive' : 'polite');
		container.setAttribute('aria-atomic', 'true');
		document.body.appendChild(container);
	}

	const el = document.createElement('div');
	el.className = 'app-toast';
	el.textContent = message;
	// Repeated attempts refresh one warning instead of stacking duplicates.
	if (error) container.replaceChildren(el);
	else container.appendChild(el);

	// Trigger reflow so transition runs
	el.offsetHeight;
	el.classList.add('app-toast-visible');

	const t = setTimeout(() => {
		el.classList.remove('app-toast-visible');
		setTimeout(() => {
			el.remove();
		}, 200);
	}, durationMs);

	return () => clearTimeout(t);
}
