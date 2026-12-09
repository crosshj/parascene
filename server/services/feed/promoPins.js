/**
 * Daily and weekly challenge promo pins: organizer-scheduled editorial pins
 * keyed by slot (`daily-YYYY-MM-DD`, `weekly-YYYY-MM-DD` for the Sunday).
 * Windows follow US Eastern days regardless of the organizer's timezone.
 */

import {
	dropEndedEditorialPins,
	loadEditorialPinPolicyDocument,
	parseEditorialPinPolicyDocument,
	serializeEditorialPinPolicyDocument,
	validateEditorialPinPolicyDocument,
	FEED_EDITORIAL_PINS_POLICY_KEY
} from "./editorialPinPolicy.js";
import { bumpFeedVersionCounter } from "./feedVersion.js";
import { loadEditorialPinCreationRows } from "./editorialPin.js";
import { transformFeedCreationRow } from "./transformFeedCreationRow.js";

export const PROMO_PIN_KINDS = ["daily", "weekly"];
const PROMO_PIN_ID = /^(daily|weekly)-(\d{4}-\d{2}-\d{2})$/;
const EASTERN = "America/New_York";
const DAY_MS = 86400000;

const easternParts = new Intl.DateTimeFormat("en-US", {
	timeZone: EASTERN,
	year: "numeric",
	month: "2-digit",
	day: "2-digit",
	hour: "2-digit",
	minute: "2-digit",
	hourCycle: "h23"
});

function easternWall(ms) {
	const parts = Object.fromEntries(easternParts.formatToParts(new Date(ms)).map((p) => [p.type, p.value]));
	return { ymd: `${parts.year}-${parts.month}-${parts.day}`, hm: `${parts.hour}:${parts.minute}` };
}

/** @param {unknown} raw */
export function normalizePromoPinKind(raw) {
	const kind = String(raw || "").trim().toLowerCase();
	return PROMO_PIN_KINDS.includes(kind) ? kind : null;
}

/** @param {unknown} raw */
function validYmd(raw) {
	const s = String(raw || "").trim();
	if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return "";
	const ms = Date.parse(`${s}T00:00:00Z`);
	return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === s ? s : "";
}

function addDays(ymd, days) {
	return new Date(Date.parse(`${ymd}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Today's date in Eastern time. */
export function easternTodayYmd(nowMs = Date.now()) {
	return easternWall(nowMs).ymd;
}

/** Midnight Eastern at the start of `ymd`, as an ISO instant (handles DST). */
export function easternStartOfDayIso(ymd) {
	const base = Date.parse(`${ymd}T00:00:00Z`);
	for (const hours of [5, 4]) {
		const ms = base + hours * 3600000;
		const wall = easternWall(ms);
		if (wall.ymd === ymd && wall.hm === "00:00") return new Date(ms).toISOString();
	}
	return new Date(base + 5 * 3600000).toISOString();
}

/** Sunday of the week containing `ymd`. */
export function sundayOfWeekYmd(ymd) {
	return addDays(ymd, -new Date(`${ymd}T00:00:00Z`).getUTCDay());
}

/**
 * Daily pins run from that day through the end of the next day; weekly pins
 * run Sunday through Saturday.
 * @param {'daily' | 'weekly'} kind
 * @param {string} ymd
 * @returns {{ slot: string, starts_at: string, until: string } | null}
 */
export function promoPinWindow(kind, ymd) {
	const day = validYmd(ymd);
	if (!day || !normalizePromoPinKind(kind)) return null;
	const slot = kind === "weekly" ? sundayOfWeekYmd(day) : day;
	const endExclusive = addDays(slot, kind === "weekly" ? 7 : 2);
	return {
		slot,
		starts_at: easternStartOfDayIso(slot),
		until: new Date(Date.parse(easternStartOfDayIso(endExclusive)) - 1).toISOString()
	};
}

/** @param {unknown} id */
export function parsePromoPinId(id) {
	const m = PROMO_PIN_ID.exec(String(id || ""));
	return m ? { kind: m[1], slot: m[2] } : null;
}

async function persistPins(queries, defaults, pins) {
	const validated = validateEditorialPinPolicyDocument(parseEditorialPinPolicyDocument({ defaults, pins }));
	if (!validated.ok) return { ok: false, error: validated.error };
	await queries.upsertPolicyKey.run(
		FEED_EDITORIAL_PINS_POLICY_KEY,
		serializeEditorialPinPolicyDocument(validated.document),
		"Sitewide editorial feed pins: inject creations on page 1 with placement and display knobs."
	);
	await bumpFeedVersionCounter(queries);
	return { ok: true };
}

/** @param {object | null | undefined} row */
function previewFromRow(row) {
	if (!row) return null;
	const item = transformFeedCreationRow(row);
	return {
		id: Number(row.id),
		title: String(item.title || "").trim(),
		published: item.published !== false,
		user_id: row.user_id != null ? Number(row.user_id) : null,
		unavailable: row.unavailable_at != null && row.unavailable_at !== "",
		media_type: item.media_type || "image",
		thumbnail_url: item.thumbnail_url || item.image_url || null
	};
}

/**
 * @param {object} queries
 * @param {number} createdImageId
 */
export async function loadPromoPinCreationPreview(queries, createdImageId) {
	const [row] = await loadEditorialPinCreationRows(queries, [createdImageId]);
	return previewFromRow(row);
}

/**
 * Daily and weekly pins that have not ended, soonest first.
 * @param {object} queries
 * @param {number} [nowMs]
 */
export async function listPromoPins(queries, nowMs = Date.now()) {
	const doc = await loadEditorialPinPolicyDocument(queries);
	const pins = (doc.pins ?? [])
		.map((pin) => ({ pin, parsed: parsePromoPinId(pin?.id) }))
		.filter(({ pin, parsed }) => parsed && pin.enabled !== false && Date.parse(pin.until) >= nowMs)
		.sort((a, b) => Date.parse(a.pin.starts_at) - Date.parse(b.pin.starts_at));
	const rows = await loadEditorialPinCreationRows(queries, pins.map(({ pin }) => pin.created_image_id));
	const rowById = new Map(rows.map((row) => [Number(row.id), row]));
	return pins.map(({ pin, parsed }) => ({
		id: pin.id,
		kind: parsed.kind,
		slot: parsed.slot,
		starts_at: pin.starts_at,
		until: pin.until,
		active: Date.parse(pin.starts_at) <= nowMs,
		title: pin.title || "",
		creation: previewFromRow(rowById.get(Number(pin.created_image_id)))
	}));
}

/**
 * Pin a creation into a daily or weekly slot, replacing whatever held that slot.
 * `replaces` names the pin being edited, which is dropped in the same write.
 * Pins that have ended are dropped in the same write. An unpublished creation
 * is published through `publish` once every other check passes.
 * @param {{ queries: object, kind: unknown, ymd: unknown, createdImageId: number, replaces?: unknown, publish?: (creation: object) => Promise<{ ok: boolean, error?: string }>, nowMs?: number }} args
 */
export async function upsertPromoPin({ queries, kind, ymd, createdImageId, replaces = null, publish = null, nowMs = Date.now() }) {
	const pinKind = normalizePromoPinKind(kind);
	if (!pinKind) return { ok: false, error: "kind must be daily or weekly" };
	const window = promoPinWindow(pinKind, ymd);
	if (!window) return { ok: false, error: "A valid date is required." };
	const imageId = Number(createdImageId);
	if (!Number.isInteger(imageId) || imageId <= 0) return { ok: false, error: "Paste a creation link." };
	if (!queries?.upsertPolicyKey?.run) return { ok: false, error: "Policy storage unavailable." };

	const creation = await loadPromoPinCreationPreview(queries, imageId);
	if (!creation) return { ok: false, error: "That creation was not found." };
	if (creation.unavailable) return { ok: false, error: "That creation is no longer available." };
	if (!creation.published && !publish) return { ok: false, error: "Publish the creation before pinning it." };

	const doc = await loadEditorialPinPolicyDocument(queries);
	const id = `${pinKind}-${window.slot}`;
	const pin = {
		id,
		created_image_id: imageId,
		enabled: true,
		starts_at: window.starts_at,
		until: window.until,
		title: creation.title.slice(0, 200),
		details: "",
		track: pinKind === "weekly" ? "weekly" : "",
		show_metadata: false,
		extra_spacing: true,
		surfaces: ["all"],
		inject: { slot: "min_index", respect_challenge: true, after_challenge_offset: 2 }
	};
	const replacedId = parsePromoPinId(replaces) ? String(replaces) : "";
	const dropped = (row) => {
		if (row?.id === id || (replacedId && row?.id === replacedId)) return true;
		const parsed = parsePromoPinId(row?.id);
		return pinKind === "weekly" && parsed?.kind === "weekly" && sundayOfWeekYmd(parsed.slot) === window.slot;
	};
	const kept = dropEndedEditorialPins(doc.pins, nowMs).filter((row) => !dropped(row));
	const elsewhere = kept.find((row) => Number(row?.created_image_id) === imageId);
	if (elsewhere) {
		const where = parsePromoPinId(elsewhere.id);
		return {
			ok: false,
			error: where
				? `That creation is already pinned as the ${where.kind} for ${where.slot}. Edit or remove that pin instead.`
				: "That creation is already pinned elsewhere."
		};
	}
	if (!creation.published) {
		const published = await publish(creation);
		if (!published?.ok) return { ok: false, error: published?.error || "Could not publish the creation." };
	}
	const pins = [pin, ...kept];
	const saved = await persistPins(queries, doc.defaults, pins);
	return saved.ok ? { ok: true, pin } : saved;
}

/**
 * @param {{ queries: object, id: unknown, nowMs?: number }} args
 */
export async function removePromoPin({ queries, id, nowMs = Date.now() }) {
	const pinId = String(id || "").trim();
	if (!parsePromoPinId(pinId)) return { ok: false, error: "Unknown pin." };
	if (!queries?.upsertPolicyKey?.run) return { ok: false, error: "Policy storage unavailable." };
	const doc = await loadEditorialPinPolicyDocument(queries);
	const pins = doc.pins ?? [];
	if (!pins.some((row) => row?.id === pinId)) return { ok: true, removed: false };
	const next = dropEndedEditorialPins(pins, nowMs).filter((row) => row?.id !== pinId);
	const saved = await persistPins(queries, doc.defaults, next);
	return saved.ok ? { ok: true, removed: true } : saved;
}
