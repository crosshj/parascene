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
	assert.deepEqual([...outlet.querySelectorAll('[data-ref="outputs"] .advanced-create__choice')].map((button) => button.textContent), ['Image', 'Audio', 'Video', 'Import']);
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
	outlet.querySelector('[data-ref="outputs"] .advanced-create__choice:last-child').click();
	assert.deepEqual([...outlet.querySelectorAll('.advanced-create__import-adds .advanced-create__media-choose')].map((button) => button.textContent), ['Add an image+', 'Add audio+', 'Add a video+']);
	assert.equal(outlet.querySelector('[data-ref="feedback-message"]').textContent, 'Import an image, video, or audio');
	assert.equal(outlet.querySelector('[data-ref="feedback"]').dataset.kind, 'requirement');
	outlet.querySelector('.advanced-create__import-adds .advanced-create__media-choose').click();
	const imageDialog = w.document.querySelector('[data-import-image-dialog]');
	const imagePane = imageDialog.querySelector('.advanced-create-import-image__frame [data-import-image-pane]');
	assert.equal(imageDialog.classList.contains('app-dialog'), true);
	assert.equal(imageDialog.classList.contains('has-image'), false);
	assert.equal(imageDialog.querySelector('h2').textContent, 'Add image');
	assert.equal(imagePane.hidden, false);
	assert.equal(imagePane.querySelector('input[type="file"]').accept.includes('image/*'), false);
	assert.equal(imagePane.querySelector('input[type="file"]').accept.includes('image/png'), true);
	assert.equal(imagePane.querySelector('input[type="file"]').accept.includes('svg'), false);
	assert.equal(imagePane.querySelector('.advanced-create-import-image__intro').textContent, 'Paste image, image url, or browse.');
	assert.equal(imageDialog.querySelector('.app-dialog__footer .btn-primary').disabled, true);
	assert.equal(imageDialog.querySelector('.advanced-create__label'), null);
	assert.equal(imageDialog.querySelector('.advanced-create__aspect').getAttribute('aria-label'), 'Aspect ratio');
	assert.equal(imageDialog.querySelector('.app-dialog__footer').hidden, false);
	assert.deepEqual([...imageDialog.querySelectorAll('.advanced-create__aspect-ratio')].map((node) => node.textContent), ['1:1', '4:5', '9:16', '16:9']);
	assert.deepEqual([...imageDialog.querySelectorAll('.advanced-create__aspect-name')].map((node) => node.textContent), ['square', 'portrait', 'phone', 'cinema']);
	assert.equal(imageDialog.querySelector('[aria-label="Treatment"]'), null);
	assert.equal(imageDialog.querySelector('[aria-label="Zoom"]'), null);
	const pasteInto = (dialog, url) => {
		const event = new w.Event('paste', { bubbles: true });
		Object.defineProperty(event, 'clipboardData', { value: { getData: () => url } });
		dialog.dispatchEvent(event);
	};
	pasteInto(imageDialog, 'https://www.youtube.com/watch?v=abcdefghijk');
	assert.equal(imageDialog.querySelector('.advanced-create-import-block').textContent, "Can't import a YouTube link here.");
	assert.equal(imageDialog.querySelector('.advanced-create-import-dismiss').hidden, false);
	imageDialog.querySelector('.advanced-create-import-dismiss').click();
	assert.equal(imageDialog.querySelector('.advanced-create-import-image__intro').hidden, false);
	pasteInto(imageDialog, 'https://ebird.org/home');
	assert.equal(imageDialog.querySelector('.advanced-create-import-block').textContent, "Can't import that link here.");
	assert.equal(imageDialog.querySelector('.advanced-create-import-image__photo').hidden, true);
	imageDialog.querySelector('.advanced-create-import-dismiss').click();
	assert.equal(imageDialog.querySelector('.advanced-create-import-block').hidden, true);
	imageDialog.querySelector('.modal-dismiss').click();
	assert.equal(w.document.querySelector('[data-import-image-dialog]'), null);
	const importAdds = () => [...outlet.querySelectorAll('.advanced-create__import-adds .advanced-create__media-choose')];
	importAdds()[1].click();
	const audioDialog = w.document.querySelector('[data-import-soon-dialog]');
	assert.equal(audioDialog.classList.contains('advanced-create-import-soon'), true);
	assert.equal(audioDialog.querySelector('h2').textContent, 'Add audio');
	assert.equal(audioDialog.querySelector('.advanced-create-import-soon__note').textContent, 'Paste a Suno link, or browse.');
	assert.equal(audioDialog.querySelector('input[type="file"]').accept.includes('audio/mpeg'), true);
	assert.equal(audioDialog.querySelector('input[type="file"]').accept.includes('mp4'), false);
	assert.equal(audioDialog.querySelector('.app-dialog__footer .btn-primary').disabled, true);
	pasteInto(audioDialog, 'https://ebird.org/home');
	assert.equal(audioDialog.querySelector('.advanced-create-import-block').textContent, "Can't import that link here.");
	audioDialog.querySelector('.advanced-create-import-dismiss').click();
	pasteInto(audioDialog, 'https://images.example.com/cover.jpg');
	assert.equal(audioDialog.querySelector('.advanced-create-import-block').textContent, "Can't import an image here.");
	audioDialog.querySelector('.advanced-create-import-dismiss').click();
	assert.equal(audioDialog.querySelector('.advanced-create-import-soon__note').textContent, 'Paste a Suno link, or browse.');
	assert.equal(audioDialog.querySelector('.advanced-create-import-block').hidden, true);
	audioDialog.querySelector('.modal-dismiss').click();
	assert.equal(w.document.querySelector('[data-import-soon-dialog]'), null);
	importAdds()[2].click();
	const videoDialog = w.document.querySelector('[data-import-soon-dialog]');
	assert.equal(videoDialog.querySelector('h2').textContent, 'Add video');
	assert.equal(videoDialog.querySelector('.advanced-create-import-soon__note').textContent, 'Paste a YouTube link.');
	assert.equal(videoDialog.querySelector('.app-dialog__footer .btn-primary').disabled, true);
	const pasteVideo = (url) => pasteInto(videoDialog, url);
	pasteVideo('https://ebird.org/home');
	assert.equal(videoDialog.querySelector('.advanced-create-import-block').textContent, "Can't import that link here.");
	videoDialog.querySelector('.advanced-create-import-dismiss').click();
	pasteVideo('https://suno.com/song/11111111-1111-4111-8111-111111111111');
	assert.equal(videoDialog.querySelector('.advanced-create-import-block').textContent, "Can't import a Suno link here.");
	videoDialog.querySelector('.advanced-create-import-dismiss').click();
	assert.equal(videoDialog.querySelector('.advanced-create-import-soon__note').textContent, 'Paste a YouTube link.');
	pasteVideo('https://www.youtube.com/shorts/abcdefghijk');
	assert.equal(videoDialog.classList.contains('is-loading'), true);
	assert.equal(videoDialog.querySelector('.advanced-create__spinner').getAttribute('aria-label'), 'Loading');
	assert.equal(videoDialog.classList.contains('is-short'), true);
	assert.equal(videoDialog.querySelector('.advanced-create-import-soon__suno').classList.contains('is-short'), true);
	assert.equal(videoDialog.querySelector('iframe').src, 'https://www.youtube-nocookie.com/embed/abcdefghijk?rel=0');
	pasteVideo('https://www.youtube.com/watch?v=abcdefghijk');
	assert.equal(videoDialog.classList.contains('is-short'), false);
	assert.equal(videoDialog.querySelector('.advanced-create-import-soon__suno').classList.contains('is-youtube'), true);
	assert.equal(videoDialog.querySelector('iframe').src, 'https://www.youtube-nocookie.com/embed/abcdefghijk?rel=0');
	videoDialog.querySelector('.modal-dismiss').click();
	assert.equal(outlet.querySelector('[name="aspect_ratio"]'), null);
	assert.equal(outlet.querySelector('[data-media-kind="image"]'), null);
	const transfer = { types: ['Files'], files: [], dropEffect: 'copy', getData: () => '' };
	const drag = (type) => {
		const event = new w.Event(type, { bubbles: true });
		Object.defineProperty(event, 'dataTransfer', { value: transfer });
		return event;
	};
	outlet.querySelector('.advanced-create').dispatchEvent(drag('dragenter'));
	assert.equal(outlet.querySelector('.advanced-create').classList.contains('is-drop-blocked'), true);
	assert.equal(outlet.querySelector('.advanced-create__drop span').textContent, "Can't drop here");
	outlet.querySelector('.advanced-create').dispatchEvent(drag('drop'));
	const dropDialog = w.document.querySelector('[data-advanced-create-drop-dialog]');
	assert.equal(dropDialog.classList.contains('app-dialog'), true);
	assert.equal(dropDialog.querySelector('h2').textContent, "Can't drop here");
	const dismiss = dropDialog.querySelector('.app-dialog__footer .btn-outlined');
	assert.equal(dismiss.textContent, 'Dismiss');
	view.destroy();
	assert.equal(w.document.querySelector('[data-advanced-create-drop-dialog]'), null);
});
