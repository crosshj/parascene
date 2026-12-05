/** Shared helpers for prsn_audio_clips (owners in meta, storage URLs). */

import { loadBlueCdnContext, mintCdnFetchLink, parseCdnWindowQuery } from "./blueCdn.js";
import { mapCreatedImageRowMediaFields } from "./resolveCreationDisplayMedia.js";
import { ACTIVE_SHARE_VERSION, mintShareToken, verifyShareToken } from "../../routes/utils/shareLink.js";
import { getShareBaseUrl } from "./url.js";
import { getSupabaseServiceClient } from "./supabaseService.js";

export const AUDIO_CLIP_MAX_BYTES = 20 * 1024 * 1024;

export const AUDIO_CLIP_SOURCE_TYPES = new Set(["video_extract", "recorded", "upload"]);

export function buildGenericAudioUrl(storageKey) {
	const segments = String(storageKey || "")
		.split("/")
		.filter(Boolean)
		.map((seg) => encodeURIComponent(seg));
	return `/api/images/generic/${segments.join("/")}`;
}

export function parseClipMeta(raw) {
	if (raw == null) return {};
	if (typeof raw === "object" && !Array.isArray(raw)) return raw;
	if (typeof raw !== "string" || !raw.trim()) return {};
	try {
		const o = JSON.parse(raw);
		return o && typeof o === "object" && !Array.isArray(o) ? o : {};
	} catch {
		return {};
	}
}

export function getClipOwners(meta) {
	const m = parseClipMeta(meta);
	const owners = m.owners && typeof m.owners === "object" ? m.owners : {};
	const creator = Number(owners.creator);
	const source = Number(owners.source);
	return {
		creator: Number.isFinite(creator) && creator > 0 ? creator : null,
		source: Number.isFinite(source) && source > 0 ? source : null
	};
}

export function isClipOwner(clip, userId) {
	const uid = Number(userId);
	if (!clip || !Number.isFinite(uid) || uid <= 0) return false;
	const { creator, source } = getClipOwners(clip.meta);
	return uid === creator || uid === source;
}

export function canEditClip(user, clip) {
	if (!user || !clip) return false;
	if (user.role === "admin") return true;
	const plan = user.meta?.plan ?? "free";
	if (plan === "founder") return true;
	return isClipOwner(clip, user.id);
}

/** Any signed-in user can browse and play clips; edit is gated separately. */
export function canViewClipInLibrary(user, clip) {
	const uid = Number(user?.id);
	return Number.isFinite(uid) && uid > 0 && Boolean(clip);
}

export function buildClipOwnersMeta({ creatorUserId, sourceUserId = null }) {
	const creator = Number(creatorUserId);
	if (!Number.isFinite(creator) || creator <= 0) return { owners: {} };
	const owners = { creator };
	const source = Number(sourceUserId);
	if (Number.isFinite(source) && source > 0 && source !== creator) {
		owners.source = source;
	}
	return { owners };
}

export function mergeClipOwnersMeta(existingMeta, ownersPatch) {
	const base = parseClipMeta(existingMeta);
	const nextOwners = ownersPatch?.owners && typeof ownersPatch.owners === "object" ? ownersPatch.owners : {};
	return {
		...base,
		owners: { ...nextOwners }
	};
}

export function normalizeClipContentType(raw) {
	const ct = String(raw ?? "")
		.trim()
		.toLowerCase();
	if (!ct) return "audio/webm";
	if (ct.startsWith("audio/webm")) return "audio/webm";
	if (ct.startsWith("audio/ogg")) return "audio/ogg";
	if (ct.startsWith("audio/mp4") || ct.includes("m4a")) return "audio/mp4";
	if (ct.startsWith("audio/mpeg") || ct.startsWith("audio/mp3")) return "audio/mpeg";
	if (ct.startsWith("audio/")) return ct.split(";")[0].trim();
	return "audio/webm";
}

export function clipExtFromContentType(contentType) {
	const ct = normalizeClipContentType(contentType);
	if (ct === "audio/ogg") return "ogg";
	if (ct === "audio/mp4") return "m4a";
	if (ct === "audio/mpeg") return "mp3";
	return "webm";
}

export function formatAudioClipListRow(row, { includeAudioUrl = true } = {}) {
	if (!row || typeof row !== "object") return null;
	const meta = parseClipMeta(row.meta);
	const item = {
		id: row.id,
		title: row.title ?? "",
		description: typeof row.description === "string" ? row.description : "",
		duration_sec: row.duration_sec != null ? Number(row.duration_sec) : null,
		source_type: row.source_type ?? "",
		usage_count: Number(row.usage_count) || 0,
		last_used_at: row.last_used_at ?? null,
		thumb_url: typeof meta.thumb_url === "string" ? meta.thumb_url.trim() : "",
		thumb_creation_id:
			Number(meta.thumb_creation_id) > 0 ? Number(meta.thumb_creation_id) : null,
		source_created_image_id:
			Number(row.source_created_image_id) > 0 ? Number(row.source_created_image_id) : null,
		owners: getClipOwners(meta),
		created_at: row.created_at ?? null
	};
	if (includeAudioUrl && row.storage_key) {
		item.audio_url = buildGenericAudioUrl(row.storage_key);
	}
	return item;
}

/**
 * Resolve thumb_url for list rows: use meta.thumb_url, else source video creation thumbnail.
 * @param {object[]} formattedRows — output of formatAudioClipListRow
 * @param {object[]} rawRows — matching DB rows (same order)
 */
export async function enrichAudioClipRowsWithThumbnails(formattedRows, rawRows, queries, storage) {
	if (!Array.isArray(formattedRows) || !formattedRows.length) return formattedRows ?? [];
	const getCreation =
		queries.selectCreatedImageByIdAnyUser?.get ?? queries.selectCreatedImageById?.get ?? null;
	if (typeof getCreation !== "function") return formattedRows;

	const sourceIds = [
		...new Set(
			(Array.isArray(rawRows) ? rawRows : [])
				.map((row) => Number(row?.source_created_image_id))
				.filter((id) => Number.isFinite(id) && id > 0)
		)
	];
	const thumbBySourceId = new Map();
	await Promise.all(
		sourceIds.map(async (sourceId) => {
			try {
				const creation = await getCreation(sourceId);
				if (!creation) return;
				const media = mapCreatedImageRowMediaFields(creation, { storage, includeMeta: false });
				const thumb = typeof media.thumbnail_url === "string" ? media.thumbnail_url.trim() : "";
				const url = typeof media.url === "string" ? media.url.trim() : "";
				if (thumb || url) thumbBySourceId.set(sourceId, thumb || url);
			} catch {
				// ignore per-row lookup failures
			}
		})
	);

	return formattedRows.map((item, index) => {
		const raw = Array.isArray(rawRows) ? rawRows[index] : null;
		let thumb_url = typeof item?.thumb_url === "string" ? item.thumb_url.trim() : "";
		if (!thumb_url && raw) {
			const sourceId = Number(raw.source_created_image_id);
			if (Number.isFinite(sourceId) && sourceId > 0) {
				thumb_url = thumbBySourceId.get(sourceId) || "";
			}
		}
		const hasCustomThumb = Boolean(
			raw && typeof parseClipMeta(raw.meta).thumb_url === "string" && parseClipMeta(raw.meta).thumb_url.trim()
		);
		return thumb_url && thumb_url !== item.thumb_url
			? { ...item, thumb_url, has_custom_thumb: hasCustomThumb }
			: { ...item, has_custom_thumb: hasCustomThumb };
	});
}

export function buildAudioClipCreationSnapshot(clip) {
	if (!clip) return null;
	const meta = parseClipMeta(clip.meta);
	return {
		id: clip.id,
		title: String(clip.title ?? "").trim() || `Clip #${clip.id}`,
		duration_sec: clip.duration_sec != null ? Number(clip.duration_sec) : null,
		content_type: clip.content_type ?? "",
		thumb_url: typeof meta.thumb_url === "string" ? meta.thumb_url.trim() : "",
		source_type: clip.source_type ?? "",
		source_created_image_id:
			Number(clip.source_created_image_id) > 0 ? Number(clip.source_created_image_id) : null
	};
}

export function isFounderOrAdmin(user) {
	if (!user) return false;
	if (user.role === "admin") return true;
	return (user.meta?.plan ?? "free") === "founder";
}

export function shareUrlForAudioClip(clipId, sharedByUserId, baseUrl = null) {
	const id = Number(clipId);
	const uid = Number(sharedByUserId);
	if (!Number.isFinite(id) || id <= 0 || !Number.isFinite(uid) || uid <= 0) return null;
	try {
		const token = mintShareToken({
			version: ACTIVE_SHARE_VERSION,
			imageId: id,
			sharedByUserId: uid
		});
		const base = (baseUrl || getShareBaseUrl() || "").replace(/\/$/, "");
		return `${base}/api/share/${encodeURIComponent(ACTIVE_SHARE_VERSION)}/${encodeURIComponent(token)}/clip-audio`;
	} catch {
		return null;
	}
}

export function shareUrlForCreationExtractedAudio(creationId, sharedByUserId, baseUrl = null) {
	const id = Number(creationId);
	const uid = Number(sharedByUserId);
	if (!Number.isFinite(id) || id <= 0 || !Number.isFinite(uid) || uid <= 0) return null;
	try {
		const token = mintShareToken({
			version: ACTIVE_SHARE_VERSION,
			imageId: id,
			sharedByUserId: uid
		});
		const base = (baseUrl || getShareBaseUrl() || "").replace(/\/$/, "");
		return `${base}/api/share/${encodeURIComponent(ACTIVE_SHARE_VERSION)}/${encodeURIComponent(token)}/audio`;
	} catch {
		return null;
	}
}

/**
 * Provider-fetchable CDN Creation audio URL (unauthed share → 302 Blue window).
 * `so` / `du` are query params on the Parascene URL — Blue is minted on GET.
 */
export function shareUrlForCdnCreationAudio(
	creationId,
	sharedByUserId,
	{ so, du } = {},
	baseUrl = null
) {
	const id = Number(creationId);
	const uid = Number(sharedByUserId);
	if (!Number.isFinite(id) || id <= 0 || !Number.isFinite(uid) || uid <= 0) return null;
	try {
		const token = mintShareToken({
			version: ACTIVE_SHARE_VERSION,
			imageId: id,
			sharedByUserId: uid
		});
		const base = (baseUrl || getShareBaseUrl() || "").replace(/\/$/, "");
		let url = `${base}/api/share/${encodeURIComponent(ACTIVE_SHARE_VERSION)}/${encodeURIComponent(token)}/cdn-audio`;
		const qs = new URLSearchParams();
		if (so != null && Number.isFinite(Number(so))) qs.set("so", String(Number(so)));
		if (du != null && Number.isFinite(Number(du)) && Number(du) > 0) {
			qs.set("du", String(Number(du)));
		}
		const q = qs.toString();
		if (q) url += `?${q}`;
		return url;
	} catch {
		return null;
	}
}

function parseMetaObject(raw) {
	if (raw == null) return null;
	if (typeof raw === "object" && !Array.isArray(raw)) return raw;
	if (typeof raw !== "string") return null;
	try {
		const o = JSON.parse(raw);
		return o && typeof o === "object" && !Array.isArray(o) ? o : null;
	} catch {
		return null;
	}
}

function cdnIdFromCreationMeta(meta) {
	const audio = meta?.audio && typeof meta.audio === "object" ? meta.audio : null;
	const cdnId = typeof audio?.cdn_id === "string" ? audio.cdn_id.trim() : "";
	return /^o_[a-f0-9]{24}$/i.test(cdnId) ? cdnId.toLowerCase() : "";
}

export function audioResolveError(status, error) {
	return { ok: false, status, error, code: "audio_resolve_failed" };
}

/** Map a resolved audio URL onto whatever audio fields the method schema declares. */
export function applyResolvedAudioUrl(args, audioUrl, methodFields = null) {
	let applied = false;
	if (methodFields && typeof methodFields === "object") {
		for (const [key, spec] of Object.entries(methodFields)) {
			const type = spec && spec.type;
			if (type === "audio_url_array") {
				args[key] = [audioUrl];
				applied = true;
			} else if (type === "audio_url") {
				args[key] = audioUrl;
				applied = true;
			}
		}
	}
	if (!applied) {
		args.input_audio_urls = [audioUrl];
		args.audio_url = audioUrl;
		if (Object.prototype.hasOwnProperty.call(args, "input_audio_url")) {
			args.input_audio_url = audioUrl;
		}
	}
	return args;
}

export function stripParasceneAudioCreationRefs(args) {
	delete args.audio_creation_id;
	delete args.audio_start_sec;
	delete args.audio_duration_sec;
	delete args.audio_start;
	delete args.audio_duration;
	return args;
}

/**
 * Resolve audio_creation_id + start/duration into provider-fetchable input_audio_urls.
 * Prefer this over audio_clip_id when both are present.
 */
export async function resolveAudioCreationProviderArgs(
	queries,
	userId,
	args,
	providerBase = null,
	methodFields = null
) {
	const next = args && typeof args === "object" ? { ...args } : {};
	const creationId = Number(next.audio_creation_id);
	if (!Number.isFinite(creationId) || creationId <= 0) {
		if (next.audio_creation_id != null && String(next.audio_creation_id).trim() !== "") {
			return audioResolveError(400, "audio_creation_id must be a positive number.");
		}
		return { ok: true, args: next, handled: false };
	}
	const uid = Number(userId);
	if (!Number.isFinite(uid) || uid <= 0) {
		return audioResolveError(401, "Sign in to use this audio creation.");
	}

	const image = await queries.selectCreatedImageByIdAnyUser?.get(creationId);
	if (!image) {
		return audioResolveError(404, "Audio creation not found.");
	}
	const status = image.status || "completed";
	if (status !== "completed") {
		return audioResolveError(404, "Audio creation is not ready yet.");
	}
	if (image.unavailable_at != null && image.unavailable_at !== "") {
		return audioResolveError(404, "Audio creation not found.");
	}
	const meta = parseMetaObject(image.meta);
	const cdnId = cdnIdFromCreationMeta(meta);
	if (!cdnId) {
		return audioResolveError(
			400,
			"This audio creation has no CDN audio. Import it again or pick another song."
		);
	}

	let window;
	try {
		const startRaw = next.audio_start_sec ?? next.audio_start ?? 0;
		const durRaw = next.audio_duration_sec ?? next.audio_duration;
		if (durRaw == null || String(durRaw).trim() === "") {
			const err = new Error("audio_duration_sec is required.");
			err.status = 400;
			throw err;
		}
		window = parseCdnWindowQuery(startRaw, durRaw);
	} catch (err) {
		return audioResolveError(Number(err?.status) || 400, err?.message || "Invalid audio window.");
	}
	if (window.du == null) {
		return audioResolveError(400, "audio_duration_sec must be a positive number.");
	}

	const base = providerBase || getShareBaseUrl();
	const audioUrl = shareUrlForCdnCreationAudio(creationId, uid, window, base);
	if (!audioUrl) {
		return audioResolveError(500, "Could not build a CDN link for this audio range.");
	}

	next.audio_creation_id = creationId;
	next.audio_start_sec = window.so ?? 0;
	next.audio_duration_sec = window.du;
	delete next.audio_clip_id;
	applyResolvedAudioUrl(next, audioUrl, methodFields);
	return { ok: true, args: next, handled: true, cdnId, window };
}

/**
 * Prefer CDN Creation audio window; otherwise library audio_clip_id (throwaway slices).
 */
export async function resolveAudioProviderArgs(
	queries,
	userId,
	args,
	providerBase = null,
	methodFields = null
) {
	const creationResolved = await resolveAudioCreationProviderArgs(
		queries,
		userId,
		args,
		providerBase,
		methodFields
	);
	if (!creationResolved.ok) return creationResolved;
	if (creationResolved.handled) return creationResolved;
	return resolveAudioClipProviderArgs(queries, userId, creationResolved.args, providerBase);
}

/**
 * Mint a Blue CDN window for the resolved Creation range.
 * Blue sees only audio URL field(s) — not audio_creation_id.
 */
export async function materializeBlueProviderAudioArgs(queries, userId, args, opts = {}) {
	const methodFields = opts.methodFields || null;
	const resolved = await resolveAudioProviderArgs(
		queries,
		userId,
		args,
		opts.providerBase || getShareBaseUrl(),
		methodFields
	);
	if (!resolved.ok) return resolved;
	const next = { ...resolved.args };
	if (!resolved.handled || !resolved.cdnId) {
		return { ok: true, args: next, handled: false };
	}
	try {
		const loadCtx = opts.loadBlueCdnContext || loadBlueCdnContext;
		const mint = opts.mintCdnFetchLink || mintCdnFetchLink;
		const ctx = await loadCtx(queries);
		const link = await mint(ctx, resolved.cdnId, resolved.window || {});
		const url = typeof link?.url === "string" ? link.url.trim() : "";
		if (!url) {
			return audioResolveError(502, "Could not create a CDN link for this audio range.");
		}
		applyResolvedAudioUrl(next, url, methodFields);
		stripParasceneAudioCreationRefs(next);
		if (methodFields && !methodFields.audio_url) {
			delete next.audio_url;
		}
		return { ok: true, args: next, handled: true };
	} catch (err) {
		return audioResolveError(
			Number(err?.status) || 502,
			err?.message || "Could not create a CDN link for this audio range."
		);
	}
}

/**
 * Validate clip exists and attach provider-fetchable audio_url (+ audio_clip_id).
 * Any authenticated user may use any clip in create flows.
 */
export async function resolveAudioClipProviderArgs(queries, userId, args, providerBase = null) {
	const next = args && typeof args === "object" ? { ...args } : {};
	if (next.audio_clip_id == null) {
		// /api/images/generic/ needs a session, so the provider can't fetch it; sign it via the clip.
		const genericUrl = collectAudioUrlsFromArgs(next).find((url) => parseGenericStorageKeyFromUrl(url));
		if (genericUrl) {
			const storageKey = parseGenericStorageKeyFromUrl(genericUrl);
			const clip = await queries.selectAudioClipByStorageKey?.get(storageKey);
			if (clip?.id != null) next.audio_clip_id = Number(clip.id);
		}
	}
	const clipId = Number(next.audio_clip_id);
	if (!Number.isFinite(clipId) || clipId <= 0) {
		if (next.audio_clip_id != null || next.audio_url) {
			return { ok: false, status: 400, error: "Invalid audio_clip_id" };
		}
		return { ok: true, args: next };
	}
	const uid = Number(userId);
	if (!Number.isFinite(uid) || uid <= 0) {
		return { ok: false, status: 401, error: "Unauthorized" };
	}
	const clip = await queries.selectAudioClipById?.get(clipId);
	if (!clip) {
		return { ok: false, status: 404, error: "Audio clip not found" };
	}
	const base = providerBase || getShareBaseUrl();
	let audioUrl = null;
	if (
		clip.source_type === "video_extract" &&
		clip.source_created_image_id != null &&
		Number(clip.source_created_image_id) > 0
	) {
		audioUrl = shareUrlForCreationExtractedAudio(clip.source_created_image_id, uid, base);
	}
	if (!audioUrl) {
		audioUrl = shareUrlForAudioClip(clip.id, uid, base);
	}
	if (!audioUrl) {
		return { ok: false, status: 500, error: "Failed to build audio URL for provider" };
	}
	next.audio_clip_id = clip.id;
	next.audio_url = audioUrl;
	if (
		Object.prototype.hasOwnProperty.call(next, "input_audio_urls") ||
		Object.prototype.hasOwnProperty.call(next, "input_audio_url")
	) {
		next.input_audio_urls = audioUrl;
		if (Object.prototype.hasOwnProperty.call(next, "input_audio_url")) {
			next.input_audio_url = audioUrl;
		}
	} else {
		next.input_audio_urls = audioUrl;
	}
	return { ok: true, args: next, clip };
}

/** Parse numeric creation id from pasted link, path, or plain digits. */
export function parseCreationIdFromLink(raw) {
	const s = String(raw ?? "").trim();
	if (!s) return null;
	const onlyDigits = /^\d+$/.exec(s);
	if (onlyDigits) {
		const n = parseInt(onlyDigits[0], 10);
		return Number.isFinite(n) && n > 0 ? n : null;
	}
	try {
		const u = new URL(s, "https://www.parascene.com");
		const m = u.pathname.match(/\/creations\/(\d+)/);
		if (m) {
			const n = parseInt(m[1], 10);
			return Number.isFinite(n) && n > 0 ? n : null;
		}
	} catch {
		// ignore
	}
	const m2 = s.match(/\/creations\/(\d+)/);
	if (m2) {
		const n = parseInt(m2[1], 10);
		return Number.isFinite(n) && n > 0 ? n : null;
	}
	return null;
}

/** Parse /api/images/generic/… into a storage key (share-audio/… or prompt-audio/…). */
export function parseGenericStorageKeyFromUrl(rawUrl) {
	const raw = String(rawUrl || "").trim();
	if (!raw) return null;
	try {
		const u = new URL(raw, "http://localhost");
		const prefix = "/api/images/generic/";
		if (!u.pathname.startsWith(prefix)) return null;
		const segments = u.pathname
			.slice(prefix.length)
			.split("/")
			.filter(Boolean)
			.map((seg) => decodeURIComponent(seg));
		return segments.length ? segments.join("/") : null;
	} catch {
		const idx = raw.indexOf("/api/images/generic/");
		if (idx === -1) return null;
		const pathPart = raw.slice(idx + "/api/images/generic/".length).split(/[?#]/)[0];
		const segments = pathPart
			.split("/")
			.filter(Boolean)
			.map((seg) => {
				try {
					return decodeURIComponent(seg);
				} catch {
					return seg;
				}
			});
		return segments.length ? segments.join("/") : null;
	}
}

/**
 * Resolve a provider/share/generic audio URL to a clip id (for usage backfill).
 * @returns {Promise<number|null>}
 */
export async function resolveClipIdFromAudioUrl(queries, audioUrl) {
	const raw = String(audioUrl || "").trim();
	if (!raw) return null;

	const clipAudioMatch = raw.match(/\/api\/share\/([^/]+)\/([^/?#]+)\/clip-audio(?:[/?#]|$)/);
	if (clipAudioMatch) {
		const verified = verifyShareToken({ version: clipAudioMatch[1], token: clipAudioMatch[2] });
		if (verified.ok && Number(verified.imageId) > 0) return Number(verified.imageId);
	}

	const creationAudioMatch = raw.match(/\/api\/share\/([^/]+)\/([^/?#]+)\/audio(?:[/?#]|$)/);
	if (creationAudioMatch) {
		const verified = verifyShareToken({
			version: creationAudioMatch[1],
			token: creationAudioMatch[2]
		});
		if (verified.ok && Number(verified.imageId) > 0) {
			const clip = await queries.selectAudioClipBySourceCreatedImageId?.get(verified.imageId);
			return clip?.id != null ? Number(clip.id) : null;
		}
	}

	const storageKey = parseGenericStorageKeyFromUrl(raw);
	if (storageKey) {
		const clip = await queries.selectAudioClipByStorageKey?.get(storageKey);
		return clip?.id != null ? Number(clip.id) : null;
	}

	return null;
}

/** Audio URL(s) from provider args (audio2video uses input_audio_urls). */
export function collectAudioUrlsFromArgs(args) {
	if (!args || typeof args !== "object") return [];
	const urls = [];
	const add = (raw) => {
		const s = typeof raw === "string" ? raw.trim() : "";
		if (s) urls.push(s);
	};
	add(args.audio_url);
	add(args.input_audio_url);
	const multi = args.input_audio_urls;
	if (typeof multi === "string") add(multi);
	else if (Array.isArray(multi)) {
		for (const item of multi) add(item);
	}
	return urls;
}

/**
 * Resolve clip id from an output creation meta (args + snapshot).
 * @returns {Promise<number|null>}
 */
export async function resolveClipIdFromOutputMeta(queries, meta) {
	if (!meta || typeof meta !== "object") return null;
	const args = meta.args && typeof meta.args === "object" ? meta.args : null;
	const fromArgs = Number(args?.audio_clip_id);
	if (Number.isFinite(fromArgs) && fromArgs > 0) return fromArgs;
	const fromSnapshot = Number(meta.audio_clip?.id);
	if (Number.isFinite(fromSnapshot) && fromSnapshot > 0) return fromSnapshot;
	if (args && typeof args.audio_url === "string" && args.audio_url.trim()) {
		const id = await resolveClipIdFromAudioUrl(queries, args.audio_url.trim());
		if (id) return id;
	}
	for (const url of collectAudioUrlsFromArgs(args)) {
		const id = await resolveClipIdFromAudioUrl(queries, url);
		if (id) return id;
	}
	return null;
}

/**
 * Library row for audio extracted from a creation video. No-ops when the clip table is unavailable.
 */
export async function ensureAudioClipLibraryRowFromShareAudio({
	queries,
	storageKey,
	mimeType,
	byteSize,
	extractorUserId,
	sourceCreation,
	durationSec = null,
}) {
	const key = typeof storageKey === "string" ? storageKey.trim() : "";
	if (!key) return null;
	const getByKey = queries?.selectAudioClipByStorageKey?.get;
	if (typeof getByKey !== "function") return null;
	const existing = await getByKey(key);
	if (existing) return existing;
	const creatorId = Number(extractorUserId);
	if (!Number.isFinite(creatorId) || creatorId <= 0) return null;
	const videoOwnerId = Number(sourceCreation?.user_id);
	const meta = buildClipOwnersMeta({
		creatorUserId: creatorId,
		sourceUserId: Number.isFinite(videoOwnerId) && videoOwnerId > 0 ? videoOwnerId : null,
	});
	const titleBase =
		typeof sourceCreation?.title === "string" && sourceCreation.title.trim()
			? sourceCreation.title.trim()
			: `Creation #${sourceCreation?.id ?? ""}`;
	const durationNum = durationSec != null ? Number(durationSec) : null;
	const duration_sec = Number.isFinite(durationNum) && durationNum > 0 ? durationNum : null;
	const row = {
		title: titleBase,
		description: null,
		storage_key: key,
		content_type: mimeType || "audio/mp4",
		byte_size: Number(byteSize) > 0 ? Number(byteSize) : 0,
		duration_sec,
		source_type: "video_extract",
		source_created_image_id: sourceCreation?.id ?? null,
		meta,
	};
	try {
		if (typeof queries.insertAudioClip?.run === "function") {
			return await queries.insertAudioClip.run(row);
		}
		const sb = getSupabaseServiceClient();
		if (!sb) return null;
		const { data, error } = await sb
			.from("prsn_audio_clips")
			.insert({ ...row, updated_at: new Date().toISOString() })
			.select("*")
			.single();
		if (error) throw error;
		return data;
	} catch (err) {
		const msg = String(err?.message || "");
		if (err?.code === "23505" || msg.includes("duplicate key") || msg.includes("UNIQUE constraint")) {
			return getByKey(key);
		}
		console.error("[share-audio audio-clip dual-write]", err);
		return null;
	}
}
