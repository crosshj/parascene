export function mountDraftLayout(form, { expand, trigger }) {
	const input = form.querySelector('textarea');
	const originalPlaceholder = input.placeholder;
	input.placeholder = 'Ask anything…';
	const row = input.parentElement;
	const viewport = window.visualViewport;
	let expanded = false;
	form.classList.add('is-assistant');
	row.append(expand);

	function setExpanded(value) {
		expanded = value;
		form.classList.toggle('is-assistant-expanded', value);
		expand.setAttribute('aria-expanded', String(value));
		expand.title = value ? 'Collapse composer' : 'Expand composer';
		expand.setAttribute('aria-label', expand.title);
	}
	function resize() {
		if (expanded && !input.value) setExpanded(false);
		if (expanded) {
			form.style.setProperty('--editor-height', Math.max(0, (viewport?.height ?? innerHeight) - 24) + 'px');
			input.style.height = '';
			return;
		}

		// Always measure at the inline width. A wrapped line may fit once the toolbar moves down.
		const scroll = input.scrollTop;
		row.classList.remove('is-multiline');
		expand.hidden = true;
		input.style.height = 'auto';
		if (input.value.includes('\n') || input.scrollHeight > input.clientHeight + 1) {
			row.classList.add('is-multiline');
			expand.hidden = false;
			input.style.height = Math.min(input.scrollHeight, 160) + 'px';
		}
		input.scrollTop = scroll;
	}
	function toggle() {
		setExpanded(!expanded);
		resize();
		input.focus({ preventScroll: true });
	}
	function keydown(event) {
		if (expanded && event.key === 'Escape' && !event.defaultPrevented && !event.isComposing) {
			event.preventDefault();
			event.stopPropagation();
			toggle();
		}
	}
	setExpanded(false);
	expand.onclick = toggle;
	form.addEventListener('keydown', keydown);
	const observer = new ResizeObserver(resize);
	observer.observe(form);
	observer.observe(trigger);
	viewport?.addEventListener('resize', resize);
	return {
		resize,
		destroy() {
			input.placeholder = originalPlaceholder;
			observer.disconnect();
			viewport?.removeEventListener('resize', resize);
			form.removeEventListener('keydown', keydown);
			form.classList.remove('is-assistant', 'is-assistant-expanded');
			form.style.removeProperty('--editor-height');
			row.classList.remove('is-multiline');
			expand.remove();
		},
	};
}
