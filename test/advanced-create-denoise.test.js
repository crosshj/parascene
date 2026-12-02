import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { JSDOM } from 'jsdom';
import { advancedCreateCatalog as catalog } from '../server/data/advancedCreateCatalog.js';

const base = 'checkpoints/xl/sd_xl_base_1.0.safetensors';

test('denoise appears only after a start image, and only on SDXL', { skip: !vm.SourceTextModule }, async () => {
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
			models: { image: 'stable-diffusion' },
			setups: { 'image/stable-diffusion': { finetune: base, prompt: 'a fox' } },
			sources: {},
		},
		inputImages: [],
		imageSources: {},
	};
	const provider = {
		draft: { read: () => state },
		workflow: {
			edit(change) {
				Object.assign(state, change);
				if (change.imageChange?.type !== 'replace') return;
				state.inputImages = change.imageChange.images || [];
				const items = state.inputImages.map((url) => ({
					imageUrl: url,
					input: { id: `input-${url}`, source: { kind: 'external-image', url }, preview: { url } },
				}));
				w.localStorage.setItem('mutateQueue:v1', JSON.stringify(items));
				w.document.dispatchEvent(new w.CustomEvent('mutate-queue-updated'));
			},
		},
	};
	const outlet = w.document.getElementById('root');
	mountAdvancedCreate({ outlet, output: 'image', provider });
	const denoise = () => outlet.querySelector('input[name="denoise"]');
	const image = () => outlet.querySelector('[data-media-kind="image"]');
	for (let i = 0; i < 30 && !outlet.querySelector('input[name="finetune"]'); i += 1) await new Promise((resolve) => setTimeout(resolve, 10));
	assert.equal(outlet.querySelector('input[name="finetune"]').value, base);
	assert.equal(denoise(), null);

	image().value = 'https://example.com/start.png';
	image().querySelector('input').dispatchEvent(new w.Event('input', { bubbles: true }));
	assert.ok(denoise());
	assert.equal(denoise().min, '0');
	assert.equal(denoise().max, '1');

	const choose = (name, value) => {
		const input = name ? outlet.querySelector(`input[name="${name}"]`) : outlet.querySelector('[data-ref="model"] input');
		input.previousElementSibling.click();
		w.document.querySelector(`[data-value="${value}"]`).click();
	};
	const imageValue = () => image()?.value || '';
	choose('finetune', 'checkpoints/pony/cyberrealisticPony_v130.safetensors');
	assert.equal(image(), null);
	assert.equal(JSON.stringify(state.inputImages), JSON.stringify(['https://example.com/start.png']));
	choose('finetune', base);
	assert.equal(imageValue(), 'https://example.com/start.png');
	choose('', '1-replicate-xai-grok-imagine-image');
	assert.equal(imageValue(), 'https://example.com/start.png');
	choose('', 'shark-gens');
	assert.equal(image(), null);
	choose('', 'stable-diffusion');
	choose('finetune', base);
	assert.equal(imageValue(), 'https://example.com/start.png');

	image().querySelector('[aria-label="Remove image"]').click();
	assert.equal(imageValue(), '');
	assert.equal(denoise(), null);
	assert.equal(JSON.stringify(state.inputImages), '[]');
	choose('', '1-replicate-xai-grok-imagine-image');
	assert.equal(imageValue(), '');

	outlet.querySelector('[data-ref="model"] button').click();
	w.document.querySelector('[data-value="flux"]').click();
	outlet.querySelector('input[name="variant"]').previousElementSibling.click();
	w.document.querySelector('[data-value="flux_kontext_i2i"]').click();
	image().value = 'https://example.com/start.png';
	image().querySelector('input').dispatchEvent(new w.Event('input', { bubbles: true }));
	assert.equal(denoise(), null);
	assert.ok(image());
});
