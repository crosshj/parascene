// Rollup inlines literal dynamic imports into app.js (`inlineDynamicImports`).
// The specifier has to be built at runtime so pdf.js stays out of the core bundle.

let assetRoot = '';
let pdfjsPromise = null;
const documents = new Map();

function pdfjsAsset(file) {
	return new URL(`${assetRoot}${file}`, window.location.origin).href;
}

async function loadPdfjsModule() {
	const versionUrl = new URL('/vendor/pdfjs/version', window.location.origin).href;
	const versionResponse = await fetch(versionUrl, { cache: 'no-cache' });
	if (!versionResponse.ok) throw new Error('PDF viewer failed to load');
	const version = (await versionResponse.text()).trim();
	if (!/^[\w.-]+$/.test(version)) throw new Error('PDF viewer failed to load');
	assetRoot = `/vendor/pdfjs/v${version}/`;
	const specifier = pdfjsAsset('build/pdf.min.mjs');
	const pdfjs = await import(specifier);
	pdfjs.GlobalWorkerOptions.workerSrc = pdfjsAsset('build/pdf.worker.min.mjs');
	return pdfjs;
}

export function loadPdfjs() {
	if (!pdfjsPromise) {
		pdfjsPromise = loadPdfjsModule().catch((error) => {
			pdfjsPromise = null;
			throw error;
		});
	}
	return pdfjsPromise;
}

export function openPdfDocument(url) {
	const key = String(url || '').trim();
	if (!key) return Promise.reject(new Error('Missing PDF'));
	let pending = documents.get(key);
	if (!pending) {
		pending = loadPdfjs().then((pdfjs) => pdfjs.getDocument({
			url: key,
			withCredentials: true,
			isEvalSupported: false,
			disableAutoFetch: true,
			cMapUrl: pdfjsAsset('cmaps/'),
			cMapPacked: true,
			standardFontDataUrl: pdfjsAsset('standard_fonts/'),
			wasmUrl: pdfjsAsset('wasm/'),
			iccUrl: pdfjsAsset('iccs/'),
		}).promise).catch((error) => {
			documents.delete(key);
			throw error;
		});
		documents.set(key, pending);
	}
	return pending;
}

export function isPdfRenderCancel(error) {
	return error?.name === 'RenderingCancelledException';
}

export function startPdfPageRender(pdf, pageNumber, canvas, maxCssWidth, maxCssHeight) {
	let cancelled = false;
	let task = null;
	const promise = (async () => {
		const page = await pdf.getPage(pageNumber);
		if (cancelled || !canvas.isConnected) return null;
		const unscaled = page.getViewport({ scale: 1 });
		const dpr = Math.min(window.devicePixelRatio || 1, 2);
		const fit = Math.min(maxCssWidth / unscaled.width, maxCssHeight / unscaled.height);
		const viewport = page.getViewport({ scale: Math.max(fit, 0.01) * dpr });
		const buffer = document.createElement('canvas');
		buffer.width = Math.max(1, Math.floor(viewport.width));
		buffer.height = Math.max(1, Math.floor(viewport.height));
		task = page.render({ canvas: buffer, viewport });
		await task.promise;
		if (cancelled || !canvas.isConnected) return null;
		canvas.width = buffer.width;
		canvas.height = buffer.height;
		const context = canvas.getContext('2d');
		if (!context) return null;
		context.drawImage(buffer, 0, 0);
		return { width: unscaled.width, height: unscaled.height };
	})();
	return {
		promise,
		cancel() {
			cancelled = true;
			try { task?.cancel(); } catch { /* render already settled */ }
		},
	};
}

const PDF_PREV_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 6.5L9 12l5.5 5.5" /></svg>';
const PDF_NEXT_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.5 6.5L15 12l-5.5 5.5" /></svg>';

function pdfNavButton(direction, onClick) {
	const button = document.createElement('button');
	button.type = 'button';
	button.className = `chat-inline-image-lightbox-gallery-nav chat-inline-image-lightbox-gallery-nav--${direction}`;
	button.setAttribute('aria-label', direction === 'prev' ? 'Previous page' : 'Next page');
	button.innerHTML = direction === 'prev' ? PDF_PREV_ICON : PDF_NEXT_ICON;
	button.hidden = true;
	button.addEventListener('click', onClick);
	return button;
}

/**
 * Draw a PDF into the existing lightbox frame. The caller owns removal.
 * @param {HTMLElement} frame
 * @param {string} url
 */
export function mountPdfLightbox(frame, url) {
	const root = document.createElement('div');
	root.className = 'chat-inline-image-lightbox-pdf';
	const stage = document.createElement('div');
	stage.className = 'chat-inline-image-lightbox-pdf-stage';
	const placeholder = document.createElement('div');
	placeholder.className = 'chat-inline-image-lightbox-image-placeholder skeleton';
	placeholder.setAttribute('role', 'status');
	placeholder.setAttribute('aria-live', 'polite');
	placeholder.setAttribute('aria-label', 'Loading PDF');
	const canvas = document.createElement('canvas');
	canvas.className = 'chat-inline-image-lightbox-pdf-page is-pending';
	stage.append(canvas, placeholder);

	let disposed = false;
	let render = null;
	let pdf = null;
	let pageNumber = 1;
	let pageCount = 0;

	const showPage = async (nextPage) => {
		if (!pdf || disposed) return;
		pageNumber = Math.min(pageCount, Math.max(1, nextPage));
		syncNav();
		render?.cancel();
		const box = stage.getBoundingClientRect();
		render = startPdfPageRender(
			pdf,
			pageNumber,
			canvas,
			Math.max(1, box.width),
			Math.max(1, box.height)
		);
		try {
			const painted = await render.promise;
			if (!painted || disposed) return;
			canvas.classList.remove('is-pending');
			placeholder.remove();
		} catch (error) {
			if (disposed || isPdfRenderCancel(error)) return;
			showError();
		}
	};

	const prev = pdfNavButton('prev', () => { void showPage(pageNumber - 1); });
	const next = pdfNavButton('next', () => { void showPage(pageNumber + 1); });
	const counter = document.createElement('span');
	counter.className = 'chat-inline-image-lightbox-gallery-counter';
	counter.hidden = true;

	function syncNav() {
		const multi = pageCount > 1;
		prev.hidden = !multi;
		next.hidden = !multi;
		counter.hidden = !multi;
		prev.disabled = pageNumber <= 1;
		next.disabled = pageNumber >= pageCount;
		counter.textContent = multi ? `${pageNumber} / ${pageCount}` : '';
	}

	function showError() {
		placeholder.remove();
		canvas.remove();
		prev.hidden = true;
		next.hidden = true;
		counter.hidden = true;
		if (stage.querySelector('.chat-inline-image-lightbox-pdf-error')) return;
		const message = document.createElement('p');
		message.className = 'chat-inline-image-lightbox-pdf-error';
		message.textContent = "Couldn't open this PDF";
		stage.append(message);
	}

	stage.append(counter);
	root.append(stage);
	frame.append(root, prev, next);

	void (async () => {
		try {
			pdf = await openPdfDocument(url);
			if (disposed) return;
			pageCount = Number(pdf.numPages) || 0;
			if (!pageCount) throw new Error('Empty PDF');
			const first = await pdf.getPage(1);
			if (disposed) return;
			const viewport = first.getViewport({ scale: 1 });
			stage.style.setProperty('--chat-lightbox-pdf-w', String(viewport.width));
			stage.style.setProperty('--chat-lightbox-pdf-h', String(viewport.height));
			await new Promise((resolve) => requestAnimationFrame(() => resolve()));
			if (disposed) return;
			await showPage(1);
		} catch {
			if (!disposed) showError();
		}
	})();

	return {
		onKey(event) {
			if (pageCount < 2) return;
			if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
			event.preventDefault();
			void showPage(pageNumber + (event.key === 'ArrowLeft' ? -1 : 1));
		},
		dispose() {
			disposed = true;
			render?.cancel();
		},
	};
}
