/**
 * Puts a button in its busy state while an async action runs: the spinner replaces the
 * label (`.button-busy` in /entry-action.css) and the button stays disabled.
 * Clearing restores `disabled` to `enabled`, so callers with their own rules pass it.
 */
export function setButtonBusy(button, busy, { enabled = true } = {}) {
	if (!button) return;
	button.classList.toggle('button-busy', Boolean(busy));
	if (busy) {
		button.setAttribute('aria-busy', 'true');
		button.disabled = true;
		return;
	}
	button.removeAttribute('aria-busy');
	button.disabled = !enabled;
}
