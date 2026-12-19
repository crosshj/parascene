import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { JSDOM } from 'jsdom';

const loader = `data:text/javascript,${encodeURIComponent(`
	export async function load(url, context, nextLoad) {
		if (url.endsWith('.css')) return { format: 'module', source: 'export default "";', shortCircuit: true };
		return nextLoad(url, context);
	}
`)}`;
register(loader);

function installDom(url) {
	const dom = new JSDOM('<div id="host"></div>', { url, pretendToBeVisual: true });
	const window = dom.window;
	globalThis.window = window;
	globalThis.document = window.document;
	globalThis.location = window.location;
	globalThis.HTMLElement = window.HTMLElement;
	globalThis.Element = window.Element;
	globalThis.Node = window.Node;
	globalThis.CSS = window.CSS || { escape: (value) => String(value) };
	return window.document.getElementById('host');
}

const library = {
	folders: [
		{ id: 'work', title: 'Work' },
		{ id: 'other', title: 'Other' },
	],
	chats: [
		{ id: 'a1', title: 'Alpha', folderId: 'work' },
		{ id: 'a2', title: 'Beta', folderId: 'work' },
		{ id: 'b1', title: 'Gamma', folderId: 'other' },
		{ id: 'r1', title: 'Recent', folderId: null },
	],
};

test('opens the folder of the agent selected on load', async () => {
	const host = installDom('http://localhost/assistant/chat/a1');
	const { mountAssistantLibrary } = await import('../client/views/Sidebar/AssistantLibrary.js');
	const view = mountAssistantLibrary(host, () => {}, () => {});
	view.update(library);
	const work = host.querySelector('[data-fold="work"]');
	const other = host.querySelector('[data-fold="other"]');
	assert.equal(work.getAttribute('aria-expanded'), 'true');
	assert.equal(other.getAttribute('aria-expanded'), 'false');
	assert.ok(host.querySelector('a[href="/assistant/chat/a1"]'));
	assert.equal(host.querySelector('a[href="/assistant/chat/b1"]'), null);
	work.click();
	assert.equal(host.querySelector('[data-fold="work"]').getAttribute('aria-expanded'), 'false');
	view.update({ ...library, chats: library.chats.map(chat => chat.id === 'a1' ? { ...chat, title: 'Alpha 2' } : chat) });
	assert.equal(host.querySelector('[data-fold="work"]').getAttribute('aria-expanded'), 'false');
	view.revealSelected();
	assert.equal(host.querySelector('[data-fold="work"]').getAttribute('aria-expanded'), 'true');
	assert.ok(host.querySelector('a[href="/assistant/chat/a1"]'));
	view.destroy();
});

test('shows a selected folder chat that sits past the preview', async () => {
	const host = installDom('http://localhost/assistant/chat/late');
	const { mountAssistantLibrary } = await import('../client/views/Sidebar/AssistantLibrary.js?preview');
	const view = mountAssistantLibrary(host, () => {}, () => {});
	view.update({
		folders: [{ id: 'work', title: 'Work' }],
		chats: [
			{ id: 'c1', title: 'One', folderId: 'work' },
			{ id: 'c2', title: 'Two', folderId: 'work' },
			{ id: 'c3', title: 'Three', folderId: 'work' },
			{ id: 'c4', title: 'Four', folderId: 'work' },
			{ id: 'c5', title: 'Five', folderId: 'work' },
			{ id: 'late', title: 'Six', folderId: 'work' },
		],
	});
	assert.equal(host.querySelector('[data-fold="work"]').getAttribute('aria-expanded'), 'true');
	assert.ok(host.querySelector('a[href="/assistant/chat/late"]'));
	view.destroy();
});
