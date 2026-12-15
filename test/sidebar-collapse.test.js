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

function stubSidebarModals() {
	for (const tag of ['app-modal-profile', 'app-modal-about', 'app-modal-server']) {
		for (const node of document.querySelectorAll(tag)) node.close = () => {};
	}
}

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

test('collapsing from the chat menu returns to the main menu without the chat flyout', () => {
	window.localStorage.setItem('prsn-sidebar-collapsed', '1');
	window.sessionStorage.setItem('prsn-sidebar-menu', 'chat');
	const outlet = document.getElementById('outlet');
	const view = mountSidebarView({ outlet, services: services(), actions: { navigate() {} } });
	stubSidebarModals();
	const root = view.root;
	assert.equal(root.dataset.collapsed, 'true');
	assert.equal(root.dataset.menu, 'root');
	assert.equal(root.dataset.chatFlyout, undefined);
	root.querySelector('[data-ref="collapse"]').click();
	root.querySelector('[data-sidebar-drill="open"]').click();
	assert.equal(root.dataset.menu, 'chat');
	root.querySelector('[data-ref="collapse"]').click();
	assert.equal(root.dataset.menu, 'root');
	assert.equal(root.dataset.chatFlyout, undefined);
	assert.equal(window.sessionStorage.getItem('prsn-sidebar-menu'), null);
	view.destroy();
	window.localStorage.removeItem('prsn-sidebar-collapsed');
	window.sessionStorage.removeItem('prsn-sidebar-menu');
});

test('online opens beside the sidebar when expanded or collapsed, with an empty state', () => {
	const outlet = document.getElementById('outlet');
	const view = mountSidebarView({ outlet, services: services(), actions: { navigate() {} } });
	stubSidebarModals();
	const root = view.root;
	const button = root.querySelector('[data-ref="onlineButton"]');
	const online = root.querySelector('[data-ref="onlineFlyout"]');
	assert.equal(root.dataset.collapsed, 'false');
	assert.equal(root.querySelector('[data-ref="onlineCount"]').hidden, true);
	button.click();
	assert.equal(online.hidden, false);
	assert.equal(button.getAttribute('aria-expanded'), 'true');
	assert.match(online.textContent, /Nobody's around right now/);
	document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' }));
	assert.equal(online.hidden, true);
	root.querySelector('[data-ref="collapse"]').click();
	button.click();
	assert.equal(online.hidden, false);
	root.querySelector('[data-sidebar-drill="open"]').click();
	assert.equal(online.hidden, true);
	assert.equal(root.dataset.chatFlyout, 'open');
	root.querySelector('[data-ref="collapse"]').click();
	view.destroy();
});

test('online stays hidden until the origin story is finished', () => {
	const outlet = document.getElementById('outlet');
	const unfinished = services();
	unfinished.session.user = {
		id: 7,
		origin_story: {
			complete: false,
			done: 1,
			total: 3,
			possible: 100,
			earned: 25,
			steps: [
				{ key: 'account', done: true },
				{ key: 'username', done: false },
				{ key: 'avatar', done: false },
			],
		},
	};
	const pending = mountSidebarView({ outlet, services: unfinished, actions: { navigate() {} } });
	stubSidebarModals();
	const button = pending.root.querySelector('[data-ref="onlineButton"]');
	assert.equal(button.hidden, true);
	button.click();
	assert.equal(pending.root.querySelector('[data-ref="onlineFlyout"]').hidden, true);
	pending.destroy();

	const finished = services();
	finished.session.user = { id: 7, origin_story: { complete: true, steps: [] } };
	const done = mountSidebarView({ outlet, services: finished, actions: { navigate() {} } });
	stubSidebarModals();
	assert.equal(done.root.querySelector('[data-ref="onlineButton"]').hidden, false);
	done.destroy();
});

test('online lists people who are online and closes when one is chosen', () => {
	const outlet = document.getElementById('outlet');
	const base = services();
	const view = mountSidebarView({
		outlet,
		services: {
			...base,
			providers: {
				...base.providers,
				presence: { isOnline: (id) => Number(id) === 4, setThreads() {}, query: { subscribe() { return () => {}; } } },
			},
		},
		actions: { navigate() {} }
	});
	stubSidebarModals();
	const root = view.root;
	const count = root.querySelector('[data-ref="onlineCount"]');
	assert.equal(count.hidden, false);
	assert.equal(count.textContent, '1');
	root.querySelector('[data-ref="onlineButton"]').click();
	const online = root.querySelector('[data-ref="onlineFlyout"]');
	const link = online.querySelector('a[data-spa-link]');
	assert.match(link.textContent, /@ada/);
	root.addEventListener('click', (event) => { if (event.target.closest('a')) event.preventDefault(); }, true);
	link.click();
	assert.equal(online.hidden, true);
	view.destroy();
});

test('Assistant opens a sidebar submenu only for OceanMan without navigating', () => {
	const outlet = document.getElementById('outlet');
	for (const username of ['someone-else', 'OceanMan']) {
		const deps = services();
		deps.session.user = { id: 1, profile: { user_name: username, display_name: 'OceanMan' } };
		const view = mountSidebarView({
			outlet,
			services: deps,
			actions: { navigate() { assert.fail('Assistant submenu should not navigate'); } },
		});
		stubSidebarModals();
		try {
			const { root } = view;
			const assistant = root.querySelector('[data-ref="assistant"]');
			assert.equal(assistant.hidden, username !== 'OceanMan');
			assistant.click();
			assert.equal(root.dataset.menu, username === 'OceanMan' ? 'assistant' : 'root');
			if (username === 'OceanMan') {
				assert.equal(root.querySelector('[data-menu-label="assistant"]').textContent, 'Agent');
				root.querySelector('[data-ref="back"]').click();
				assert.equal(root.dataset.menu, 'root');
				assert.equal(document.activeElement, assistant);
			}
		} finally {
			view.destroy();
		}
	}
});

test('Assistant preview starts on first send and restores processing from localStorage', async () => {
	const { AssistantView } = await import('../client/views/Assistant/AssistantView.js');
	const { createLocalAssistantTransport } = await import('../client/providers/assistant/localTransport.js');
	const { createMessageComposerElement } = await import('../client/components/Messages/Composer.js');
	const outlet = document.getElementById('outlet');
	const composer = createMessageComposerElement();
	document.body.append(composer);
	const browserGlobals = ['AbortController', 'Document', 'requestAnimationFrame', 'cancelAnimationFrame'];
	const initialGlobals = Object.fromEntries(browserGlobals.map(name => [name, globalThis[name]]));
	for (const name of browserGlobals) globalThis[name] = name.endsWith('Frame') ? window[name].bind(window) : window[name];
	let time = 0;
	let nextId = 0;
	const makeTransport = () => createLocalAssistantTransport({
		viewerId: 123, now: () => time, responseDelay: 5000, id: () => String(++nextId),
	});
	let assistant = makeTransport();
	let sessionId;
	let handle;
	const flush = () => new Promise(resolve => setImmediate(resolve));
	const open = id => AssistantView.mount({
		outlet, composer, sessionId: id,
		services: {
			session: { user: { id: 123, profile: { user_name: 'oceanman' } } },
			providers: { assistant, viewerId: 123, document: { setTitle() {} } },
		},
		actions: { navigate(path) { sessionId = path.split('/').at(-1); } },
		setHeaderTitle() {},
	});
	const input = composer.querySelector('textarea');
	const send = composer.querySelector('[type="submit"]');
	function sendMessage(text) {
		input.value = text;
		input.dispatchEvent(new window.Event('input'));
		send.click();
	}
	try {
		handle = open();
		await flush();
		assert.equal(input.disabled, false);
		assert.deepEqual(await assistant.listSessions(), []);
		sendMessage('Stop this reply');
		await flush();
		assert.ok(sessionId);
		const saved = await assistant.getSession(sessionId);
		assert.equal(saved.setup.modelId, 'gpt-5.6-terra');
		assert.ok(saved.setup.systemPrompt);
		assert.equal(send.hidden, true);
		assert.doesNotMatch(composer.textContent, /Processing/);
		assert.match(outlet.textContent, /Stop this reply/);
		assert.equal(outlet.querySelectorAll('[data-chat-messages] > .assistant-status:last-child .assistant-activity i').length, 3);
		assert.equal(composer.querySelector('.assistant-status'), null);

		handle.destroy();
		assistant.destroy();
		assistant = makeTransport();
		handle = open(sessionId);
		await flush();
		const stop = composer.querySelector('[aria-label="Stop response"]');
		assert.equal(stop.hidden, false);
		assert.equal(outlet.querySelector('.assistant-activity').hidden, false);
		assert.match(outlet.textContent, /Thinking/);
		stop.click();
		await flush();
		assert.equal(stop.hidden, true);
		assert.equal(send.hidden, false);
		assert.doesNotMatch(composer.textContent, /Response stopped/);
		assert.equal(outlet.querySelector('.assistant-activity').hidden, true);
		assert.match(outlet.textContent, /Stop this reply/);

		sendMessage('Finish this reply');
		await flush();
		time = 6000;
		await assistant.getSession(sessionId);
		await flush();
		assert.match(outlet.textContent, /Demo reply from GPT-5.6 Terra/);
		assert.equal(outlet.querySelector('.assistant-status'), null);
		assert.equal(stop.hidden, true);
		assert.equal((await assistant.getSession(sessionId)).messages.length, 3);
	} finally {
		handle?.destroy();
		assistant.destroy();
		localStorage.removeItem('parascene.assistant-preview.v1.123');
		composer.remove();
		outlet.replaceChildren();
		Object.assign(globalThis, initialGlobals);
	}
});

test('New Agent session renders seven built-in models without any API requests',async()=>{
	const {AssistantView}=await import('../client/views/Assistant/AssistantView.js');
	const {createMessageComposerElement}=await import('../client/components/Messages/Composer.js');
	const outlet=document.getElementById('outlet');
	const composer=createMessageComposerElement();
	document.body.append(composer);
	const globals=['AbortController','Document','requestAnimationFrame','cancelAnimationFrame'];
	const previous=Object.fromEntries(globals.map(name=>[name,globalThis[name]]));
	for (const name of globals) globalThis[name]=name.endsWith('Frame')?window[name].bind(window):window[name];
	const {createAgentTransport}=await import('../client/providers/assistant/httpTransport.js');
	const requests=[];
	const assistant=createAgentTransport({request:async path=>{requests.push(path);}});
	const view=AssistantView.mount({outlet,composer,services:{
		session:{user:{id:1,profile:{user_name:'oceanman'}}},providers:{assistant,viewerId:1}
	}});
	try {
		await new Promise(resolve=>setImmediate(resolve));
		assert.doesNotMatch(composer.textContent,/unavailable|Could not load|Retry/);
		assert.equal(composer.querySelector('.assistant-status'),null);
		const input=composer.querySelector('textarea');
		assert.equal(input.disabled,false);
		const panel=document.getElementById('assistant-thinking');
		assert.equal(panel.querySelectorAll('[data-model]').length,7);
		assert.equal(composer.querySelector('.assistant-effort').textContent.trim(),'Medium');
		assert.deepEqual(requests,[]);
	} finally {
		view.destroy();
		assistant.destroy();
		composer.remove();
		outlet.replaceChildren();
		Object.assign(globalThis,previous);
	}
});

test('Agent in-flight feedback covers queue, worker, provider and cancellation phases', async () => {
	const { requestLabel } = await import('../client/views/Assistant/AssistantView.js');
	assert.equal(requestLabel({ status: 'queued', phase: 'waiting' }), 'Queued');
	for (const phase of ['preparing', 'submitting', 'awaiting_result', 'finalizing']) {
		assert.ok(requestLabel({ status: 'running', phase }));
	}
	assert.equal(requestLabel({ status: 'running', canceling: true }), 'Stopping…');
	assert.equal(requestLabel({ status: 'completed' }), '');
});
