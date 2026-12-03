import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { JSDOM } from 'jsdom';

const loader = `data:text/javascript,${encodeURIComponent(`
	export async function load(url, context, nextLoad) {
		if (url.endsWith('.css')) return { format: 'module', source: 'export default "";', shortCircuit: true };
		if (url.endsWith('.html')) {
			const fs = await import('node:fs');
			const source = 'export default ' + JSON.stringify(fs.readFileSync(new URL(url), 'utf8')) + ';';
			return { format: 'module', source, shortCircuit: true };
		}
		return nextLoad(url, context);
	}
`)}`;
register(loader);

const dom = new JSDOM('<div id="outlet"></div>', { url: 'http://localhost/feed', pretendToBeVisual: true });
const window = dom.window;
globalThis.window = window;
globalThis.document = window.document;
globalThis.location = window.location;
globalThis.HTMLElement = window.HTMLElement;
globalThis.HTMLTemplateElement = window.HTMLTemplateElement;
globalThis.Element = window.Element;
globalThis.Node = window.Node;
globalThis.customElements = window.customElements;
globalThis.CustomEvent = window.CustomEvent;
globalThis.localStorage = window.localStorage;
globalThis.sessionStorage = window.sessionStorage;
globalThis.MutationObserver = window.MutationObserver;
globalThis.CSS = window.CSS || { escape: (value) => String(value) };
globalThis.getComputedStyle = window.getComputedStyle.bind(window);
globalThis.ResizeObserver = window.ResizeObserver || class { observe() {} disconnect() {} };
const matchMedia = (query) => ({ matches: !String(query).includes('max-width'), media: query, addEventListener() {}, removeEventListener() {} });
globalThis.matchMedia = matchMedia;
window.matchMedia = matchMedia;
window.localStorage.removeItem('prsn-sidebar-collapsed');
window.sessionStorage.removeItem('prsn-sidebar-menu');

const { mountSidebarView } = await import('../client/views/Sidebar/SidebarView.js');

function services() {
	const threads = {
		viewerId: 1,
		query: {
			data: {
				viewerId: 1,
				threads: [{ type: 'dm', id: 4, other_user_id: 4, other_user: { id: 4, user_name: 'ada' }, last_message: { id: 1, created_at: '2026-01-01T00:00:00Z' } }],
				servers: [],
			},
			subscribe(listener) { listener({ data: this.data }); return () => {}; },
			loadIfNeeded() { return Promise.resolve(); },
		},
	};
	return {
		providers: {
			viewerId: 1,
			threads,
			credits: { viewState: () => ({ known: true, balanceText: '0', claimAvailable: false, label: 'Credits' }), query: { subscribe() { return () => {}; } } },
			document: { attention: () => ({ bell: { text: '', label: 'Notifications' } }), subscribe() { return () => {}; } },
			notifications: { query: { subscribe() { return () => {}; } } },
			presence: { isOnline: () => false, setThreads() {}, query: { subscribe() { return () => {}; } } },
		},
		state: {
			selectors: { sidebarPreference: () => ({}) },
			get: () => ({ navigation: { url: '/feed' } }),
			subscribe() { return () => {}; },
		},
		session: { user: null, logout() {}, redirectToLogin() {} },
	};
}

test('collapsed chat opens beside the rail and closes when a conversation is chosen', () => {
	const outlet = document.getElementById('outlet');
	const view = mountSidebarView({ outlet, services: services(), actions: { navigate() {} } });
	const root = view.root;
	assert.equal(root.dataset.collapsed, 'false');
	root.querySelector('[data-ref="collapse"]').click();
	assert.equal(root.dataset.collapsed, 'true');
	assert.equal(document.body.style.getPropertyValue('--app-sidebar-width'), '72px');
	const tip = root.querySelector('[data-ref="tip"]');
	function hover(element) {
		element.dispatchEvent(new window.MouseEvent('pointerover', { bubbles: true }));
	}
	hover(root.querySelector('[data-sidebar-item="home"]'));
	assert.equal(tip.hidden, false);
	assert.equal(tip.textContent, 'Home');
	hover(root.querySelector('[data-sidebar-drill="open"]'));
	assert.equal(tip.textContent, 'Chat');
	hover(root.querySelector('[data-menu-key="notifications"]'));
	assert.equal(tip.textContent, 'Notifications');
	hover(root.querySelector('[data-menu-key="credits"]'));
	assert.equal(tip.textContent, 'Credits');
	hover(root.querySelector('.sidebar-view__user'));
	assert.equal(tip.textContent, 'Signed in');
	root.querySelector('[data-sidebar-item="home"]').dispatchEvent(new window.MouseEvent('pointerout', { bubbles: true }));
	assert.equal(tip.hidden, true);
	root.querySelector('[data-sidebar-drill="open"]').click();
	const flyout = root.querySelector('[data-ref="flyout"]');
	assert.equal(flyout.hidden, false);
	assert.equal(root.dataset.chatFlyout, 'open');
	assert.ok(flyout.querySelector('.sidebar-view__section'));
	root.addEventListener('click', (event) => { if (event.target.closest('a')) event.preventDefault(); }, true);
	flyout.querySelector('a[data-spa-link]').click();
	assert.equal(flyout.hidden, true);
	assert.equal(root.dataset.chatFlyout, undefined);
	root.querySelector('[data-ref="collapse"]').click();
	assert.equal(root.dataset.collapsed, 'false');
	root.querySelector('[data-sidebar-drill="open"]').click();
	assert.equal(root.dataset.menu, 'chat');
	assert.equal(flyout.hidden, true);
});
