import { createModalDismissButton } from '../../shared/modalDismiss.js';

const COPY = {
	audio: { title: 'Add audio', note: 'Audio import is still in progress. Check back later.' },
	video: { title: 'Add video', note: 'Video import is still in progress. Check back later.' },
};

/**
 * Placeholder for import kinds that are not ready yet.
 * @param {'audio' | 'video'} kind
 * @param {{ onClose?: () => void }} [options]
 */
export function openImportSoonModal(kind, { onClose } = {}) {
	const copy = COPY[kind] || COPY.audio;
	const dialog = document.createElement('dialog');
	dialog.className = 'app-dialog advanced-create-import-soon';
	dialog.setAttribute('data-import-soon-dialog', '');
	const titleId = `import-soon-title-${Math.random().toString(36).slice(2, 8)}`;
	dialog.setAttribute('aria-labelledby', titleId);

	const header = document.createElement('header');
	header.className = 'app-dialog__header';
	const title = document.createElement('h2');
	title.id = titleId;
	title.className = 'app-dialog__title';
	title.textContent = copy.title;
	header.append(title, createModalDismissButton());

	const body = document.createElement('div');
	body.className = 'app-dialog__body';
	const note = document.createElement('p');
	note.className = 'advanced-create-import-soon__note';
	note.textContent = copy.note;
	body.append(note);

	const footer = document.createElement('footer');
	footer.className = 'app-dialog__footer';
	const cancel = document.createElement('a');
	cancel.href = '#';
	cancel.className = 'publish-cancel-link';
	cancel.textContent = 'Cancel';
	const attach = document.createElement('button');
	attach.type = 'button';
	attach.className = 'btn-primary';
	attach.textContent = 'Attach';
	attach.disabled = true;
	footer.append(cancel, attach);
	dialog.append(header, body, footer);

	let closed = false;
	function close() {
		if (closed) return;
		closed = true;
		if (dialog.open && typeof dialog.close === 'function') dialog.close();
		dialog.remove();
		onClose?.();
	}

	header.querySelector('.modal-dismiss').addEventListener('click', close);
	cancel.addEventListener('click', (event) => {
		event.preventDefault();
		close();
	});
	dialog.addEventListener('click', (event) => {
		if (event.target === dialog) close();
	});
	dialog.addEventListener('cancel', (event) => {
		event.preventDefault();
		close();
	});

	document.body.append(dialog);
	if (typeof dialog.showModal === 'function') dialog.showModal();
	return { close };
}
