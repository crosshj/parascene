import { dialogShell } from '../Sidebar/SidebarSectionModals.js';

// Signed URLs may contain credentials. Persist only a digest of the exact
// message and URL, never the URL itself or a blanket grant for a host.
export function createImageApprovals(viewerId) {
	const storageKey = 'agent.imageApprovals.v1.' + viewerId;
	const approved = new Set();
	try {
		const saved = JSON.parse(window.localStorage.getItem(storageKey));
		if (Array.isArray(saved)) for (const key of saved) approved.add(key);
	} catch { /* Browser storage is optional. */ }

	const imageDialog = dialogShell({ title: 'Load external image?' });
	imageDialog.body.innerHTML = `<p class="sidebar-section-dialog__confirm">Only load this image if you trust the URL. The host can see your IP address. This browser will remember your choice for this image in this message.</p>
		<code class="agent-image-url" dir="ltr"></code>`;
	imageDialog.dialog.insertAdjacentHTML('beforeend', `<footer class="app-dialog__footer">
		<button type="button" class="btn-secondary" autofocus>Cancel</button>
		<button type="button" class="btn-primary">Load image</button></footer>`);
	imageDialog.dialog.querySelector('.btn-secondary').onclick = imageDialog.close;
	function confirmImage(url, load) {
		imageDialog.body.querySelector('code').textContent = url;
		imageDialog.dialog.querySelector('.btn-primary').onclick = () => {
			if (!imageDialog.dialog.open) return;
			imageDialog.close();
			load();
		};
		imageDialog.show();
	}

	async function bind(button, messageId, url, load) {
		let key;
		try {
			if (messageId && crypto.subtle) {
				const bytes = new TextEncoder().encode(JSON.stringify([messageId, url]));
				const digest = await crypto.subtle.digest('SHA-256', bytes);
				key = btoa(String.fromCharCode(...new Uint8Array(digest)));
			}
		} catch { /* Ask again when hashing is unavailable. */ }
		if (key && approved.has(key)) {
			button.onclick = load;
			load();
			return;
		}
		button.onclick = () => confirmImage(url, () => {
			if (key) {
				approved.add(key);
				try {
					window.localStorage.setItem(storageKey, JSON.stringify([...approved].slice(-500)));
				} catch { /* Retain approval for this view. */ }
			}
			button.onclick = load;
			load();
		});
	}
	return { bind, destroy: () => imageDialog.dialog.remove() };
}
