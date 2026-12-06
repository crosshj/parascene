import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { JSDOM } from 'jsdom';
import { advancedCreateCatalog as catalog } from '../server/data/advancedCreateCatalog.js';

const xl = 'checkpoints/xl/sd_xl_base_1.0.safetensors';
const sd15 = 'checkpoints/1.5/deliberate_v11.safetensors';

test('a blue sdxl model uses one lora row and the image-sized dialog', { skip: !vm.SourceTextModule }, async () => {
	const css = fs.readFileSync(new URL('../client/components/AdvancedCreate/AdvancedCreate.css', import.meta.url), 'utf8');
	assert.match(css, /\.app-dialog\.advanced-create-import-image,\n\.app-dialog\.advanced-create-import-soon,\n\.app-dialog\.advanced-create-lora \{/);
	assert.match(css, /width: min\(94vw, 480px\);\n\theight: min\(92dvh, 640px\);/);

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
			setups: { 'image/stable-diffusion': { finetune: xl, prompt: 'a fox' } },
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
	mountAdvancedCreate({ outlet, output: 'image', provider });
	for (let i = 0; i < 30 && !outlet.querySelector('[aria-label="Add a LoRA"]'); i += 1) {
		await new Promise((resolve) => setTimeout(resolve, 10));
	}
	assert.equal(outlet.querySelectorAll('[data-lora-slot]').length, 1);
	const negative = outlet.querySelector('textarea[name="negative_prompt"]');
	assert.ok(negative.parentElement.querySelector('[aria-label="Resize negative prompt field"]'));
	negative.value = ' blurry ';
	negative.dispatchEvent(new w.Event('input', { bubbles: true }));
	assert.equal(state.advancedSelection.intent.values.negative_prompt, ' blurry ');
	outlet.querySelector('[aria-label="Add a LoRA"]').click();
	const dialog = w.document.querySelector('dialog.advanced-create-lora');
	assert.ok(dialog);
	assert.equal(dialog.className, 'app-dialog advanced-create-lora');
	assert.equal(dialog.querySelectorAll('.advanced-create-lora__card').length, 5);
	assert.equal(dialog.querySelector('.btn-primary').disabled, true);
	const civitai = dialog.querySelector('[aria-label="Open Detail Tweaker XL on Civitai"]');
	assert.equal(civitai.getAttribute('href'), 'https://civitai.com/models/122359/detail-tweaker-xl');
	assert.equal(civitai.getAttribute('target'), '_blank');
	assert.equal(civitai.closest('button'), null);
	civitai.click();
	assert.equal(dialog.querySelector('.btn-primary').disabled, true);

	dialog.querySelector('[aria-label="Add Detail Tweaker XL"]').click();
	const range = dialog.querySelector('[aria-label="Detail Tweaker XL strength"]');
	assert.equal(range.value, '1.5');
	range.value = '1.2';
	range.dispatchEvent(new w.Event('input', { bubbles: true }));
	assert.equal(dialog.querySelector('input[type="number"]').value, '1.2');
	assert.equal(dialog.querySelector('.btn-primary').disabled, false);
	dialog.querySelector('.btn-primary').click();
	assert.equal(w.document.querySelector('dialog.advanced-create-lora'), null);
	assert.equal(outlet.querySelectorAll('[data-lora-slot] .advanced-create__media-selected').length, 1);
	assert.equal(outlet.querySelector('.advanced-create__audio-title').textContent, 'Detail Tweaker XL');
	assert.equal(outlet.querySelector('.advanced-create__audio-meta').textContent, 'LoRA · 1.2');
	assert.equal(outlet.querySelector('.advanced-create__import-summary-photo').getAttribute('src'), '/images/loras/detail-tweaker-xl.jpg');
	assert.equal(JSON.stringify(state.advancedSelection.intent.loras), JSON.stringify([{ id: 'detail_tweaker_xl', strength: 1.2 }]));

	outlet.querySelector('[aria-label="Edit LoRAs"]').click();
	const again = w.document.querySelector('dialog.advanced-create-lora');
	assert.equal(again.querySelector('.btn-primary').disabled, true);
	const existing = again.querySelector('[aria-label="Detail Tweaker XL strength"]');
	existing.value = '1';
	existing.dispatchEvent(new w.Event('input', { bubbles: true }));
	assert.equal(again.querySelector('.btn-primary').disabled, false);
	existing.value = '1.2';
	existing.dispatchEvent(new w.Event('input', { bubbles: true }));
	assert.equal(again.querySelector('.btn-primary').disabled, true);
	again.querySelector('.publish-cancel-link').click();
	assert.equal(w.document.querySelector('dialog.advanced-create-lora'), null);
	assert.equal(w.document.querySelector('.advanced-create-lora__confirm'), null);

	outlet.querySelector('[aria-label="Edit LoRAs"]').click();
	const editing = w.document.querySelector('dialog.advanced-create-lora');
	editing.querySelector('[aria-label="Add Hand Detail XL"]').click();
	assert.equal(editing.querySelector('.btn-primary').disabled, false);
	editing.querySelector('.modal-dismiss').click();
	const discard = editing.querySelector('.advanced-create-lora__confirm');
	assert.equal(discard.querySelector('h2').textContent, 'Discard changes?');
	discard.querySelector('[data-lora-keep]').click();
	assert.equal(editing.querySelector('.advanced-create-lora__confirm'), null);
	assert.equal(editing.isConnected, true);
	editing.querySelector('.publish-cancel-link').click();
	w.document.querySelector('[data-lora-discard]').click();
	assert.equal(w.document.querySelector('dialog.advanced-create-lora'), null);
	assert.equal(JSON.stringify(state.advancedSelection.intent.loras), JSON.stringify([{ id: 'detail_tweaker_xl', strength: 1.2 }]));

	outlet.querySelector('[aria-label="Edit LoRAs"]').click();
	const resumed = w.document.querySelector('dialog.advanced-create-lora');
	resumed.querySelector('[aria-label="Add Hand Detail XL"]').click();
	const names = [...resumed.querySelectorAll('.advanced-create-lora__name')].map((node) => node.textContent);
	assert.equal(names[0], 'Detail Tweaker XL');
	assert.equal(names[1], 'Hand Detail XL');
	resumed.querySelector('.advanced-create-lora__card.is-on .advanced-create__label-action').click();
	assert.equal(outlet.querySelector('[name="prompt"]').value, 'a fox, hand');
	resumed.querySelector('.btn-primary').click();
	assert.equal(outlet.querySelector('.advanced-create__audio-title').textContent, '2 LoRAs');
	assert.equal(outlet.querySelectorAll('.advanced-create__lora-thumb').length, 2);
	assert.equal(JSON.stringify(state.advancedSelection.intent.loras), JSON.stringify([
		{ id: 'detail_tweaker_xl', strength: 1.2 },
		{ id: 'hand_detail_xl', strength: 0.8 },
	]));

	const image = outlet.querySelector('[data-media-kind="image"]');
	image.value = 'https://example.com/start.png';
	image.querySelector('input').dispatchEvent(new w.Event('input', { bubbles: true }));
	assert.equal(outlet.querySelector('[data-lora-slot]'), null);
	assert.ok(outlet.querySelector('textarea[name="negative_prompt"]'));
	assert.equal(JSON.stringify(state.advancedSelection.intent.loras), '[]');

	outlet.querySelector('[data-media-kind="image"] [aria-label="Remove image"]').click();
	assert.equal(outlet.querySelector('.advanced-create__audio-title').textContent, '2 LoRAs');

	const finetune = outlet.querySelector('input[name="finetune"]');
	finetune.previousElementSibling.click();
	w.document.querySelector(`[data-value="${sd15}"]`).click();
	assert.equal(outlet.querySelector('[data-lora-slot]'), null);
	assert.ok(outlet.querySelector('textarea[name="negative_prompt"]'));
});
