import { lookup as dnsLookup } from "node:dns/promises";
import { Readable } from "node:stream";
import net from "node:net";
import {
	contentTypeForImportedAudio,
	filenameForAudioUrl,
	isDirectAudioFileUrl
} from "../../../shared/importAudioUrl.js";
import {
	AUDIO_UPLOAD_MAX_BYTES,
	ALLOWED_AUDIO_CONTENT_TYPES,
	finalizeAudioFileImport,
	mintAudioImportTicket,
	normalizeAudioFilename
} from "./importAudioFileCreation.js";
import { loadBlueCdnContext, mintCdnUpload } from "./blueCdn.js";

function httpError(status, message) {
	const error = new Error(message);
	error.status = status;
	return error;
}

function isPrivateAddress(address) {
	const version = net.isIP(address);
	if (version === 4) {
		const [a, b] = address.split(".").map(Number);
		if (a === 0 || a === 10 || a === 127) return true;
		if (a === 169 && b === 254) return true;
		if (a === 172 && b >= 16 && b <= 31) return true;
		if (a === 192 && b === 168) return true;
		if (a === 100 && b >= 64 && b <= 127) return true;
		return false;
	}
	if (version === 6) {
		const lower = address.toLowerCase();
		return lower === "::1" || lower.startsWith("fc") || lower.startsWith("fd") || lower.startsWith("fe80");
	}
	return true;
}

async function assertPublicHttp(value, lookupImpl) {
	let parsed;
	try {
		parsed = new URL(String(value || "").trim());
	} catch {
		throw httpError(400, "Paste an audio link.");
	}
	if (parsed.protocol !== "http:" && parsed.protocol !== "https:") throw httpError(400, "Paste an audio link.");
	const host = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
	if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) {
		throw httpError(400, "Paste an audio link.");
	}
	let addresses = [];
	if (net.isIP(host)) addresses = [host];
	else {
		try {
			const found = await lookupImpl(host, { all: true, verbatim: true });
			addresses = (Array.isArray(found) ? found : []).map((entry) => entry.address);
		} catch {
			throw httpError(400, "Could not download that audio.");
		}
	}
	if (!addresses.length || addresses.some((address) => isPrivateAddress(address))) {
		throw httpError(400, "Paste an audio link.");
	}
	return parsed.toString();
}

function discard(response) {
	try { response?.body?.cancel?.(); } catch { /* already closed */ }
}

function looksLikeMarkup(buffer) {
	const head = buffer.subarray(0, 128).toString("utf8").trim().toLowerCase();
	return head.startsWith("<!doctype") || head.startsWith("<html") || head.startsWith("<?xml");
}

async function readCapped(body) {
	const reader = Readable.fromWeb(body);
	const chunks = [];
	let total = 0;
	for await (const chunk of reader) {
		const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
		total += buf.length;
		if (total > AUDIO_UPLOAD_MAX_BYTES) throw httpError(413, "Audio files must be 50 MB or smaller.");
		chunks.push(buf);
	}
	return Buffer.concat(chunks);
}

/**
 * Download a public audio file URL. Redirect targets must stay on public hosts;
 * the file extension is required only on the URL the user pasted.
 */
export async function downloadPublicAudio(url, { fetchImpl = fetch, lookupImpl = dnsLookup } = {}) {
	const sourceUrl = String(url || "").trim();
	if (!isDirectAudioFileUrl(sourceUrl)) throw httpError(400, "Paste an audio link.");
	let current = await assertPublicHttp(sourceUrl, lookupImpl);
	for (let hop = 0; hop < 4; hop += 1) {
		let response;
		try {
			response = await fetchImpl(current, { redirect: "manual", signal: AbortSignal.timeout(60_000) });
		} catch (err) {
			if (err?.status) throw err;
			throw httpError(400, "Could not download that audio.");
		}
		if ([301, 302, 303, 307, 308].includes(response.status)) {
			const next = response.headers.get("location");
			discard(response);
			if (!next) throw httpError(400, "Could not download that audio.");
			current = await assertPublicHttp(new URL(next, current).toString(), lookupImpl);
			continue;
		}
		if (!response.ok || !response.body) {
			discard(response);
			throw httpError(400, "Could not download that audio.");
		}
		const contentType = contentTypeForImportedAudio(response.headers.get("content-type"), sourceUrl);
		if (!ALLOWED_AUDIO_CONTENT_TYPES.has(contentType)) {
			discard(response);
			throw httpError(400, "That link is not an audio file.");
		}
		const declared = Number(response.headers.get("content-length"));
		if (Number.isFinite(declared) && declared > AUDIO_UPLOAD_MAX_BYTES) {
			discard(response);
			throw httpError(413, "Audio files must be 50 MB or smaller.");
		}
		const buffer = await readCapped(response.body);
		if (!buffer.length) throw httpError(400, "That file is empty.");
		if (looksLikeMarkup(buffer)) throw httpError(400, "That link is not an audio file.");
		return {
			buffer,
			contentType,
			filename: normalizeAudioFilename(filenameForAudioUrl(sourceUrl)),
			sourceUrl
		};
	}
	throw httpError(400, "Could not download that audio.");
}

export async function importAudioFromUrl({
	userId,
	url,
	title,
	durationSec,
	creationToken,
	coverBuffer,
	queries,
	storage,
	fetchImpl,
	lookupImpl
}) {
	const downloaded = await downloadPublicAudio(url, {
		...(fetchImpl ? { fetchImpl } : {}),
		...(lookupImpl ? { lookupImpl } : {})
	});
	const ctx = await loadBlueCdnContext(queries);
	const minted = await mintCdnUpload(ctx, {
		pin: false,
		contentType: downloaded.contentType,
		filename: downloaded.filename
	});
	const putRes = await fetch(minted.upload_url, {
		method: "PUT",
		headers: { "Content-Type": downloaded.contentType },
		body: downloaded.buffer
	});
	if (!putRes.ok) throw httpError(502, "Could not store that audio.");
	const ticket = mintAudioImportTicket({
		userId,
		objectId: minted.object_id,
		contentType: downloaded.contentType,
		filename: downloaded.filename
	});
	return finalizeAudioFileImport({
		userId,
		ticket,
		title,
		durationSec,
		creationToken,
		sourceUrl: downloaded.sourceUrl,
		coverBuffer,
		queries,
		storage
	});
}
