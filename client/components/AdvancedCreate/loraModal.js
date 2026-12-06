import { createModalDismissButton } from '../../shared/modalDismiss.js';
import {
	BLUE_SDXL_LORAS,
	appendTriggerWords,
	missingTriggerWords,
	normalizeLoraStack,
} from '../../shared.js';

function civitaiLink(lora) {
	const link = document.createElement('a');
	link.className = 'advanced-create-lora__civitai';
	link.href = lora.url;
	link.target = '_blank';
	link.rel = 'noopener noreferrer';
	link.setAttribute('aria-label', `Open ${lora.label} on Civitai`);
	link.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 5h5v5"/><path d="M19 5 10 14"/><path d="M18 13v5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>';
	link.addEventListener('click', (event) => event.stopPropagation());
	return link;
}

function stackSignature(items) {
	return normalizeLoraStack(items).map((item) => `${item.id}:${item.strength}`).join('\n');
}

function formatStrength(value) {
	const number = Math.round(Number(value) * 10) / 10;
	return Number.isInteger(number) ? String(number) : number.toFixed(1);
}

/**
 * LoRA stack editor. Same dialog size as the image modal.
 * @param {{ stack?: {id: string, strength: number}[], getPrompt?: () => string, setPrompt?: (value: string) => void, onCommit: (stack: {id: string, strength: number}[]) => void, onClose?: () => void }} options
 */
export function openLoraModal({ stack = [], getPrompt = () => '', setPrompt = () => {}, onCommit, onClose } = {}) {
	const starting = normalizeLoraStack(stack);
	const editing = starting.length > 0;
	const initialSignature = stackSignature(starting);
	let draft = starting.map((item) => ({ ...item }));
	let confirmDialog = null;
	let closing = false;

	const dialog = document.createElement('dialog');
	dialog.className = 'app-dialog advanced-create-lora';
	const titleId = `lora-title-${Math.random().toString(36).slice(2, 8)}`;
	dialog.setAttribute('aria-labelledby', titleId);

	const header = document.createElement('header');
	header.className = 'app-dialog__header';
	const title = document.createElement('h2');
	title.id = titleId;
	title.className = 'app-dialog__title';
	title.textContent = editing ? 'LoRAs' : 'Add a LoRA';
	header.append(title, createModalDismissButton());

	const body = document.createElement('div');
	body.className = 'app-dialog__body';
	const list = document.createElement('div');
	list.className = 'advanced-create-lora__list';
	body.append(list);

	const footer = document.createElement('footer');
	footer.className = 'app-dialog__footer';
	const cancel = document.createElement('a');
	cancel.href = '#';
	cancel.className = 'publish-cancel-link';
	cancel.textContent = 'Cancel';
	const commit = document.createElement('button');
	commit.type = 'button';
	commit.className = 'btn-primary';
	commit.textContent = editing ? 'Update' : 'Attach';
	footer.append(cancel, commit);
	dialog.append(header, body, footer);

	function selected(id) {
		return draft.find((item) => item.id === id) || null;
	}

	function isDirty() {
		return stackSignature(draft) !== initialSignature;
	}

	function syncCommit() {
		commit.disabled = !isDirty();
	}

	function add(lora) {
		if (selected(lora.id)) return;
		draft = normalizeLoraStack([...draft, { id: lora.id, strength: lora.defaultStrength }]);
		render();
	}

	function remove(id) {
		draft = draft.filter((item) => item.id !== id);
		render();
	}

	function render() {
		list.replaceChildren();
		const on = [];
		const off = [];
		for (const lora of BLUE_SDXL_LORAS) (selected(lora.id) ? on : off).push(lora);
		for (const lora of [...on, ...off]) {
			const item = selected(lora.id);
			const card = document.createElement('article');
			card.className = 'advanced-create-lora__card' + (item ? ' is-on' : '');

			const head = document.createElement('div');
			head.className = 'advanced-create-lora__head';
			const pick = document.createElement(item ? 'div' : 'button');
			pick.className = 'advanced-create-lora__pick';
			if (!item) {
				pick.type = 'button';
				pick.setAttribute('aria-label', `Add ${lora.label}`);
				pick.addEventListener('click', () => add(lora));
			}
			const thumb = document.createElement('img');
			thumb.className = 'advanced-create-lora__thumb';
			thumb.alt = '';
			thumb.src = lora.thumb;
			const name = document.createElement('span');
			name.className = 'advanced-create-lora__name';
			name.textContent = lora.label;
			pick.append(thumb, name);
			head.append(pick);
			if (lora.url) head.append(civitaiLink(lora));
			if (!item) {
				const mark = document.createElement('span');
				mark.className = 'advanced-create__media-add-mark';
				mark.setAttribute('aria-hidden', 'true');
				mark.textContent = '+';
				head.append(mark);
				head.addEventListener('click', (event) => {
					if (event.target.closest('a, button')) return;
					add(lora);
				});
			} else {
				const removeBtn = document.createElement('button');
				removeBtn.type = 'button';
				removeBtn.className = 'advanced-create-lora__remove';
				removeBtn.setAttribute('aria-label', `Remove ${lora.label}`);
				removeBtn.textContent = '×';
				removeBtn.addEventListener('click', () => remove(lora.id));
				head.append(removeBtn);
			}
			card.append(head);

			if (item) {
				const strength = document.createElement('label');
				strength.className = 'advanced-create-lora__strength';
				const caption = document.createElement('span');
				caption.className = 'advanced-create-lora__strength-label';
				caption.textContent = 'Strength';
				const range = document.createElement('input');
				range.type = 'range';
				range.min = '-2';
				range.max = '2';
				range.step = '0.1';
				range.value = formatStrength(item.strength);
				range.setAttribute('aria-label', `${lora.label} strength`);
				const number = document.createElement('input');
				number.type = 'number';
				number.min = '-2';
				number.max = '2';
				number.step = '0.1';
				number.value = formatStrength(item.strength);
				number.setAttribute('aria-label', `${lora.label} strength`);
				const apply = (shown) => {
					const current = selected(lora.id);
					if (current) current.strength = Number(shown);
					syncCommit();
				};
				range.addEventListener('input', () => {
					const shown = formatStrength(range.value);
					number.value = shown;
					apply(shown);
				});
				number.addEventListener('input', () => {
					const value = Number(number.value);
					if (!Number.isFinite(value)) return;
					const shown = formatStrength(Math.min(2, Math.max(-2, value)));
					range.value = shown;
					apply(shown);
				});
				number.addEventListener('change', () => {
					const value = Number(number.value);
					const shown = formatStrength(Number.isFinite(value) ? Math.min(2, Math.max(-2, value)) : range.value);
					number.value = shown;
					range.value = shown;
					apply(shown);
				});
				strength.append(caption, range, number);
				card.append(strength);

				if (lora.triggerWords.length) {
					const triggers = document.createElement('div');
					triggers.className = 'advanced-create-lora__triggers';
					const words = document.createElement('span');
					words.textContent = lora.triggerWords.join(', ');
					const addWords = document.createElement('button');
					addWords.type = 'button';
					addWords.className = 'advanced-create__label-action';
					const syncWords = () => {
						const missing = missingTriggerWords(getPrompt(), lora.triggerWords);
						addWords.textContent = missing.length ? 'Add triggers' : 'In prompt';
						addWords.disabled = missing.length === 0;
					};
					addWords.addEventListener('click', () => {
						setPrompt(appendTriggerWords(getPrompt(), lora.triggerWords));
						syncWords();
					});
					syncWords();
					triggers.append(words, addWords);
					card.append(triggers);
				}
			}

			list.append(card);
		}
		syncCommit();
	}

	function forceClose() {
		if (closing) return;
		closing = true;
		dismissDiscard();
		if (typeof dialog.close === 'function') dialog.close();
		dialog.remove();
		onClose?.();
	}

	function dismissDiscard() {
		confirmDialog?.remove();
		confirmDialog = null;
	}

	function askDiscard() {
		if (confirmDialog) return;
		const confirmTitleId = `lora-discard-${Math.random().toString(36).slice(2, 8)}`;
		const overlay = document.createElement('div');
		overlay.className = 'advanced-create-lora__confirm';
		overlay.setAttribute('role', 'alertdialog');
		overlay.setAttribute('aria-labelledby', confirmTitleId);
		const card = document.createElement('div');
		card.className = 'advanced-create-lora__confirm-card';
		const confirmTitle = document.createElement('h2');
		confirmTitle.id = confirmTitleId;
		confirmTitle.textContent = 'Discard changes?';
		const note = document.createElement('p');
		note.textContent = 'Your LoRA changes will be lost.';
		const actions = document.createElement('div');
		actions.className = 'advanced-create-lora__confirm-actions';
		const drop = document.createElement('button');
		drop.type = 'button';
		drop.className = 'advanced-create-lora__confirm-drop';
		drop.setAttribute('data-lora-discard', '');
		drop.textContent = 'Discard';
		const keep = document.createElement('button');
		keep.type = 'button';
		keep.className = 'btn-primary';
		keep.setAttribute('data-lora-keep', '');
		keep.textContent = 'Keep editing';
		actions.append(drop, keep);
		card.append(confirmTitle, note, actions);
		overlay.append(card);
		const keepEditing = () => dismissDiscard();
		keep.addEventListener('click', keepEditing);
		drop.addEventListener('click', forceClose);
		overlay.addEventListener('click', (event) => {
			if (event.target === overlay) keepEditing();
		});
		dialog.append(overlay);
		confirmDialog = overlay;
		keep.focus();
	}

	function requestClose() {
		if (closing) return;
		if (!isDirty()) {
			forceClose();
			return;
		}
		askDiscard();
	}

	header.querySelector('.modal-dismiss').addEventListener('click', requestClose);
	cancel.addEventListener('click', (event) => {
		event.preventDefault();
		requestClose();
	});
	commit.addEventListener('click', () => {
		if (!isDirty()) return;
		onCommit(normalizeLoraStack(draft));
		forceClose();
	});
	dialog.addEventListener('cancel', (event) => {
		event.preventDefault();
		if (confirmDialog) dismissDiscard();
		else requestClose();
	});
	let pressedBackdrop = false;
	dialog.addEventListener('pointerdown', (event) => {
		pressedBackdrop = event.target === dialog;
	});
	dialog.addEventListener('click', (event) => {
		if (event.target === dialog && pressedBackdrop) requestClose();
		pressedBackdrop = false;
	});

	document.body.append(dialog);
	render();
	if (typeof dialog.showModal === 'function') dialog.showModal();
	return { close: forceClose };
}
