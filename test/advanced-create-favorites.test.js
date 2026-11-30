import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { JSDOM } from 'jsdom';

const catalog = {
	image: {
		models: [
			{
				id: 'alpha', label: 'Alpha', credits: 1, server: 'Blue', serverId: 1,
				routes: { text: { method: 'text2image', model: 'alpha' } },
				fields: [
					{ key: 'prompt', label: 'Prompt', type: 'text', required: true },
					{ key: 'aspect_ratio', label: 'Aspect', type: 'select', options: [{ value: '1:1', label: 'Square' }, { value: '9:16', label: 'Phone' }] },
				],
			},
			{
				id: 'beta', label: 'Beta', credits: 1, server: 'Blue', serverId: 1,
				routes: { text: { method: 'text2image', model: 'beta' } },
				fields: [
					{ key: 'prompt', label: 'Prompt', type: 'text', required: true },
					{ key: 'style', label: 'Style', type: 'text' },
				],
			},
		],
	},
	audio: {
		models: [
			{
				id: 'speech', label: 'Speech', credits: 1, server: 'Blue', serverId: 1,
				routes: { text: { method: 'text2audio', model: 'speech' } },
				fields: [{ key: 'prompt', label: 'Prompt', type: 'text' }],
			},
		],
	},
};

function menuItem(doc, text) {
	return [...doc.querySelectorAll('.advanced-create__menu-item')].find((item) => item.textContent.trim() === text);
}

test('favorites remember form settings and reset clears the current form', { skip: !vm.SourceTextModule }, async () => {
	const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/create', pretendToBeVisual: true });
	const w = dom.window;
	class Observer { observe() {} disconnect() {} unobserve() {} }
	const globals = ['document', 'Document', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'HTMLSelectElement', 'HTMLButtonElement', 'HTMLAnchorElement', 'HTMLImageElement', 'HTMLDialogElement', 'Element', 'Node', 'Image', 'File', 'Event', 'CustomEvent', 'AbortController', 'AbortSignal', 'customElements', 'localStorage', 'sessionStorage', 'navigator', 'location', 'MutationObserver', 'HTMLFormElement'];
	const context = vm.createContext({
		...Object.fromEntries(globals.map((key) => [key, w[key]])),
		window: w, console, URL, URLSearchParams, crypto: globalThis.crypto,
		CSS: { escape: (value) => value },
		getComputedStyle: w.getComputedStyle.bind(w),
		ResizeObserver: Observer, IntersectionObserver: Observer,
		requestAnimationFrame: w.requestAnimationFrame.bind(w),
		cancelAnimationFrame: w.cancelAnimationFrame.bind(w),
		setTimeout, clearTimeout, queueMicrotask,
		fetch: async (url) => {
			if (String(url).includes('/api/profile/create-favorites')) return Response.json({ favorites: [] });
			return Response.json(catalog);
		},
	});
	const modules = new Map();
	function load(file) {
		file = path.resolve(file);
		if (modules.has(file)) return modules.get(file);
		let code = fs.readFileSync(file, 'utf8');
		if (file.endsWith('.css')) code = 'export default {};';
		if (file.endsWith('.html')) code = `export default ${JSON.stringify(code)};`;
		const module = new vm.SourceTextModule(code, { context, identifier: file });
		modules.set(file, module);
		return module;
	}
	async function evaluate(file) {
		const module = load(path.join(path.resolve('client'), file));
		if (module.status === 'unlinked') await module.link((specifier, parent) => load(path.resolve(path.dirname(parent.identifier), specifier)));
		if (module.status !== 'evaluated') await module.evaluate();
		return module.namespace;
	}
	const { storedMedia, loadFavorites, FAVORITES_STORAGE_KEY } = await evaluate('components/AdvancedCreate/favorites.js');
	const { documentHasNestedEscapeLayer } = await evaluate('shared/escapeLayers.js');
	assert.equal(JSON.stringify(storedMedia({ image: { urls: ['blob:http://localhost/1', 'https://cdn.example/a.jpg', 'https://cdn.example/a.jpg'] }, audio: { url: 'data:audio/mp3;base64,xx' } })), JSON.stringify({
		image: { urls: ['https://cdn.example/a.jpg'] },
	}));
	w.localStorage.setItem(FAVORITES_STORAGE_KEY, 'not-json');
	assert.equal(JSON.stringify(loadFavorites()), '[]');
	w.localStorage.removeItem(FAVORITES_STORAGE_KEY);

	const { mountAdvancedCreate } = await evaluate('components/AdvancedCreate/AdvancedCreate.js');
	const state = { advancedMemory: { models: { image: 'alpha' }, setups: {}, sources: {} }, inputImages: [], imageSources: {} };
	const provider = {
		draft: { read: () => state },
		workflow: { edit(change) { Object.assign(state, change); } },
	};
	const outlet = w.document.getElementById('root');
	const view = mountAdvancedCreate({ outlet, output: 'image', provider });
	const prompt = () => outlet.querySelector('textarea[name="prompt"]');
	const aspect = () => outlet.querySelector('input[name="aspect_ratio"]');
	for (let i = 0; i < 20 && !prompt(); i += 1) await new Promise((resolve) => setTimeout(resolve, 10));
	if (!prompt()) throw new Error(outlet.innerHTML.slice(0, 500));

	const openMenu = () => outlet.querySelector('.advanced-create__overflow').click();
	const setPrompt = (value) => {
		prompt().value = value;
		prompt().dispatchEvent(new w.Event('input', { bubbles: true }));
	};

	openMenu();
	const menu = w.document.querySelector('[data-advanced-create-menu]');
	assert.equal(menu.hidden, false);
	assert.equal(documentHasNestedEscapeLayer(w.document), true);
	assert.match(menu.innerHTML, /data-from="svg-strings"/);
	assert.ok(menuItem(w.document, 'Reset to defaults'));
	assert.equal(menu.querySelector('.advanced-create__menu-label').textContent, 'Favorites');
	assert.ok(menuItem(w.document, 'Save as favorite...'));
	w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
	assert.equal(w.document.querySelector('[data-advanced-create-menu]'), null);
	assert.equal(outlet.querySelector('.advanced-create__overflow').getAttribute('aria-expanded'), 'false');

	setPrompt('first look');
	outlet.querySelector('[data-advanced-create-aspect][data-value="9:16"]').click();
	openMenu();
	menuItem(w.document, 'Save as favorite...').click();
	const dialog = w.document.querySelector('[data-advanced-create-favorite-dialog]');
	assert.equal(dialog.querySelector('.advanced-create__favorite-title').textContent, 'Save as favorite');
	assert.equal(dialog.querySelector('.advanced-create__favorite-save').textContent, 'Save');
	assert.equal(dialog.querySelector('.advanced-create__favorite-save').disabled, true);
	assert.equal(dialog.querySelector('.advanced-create__favorite-replace').hidden, true);
	const nameInput = dialog.querySelector('.advanced-create__favorite-name input');
	nameInput.value = 'Cinematic portrait';
	nameInput.dispatchEvent(new w.Event('input', { bubbles: true }));
	assert.equal(dialog.querySelector('.advanced-create__favorite-save').disabled, false);
	dialog.querySelector('.advanced-create__favorite-save').click();
	assert.equal(w.document.querySelector('[data-advanced-create-favorite-dialog]'), null);
	const stored = JSON.parse(w.localStorage.getItem(FAVORITES_STORAGE_KEY));
	assert.equal(stored[0].name, 'Cinematic portrait');
	assert.equal(stored[0].output, 'image');
	assert.equal(stored[0].modelId, 'alpha');
	assert.equal(stored[0].values.prompt, 'first look');
	assert.equal(stored[0].values.aspect_ratio, '9:16');

	[...outlet.querySelectorAll('.advanced-create__choice')].find((button) => button.textContent === 'Audio').click();
	assert.equal(prompt().value, '');
	openMenu();
	menuItem(w.document, 'Cinematic portrait').click();
	assert.equal(outlet.querySelector('.advanced-create__choice[aria-pressed="true"]').textContent, 'Image');
	assert.equal(outlet.querySelector('.advanced-create__select-label').textContent, 'Alpha');
	assert.equal(prompt().value, 'first look');
	assert.equal(aspect().value, '9:16');

	setPrompt('second look');
	outlet.querySelector('[data-advanced-create-aspect][data-value="1:1"]').click();
	openMenu();
	w.document.querySelector('[aria-label="Edit Cinematic portrait"]').click();
	const editor = w.document.querySelector('[data-advanced-create-favorite-dialog]');
	assert.equal(editor.querySelector('.advanced-create__favorite-title').textContent, 'Edit favorite');
	assert.equal(editor.querySelector('.advanced-create__favorite-replace').hidden, false);
	assert.equal(editor.querySelector('.advanced-create__favorite-save').textContent, 'Save');
	editor.querySelector('.advanced-create__favorite-replace').click();
	editor.querySelector('.advanced-create__favorite-cancel').click();
	openMenu();
	menuItem(w.document, 'Cinematic portrait').click();
	assert.equal(prompt().value, 'first look');
	assert.equal(aspect().value, '9:16');

	setPrompt('second look');
	outlet.querySelector('[data-advanced-create-aspect][data-value="1:1"]').click();
	openMenu();
	w.document.querySelector('[aria-label="Edit Cinematic portrait"]').click();
	const editorAgain = w.document.querySelector('[data-advanced-create-favorite-dialog]');
	editorAgain.querySelector('.advanced-create__favorite-name input').value = 'Portrait';
	editorAgain.querySelector('.advanced-create__favorite-name input').dispatchEvent(new w.Event('input', { bubbles: true }));
	editorAgain.querySelector('.advanced-create__favorite-replace').click();
	assert.equal(editorAgain.querySelector('.advanced-create__favorite-replace').getAttribute('aria-pressed'), 'true');
	editorAgain.querySelector('.advanced-create__favorite-save').click();
	setPrompt('third look');
	outlet.querySelector('[data-advanced-create-aspect][data-value="9:16"]').click();
	openMenu();
	menuItem(w.document, 'Portrait').click();
	assert.equal(prompt().value, 'second look');
	assert.equal(aspect().value, '1:1');

	outlet.querySelector('.advanced-create__select-btn').click();
	w.document.querySelector('[data-value="beta"]').click();
	setPrompt('from beta');
	outlet.querySelector('[name="style"]').value = 'ink';
	outlet.querySelector('[name="style"]').dispatchEvent(new w.Event('input', { bubbles: true }));
	openMenu();
	menuItem(w.document, 'Reset to defaults').click();
	assert.equal(prompt().value, '');
	assert.equal(aspect().value, '1:1');
	assert.equal(outlet.querySelector('.advanced-create__select-label').textContent, 'Alpha');
	assert.equal(outlet.querySelector('[name="style"]'), null);
	outlet.querySelector('.advanced-create__select-btn').click();
	w.document.querySelector('[data-value="beta"]').click();
	assert.equal(outlet.querySelector('[name="style"]').value, '');
	assert.equal(prompt().value, '');

	openMenu();
	w.document.querySelector('[aria-label="Edit Portrait"]').click();
	w.document.querySelector('.advanced-create__favorite-delete').click();
	openMenu();
	assert.equal(menuItem(w.document, 'Portrait'), undefined);
	assert.equal(JSON.stringify(loadFavorites()), '[]');
	view.destroy();
	assert.equal(w.document.querySelector('[data-advanced-create-menu]'), null);
	assert.equal(w.document.querySelector('[data-advanced-create-favorite-dialog]'), null);
});

function favorite(name, id = name) {
	return { id, name, output: 'image', modelId: 'alpha', values: { prompt: name }, media: {} };
}

test('favorites sync to the signed-in user without dropping a newer local edit', { skip: !vm.SourceTextModule }, async () => {
	const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/create', pretendToBeVisual: true });
	const w = dom.window;
	let remote = [];
	let releaseGet;
	const getGate = new Promise((resolve) => { releaseGet = resolve; });
	let gets = 0;
	const puts = [];
	const context = vm.createContext({
		document: w.document, window: w, console, URL, crypto: globalThis.crypto,
		localStorage: w.localStorage, CustomEvent: w.CustomEvent,
		setTimeout, clearTimeout, queueMicrotask,
		fetch: async (url, init) => {
			if (!String(url).includes('/api/profile/create-favorites')) return Response.json({});
			if (init?.method === 'PUT') {
				remote = JSON.parse(init.body).favorites;
				puts.push(remote);
				return Response.json({ favorites: remote });
			}
			gets += 1;
			if (gets === 1) await getGate;
			return Response.json({ favorites: remote });
		},
	});
	const modules = new Map();
	function load(file) {
		file = path.resolve(file);
		if (modules.has(file)) return modules.get(file);
		const module = new vm.SourceTextModule(fs.readFileSync(file, 'utf8'), { context, identifier: file });
		modules.set(file, module);
		return module;
	}
	async function evaluate(file) {
		const module = load(file);
		if (module.status === 'unlinked') await module.link((specifier, parent) => load(path.resolve(path.dirname(parent.identifier), specifier)));
		if (module.status !== 'evaluated') await module.evaluate();
		return module.namespace;
	}
	const { loadFavorites, saveFavorites, startCreateFavoritesSync, FAVORITES_STORAGE_KEY } = await evaluate(path.join('client/components/AdvancedCreate/favorites.js'));
	w.localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify([favorite('On this browser')]));
	remote = [favorite('On the account')];
	startCreateFavoritesSync();
	saveFavorites([favorite('Typed while loading')]);
	releaseGet();
	for (let i = 0; i < 40 && puts.length === 0; i += 1) await new Promise((resolve) => setTimeout(resolve, 50));
	await new Promise((resolve) => setTimeout(resolve, 30));
	assert.equal(puts.length > 0, true);
	assert.equal(puts.at(-1)[0].name, 'Typed while loading');
	assert.equal(loadFavorites()[0].name, 'Typed while loading');
	assert.equal(JSON.stringify(loadFavorites()).includes('On the account'), false);

	remote = [favorite('From the other browser')];
	w.dispatchEvent(new w.Event('focus'));
	for (let i = 0; i < 20 && loadFavorites()[0]?.name !== 'From the other browser'; i += 1) await new Promise((resolve) => setTimeout(resolve, 20));
	assert.equal(loadFavorites().length, 1);
	assert.equal(loadFavorites()[0].name, 'From the other browser');
	assert.equal(JSON.parse(w.localStorage.getItem(FAVORITES_STORAGE_KEY))[0].name, 'From the other browser');
});
