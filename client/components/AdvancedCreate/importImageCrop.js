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

/**
 * Crop a local file or fetched image to the attached frame and return a PNG file.
 * The crop is the visible cover region. Output is never enlarged, and the long edge stays within the upload cap.
 * @param {{ url?: string, file?: File | null, name?: string, ratio?: string, panX?: number, panY?: number }} image
 * @returns {Promise<File>}
 */
export async function cropImportImageFile(image) {
	const source = image?.file instanceof File ? image.file : image?.url;
	if (!source) throw new Error('Choose an image before creating.');
	let bitmap;
	try {
		bitmap = image?.file instanceof File
			? await createImageBitmap(image.file, { imageOrientation: 'from-image' })
			: await createImageBitmap(await (await fetch(String(source))).blob(), { imageOrientation: 'from-image' });
	} catch {
		throw new Error('Could not read that image.');
	}
	try {
		const crop = coverCropRect(bitmap.width, bitmap.height, image.ratio, image.panX, image.panY);
		if (!crop) throw new Error('Could not read that image.');
		const long = Math.max(crop.width, crop.height);
		const scale = long > IMPORT_IMAGE_MAX_EDGE ? IMPORT_IMAGE_MAX_EDGE / long : 1;
		const outW = Math.max(1, Math.round(crop.width * scale));
		const outH = Math.max(1, Math.round(crop.height * scale));
		const canvas = document.createElement('canvas');
		canvas.width = outW;
		canvas.height = outH;
		const ctx = canvas.getContext('2d');
		ctx.imageSmoothingEnabled = true;
		ctx.imageSmoothingQuality = 'high';
		ctx.drawImage(bitmap, crop.x, crop.y, crop.width, crop.height, 0, 0, outW, outH);
		const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
		if (!blob) throw new Error('Could not prepare that image.');
		const base = String(image.name || 'image').replace(/\.[^.]+$/, '') || 'image';
		return new File([blob], `${base}.png`, { type: 'image/png' });
	} finally {
		bitmap.close();
	}
}
