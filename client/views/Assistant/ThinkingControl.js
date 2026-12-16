import { ASSISTANT_MODELS, formatEffortLabel, resolveSettings } from '../../providers/assistant/models.js';

const MODEL_PREFERENCE_KEY = 'parascene:agent-model-preference:v1';

function sessionSettingsKey(sessionId) {
	return sessionId ? `parascene:agent-session-settings:v1:${sessionId}` : '';
}

function readSettings(key) {
	if (!key) return null;
	try {
		const raw = window.localStorage.getItem(key);
		if (!raw) return null;
		const saved = JSON.parse(raw);
		return saved && typeof saved === 'object' ? resolveSettings(saved) : null;
	} catch { return null; }
}

function readPreferredSettings() {
	try {
		const raw = window.localStorage.getItem(MODEL_PREFERENCE_KEY);
		if (!raw) return resolveSettings();
		try {
			const saved = JSON.parse(raw);
			if (saved && typeof saved === 'object') return resolveSettings(saved);
		} catch {}
		// Migrate the earlier model-only preference format.
		return resolveSettings({ modelId: raw });
	} catch { return resolveSettings(); }
}

function saveSettings(key, settings) {
	if (!key) return;
	try {
		window.localStorage.setItem(key, JSON.stringify({ modelId: settings.modelId, effort: settings.effort }));
	} catch {}
}

export function mountThinkingControl(form, refs, { sessionId, onModelChange } = {}) {
	const { trigger, panel, controls, heading, choices, back, slider, singleLevel } = refs;
	form.querySelector('[type="submit"]').before(trigger);
	document.body.append(panel);
	const sessionKey = sessionSettingsKey(sessionId);
	const cachedSessionSettings = readSettings(sessionKey);
	// Session cache wins when present. Otherwise show the global default as a
	// placeholder until server setup restores an existing session. The global
	// default only becomes sticky for brand-new chats (no sessionId yet).
	let settings = cachedSessionSettings || readPreferredSettings();
	let restored = Boolean(cachedSessionSettings) || !sessionId;
	let dirty = false;
	function persistSettings() {
		saveSettings(sessionKey, settings);
		// Global default is for new chats only. Changing an existing session's
		// picker must not rewrite what the next blank chat opens with.
		if (!sessionId) saveSettings(MODEL_PREFERENCE_KEY, settings);
	}
	const viewport = window.visualViewport;

	function position() {
		if (!panel.matches(':popover-open')) return;
		const anchor = trigger.getBoundingClientRect();
		const left = (viewport?.offsetLeft ?? 0) + 8;
		const right = left + (viewport?.width ?? innerWidth) - 16;
		const top = (viewport?.offsetTop ?? 0) + 8;
		const bottom = top + (viewport?.height ?? innerHeight) - 16;
		const above = anchor.top - top - 8;
		const below = bottom - anchor.bottom - 8;
		const flip = above < 130 && below > above;
		panel.style.maxHeight = Math.max(0, flip ? below : above) + 'px';
		panel.style.left = Math.max(left, Math.min(anchor.right, right) - panel.offsetWidth) + 'px';
		panel.style.top = (flip ? anchor.bottom + 8 : anchor.top - panel.offsetHeight - 8) + 'px';
	}

	function currentModel() {
		return ASSISTANT_MODELS.find(item => item.id === settings.modelId);
	}

	function updateTrigger() {
		refs.level.textContent = panel.matches(':popover-open') && !controls.hidden
			? 'Thinking Effort' : refs.strength.textContent;
	}

	function render() {
		const { effort, modelLabel } = settings;
		const levels = currentModel().efforts;
		const hasEffortChoices = levels.length > 1;
		const label = formatEffortLabel(effort);
		refs.strength.textContent = label;
		updateTrigger();
		refs.model.textContent = modelLabel;
		trigger.title = 'Thinking effort: ' + label + ' · ' + modelLabel;
		trigger.setAttribute('aria-label', trigger.title);
		heading.setAttribute('aria-label', label + ' effort, ' + modelLabel + '. Choose model');
		singleLevel.hidden = hasEffortChoices;
		singleLevel.textContent = label;
		slider.hidden = !hasEffortChoices;
		slider.max = levels.length - 1;
		slider.value = levels.indexOf(effort);
		slider.setAttribute('aria-valuetext', label);
		const dots = levels.map((_, index) => {
			const fraction = index / Math.max(1, Number(slider.max));
			return `radial-gradient(circle at calc(${100 * fraction}% + ${14 - 28 * fraction}px) 50%, var(--surface) 2px, transparent 2.5px)`;
		});
		slider.style.setProperty('--dots', dots.join(','));
		slider.style.setProperty('--progress', 100 * Number(slider.value) / Math.max(1, Number(slider.max)) + '%');
		for (const button of choices.querySelectorAll('[data-model]')) {
			button.setAttribute('aria-pressed', String(button.dataset.model === settings.modelId));
		}
		position();
	}

	function showModels(open) {
		controls.hidden = open;
		choices.hidden = !open;
		updateTrigger();
		panel.scrollTop = 0;
		position();
		(open ? choices.querySelector('[aria-pressed="true"]') : currentModel().efforts.length > 1 ? slider : heading)
			.focus({ preventScroll: true });
	}

	function applySelection(next) {
		dirty = true;
		restored = true;
		settings = resolveSettings(next);
		persistSettings();
		onModelChange?.(currentModel());
		render();
	}

	for (const model of ASSISTANT_MODELS) {
		const button = document.createElement('button');
		button.type = 'button';
		button.dataset.model = model.id;
		button.textContent = model.label;
		button.onclick = () => {
			applySelection({ ...settings, modelId: model.id });
			showModels(false);
		};
		choices.append(button);
	}
	slider.oninput = () => {
		applySelection({ ...settings, effort: currentModel().efforts[slider.value] });
	};
	heading.onclick = () => showModels(true);
	back.onclick = () => showModels(false);
	panel.onkeydown = event => {
		if (event.key === 'Escape' && !choices.hidden) {
			event.preventDefault();
			event.stopPropagation();
			showModels(false);
		}
	};
	panel.ontoggle = () => {
		if (panel.matches(':popover-open')) showModels(false);
		else {
			controls.hidden = false;
			choices.hidden = true;
			panel.scrollTop = 0;
			updateTrigger();
		}
	};
	const observer = new ResizeObserver(position);
	observer.observe(form);
	window.addEventListener('resize', position);
	viewport?.addEventListener('resize', position);
	viewport?.addEventListener('scroll', position);
	render();
	return {
		settings: () => settings,
		model: currentModel,
		restore(saved) {
			// Explicit in-session picker changes and an existing session cache
			// win. Otherwise server setup owns the session and must replace the
			// global default placeholder.
			if (dirty || restored) return;
			restored = true;
			settings = resolveSettings(saved);
			saveSettings(sessionKey, settings);
			onModelChange?.(currentModel());
			render();
		},
		destroy() {
			observer.disconnect();
			window.removeEventListener('resize', position);
			viewport?.removeEventListener('resize', position);
			viewport?.removeEventListener('scroll', position);
			trigger.remove();
			panel.remove();
		},
	};
}
