const NAMED_ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function fromCodePoint(code) {
	if (!Number.isFinite(code) || code <= 0) return '';
	try {
		return String.fromCodePoint(code);
	} catch {
		return '';
	}
}

/** Decodes named and numeric HTML entities in one pass, so `&amp;#39;` stays `&#39;`. */
export function decodeHtmlEntities(value) {
	return String(value ?? '').replace(/&(?:#x([0-9a-f]+)|#(\d+)|([a-z]+));/gi, (match, hex, dec, name) => {
		if (hex) return fromCodePoint(Number.parseInt(hex, 16));
		if (dec) return fromCodePoint(Number(dec));
		return NAMED_ENTITIES[name.toLowerCase()] ?? match;
	});
}
