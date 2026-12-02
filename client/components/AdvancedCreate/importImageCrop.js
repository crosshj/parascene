/** Longest edge kept for an imported image. Matches the generic upload cap. */
const IMPORT_IMAGE_MAX_EDGE = 2048;

function clampUnit(value) {
	const number = Number(value);
	if (!Number.isFinite(number)) return 50;
	return Math.min(100, Math.max(0, number));
}

/**
 * Source rectangle for a cover crop. pan 0 keeps the start of the overflow; 100 keeps the end.
 * @param {number} imageWidth
 * @param {number} imageHeight
 * @param {string} ratio
 * @param {number} [panX]
 * @param {number} [panY]
 */
export function coverCropRect(imageWidth, imageHeight, ratio, panX = 50, panY = 50) {
	const iw = Number(imageWidth);
	const ih = Number(imageHeight);
	const [rw, rh] = String(ratio || '1:1').split(':').map(Number);
	const aspect = rw > 0 && rh > 0 ? rw / rh : 1;
	if (!Number.isFinite(iw) || !Number.isFinite(ih) || iw <= 0 || ih <= 0) return null;
	let cropW;
	let cropH;
	if (iw / ih > aspect) {
		cropH = ih;
		cropW = ih * aspect;
	} else {
		cropW = iw;
		cropH = iw / aspect;
	}
	const maxX = Math.max(0, iw - cropW);
	const maxY = Math.max(0, ih - cropH);
	return {
		x: (clampUnit(panX) / 100) * maxX,
		y: (clampUnit(panY) / 100) * maxY,
		width: cropW,
		height: cropH,
	};
}

async function loadCoverBitmap(image) {
	const source = image?.file instanceof File ? image.file : image?.url;
	if (!source) throw new Error('Choose an image before creating.');
	try {
		if (image?.file instanceof File) return await createImageBitmap(image.file, { imageOrientation: 'from-image' });
		const blob = await (await fetch(String(source))).blob();
		return await createImageBitmap(blob, { imageOrientation: 'from-image' });
	} catch {
		throw new Error('Could not read that image.');
	}
}

function canvasBlob(canvas, type, quality) {
	return new Promise((resolve, reject) => {
		canvas.toBlob((blob) => {
			if (blob) resolve(blob);
			else reject(new Error('Could not prepare that image.'));
		}, type, quality);
	});
}

async function rasterizeCover(image, { maxEdge, type, quality }) {
	const bitmap = await loadCoverBitmap(image);
	try {
		const crop = coverCropRect(bitmap.width, bitmap.height, image.ratio, image.panX, image.panY);
		if (!crop) throw new Error('Could not read that image.');
		const long = Math.max(crop.width, crop.height);
		const scale = long > maxEdge ? maxEdge / long : 1;
		const outW = Math.max(1, Math.round(crop.width * scale));
		const outH = Math.max(1, Math.round(crop.height * scale));
		const canvas = document.createElement('canvas');
		canvas.width = outW;
		canvas.height = outH;
		const ctx = canvas.getContext('2d');
		ctx.imageSmoothingEnabled = true;
		ctx.imageSmoothingQuality = 'high';
		ctx.drawImage(bitmap, crop.x, crop.y, crop.width, crop.height, 0, 0, outW, outH);
		const blob = await canvasBlob(canvas, type, quality);
		return { blob, width: outW, height: outH };
	} finally {
		bitmap.close();
	}
}

/**
 * Crop a local file or fetched image to the attached frame and return a PNG file.
 * The crop is the visible cover region. Output is never enlarged, and the long edge stays within the upload cap.
 * @param {{ url?: string, file?: File | null, name?: string, ratio?: string, panX?: number, panY?: number }} image
 * @returns {Promise<File>}
 */
export async function cropImportImageFile(image) {
	const { blob } = await rasterizeCover(image, { maxEdge: IMPORT_IMAGE_MAX_EDGE, type: 'image/png' });
	const base = String(image.name || 'image').replace(/\.[^.]+$/, '') || 'image';
	return new File([blob], `${base}.png`, { type: 'image/png' });
}

const COVER_TRANSPORT_BYTES = 500 * 1024;

function blobToDataUrl(blob) {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve(String(reader.result || ''));
		reader.onerror = () => reject(new Error('Could not prepare that image.'));
		reader.readAsDataURL(blob);
	});
}

/**
 * Crop the chosen thumbnail to a jpeg the audio player can show and the import can store.
 * @param {{ url?: string, file?: File | null, ratio?: string, panX?: number, panY?: number }} image
 */
export async function renderImportCover(image) {
	const passes = [
		{ maxEdge: 1280, quality: 0.82 },
		{ maxEdge: 1280, quality: 0.7 },
		{ maxEdge: 960, quality: 0.66 },
	];
	let rendered = null;
	for (const pass of passes) {
		rendered = await rasterizeCover(image, { ...pass, type: 'image/jpeg' });
		if (rendered.blob.size <= COVER_TRANSPORT_BYTES) break;
	}
	if (!rendered?.blob) throw new Error('Could not prepare that image.');
	return {
		blob: rendered.blob,
		dataUrl: await blobToDataUrl(rendered.blob),
		width: rendered.width,
		height: rendered.height,
	};
}
