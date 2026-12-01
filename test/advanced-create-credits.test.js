import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { JSDOM } from 'jsdom';
import { advancedCreateCatalog as catalog } from '../server/data/advancedCreateCatalog.js';

test('the price line follows duration and marks a large spend', { skip: !vm.SourceTextModule }, async () => {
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
		advancedMemory: { models: { video: 'minimax-h3' }, setups: { 'video/minimax-h3': { variant: 'h3', prompt: 'a fox' } }, sources: {} },
		inputImages: [],
		imageSources: {},
	};
	const provider = {
		draft: { read: () => state },
		workflow: { edit(change) { Object.assign(state, change); } },
	};
	const outlet = w.document.getElementById('root');
	const view = mountAdvancedCreate({ outlet, output: 'video', provider });
	const price = () => outlet.querySelector('[data-ref="price-message"]');
	for (let i = 0; i < 30 && !price()?.textContent; i += 1) await new Promise((resolve) => setTimeout(resolve, 10));
	if (!price()?.textContent) throw new Error(outlet.textContent.slice(0, 500));
	const row = () => outlet.querySelector('[data-ref="price"]');
	const duration = () => outlet.querySelector('input[name="duration_seconds"]');
	const setDuration = (value) => {
		duration().value = value;
		duration().dispatchEvent(new w.Event('input', { bubbles: true }));
	};
	const chooseVariant = (value) => {
		outlet.querySelector('input[name="variant"]').previousElementSibling.click();
		w.document.querySelector(`[data-value="${value}"]`).click();
	};
	assert.deepEqual([...outlet.querySelectorAll('[data-ref="outputs"] .advanced-create__choice')].map((button) => button.textContent), ['Image', 'Audio', 'Video', 'Upload']);
	assert.equal(price().textContent, '10 credits');
	assert.equal(row().classList.contains('is-high'), false);
	setDuration('10');
	assert.equal(price().textContent, '30 credits');
	assert.equal(row().classList.contains('is-high'), false);
	setDuration('12');
	assert.equal(price().textContent, '50 credits');
	assert.equal(row().classList.contains('is-high'), true);
	setDuration('15');
	assert.equal(price().textContent, '60 credits');
	assert.equal(state.advancedSelection.credits, 60);
	chooseVariant('fast-h3');
	setDuration('15');
	assert.equal(price().textContent, '20 credits');
	assert.equal(row().classList.contains('is-high'), false);
	chooseVariant('reference');
	setDuration('15');
	assert.equal(price().textContent, '60 credits');
	assert.equal(row().classList.contains('is-high'), true);
	setDuration('');
	assert.equal(price().textContent, '20 credits');
	assert.equal(row().classList.contains('is-high'), false);
	view.destroy();
});
