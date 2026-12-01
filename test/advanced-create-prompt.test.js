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
};

test('image models keep one prompt when the model changes', { skip: !vm.SourceTextModule }, async () => {
	const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/create', pretendToBeVisual: true });
	const w = dom.window;
	class Observer { observe() {} disconnect() {} unobserve() {} }
	const globals = ['document', 'Document', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'HTMLSelectElement', 'HTMLButtonElement', 'HTMLAnchorElement', 'HTMLImageElement', 'Element', 'Node', 'Image', 'File', 'Event', 'CustomEvent', 'AbortController', 'AbortSignal', 'customElements', 'localStorage', 'sessionStorage', 'navigator', 'location', 'MutationObserver', 'HTMLFormElement'];
	const context = vm.createContext({
		...Object.fromEntries(globals.map((key) => [key, w[key]])),
		window: w, console, URL, URLSearchParams,
		CSS: { escape: (value) => value },
		getComputedStyle: w.getComputedStyle.bind(w),
		ResizeObserver: Observer, IntersectionObserver: Observer,
		requestAnimationFrame: w.requestAnimationFrame.bind(w),
		cancelAnimationFrame: w.cancelAnimationFrame.bind(w),
		setTimeout, clearTimeout, queueMicrotask,
		fetch: async () => Response.json(catalog),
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
	const { mountAdvancedCreate } = await evaluate('components/AdvancedCreate/AdvancedCreate.js');
	const state = {
		advancedMemory: {
			models: { image: 'alpha' },
			setups: {
				'image/alpha': { prompt: 'from alpha', aspect_ratio: '9:16' },
				'image/beta': { prompt: 'from beta', style: 'kept' },
			},
			sources: {},
		},
		inputImages: [],
		imageSources: {},
	};
	const provider = {
		draft: { read: () => state },
		workflow: { edit(change) { Object.assign(state, change); } },
	};
	const outlet = w.document.getElementById('root');
	const view = mountAdvancedCreate({ outlet, output: 'image', provider });
	const prompt = () => outlet.querySelector('textarea[name="prompt"]');
	for (let i = 0; i < 20 && !prompt(); i += 1) await new Promise((resolve) => setTimeout(resolve, 10));
	if (!prompt()) throw new Error(outlet.innerHTML.slice(0, 500));
	assert.equal(prompt().value, 'from alpha');
	prompt().value = 'shared line';
	prompt().dispatchEvent(new w.Event('input', { bubbles: true }));
	outlet.querySelector('.advanced-create__select-btn').click();
	w.document.querySelector('[data-value="beta"]').click();
	assert.equal(prompt().value, 'shared line');
	assert.equal(outlet.querySelector('[name="style"]').value, 'kept');
	outlet.querySelector('.advanced-create__select-btn').click();
	w.document.querySelector('[data-value="alpha"]').click();
	assert.equal(prompt().value, 'shared line');
	assert.equal(outlet.querySelector('input[name="aspect_ratio"]').value, '9:16');
	view.destroy();
});

const videoCatalog = {
	image: {
		models: [
			{
				id: 'still', label: 'Still', credits: 1, server: 'Blue', serverId: 1,
				routes: { text: { method: 'text2image', model: 'still' } },
				fields: [
					{ key: 'prompt', label: 'Prompt', type: 'text', required: true },
					{ key: 'aspect_ratio', label: 'Aspect', type: 'select', options: [{ value: '1:1', label: 'Square' }, { value: '16:9', label: 'Wide' }] },
				],
			},
		],
	},
	video: {
		models: [
			{
				id: 'h3', label: 'H3', credits: 1, server: 'Blue', serverId: 1,
				routes: { text: { method: 'text2video', model: 'h3' } },
				fields: [
					{ key: 'variant', label: 'Variant', type: 'select', options: [
						{ label: 'Full', value: 'full', fields: [{ key: 'duration_seconds', label: 'Duration', type: 'number', min: 1, max: 15, step: 0.5 }] },
						{ label: 'Long', value: 'long', fields: [{ key: 'duration_seconds', label: 'Duration', type: 'number', min: 1, max: 30, step: 0.5 }] },
					] },
					{ key: 'prompt', label: 'Prompt', type: 'text', required: true },
					{ key: 'aspect_ratio', label: 'Aspect', type: 'select', options: [{ value: '1:1', label: 'Square' }, { value: '16:9', label: 'Wide' }] },
					{ key: 'seed', label: 'Seed', type: 'number' },
				],
			},
			{
				id: 'ltx', label: 'LTX', credits: 1, server: 'Blue', serverId: 1,
				routes: { text: { method: 'text2video', model: 'ltx' } },
				fields: [
					{ key: 'prompt', label: 'Prompt', type: 'text', required: true },
					{ key: 'aspect_ratio', label: 'Aspect', type: 'select', options: [{ value: '1:1', label: 'Square' }, { value: '16:9', label: 'Wide' }] },
					{ key: 'duration_seconds', label: 'Duration', type: 'number', min: 1, max: 15, step: 0.5 },
					{ key: 'note', label: 'Note', type: 'text' },
				],
			},
			{
				id: 'square', label: 'Square', credits: 1, server: 'Blue', serverId: 1,
				routes: { text: { method: 'text2video', model: 'square' } },
				fields: [
					{ key: 'prompt', label: 'Prompt', type: 'text', required: true },
					{ key: 'aspect_ratio', label: 'Aspect', type: 'select', options: [{ value: '1:1', label: 'Square' }] },
				],
			},
		],
	},
};

test('video models share one prompt and every model shares the aspect ratio', { skip: !vm.SourceTextModule }, async () => {
	const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/create', pretendToBeVisual: true });
	const w = dom.window;
	class Observer { observe() {} disconnect() {} unobserve() {} }
	const globals = ['document', 'Document', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'HTMLSelectElement', 'HTMLButtonElement', 'HTMLAnchorElement', 'HTMLImageElement', 'Element', 'Node', 'Image', 'File', 'Event', 'CustomEvent', 'AbortController', 'AbortSignal', 'customElements', 'localStorage', 'sessionStorage', 'navigator', 'location', 'MutationObserver', 'HTMLFormElement'];
	const context = vm.createContext({
		...Object.fromEntries(globals.map((key) => [key, w[key]])),
		window: w, console, URL, URLSearchParams,
		CSS: { escape: (value) => value },
		getComputedStyle: w.getComputedStyle.bind(w),
		ResizeObserver: Observer, IntersectionObserver: Observer,
		requestAnimationFrame: w.requestAnimationFrame.bind(w),
		cancelAnimationFrame: w.cancelAnimationFrame.bind(w),
		setTimeout, clearTimeout, queueMicrotask,
		fetch: async () => Response.json(videoCatalog),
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
	const { mountAdvancedCreate } = await evaluate('components/AdvancedCreate/AdvancedCreate.js');
	const state = {
		advancedMemory: {
			models: { video: 'h3' },
			setups: {
				'video/h3': { prompt: 'old h3', aspect_ratio: '1:1', seed: '4' },
				'video/ltx': { prompt: 'old ltx', aspect_ratio: '1:1', note: 'kept' },
			},
			sources: {},
		},
		inputImages: [],
		imageSources: {},
	};
	const provider = {
		draft: { read: () => state },
		workflow: { edit(change) { Object.assign(state, change); } },
	};
	const outlet = w.document.getElementById('root');
	const view = mountAdvancedCreate({ outlet, output: 'video', provider });
	const prompt = () => outlet.querySelector('textarea[name="prompt"]');
	const aspect = () => outlet.querySelector('input[name="aspect_ratio"]');
	const duration = () => outlet.querySelector('input[name="duration_seconds"]');
	const chooseVariant = (id) => {
		outlet.querySelector('input[name="variant"]').previousElementSibling.click();
		w.document.querySelector(`[data-value="${id}"]`).click();
	};
	for (let i = 0; i < 20 && !prompt(); i += 1) await new Promise((resolve) => setTimeout(resolve, 10));
	if (!prompt()) throw new Error(outlet.innerHTML.slice(0, 500));
	const chooseModel = (id) => {
		outlet.querySelector('[data-ref="model"] .advanced-create__select-btn').click();
		w.document.querySelector(`[data-value="${id}"]`).click();
	};
	prompt().value = 'shared clip';
	prompt().dispatchEvent(new w.Event('input', { bubbles: true }));
	outlet.querySelector('[data-advanced-create-aspect][data-value="16:9"]').click();
	duration().value = '12';
	duration().dispatchEvent(new w.Event('input', { bubbles: true }));
	chooseVariant('long');
	assert.equal(duration().value, '12');
	duration().value = '20';
	duration().dispatchEvent(new w.Event('input', { bubbles: true }));
	chooseModel('ltx');
	assert.equal(prompt().value, 'shared clip');
	assert.equal(aspect().value, '16:9');
	assert.equal(duration().value, '15');
	assert.equal(outlet.querySelector('[name="note"]').value, 'kept');
	chooseModel('square');
	assert.equal(prompt().value, 'shared clip');
	assert.equal(aspect().value, '1:1');
	chooseModel('h3');
	assert.equal(prompt().value, 'shared clip');
	assert.equal(aspect().value, '16:9');
	assert.equal(duration().value, '20');
	assert.equal(outlet.querySelector('input[name="variant"]').value, 'long');
	assert.equal(outlet.querySelector('[name="seed"]').value, '4');
	chooseVariant('full');
	assert.equal(duration().value, '15');
	chooseVariant('long');
	assert.equal(duration().value, '20');
	[...outlet.querySelectorAll('.advanced-create__choice')].find((button) => button.textContent === 'Image').click();
	assert.equal(prompt().value, '');
	assert.equal(aspect().value, '16:9');
	view.destroy();
});
