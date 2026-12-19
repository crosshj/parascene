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

test('switching to the agents panel opens the selected chat folder', async () => {
	const outlet = document.getElementById('outlet');
	localStorage.removeItem('prsn-sidebar-menu-v2');
	const deps = services();
	deps.session.user = { id: 1, profile: { user_name: 'oceanman', display_name: 'OceanMan' } };
	deps.state.get = () => ({ navigation: { url: '/assistant/chat/a1' } });
	deps.providers.assistant = {
		subscribe() { return () => {}; },
		async listLibrary() {
			return {
				folders: [{ id: 'work', title: 'Work' }],
				chats: [{ id: 'a1', title: 'Alpha', folderId: 'work' }],
			};
		},
	};
	const view = mountSidebarView({
		outlet,
		services: deps,
		actions: { navigate() {} },
	});
	stubSidebarModals();
	try {
		const { root } = view;
		for (let i = 0; i < 20 && !root.querySelector('[data-fold="work"]'); i++) {
			await new Promise(resolve => setImmediate(resolve));
		}
		assert.equal(root.dataset.menu, 'root');
		root.querySelector('[data-fold="work"]').click();
		assert.equal(root.querySelector('[data-fold="work"]').getAttribute('aria-expanded'), 'false');
		root.querySelector('[data-ref="assistant"]').click();
		assert.equal(root.dataset.menu, 'assistant');
		assert.equal(root.querySelector('[data-fold="work"]').getAttribute('aria-expanded'), 'true');
		assert.ok(root.querySelector('a[href="/assistant/chat/a1"]'));
	} finally {
		view.destroy();
		localStorage.removeItem('prsn-sidebar-menu-v2');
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
		assert.equal(saved.setup.modelId, 'deepseek-v4.1-flash-1214');
		assert.ok(saved.setup.systemPrompt);
		assert.equal(send.hidden, true);
		assert.doesNotMatch(composer.textContent, /Processing/);
		assert.match(outlet.textContent, /Stop this reply/);
		assert.ok(outlet.querySelector('[data-chat-messages] > .assistant-status.is-active:last-child'));
		assert.equal(composer.querySelector('.assistant-status'), null);

		handle.destroy();
		assistant.destroy();
		assistant = makeTransport();
		handle = open(sessionId);
		await flush();
		const stop = composer.querySelector('[aria-label="Stop response"]');
		assert.equal(stop.hidden, false);
		assert.ok(outlet.querySelector('.assistant-status.is-active'));
		assert.match(outlet.textContent, /Thinking/);
		stop.click();
		await flush();
		assert.equal(stop.hidden, true);
		assert.equal(send.hidden, false);
		assert.doesNotMatch(composer.textContent, /Response stopped/);
		assert.equal(outlet.querySelector('.assistant-status'), null);
		assert.match(outlet.textContent, /Stop this reply/);

		sendMessage('Finish this reply');
		await flush();
		time = 6000;
		await assistant.getSession(sessionId);
		await flush();
		assert.match(outlet.textContent, /Demo reply from DeepSeek V4.1 Flash/);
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
		assert.equal(composer.querySelector('.assistant-effort').textContent.trim(),'Standard');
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
	assert.equal(requestLabel({ status: 'queued', phase: 'waiting' }), 'Waiting for Agent…');
	for (const phase of ['preparing', 'submitting', 'awaiting_result', 'finalizing']) {
		assert.ok(requestLabel({ status: 'running', phase }));
	}
	assert.equal(requestLabel({ status: 'running', canceling: true }), 'Stopping');
	assert.equal(requestLabel({ status: 'completed' }), '');
});

test('Agent turns show dates, preserve model settings and copy original or selected content', async t => {
	const {createAgentRow} = await import('../client/views/Assistant/AgentRow.js');
	const {agentMarkdown} = await import('../server/utils/agentMarkdown.js');
	const {createChatMessageRowElement} = await import('../client/components/Messages/MessageRow.js');
	const written = [];
	const original = Object.getOwnPropertyDescriptor(navigator,'clipboard');
	Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>written.push(text)}});
	t.after(()=>{ if (original) Object.defineProperty(navigator,'clipboard',original); else delete navigator.clipboard; });
	const message = {id:1,sender_id:42,created_at:'2025-01-01T15:30:00Z',settings:{modelId:'gpt-6.3-astra',effort:'High'}};
	const body = '**Hi**\n\n~~~js\n  test();\n~~~\n\n| A | B |\n|---|---|\n| 3 | 4 |\n\n> Prompt';
	const data = {...message, body, role:'assistant', agentHtml:agentMarkdown(body)};
	const agent = createAgentRow(data);
	const prompt = createAgentRow({...data,body:'Hello',role:'user'});
	assert.ok(prompt.matches('.agent-prompt'));
	assert.equal(prompt.querySelector('.connect-chat-msg-bubble').textContent,'Hello');
	assert.equal(prompt.querySelector('.agent-markdown, .connect-chat-msg-meta, .agent-turn-meta span'),null);
	assert.ok(prompt.querySelector('.agent-turn-meta > time + [aria-label="Copy prompt"]'));
	assert.equal(prompt.querySelector('.connect-chat-msg-bubble button'),null);
	assert.ok(agent.querySelector('.agent-turn-meta > .agent-actions:first-child > [aria-label="Copy response"]'));
	assert.equal(agent.querySelectorAll('.agent-copy-block > .agent-copy').length,3);
	assert.ok(agent.querySelector('.agent-markdown p strong'));
	assert.equal(agent.querySelector('.agent-turn-meta span').textContent,'GPT-6.3 Astra · High');
	for (const row of [agent,prompt]) assert.equal(row.querySelector('time').dateTime,'2025-01-01T15:30:00.000Z');
	prompt.querySelector('[aria-label="Copy prompt"]').click();
	for (const type of ['response','code','table']) agent.querySelector('[aria-label="Copy '+type+'"]').click();
	assert.ok(agent.querySelector('[aria-label="Copy quote"]'));
	assert.deepEqual(written,['Hello',body,'  test();','A\tB\n3\t4']);
	const human = createChatMessageRowElement({...message,body:'Hello'},0,[],42,{});
	assert.ok(human.querySelector('.connect-chat-msg-meta'));
	assert.equal(human.querySelector('.agent-copy'),null);
});

test('chat groups adjacent quote lines and keeps separate quotes distinct', async () => {
	const { processUserText } = await import('../client/shared/userText.js');
	const node = document.createElement('div');
	node.innerHTML = processUserText('> First\n> **Second**\n>\n> Next paragraph\n\n> Separate\nOutside', {messageMarkdown:true});
	const quotes = node.querySelectorAll('.user-text-msg-quote');
	assert.equal(quotes.length, 2);
	assert.equal(quotes[0].querySelectorAll('br').length, 3);
	assert.equal(quotes[0].textContent, 'FirstSecondNext paragraph');
	assert.equal(quotes[1].textContent, 'Separate');
	assert.ok(node.textContent.endsWith('Outside'));
});

test('Agent attachments render above the prompt and work without a text bubble', async () => {
	const {createAgentRow} = await import('../client/views/Assistant/AgentRow.js');
	const key = 'local/42/11111111-1111-4111-8111-111111111111.jpg';
	const data = {role:'user',body:'Describe this',images:[key]};
	const prompt = createAgentRow(data);
	const link = prompt.querySelector('a.agent-attachment.user-text-inline-image-link');
	assert.equal(link.getAttribute('href'), '/api/agent/attachments/'+key);
	assert.equal(link.querySelector('img').getAttribute('src'), link.getAttribute('href'));
	assert.ok(link.nextElementSibling.matches('.connect-chat-msg-bubble'));
	assert.equal(link.nextElementSibling.textContent,data.body);
	const imageOnly = createAgentRow({...data,body:''});
	assert.ok(imageOnly.querySelector('.agent-attachment img'));
	assert.equal(imageOnly.querySelector('.connect-chat-msg-bubble, .agent-copy'),null);
	assert.equal(createAgentRow({...data,images:['https://example.org/private.jpg']}).querySelector('img'),null);
	assert.equal(createAgentRow({...data,role:'assistant'}).querySelector('.agent-attachment'),null);
	link.querySelector('img').dispatchEvent(new window.Event('error'));
	assert.equal(link.textContent,'Image unavailable');
	assert.equal(link.hasAttribute('href'),false);
});

test('Agent composer enforces the selected image limit before upload, including pending and restored drafts', async t => {
	const {bindMessageComposer,createMessageComposerElement} = await import('../client/components/Messages/Composer.js');
	const form = createMessageComposerElement();
	const input = form.querySelector('textarea');
	const slot = form.querySelector('.chat-page-composer-attach-slot');
	const send = form.querySelector('[type=submit]');
	const notice = form.querySelector('[role=alert]');
	const cards = () => form.querySelectorAll('.chat-page-composer-attachment');
	const remove = () => form.querySelector('.chat-page-composer-attachment-remove').click();
	const model = maxImages => ({label:'Example',maxImages});
	const uploads = [], errors = [], sent = [];
	const binding = bindMessageComposer({
		form, imageModel:model(1), onStop:()=>{}, onAttachmentError:text=>errors.push(text),
		agentUpload:file=>new Promise(resolve=>uploads.push(()=>resolve({key:file.name,url:'/image'}))),
		onSend:(body,keys)=>sent.push(keys),
	});
	t.after(()=>binding.destroy());
	binding.setReady(true);
	function paste(...names) {
		const event = new window.Event('paste',{cancelable:true});
		const files = names.map(name=>new File(['x'],name,{type:'image/png'}));
		Object.defineProperty(event,'clipboardData',{value:{files}});
		input.dispatchEvent(event);
		assert.ok(event.defaultPrevented);
	}
	const flush = () => new Promise(resolve=>setImmediate(resolve));
	let picker;
	t.mock.method(window.HTMLInputElement.prototype,'click',function () { picker = this; });
	const pick = () => slot.querySelector('button').click();
	assert.equal(slot.hidden,false);
	pick();
	assert.equal(picker.accept,'image/*');
	assert.equal(picker.multiple,false);
	paste('one','two');
	assert.equal(slot.hidden,false);
	assert.equal(uploads.length,1);
	const limit = 'You can upload up to 1 image at a time.';
	assert.equal(errors.pop(),limit);
	paste('extra');
	paste('extra again');
	pick();
	assert.deepEqual(errors.splice(0),[limit,limit,limit]);
	assert.equal(uploads.length,1);
	assert.equal(send.disabled,true);
	remove();
	assert.equal(slot.hidden,false);
	uploads[0]();
	await flush();
	assert.equal(cards().length,0);
	binding.setImageModel(model(0));
	assert.equal(slot.hidden,true);
	paste('blocked');
	assert.match(errors.pop(),/text only/);
	assert.equal(uploads.length,1);
	binding.setImageModel(model(2));
	pick();
	assert.equal(picker.multiple,true);
	Object.defineProperty(picker,'files',{value:[new File(['x'],'left',{type:'image/png'})]});
	picker.dispatchEvent(new window.Event('change'));
	pick();
	assert.equal(picker.multiple,false);
	assert.equal(slot.hidden,false);
	paste('right','extra');
	assert.equal(slot.hidden,false);
	assert.equal(errors.pop(),'You can upload up to 2 images at a time.');
	assert.equal(uploads.length,3);
	binding.setImageModel(model(1));
	uploads[1](); uploads[2]();
	await flush();
	assert.equal(cards().length,2);
	assert.equal(send.disabled,true);
	assert.match(notice.textContent,/Remove 1 image or switch models/);
	form.dispatchEvent(new window.Event('submit',{cancelable:true}));
	await flush();
	assert.equal(sent.length,0);
	remove();
	assert.equal(notice.hidden,true);
	assert.equal(send.disabled,false);
	binding.setImageModel(model(0));
	assert.equal(send.disabled,true);
	binding.setImageModel(model(2));
	assert.equal(send.disabled,false);
	form.dispatchEvent(new window.Event('submit',{cancelable:true}));
	await flush();
	assert.deepEqual(sent,[['right']]);
	assert.equal(cards().length,0);
	assert.equal(slot.hidden,false);
});

test('Agent picker applies configured capabilities on session restore and selection', async t => {
	const {mountThinkingControl} = await import('../client/views/Assistant/ThinkingControl.js');
	const {ASSISTANT_MODELS} = await import('../shared/agentModels.js');
	const {createMessageComposerElement} = await import('../client/components/Messages/Composer.js');
	const {bindRefs,htmlFragment} = await import('../client/utils/dom.js');
	const {default:template} = await import('../client/views/Assistant/AssistantView.html');
	const body = document.createElement('div');
	body.append(htmlFragment(template));
	const refs = bindRefs(body);
	const form = createMessageComposerElement();
	const models = [];
	const saved = localStorage.getItem('parascene:agent-model-preference:v1');
	const control = mountThinkingControl(form,refs,{sessionId:'limits-test',onModelChange:model=>models.push(model)});
	t.after(()=>{
		control.destroy();
		localStorage.removeItem('parascene:agent-session-settings:v1:limits-test');
		if (saved === null) localStorage.removeItem('parascene:agent-model-preference:v1');
		else localStorage.setItem('parascene:agent-model-preference:v1',saved);
	});
	control.restore({modelId:ASSISTANT_MODELS[0].id});
	refs.choices.querySelectorAll('[data-model]')[1].click();
	assert.deepEqual(models,ASSISTANT_MODELS.slice(0,2));
	assert.equal(control.model(),ASSISTANT_MODELS[1]);
});

test('Agent session model stays sticky and does not rewrite the global default', async t => {
	const {mountThinkingControl} = await import('../client/views/Assistant/ThinkingControl.js');
	const {ASSISTANT_MODELS} = await import('../shared/agentModels.js');
	const {createMessageComposerElement} = await import('../client/components/Messages/Composer.js');
	const {bindRefs,htmlFragment} = await import('../client/utils/dom.js');
	const {default:template} = await import('../client/views/Assistant/AssistantView.html');
	const preferenceKey = 'parascene:agent-model-preference:v1';
	const sessionKey = 'parascene:agent-session-settings:v1:sticky-test';
	const saved = localStorage.getItem(preferenceKey);
	localStorage.setItem(preferenceKey, JSON.stringify({
		modelId: ASSISTANT_MODELS[1].id,
		effort: ASSISTANT_MODELS[1].defaultEffort,
	}));
	localStorage.removeItem(sessionKey);
	t.after(() => {
		localStorage.removeItem(sessionKey);
		if (saved === null) localStorage.removeItem(preferenceKey);
		else localStorage.setItem(preferenceKey, saved);
	});

	const body = document.createElement('div');
	body.append(htmlFragment(template));
	const refs = bindRefs(body);
	const form = createMessageComposerElement();
	const control = mountThinkingControl(form, refs, { sessionId: 'sticky-test' });
	t.after(() => control.destroy());

	assert.equal(control.model(), ASSISTANT_MODELS[1]);
	control.restore({ modelId: ASSISTANT_MODELS[0].id });
	assert.equal(control.model(), ASSISTANT_MODELS[0]);
	assert.equal(JSON.parse(localStorage.getItem(sessionKey)).modelId, ASSISTANT_MODELS[0].id);
	assert.equal(JSON.parse(localStorage.getItem(preferenceKey)).modelId, ASSISTANT_MODELS[1].id);

	refs.choices.querySelectorAll('[data-model]')[2].click();
	assert.equal(control.model(), ASSISTANT_MODELS[2]);
	assert.equal(JSON.parse(localStorage.getItem(sessionKey)).modelId, ASSISTANT_MODELS[2].id);
	assert.equal(JSON.parse(localStorage.getItem(preferenceKey)).modelId, ASSISTANT_MODELS[1].id);

	const blank = document.createElement('div');
	blank.append(htmlFragment(template));
	const blankRefs = bindRefs(blank);
	const blankForm = createMessageComposerElement();
	const blankControl = mountThinkingControl(blankForm, blankRefs, {});
	t.after(() => blankControl.destroy());
	assert.equal(blankControl.model(), ASSISTANT_MODELS[1]);
	blankRefs.choices.querySelectorAll('[data-model]')[0].click();
	assert.equal(JSON.parse(localStorage.getItem(preferenceKey)).modelId, ASSISTANT_MODELS[0].id);
	assert.equal(control.model(), ASSISTANT_MODELS[2]);
});

test('repeated upload warnings replace one another without displacing confirmations', async () => {
	const {showToast} = await import('../client/shared/toast.js');
	const cancel = [showToast('Limit', {error:true}), showToast('Copied'), showToast('Limit', {error:true})];
	try {
		assert.equal(document.querySelectorAll('.app-toast-errors .app-toast').length,1);
		assert.equal(document.querySelector('.app-toast-errors').textContent,'Limit');
		assert.ok(document.querySelector('.app-toast-container:not(.app-toast-errors)').textContent.includes('Copied'));
	} finally {
		for (const stop of cancel) stop();
		document.querySelectorAll('.app-toast-container').forEach(container=>container.remove());
	}
});
