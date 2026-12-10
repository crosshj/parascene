/**
 * Overview report — shared metric + chart math.
 *
 * Native ES module, ZERO dependencies. Imported two ways from ONE file:
 *  - Browser: `import * as M from "./metrics.js"` (served over http://localhost).
 *  - Node: `import { ... } from "./overview/metrics.js"` (used by the ETL).
 *
 * All day keys are US-East partition dates (fixed UTC-5, no DST) — the same
 * convention as api_routes/utils/visitPulseCore.js and the pulse/engagement
 * reports. Weeks are Sunday-start US-East; months are calendar US-East.
 *
 * ---------------------------------------------------------------------------
 * STORE SCHEMA (v1) — pinned here as the single source of truth.
 * The refresh ETL emits exactly this shape as `store.json`.
 * ---------------------------------------------------------------------------
 *
 * @typedef {Object} StoreMeta
 * @property {number} schemaVersion            Always 1 for this shape.
 * @property {string} tz                       Human label, e.g. "US East (UTC-5, no DST)".
 * @property {string} launchDay                Earliest day with signup or activity (YYYY-MM-DD).
 * @property {string} lastCompleteDay          Last complete US-East day at refresh (yesterday).
 * @property {string} lastRefresh              ISO timestamp of the refresh run.
 * @property {string} rankedFeedDefaultAt      Rollout timestamp for ranked feed default behavior.
 * @property {string[]} coreActionTypes        Legacy action types (pre-expansion).
 * @property {Object} [actionDefinition]       Expanded-definition metadata.
 * @property {string} actionDefinition.effectiveDay
 *   US-East day the expanded action set starts. Earlier days stay on the legacy set.
 * @property {boolean} [actionDefinition.chatExcludesSubmissions]
 *   True once chat counts omit challenge-submission messages.
 *
 * @typedef {Object} StoreUser
 * @property {number} id
 * @property {string} signupDay                US-East day key of signup.
 * @property {boolean} paid                    Paid snapshot (founder or active stripe sub).
 * @property {string|null} label               Display label (local-only; may be null).
 * @property {string|null} userName            Handle (local-only; may be null).
 *
 * @typedef {Object} StoreUserHandle
 *   Handle lookup for logged-in visitors excluded from `users` (e.g. admin).
 *   Lets the Daily visitor table show @handles without counting them in action metrics.
 * @property {number} id
 * @property {string|null} userName
 *
 * @typedef {Object} StoreUserDay
 *   Per-user, per-day core-action + presence counts (one row per active user/day).
 * @property {number} u                        User id.
 * @property {string} d                        US-East day key.
 * @property {Object} c                        Counts by type (creation, publish, comment,
 *                                             like, reaction, tip_sent, mutations, session,
 *                                             follows, chat).
 *
 * @typedef {Object} StoreVisitDay
 *   Per-day visit-pulse rollup. Hourly arrays are partition-hour indexed (0..23).
 *   visitorKeys carry "u:<id>" / "v:<cid>" for range-recomputable distinct metrics.
 * @property {string} day
 * @property {number} hits
 * @property {number} blocks
 * @property {number} uniqueVisitors
 * @property {number} authedVisitors
 * @property {number} anonVisitors
 * @property {number[]} hourlyAuthed           len 24.
 * @property {number[]} hourlyAnon             len 24.
 * @property {{unknown:number,ours:number,other:number}[]} [hourlyAnonBands]
 *   Same hours as hourlyAnon, split into what the first anonymous hit recorded.
 *   Unknown has no host. Ours is one of our hostnames and not a probe path.
 *   Other is a probe-shaped path or any host that is not ours. Absent on older snapshots.
 * @property {string[]} visitorKeys
 * @property {{id:number,hits:number,hours:number[]}[]} authed
 *   Per-logged-in-user breakdown: hits + partition-hours (0..23) active. Authed only.
 * @property {Object|null} feedImpressions
 * @property {Object|null} landingFunnel
 *
 * @typedef {Object} StoreFunnelDay
 * @property {string} day
 * @property {number} shareViews
 * @property {number} shareCids
 * @property {number} tryRequests
 * @property {number} tryCids
 * @property {number} transitionedUsers
 *
 * @typedef {Object} StoreTransitionDay
 *   Related-grid ("click-next") activity proxy. `paths` = distinct from→to pairs
 *   whose MOST RECENT click landed on this US-East day (source stores lifetime
 *   counts + last_updated only). Logged-in only; NOT ignore-user filterable.
 * @property {string} day
 * @property {number} paths
 *
 * @typedef {Object} StoreTransitionTop
 *   All-time strongest related-grid paths (top N by lifetime count).
 * @property {number} from                     Source creation id.
 * @property {number} to                       Destination creation id.
 * @property {number} count                    Lifetime click count for the pair.
 * @property {string} lastDay                  US-East day of most recent click.
 * @property {string} fromLabel
 * @property {string} toLabel
 *
 * @typedef {Object} StoreChallenge
 *   Per-challenge metadata (schedule + phase). Counts are recomputed client-side
 *   from challengeSubs/challengeVotes so ignore-users applies.
 * @property {string} id
 * @property {string} title
 * @property {string} phase
 * @property {string|null} subStartDay         US-East day submissions open.
 * @property {string|null} subEndDay
 * @property {string|null} voteStartDay
 * @property {string|null} voteEndDay
 * @property {number|null} memberCount         #challenges channel members.
 *
 * @typedef {Object} StoreChallengeSub
 *   One challenge submission. @property {string} d US-East day. @property {number} u submitter.
 *   @property {string} c challenge id.
 *
 * @typedef {Object} StoreChallengeVote
 *   One challenge vote (dateless — DB stores who voted, not when).
 *   @property {number} u voter. @property {string} c challenge id. @property {number} to submitter who received it.
 *
 * @typedef {Object} Store
 * @property {StoreMeta} meta
 * @property {StoreUser[]} users
 * @property {StoreUserHandle[]} [userHandles]
 * @property {StoreUserDay[]} userDay
 * @property {StoreVisitDay[]} visitDaily
 * @property {StoreFunnelDay[]} [funnelDaily]
 * @property {StoreTransitionDay[]} [transitionsDaily]
 * @property {StoreTransitionTop[]} [transitionsTop]
 * @property {StoreChallenge[]} [challenges]
 * @property {StoreChallengeSub[]} [challengeSubs]
 * @property {StoreChallengeVote[]} [challengeVotes]
 * @property {StoreChallengeVoteEvent[]} [challengeVoteEvents]
 *   Votes with a saved time. Absent means vote timing is not in this snapshot
 *   (unavailable, not zero).
 */

/**
 * @typedef {Object} StoreChallengeVoteEvent
 * @property {number} u
 * @property {string} c
 * @property {number} to
 * @property {string} d   US-East day the current score was saved.
 */

export const SCHEMA_VERSION = 1;
export const RANKED_FEED_DEFAULT_ROLLOUT_AT = "2026-09-21T11:58:36-04:00";

/** Original action set. Drawn as the base of the stacked charts. */
export const LEGACY_ACTION_TYPES = ["creation", "publish", "comment", "like", "reaction", "tip_sent"];

/**
 * Participatory actions added with the expanded definition.
 * Mutations stay inside creation. Sessions, impressions, and other passive
 * activity stay out.
 */
export const EXPANDED_ONLY_ACTION_TYPES = ["chat", "follows", "challenge_submission", "challenge_vote"];

/** Headline action set. Expanded types count on the day they happened, including before the marker. */
export const ACTION_TYPES = [...LEGACY_ACTION_TYPES, ...EXPANDED_ONLY_ACTION_TYPES];

/** @deprecated Name kept for the legacy list stored on older snapshots. */
export const CORE_ACTION_TYPES = LEGACY_ACTION_TYPES;

/** US-East day the expanded definition takes effect. Not applied backward. */
export const ACTION_DEFINITION_EFFECTIVE_DAY = "2026-12-07";

export const ACTION_TYPE_LABELS = {
	creation: "creation",
	publish: "publish",
	comment: "comment",
	like: "like",
	reaction: "reaction",
	tip_sent: "tip",
	chat: "chat",
	follows: "follow",
	challenge_submission: "challenge submission",
	challenge_vote: "challenge vote"
};

const LEGACY_ACTION_SET = new Set(LEGACY_ACTION_TYPES);
export const CHALLENGE_VOTE_VERSIONS_KEY = "_challenge_vote_versions";

/** Product milestone targets ("stable small room"). Shared by ETL and app. */
export const STABLE_ROOM = {
	id: "stable_small_room",
	title: "Stable small room",
	targets: {
		action_wau: 20,
		visit_wau: 25,
		avg_action_dau: 12,
		high_action_days: 3,
		commenters: 5,
		publishers: 3,
		returning_visit_rate: 0.5,
		top2_action_share_max: 0.5,
		action_wau_streak_weeks: 4
	}
};

/* -------------------------------------------------------------- */
/* Date helpers — US-East partition (fixed UTC-5, no DST).        */
/* -------------------------------------------------------------- */

const US_EAST_OFFSET_MS = 5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export function usEastDayKey(date = new Date()) {
	const ms = date instanceof Date ? date.getTime() : Number(date);
	const shifted = new Date(ms - US_EAST_OFFSET_MS);
	const y = shifted.getUTCFullYear();
	const m = String(shifted.getUTCMonth() + 1).padStart(2, "0");
	const d = String(shifted.getUTCDate()).padStart(2, "0");
	return `${y}-${m}-${d}`;
}

export function usEastDayStartMs(dayKey) {
	const [y, m, d] = String(dayKey || "").trim().split("-").map(Number);
	if (!y || !m || !d) throw new Error(`usEastDayStartMs: invalid dayKey ${dayKey}`);
	return Date.UTC(y, m - 1, d, 5, 0, 0, 0);
}

export function shiftDayKey(dayKey, deltaDays) {
	return usEastDayKey(usEastDayStartMs(dayKey) + deltaDays * DAY_MS);
}

export function enumerateDays(fromDay, toDay) {
	const out = [];
	if (!fromDay || !toDay || fromDay > toDay) return out;
	for (let d = fromDay; d <= toDay; d = shiftDayKey(d, 1)) out.push(d);
	return out;
}

export function usEastWeekStartKey(dayKey) {
	const noonMs = usEastDayStartMs(dayKey) + 12 * 60 * 60 * 1000;
	const dow = new Date(noonMs).getUTCDay(); // 0 = Sunday
	return shiftDayKey(dayKey, -dow);
}

export function usEastDayOfWeek(dayKey) {
	const noonMs = usEastDayStartMs(dayKey) + 12 * 60 * 60 * 1000;
	return new Date(noonMs).getUTCDay(); // 0 = Sunday … 6 = Saturday
}

export function usEastMonthKey(dayKey) {
	return String(dayKey).slice(0, 7);
}

export function usEastMonthStartKey(dayKey) {
	return `${usEastMonthKey(dayKey)}-01`;
}

export function weekLabel(weekStart) {
	return `${weekStart} → ${shiftDayKey(weekStart, 6)}`;
}

/* -------------------------------------------------------------- */
/* Small numeric helpers.                                         */
/* -------------------------------------------------------------- */

export function sum(nums) {
	let s = 0;
	for (const n of nums) if (Number.isFinite(n)) s += n;
	return s;
}

export function avg(nums) {
	const list = nums.filter((n) => Number.isFinite(n));
	return list.length ? sum(list) / list.length : 0;
}

export function pctRatio(a, b) {
	return b ? a / b : 0;
}

export function linearRegression(values) {
	const n = values.length;
	if (!n) return { slope: 0, intercept: 0 };
	if (n === 1) return { slope: 0, intercept: Number(values[0]) || 0 };
	let sumX = 0, sumY = 0, sumXY = 0, sumXX = 0;
	for (let i = 0; i < n; i++) {
		const y = Number(values[i]) || 0;
		sumX += i;
		sumY += y;
		sumXY += i * y;
		sumXX += i * i;
	}
	const denom = n * sumXX - sumX * sumX;
	if (!denom) return { slope: 0, intercept: sumY / n };
	const slope = (n * sumXY - sumX * sumY) / denom;
	return { slope, intercept: (sumY - slope * sumX) / n };
}

/* -------------------------------------------------------------- */
/* Range slicing over the store.                                  */
/* -------------------------------------------------------------- */

const inRange = (day, from, to) => day >= from && day <= to;

export function userDaysInRange(store, from, to) {
	return (store.userDay || []).filter((r) => inRange(r.d, from, to));
}

export function visitDaysInRange(store, from, to) {
	return (store.visitDaily || []).filter((r) => inRange(r.day, from, to));
}

export function funnelDaysInRange(store, from, to) {
	return (store.funnelDaily || []).filter((r) => inRange(r.day, from, to));
}

function metaObject(value) {
	if (value == null) return {};
	if (typeof value === "object") return value;
	try {
		const parsed = JSON.parse(String(value));
		return parsed && typeof parsed === "object" ? parsed : {};
	} catch {
		return {};
	}
}

/** Conversational chat. Submissions, system events, and the finance ledger are not chat actions. */
export function chatMessageCountsAsChat(row) {
	const meta = metaObject(row?.meta);
	if (meta.finance_ledger || meta.system_event) return false;
	let body = row?.body;
	if (body && typeof body === "object") body = JSON.stringify(body);
	const text = typeof body === "string" ? body.trim() : "";
	if (!text.startsWith("{") && !text.startsWith("[")) return true;
	try {
		const payload = JSON.parse(text);
		const kind = payload && typeof payload.kind === "string" ? payload.kind.trim() : "";
		if (kind === "challenge_submission") return false;
	} catch {
		/* Plain text that happens to start with a brace still counts. */
	}
	return true;
}

/**
 * One current score per voter on a submission. No saved time means the vote
 * cannot be placed on a day. A withdrawn score (0) is not an action.
 */
export function challengeVoteEventsFromReactions(reactions, { challengeId = "", submitterId = 0 } = {}) {
	const versions = reactions?.[CHALLENGE_VOTE_VERSIONS_KEY];
	if (!versions || typeof versions !== "object") return [];
	const out = [];
	const seen = new Set();
	for (const [uidRaw, rev] of Object.entries(versions)) {
		const u = Number(uidRaw);
		const score = Number(rev?.score);
		const at = Number(rev?.at);
		if (!Number.isSafeInteger(u) || u <= 0 || seen.has(u)) continue;
		if (!Number.isFinite(score) || score <= 0) continue;
		if (!Number.isFinite(at) || at <= 0) continue;
		seen.add(u);
		out.push({
			u,
			c: String(challengeId || ""),
			to: Number(submitterId) || 0,
			d: usEastDayKey(new Date(at))
		});
	}
	return out;
}

export function actionDefinitionEffectiveDay(store) {
	const day = store?.meta?.actionDefinition?.effectiveDay;
	return typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : ACTION_DEFINITION_EFFECTIVE_DAY;
}

export function chatExcludesChallengeSubmissions(store) {
	return store?.meta?.actionDefinition?.chatExcludesSubmissions === true;
}

const actionIndexCache = new WeakMap();

/**
 * Qualifying actions per user-day.
 * Chat, follows, submissions, and dated votes count on the day they happened.
 * When the snapshot's chat total still includes submission messages, those
 * messages are moved into challenge submissions so they are not counted twice.
 */
function actionIndex(store) {
	const cached = actionIndexCache.get(store);
	if (cached) return cached;
	const effective = actionDefinitionEffectiveDay(store);
	const splitChat = chatExcludesChallengeSubmissions(store);
	const votesTracked = Array.isArray(store?.challengeVoteEvents);
	const map = new Map();
	const ensure = (userId, day) => {
		const u = Number(userId);
		if (!Number.isFinite(u) || u <= 0 || !day) return null;
		const key = `${u}|${day}`;
		let rec = map.get(key);
		if (!rec) {
			rec = { u, d: day, legacy: 0, expandedOnly: 0, byType: {} };
			map.set(key, rec);
		}
		return rec;
	};
	const add = (userId, day, type, n) => {
		const amount = Number(n) || 0;
		if (amount <= 0 || !day) return;
		const rec = ensure(userId, day);
		if (!rec) return;
		rec.byType[type] = (rec.byType[type] || 0) + amount;
		if (LEGACY_ACTION_SET.has(type)) rec.legacy += amount;
		else rec.expandedOnly += amount;
	};

	const submissionsByUserDay = new Map();
	for (const sub of store?.challengeSubs || []) {
		const u = Number(sub.u);
		if (!Number.isFinite(u) || u <= 0 || !sub.d) continue;
		const key = `${u}|${sub.d}`;
		submissionsByUserDay.set(key, (submissionsByUserDay.get(key) || 0) + 1);
	}

	for (const row of store?.userDay || []) {
		const counts = row?.c || {};
		for (const type of LEGACY_ACTION_TYPES) add(row.u, row.d, type, counts[type]);
		let chat = Number(counts.chat) || 0;
		if (!splitChat && chat > 0) {
			const submissions = submissionsByUserDay.get(`${Number(row.u)}|${row.d}`) || 0;
			chat = Math.max(0, chat - submissions);
		}
		add(row.u, row.d, "chat", chat);
		add(row.u, row.d, "follows", counts.follows);
	}
	for (const [key, count] of submissionsByUserDay) {
		const splitAt = key.indexOf("|");
		add(Number(key.slice(0, splitAt)), key.slice(splitAt + 1), "challenge_submission", count);
	}
	if (votesTracked) {
		for (const vote of store.challengeVoteEvents) add(vote.u, vote.d, "challenge_vote", 1);
	}
	const index = {
		rows: [...map.values()],
		effective,
		splitChat,
		votesTracked
	};
	actionIndexCache.set(store, index);
	return index;
}

function rowsInRange(index, from, to) {
	return index.rows.filter((r) => inRange(r.d, from, to));
}

/** Unique-user stack for one set of user-day rows. Additional users have no legacy action in the same window. */
function stackUsers(records) {
	const legacy = new Set();
	const expanded = new Set();
	let legacyVolume = 0;
	let additionalVolume = 0;
	for (const rec of records) {
		if (rec.legacy > 0) legacy.add(rec.u);
		if (rec.expandedOnly > 0) expanded.add(rec.u);
		legacyVolume += rec.legacy;
		additionalVolume += rec.expandedOnly;
	}
	for (const uid of legacy) expanded.delete(uid);
	return {
		legacy: legacy.size,
		additional: expanded.size,
		total: legacy.size + expanded.size,
		legacyVolume,
		additionalVolume,
		volume: legacyVolume + additionalVolume
	};
}

/* -------------------------------------------------------------- */
/* Active-user metrics (action / visit / traffic).                */
/* -------------------------------------------------------------- */

export function actionActiveUsers(store, from, to) {
	const index = actionIndex(store);
	const set = new Set();
	for (const rec of rowsInRange(index, from, to)) {
		if (rec.legacy > 0 || rec.expandedOnly > 0) set.add(rec.u);
	}
	return set;
}

export function visitActiveUsers(store, from, to) {
	const set = new Set();
	for (const r of visitDaysInRange(store, from, to)) {
		for (const key of r.visitorKeys || []) if (key.startsWith("u:")) set.add(Number(key.slice(2)));
	}
	return set;
}

export function trafficVisitorKeys(store, from, to) {
	const set = new Set();
	for (const r of visitDaysInRange(store, from, to)) for (const key of r.visitorKeys || []) set.add(key);
	return set;
}

export function actionDauSeries(store, from, to) {
	const index = actionIndex(store);
	const byDay = new Map();
	for (const rec of rowsInRange(index, from, to)) {
		if (!byDay.has(rec.d)) byDay.set(rec.d, []);
		byDay.get(rec.d).push(rec);
	}
	return enumerateDays(from, to).map((day) => {
		const stack = stackUsers(byDay.get(day) || []);
		return {
			day,
			legacy: stack.legacy,
			additional: stack.additional,
			dau: stack.total,
			legacyVolume: stack.legacyVolume,
			additionalVolume: stack.additionalVolume,
			volume: stack.volume
		};
	});
}

/** Daily action counts. Additional is the new action types on that day, including days before the marker. */
export function actionVolumeSeries(store, from, to) {
	return actionDauSeries(store, from, to).map((row) => ({
		day: row.day,
		legacy: row.legacyVolume,
		additional: row.additionalVolume,
		volume: row.volume
	}));
}

export function trafficDauSeries(store, from, to) {
	const byDay = new Map(visitDaysInRange(store, from, to).map((r) => [r.day, r]));
	return enumerateDays(from, to).map((day) => {
		const r = byDay.get(day);
		return {
			day,
			traffic_dau: Number(r?.uniqueVisitors) || 0,
			visit_dau: Number(r?.authedVisitors) || 0,
			anon_dau: Number(r?.anonVisitors) || 0,
			hits: Number(r?.hits) || 0,
			blocks: Number(r?.blocks) || 0
		};
	});
}

export function weeklyActiveSeries(store, from, to) {
	return periodActiveSeries(store, from, to, "week");
}

export function monthlyActiveSeries(store, from, to) {
	return periodActiveSeries(store, from, to, "month");
}

function periodActiveSeries(store, from, to, grain) {
	const index = actionIndex(store);
	const days = enumerateDays(from, to);
	const groups = new Map();
	for (const day of days) {
		const key = grain === "week" ? usEastWeekStartKey(day) : usEastMonthKey(day);
		if (!groups.has(key)) groups.set(key, []);
		groups.get(key).push(day);
	}
	const recs = rowsInRange(index, from, to);
	return [...groups.entries()]
		.sort((a, b) => a[0].localeCompare(b[0]))
		.map(([key, periodDays]) => {
			const daySet = new Set(periodDays);
			const stack = stackUsers(recs.filter((rec) => daySet.has(rec.d)));
			if (grain === "week") {
				return {
					week: key,
					week_label: weekLabel(key),
					legacy: stack.legacy,
					additional: stack.additional,
					wau: stack.total,
					legacyVolume: stack.legacyVolume,
					additionalVolume: stack.additionalVolume,
					volume: stack.volume
				};
			}
			return {
				month: key,
				legacy: stack.legacy,
				additional: stack.additional,
				mau: stack.total,
				legacyVolume: stack.legacyVolume,
				additionalVolume: stack.additionalVolume,
				volume: stack.volume
			};
		})
		.filter((row) => (row.wau ?? row.mau) > 0);
}

/* -------------------------------------------------------------- */
/* Signups, cohorts, churn, activation.                           */
/* -------------------------------------------------------------- */

export function newUsersInRange(store, from, to) {
	return (store.users || []).filter((u) => inRange(u.signupDay, from, to)).length;
}

export function newUsersByDay(store, from, to) {
	const byDay = new Map();
	for (const u of store.users || []) {
		if (inRange(u.signupDay, from, to)) byDay.set(u.signupDay, (byDay.get(u.signupDay) || 0) + 1);
	}
	return enumerateDays(from, to).map((day) => ({ day, new_users: byDay.get(day) || 0 }));
}

function actionDaysByUserIndex(store) {
	const idx = new Map();
	for (const rec of actionIndex(store).rows) {
		if (rec.legacy + rec.expandedOnly <= 0) continue;
		if (!idx.has(rec.u)) idx.set(rec.u, new Set());
		idx.get(rec.u).add(rec.d);
	}
	return idx;
}

export function cohortRetention(store, from, to) {
	const cohorts = new Map();
	for (const u of store.users || []) {
		if (!inRange(u.signupDay, from, to)) continue;
		const wk = usEastWeekStartKey(u.signupDay);
		if (!cohorts.has(wk)) cohorts.set(wk, []);
		cohorts.get(wk).push(u.id);
	}
	const actionDays = actionDaysByUserIndex(store);
	const activeBetween = (uid, startDay, endDayExclusive) => {
		const days = actionDays.get(uid);
		if (!days) return false;
		for (const d of days) if (d >= startDay && d < endDayExclusive) return true;
		return false;
	};
	return [...cohorts.entries()]
		.sort((a, b) => a[0].localeCompare(b[0]))
		.map(([cohort, ids]) => {
			const size = ids.length;
			const w1Start = shiftDayKey(cohort, 7);
			const w1End = shiftDayKey(cohort, 14);
			const w4Start = shiftDayKey(cohort, 28);
			const w4End = shiftDayKey(cohort, 35);
			let w1 = 0, w4 = 0;
			for (const uid of ids) {
				if (activeBetween(uid, w1Start, w1End)) w1++;
				if (activeBetween(uid, w4Start, w4End)) w4++;
			}
			return {
				cohort,
				cohort_label: weekLabel(cohort),
				signups: size,
				w1_retained: w1,
				w1_rate: pctRatio(w1, size),
				w4_retained: w4,
				w4_rate: pctRatio(w4, size)
			};
		});
}

export function churnSplit(store, from, to) {
	const days = enumerateDays(from, to);
	if (days.length < 2) return { churned: 0, prevActive: 0, currActive: 0 };
	const mid = Math.floor(days.length / 2);
	const firstDays = new Set(days.slice(0, mid));
	const secondDays = new Set(days.slice(mid));
	const prev = new Set();
	const curr = new Set();
	for (const rec of actionIndex(store).rows) {
		if (rec.legacy + rec.expandedOnly <= 0) continue;
		if (firstDays.has(rec.d)) prev.add(rec.u);
		if (secondDays.has(rec.d)) curr.add(rec.u);
	}
	let churned = 0;
	for (const uid of prev) if (!curr.has(uid)) churned++;
	return { churned, prevActive: prev.size, currActive: curr.size };
}

export function signupFunnel(store, from, to) {
	const signups = (store.users || []).filter((u) => inRange(u.signupDay, from, to));
	const actionDays = actionDaysByUserIndex(store);
	let activated = 0, retained = 0, paid = 0;
	for (const u of signups) {
		const days = actionDays.get(u.id);
		if (days) {
			const actEnd = shiftDayKey(u.signupDay, 7);
			const retStart = shiftDayKey(u.signupDay, 7);
			const retEnd = shiftDayKey(u.signupDay, 30);
			let hasAct = false, hasRet = false;
			for (const d of days) {
				if (d >= u.signupDay && d < actEnd) hasAct = true;
				if (d >= retStart && d < retEnd) hasRet = true;
			}
			if (hasAct) activated++;
			if (hasRet) retained++;
		}
		if (u.paid) paid++;
	}
	return { signups: signups.length, activated, retained, paid };
}

/* -------------------------------------------------------------- */
/* Action mix, leaders, top-2 share, actions-per-active.          */
/* -------------------------------------------------------------- */

export function actionMix(store, from, to) {
	const index = actionIndex(store);
	const mix = {};
	for (const type of ACTION_TYPES) {
		if (type === "challenge_vote" && !index.votesTracked) continue;
		mix[type] = 0;
	}
	for (const rec of rowsInRange(index, from, to)) {
		for (const [type, count] of Object.entries(rec.byType)) {
			if (!Object.prototype.hasOwnProperty.call(mix, type)) continue;
			mix[type] += count;
		}
	}
	return mix;
}

export function engagementLeaders(store, from, to) {
	const byUser = new Map();
	for (const rec of rowsInRange(actionIndex(store), from, to)) {
		const core = rec.legacy + rec.expandedOnly;
		if (!byUser.has(rec.u)) byUser.set(rec.u, { user_id: rec.u, core_actions: 0, active_days: 0, mix: {} });
		const row = byUser.get(rec.u);
		row.core_actions += core;
		if (core > 0) row.active_days += 1;
		for (const [type, count] of Object.entries(rec.byType)) row.mix[type] = (row.mix[type] || 0) + count;
	}
	const users = new Map((store.users || []).map((u) => [u.id, u]));
	return [...byUser.values()]
		.map((rec) => {
			const u = users.get(rec.user_id);
			return {
				...rec,
				label: u?.label || `user ${rec.user_id}`,
				user_name: u?.userName || null,
				actions_per_active_day: pctRatio(rec.core_actions, rec.active_days)
			};
		})
		.sort((a, b) => b.core_actions - a.core_actions);
}

export function top2ActionShare(store, from, to) {
	const leaders = engagementLeaders(store, from, to);
	const total = leaders.reduce((s, l) => s + l.core_actions, 0);
	const top2 = (leaders[0]?.core_actions || 0) + (leaders[1]?.core_actions || 0);
	return { top2, total, share: pctRatio(top2, total) };
}

export function actionsPerActiveUser(store, from, to) {
	const active = actionActiveUsers(store, from, to);
	let volume = 0;
	for (const rec of rowsInRange(actionIndex(store), from, to)) volume += rec.legacy + rec.expandedOnly;
	return { volume, activeUsers: active.size, perActive: pctRatio(volume, active.size) };
}

/** Per-day actions ÷ action-active users. Uses the expanded definition and is not stacked. */
export function actionsPerActiveSeries(store, from, to) {
	return actionDauSeries(store, from, to).map((row) => ({
		day: row.day,
		per_active: pctRatio(row.volume, row.dau),
		volume: row.volume,
		active: row.dau
	}));
}

/* -------------------------------------------------------------- */
/* Weekday × hour traffic heatmap.                                */
/* -------------------------------------------------------------- */

/**
 * Weekday × hour presence grid over a range.
 * @param {"all"|"authed"|"anon"} [opts.series] Which visitors to count. Default "all".
 *   (Legacy: `authedOnly:true` still works and maps to "authed".)
 */
export function weekdayHourHeatmap(store, from, to, opts = {}) {
	const series = opts.series || (opts.authedOnly ? "authed" : "all");
	const grid = Array.from({ length: 7 }, () => new Array(24).fill(0));
	let max = 0;
	for (const r of visitDaysInRange(store, from, to)) {
		const dow = usEastDayOfWeek(r.day);
		for (let h = 0; h < 24; h++) {
			const authed = Number(r.hourlyAuthed?.[h]) || 0;
			const anon = Number(r.hourlyAnon?.[h]) || 0;
			const val = series === "authed" ? authed : series === "anon" ? anon : authed + anon;
			grid[dow][h] += val;
			if (grid[dow][h] > max) max = grid[dow][h];
		}
	}
	return { grid, max };
}

/* -------------------------------------------------------------- */
/* Funnel (share -> try) volume over a range.                     */
/* -------------------------------------------------------------- */

export function funnelTotals(store, from, to) {
	const rows = funnelDaysInRange(store, from, to);
	return rows.reduce(
		(acc, r) => ({
			shareViews: acc.shareViews + (Number(r.shareViews) || 0),
			tryRequests: acc.tryRequests + (Number(r.tryRequests) || 0),
			transitionedUsers: acc.transitionedUsers + (Number(r.transitionedUsers) || 0)
		}),
		{ shareViews: 0, tryRequests: 0, transitionedUsers: 0 }
	);
}

/* -------------------------------------------------------------- */
/* Feed engagement (ranked-feed impressions: dwell + click).      */
/* -------------------------------------------------------------- */

/** Zero-filled per-day feed-impression series over the range. */
export function feedImpressionSeries(store, from, to) {
	const byDay = new Map();
	for (const r of visitDaysInRange(store, from, to)) {
		const fi = r.feedImpressions;
		if (fi) byDay.set(r.day, fi);
	}
	return enumerateDays(from, to).map((day) => {
		const fi = byDay.get(day) || null;
		return {
			day,
			total: Number(fi?.total_impressions) || 0,
			dwell: Number(fi?.dwell_impressions) || 0,
			click: Number(fi?.click_impressions) || 0,
			impressors: Number(fi?.unique_impressors) || 0,
			creations: Number(fi?.unique_creations) || 0
		};
	});
}

/**
 * Range totals for feed impressions. Impressions sum over days; unique impressors
 * and creations are per-day dedup'd only (no cross-day identity in the store), so
 * they're reported as peak-day maxima, not true range-distinct counts.
 */
export function feedImpressionTotals(store, from, to) {
	let total = 0, dwell = 0, click = 0, maxImpressors = 0, maxCreations = 0, daysWithData = 0;
	for (const r of visitDaysInRange(store, from, to)) {
		const fi = r.feedImpressions;
		if (!fi) continue;
		daysWithData++;
		total += Number(fi.total_impressions) || 0;
		dwell += Number(fi.dwell_impressions) || 0;
		click += Number(fi.click_impressions) || 0;
		maxImpressors = Math.max(maxImpressors, Number(fi.unique_impressors) || 0);
		maxCreations = Math.max(maxCreations, Number(fi.unique_creations) || 0);
	}
	return {
		total,
		dwell,
		click,
		clickRate: pctRatio(click, total),
		peakImpressors: maxImpressors,
		peakCreations: maxCreations,
		daysWithData
	};
}

/* -------------------------------------------------------------- */
/* Related-grid ("click-next") browsing.                          */
/* -------------------------------------------------------------- */

/** Zero-filled per-day series of related-grid "paths touched" over the range. */
export function transitionPathsSeries(store, from, to) {
	const byDay = new Map((store.transitionsDaily || []).map((r) => [r.day, Number(r.paths) || 0]));
	return enumerateDays(from, to).map((day) => ({ day, paths: byDay.get(day) || 0 }));
}

/** Total related-grid paths touched in the range (sum of the daily proxy). */
export function transitionPathsTotal(store, from, to) {
	let n = 0;
	for (const r of store.transitionsDaily || []) if (inRange(r.day, from, to)) n += Number(r.paths) || 0;
	return n;
}

/** Top all-time related paths whose most recent click falls within the range. */
export function transitionTopInRange(store, from, to, limit = 15) {
	return (store.transitionsTop || [])
		.filter((r) => inRange(r.lastDay, from, to))
		.slice(0, limit);
}

/* -------------------------------------------------------------- */
/* Challenge participation.                                       */
/* -------------------------------------------------------------- */

/** Zero-filled per-day series of challenge submissions over the range. */
export function challengeSubmissionsSeries(store, from, to) {
	const byDay = new Map();
	for (const r of store.challengeSubs || []) if (inRange(r.d, from, to)) byDay.set(r.d, (byDay.get(r.d) || 0) + 1);
	return enumerateDays(from, to).map((day) => ({ day, submissions: byDay.get(day) || 0 }));
}

/**
 * Per-challenge participation for challenges active in the range (submission
 * window intersects [from,to]). Counts recomputed from per-user rows, so ignore
 * filtering already applied upstream via the filtered store. Votes are dateless,
 * so a challenge's vote totals are lifetime (not range-clipped).
 */
export function challengesInRange(store, from, to) {
	const subsByChallenge = new Map();
	for (const s of store.challengeSubs || []) {
		if (!subsByChallenge.has(s.c)) subsByChallenge.set(s.c, []);
		subsByChallenge.get(s.c).push(s);
	}
	const votesByChallenge = new Map();
	for (const v of store.challengeVotes || []) {
		if (!votesByChallenge.has(v.c)) votesByChallenge.set(v.c, []);
		votesByChallenge.get(v.c).push(v);
	}
	const out = [];
	for (const ch of store.challenges || []) {
		const start = ch.subStartDay || null;
		const end = ch.voteEndDay || ch.subEndDay || ch.subStartDay || null;
		// Keep if the challenge window intersects the range, or (no schedule) if it
		// has any submission in range.
		const subs = subsByChallenge.get(ch.id) || [];
		const inWindow = start && end ? start <= to && end >= from : subs.some((s) => inRange(s.d, from, to));
		if (!inWindow) continue;
		const votes = votesByChallenge.get(ch.id) || [];
		const uniqueSubmitters = new Set(subs.map((s) => s.u)).size;
		const uniqueVoters = new Set(votes.map((v) => v.u)).size;
		out.push({
			...ch,
			submissions: subs.length,
			uniqueSubmitters,
			totalVotes: votes.length,
			uniqueVoters,
			submitterRate: ch.memberCount ? pctRatio(uniqueSubmitters, ch.memberCount) : null,
			voterRate: ch.memberCount ? pctRatio(uniqueVoters, ch.memberCount) : null
		});
	}
	return out.sort((a, b) => String(b.subStartDay || "").localeCompare(String(a.subStartDay || "")));
}

/* -------------------------------------------------------------- */
/* Chart builders — return SVG strings.                           */
/* -------------------------------------------------------------- */

const escSvg = (s) =>
	String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// Chart viewBox geometry. Aspect (~1.73:1) is tuned to the half-width grid-2
// container so the SVG fills CHART_RENDER_H with no letterbox on desktop.
const CHART_W = 1040;
const CHART_H = 600;
const CHART_PAD = 44;
const CHART_FONT = 16;
const CHART_RENDER_H = 320;

function hexRgb(hex) {
	const raw = String(hex || "").replace("#", "");
	const full = raw.length === 3 ? raw.split("").map((c) => c + c).join("") : raw;
	const n = Number.parseInt(full, 16);
	if (!Number.isFinite(n) || full.length !== 6) return { r: 15, g: 118, b: 110 };
	return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function rgba(hex, alpha) {
	const { r, g, b } = hexRgb(hex);
	return `rgba(${r},${g},${b},${alpha})`;
}

function bucketContainsDay(label, day, granularity) {
	if (!label || !day) return false;
	if (granularity === "week") return label <= day && shiftDayKey(label, 6) >= day;
	if (granularity === "month") return String(day).startsWith(String(label));
	return label === day;
}

/**
 * Stacked area: legacy base plus the additional band for the whole series.
 * The vertical marker marks the definition change when that day falls in the chart.
 */
export function stackedArea(rows, opts = {}) {
	const {
		legacyKey = "legacy",
		additionalKey = "additional",
		labelKey = "day",
		color = "#0f766e",
		showTrend = false,
		trendColor = "#ef4444",
		markerDay = null,
		markerLabel = "Definition expanded",
		granularity = "day"
	} = opts;
	const w = CHART_W;
	const plotH = CHART_H;
	const legendH = 36;
	const h = plotH + legendH;
	const p = CHART_PAD;
	if (!rows || !rows.length) return '<p class="small">No data.</p>';

	const points = rows.map((row) => {
		const legacy = Number(row[legacyKey]) || 0;
		const raw = row[additionalKey];
		const measured = raw != null && raw !== "";
		const additional = measured ? Number(raw) || 0 : null;
		return {
			label: row[labelKey],
			legacy,
			additional,
			total: legacy + (additional || 0)
		};
	});
	const maxY = Math.max(...points.map((pt) => pt.total), 1);
	const x = (i) => p + ((w - p * 2) * i) / Math.max(points.length - 1, 1);
	const y = (v) => plotH - p - ((plotH - p * 2) * v) / maxY;
	const xs = points.map((_, i) => x(i));
	const area = (from, to, topOf, bottomOf) => {
		const top = [];
		const bot = [];
		for (let i = from; i <= to; i++) top.push(`${xs[i].toFixed(1)},${y(topOf(points[i])).toFixed(1)}`);
		for (let i = to; i >= from; i--) bot.push(`${xs[i].toFixed(1)},${y(bottomOf(points[i])).toFixed(1)}`);
		return `M${top.join(" L")} L${bot.join(" L")} Z`;
	};

	const baseFill = rgba(color, 0.5);
	const extraFill = rgba(color, 0.16);
	const baseArea = area(0, points.length - 1, (pt) => pt.legacy, () => 0);
	let extraArea = "";
	let run = null;
	const closeRun = (end) => {
		if (run == null) return;
		extraArea += area(run, end, (pt) => pt.total, (pt) => pt.legacy);
		run = null;
	};
	points.forEach((pt, i) => {
		if (pt.additional != null && run == null) run = i;
		if (pt.additional == null) closeRun(i - 1);
	});
	closeRun(points.length - 1);

	const totalLine = points.map((pt, i) => `${x(i).toFixed(1)},${y(pt.total).toFixed(1)}`).join(" ");

	let trendHtml = "";
	if (showTrend && points.length >= 2) {
		const lr = linearRegression(points.map((pt) => pt.total));
		const y0 = lr.intercept;
		const yN = lr.intercept + lr.slope * (points.length - 1);
		const slopeText = lr.slope > 0 ? `+${lr.slope.toFixed(3)}` : lr.slope.toFixed(3);
		trendHtml = `<line x1="${x(0).toFixed(1)}" y1="${y(y0).toFixed(1)}" x2="${x(points.length - 1).toFixed(1)}" y2="${y(yN).toFixed(1)}" stroke="${trendColor}" stroke-width="2" stroke-dasharray="6 5"><title>slope ${slopeText}/period</title></line>`;
	}

	let markerAt = -1;
	points.forEach((pt, i) => {
		if (markerAt >= 0) return;
		if (bucketContainsDay(String(pt.label ?? ""), markerDay, granularity)) markerAt = i;
	});
	let markerHtml = "";
	if (markerAt >= 0) {
		const mx = x(markerAt).toFixed(1);
		const anchor = markerAt > points.length * 0.72 ? "end" : markerAt < points.length * 0.28 ? "start" : "middle";
		const tx = anchor === "end" ? Number(mx) - 6 : anchor === "start" ? Number(mx) + 6 : mx;
		markerHtml = `<line x1="${mx}" y1="${p}" x2="${mx}" y2="${plotH - p}" stroke="#64748b" stroke-width="2" stroke-dasharray="3 6"><title>${escSvg(markerLabel)}</title></line><text x="${tx}" y="${p + 16}" text-anchor="${anchor}" font-size="13" fill="#64748b">${escSvg(markerLabel)}</text>`;
	}

	const legendY = plotH + 22;
	const legend = `<rect x="${p}" y="${legendY - 10}" width="14" height="10" fill="${baseFill}"/><text x="${p + 20}" y="${legendY}" font-size="13" fill="#64748b">Legacy</text><rect x="${p + 88}" y="${legendY - 10}" width="14" height="10" fill="${extraFill}"/><text x="${p + 108}" y="${legendY}" font-size="13" fill="#64748b">Additional</text>`;

	return `<svg viewBox="0 0 ${w} ${h}" width="100%" height="${CHART_RENDER_H}" preserveAspectRatio="xMidYMid meet" aria-label="Stacked ${escSvg(labelKey)}">
		<line x1="${p}" y1="${plotH - p}" x2="${w - p}" y2="${plotH - p}" stroke="#e2e8f0"/>
		<line x1="${p}" y1="${p}" x2="${p}" y2="${plotH - p}" stroke="#e2e8f0"/>
		<path d="${baseArea}" fill="${baseFill}"/>
		<path d="${extraArea}" fill="${extraFill}"/>
		<polyline fill="none" stroke="${color}" stroke-width="1.25" points="${totalLine}"/>
		${trendHtml}
		${markerHtml}
		<text x="${p}" y="${plotH - 12}" font-size="${CHART_FONT}" fill="#64748b">${escSvg(points[0].label)}</text>
		<text x="${w - p}" y="${plotH - 12}" text-anchor="end" font-size="${CHART_FONT}" fill="#64748b">${escSvg(points[points.length - 1].label)}</text>
		<text x="${p}" y="${p - 10}" font-size="${CHART_FONT}" fill="#64748b">max ${maxY}</text>
		${legend}
	</svg>`;
}

export function sparkline(rows, valueKey, labelKey, color = "#0f766e", opts = {}) {
	const { showTrend = false, trendColor = "#ef4444", markerDay = null, markerLabel = "Rollout" } = opts;
	const w = CHART_W, h = CHART_H, p = CHART_PAD;
	if (!rows || !rows.length) return '<p class="small">No data.</p>';
	const values = rows.map((r) => Number(r[valueKey]) || 0);
	const minY = Math.min(...values, 0);
	const maxY = Math.max(...values, 1);
	const range = Math.max(maxY - minY, 1);
	const x = (i) => p + ((w - p * 2) * i) / Math.max(rows.length - 1, 1);
	const y = (v) => h - p - ((h - p * 2) * (v - minY)) / range;
	const points = rows.map((r, i) => `${x(i).toFixed(1)},${y(Number(r[valueKey]) || 0).toFixed(1)}`).join(" ");
	let trendHtml = "";
	if (showTrend) {
		const lr = linearRegression(values);
		const y0 = lr.intercept;
		const yN = lr.intercept + lr.slope * Math.max(rows.length - 1, 0);
		const slopeText = lr.slope > 0 ? `+${lr.slope.toFixed(3)}` : lr.slope.toFixed(3);
		trendHtml = `<line x1="${x(0).toFixed(1)}" y1="${y(y0).toFixed(1)}" x2="${x(rows.length - 1).toFixed(1)}" y2="${y(yN).toFixed(1)}" stroke="${trendColor}" stroke-width="2" stroke-dasharray="6 5"><title>slope ${slopeText}/period</title></line>`;
	}
	let markerHtml = "";
	if (markerDay) {
		const markerIndex = rows.findIndex((r) => String(r[labelKey] ?? "") === String(markerDay));
		if (markerIndex >= 0) {
			const markerX = x(markerIndex).toFixed(1);
			markerHtml = `<line x1="${markerX}" y1="${p}" x2="${markerX}" y2="${h - p}" stroke="#64748b" stroke-width="2" stroke-dasharray="3 6"><title>${escSvg(markerLabel)}</title></line>`;
		}
	}
	return `<svg viewBox="0 0 ${w} ${h}" width="100%" height="${CHART_RENDER_H}" preserveAspectRatio="xMidYMid meet" aria-label="${escSvg(valueKey)} trend">
		<line x1="${p}" y1="${h - p}" x2="${w - p}" y2="${h - p}" stroke="#e2e8f0"/>
		<line x1="${p}" y1="${p}" x2="${p}" y2="${h - p}" stroke="#e2e8f0"/>
		${trendHtml}
		${markerHtml}
		<polyline fill="none" stroke="${color}" stroke-width="1.25" points="${points}"/>
		<text x="${p}" y="${h - 12}" font-size="${CHART_FONT}" fill="#64748b">${escSvg(rows[0][labelKey])}</text>
		<text x="${w - p}" y="${h - 12}" text-anchor="end" font-size="${CHART_FONT}" fill="#64748b">${escSvg(rows[rows.length - 1][labelKey])}</text>
		<text x="${p}" y="${p - 10}" font-size="${CHART_FONT}" fill="#64748b">max ${maxY}</text>
	</svg>`;
}

export function barChart(rows, valueKey, labelKey, color = "#2563eb") {
	const w = CHART_W, h = CHART_H, p = CHART_PAD;
	if (!rows || !rows.length) return '<p class="small">No data.</p>';
	const values = rows.map((r) => Number(r[valueKey]) || 0);
	const maxY = Math.max(...values, 1);
	const colW = (w - p * 2) / rows.length;
	const bw = Math.max(2, colW * 0.8);
	const bars = rows
		.map((r, i) => {
			const v = Number(r[valueKey]) || 0;
			const bh = (h - p * 2) * (v / maxY);
			const bx = p + i * colW + (colW - bw) / 2;
			const by = h - p - bh;
			return `<rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" fill="${color}"><title>${escSvg(r[labelKey])}: ${v}</title></rect>`;
		})
		.join("");
	return `<svg viewBox="0 0 ${w} ${h}" width="100%" height="${CHART_RENDER_H}" preserveAspectRatio="xMidYMid meet" aria-label="${escSvg(valueKey)} bars">
		<line x1="${p}" y1="${h - p}" x2="${w - p}" y2="${h - p}" stroke="#e2e8f0"/>
		<line x1="${p}" y1="${p}" x2="${p}" y2="${h - p}" stroke="#e2e8f0"/>
		${bars}
		<text x="${p}" y="${h - 12}" font-size="${CHART_FONT}" fill="#64748b">${escSvg(rows[0][labelKey])}</text>
		<text x="${w - p}" y="${h - 12}" text-anchor="end" font-size="${CHART_FONT}" fill="#64748b">${escSvg(rows[rows.length - 1][labelKey])}</text>
		<text x="${p}" y="${p - 10}" font-size="${CHART_FONT}" fill="#64748b">max ${maxY}</text>
	</svg>`;
}

const DOW_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function heatmapSvg(data, opts = {}) {
	const { grid, max } = data || {};
	const { label = "Weekday × hour", rgb = "15,118,110" } = opts;
	if (!grid || !max) return '<p class="small">No data.</p>';
	const cell = 34, rowH = 26, padL = 44, padT = 20;
	const w = padL + 24 * cell + 8;
	const h = padT + 7 * rowH + 24;
	const cells = [];
	for (let d = 0; d < 7; d++) {
		for (let hr = 0; hr < 24; hr++) {
			const v = grid[d][hr];
			const t = max ? v / max : 0;
			const fill = v ? `rgba(${rgb},${(0.12 + 0.88 * t).toFixed(3)})` : "#f1f5f9";
			cells.push(
				`<rect x="${padL + hr * cell}" y="${padT + d * rowH}" width="${cell - 2}" height="${rowH - 2}" fill="${fill}"><title>${DOW_LABELS[d]} ${hr}:00 — ${v}</title></rect>`
			);
		}
	}
	const dowLabels = DOW_LABELS.map(
		(l, d) => `<text x="${padL - 6}" y="${padT + d * rowH + rowH / 2 + 3}" text-anchor="end" font-size="10" fill="#64748b">${l}</text>`
	).join("");
	const hourLabels = Array.from({ length: 24 }, (_, hr) =>
		hr % 3 === 0 ? `<text x="${padL + hr * cell + cell / 2}" y="${padT + 7 * rowH + 14}" text-anchor="middle" font-size="9" fill="#64748b">${hr}</text>` : ""
	).join("");
	return `<svg viewBox="0 0 ${w} ${h}" width="100%" aria-label="${escSvg(label)}">
		${cells.join("")}
		${dowLabels}
		${hourLabels}
	</svg>`;
}

/** Simple 24-slot hour bar chart from a length-24 count array. */
export function hourBars(counts, color = "#0f766e", label = "By hour") {
	const rows = (counts || []).map((v, hr) => ({ hr, label: `${hr}:00`, v: Number(v) || 0 }));
	return barChart(rows, "v", "label", color);
}

/** Grey bands on the anonymous hour bars. Order is bottom to top. */
export const ANON_BAR_BANDS = [
	{ id: "unknown", label: "Unknown", color: "#94a3b8" },
	{ id: "ours", label: "Our hosts", color: "#64748b" },
	{ id: "other", label: "Probe / other", color: "#334155" }
];

const OUR_ANON_HOSTS = new Set([
	"parascene.com",
	"www.parascene.com",
	"api.parascene.com",
	"sh.parascene.com",
	"cdn.parascene.com",
	"beta.parascene.com",
	"beta-api.parascene.com",
	"beta-sh.parascene.com",
	"beta-cdn.parascene.com"
]);

function isAnonProbePath(path) {
	const value = String(path || "").split("?")[0].toLowerCase();
	if (!value) return false;
	return /(?:^|\/)(?:\.env(?:\.|$|\b)|\.git(?:\/|$)|\.svn(?:\/|$)|\.git-credentials|wp-admin(?:\/|$)|wp-login\.php|phpinfo\.php)/.test(value);
}

/**
 * One anonymous visitor's band from the first hit we stored.
 * No host and no probe path → unknown. Our hostname → ours. Anything else → other.
 * @param {{ host?: string, path?: string }} visitor
 * @returns {"unknown"|"ours"|"other"}
 */
export function anonBarBand(visitor) {
	const host = String(visitor?.host || "").trim().toLowerCase().split(":")[0];
	const path = String(visitor?.path || "").split("?")[0].trim();
	if (isAnonProbePath(path) || (host && !OUR_ANON_HOSTS.has(host))) return "other";
	if (host && OUR_ANON_HOSTS.has(host)) return "ours";
	return "unknown";
}

/** Stacked grey bands for the 24 anonymous hours, with a key. */
export function hourBandBars(bandsByHour, label = "Anonymous by hour") {
	const w = CHART_W;
	const plotH = CHART_H;
	const legendH = 36;
	const h = plotH + legendH;
	const p = CHART_PAD;
	const rows = (bandsByHour || []).map((band) => ({
		unknown: Number(band?.unknown) || 0,
		ours: Number(band?.ours) || 0,
		other: Number(band?.other) || 0
	}));
	if (!rows.length) return '<p class="small">No data.</p>';
	const totals = rows.map((band) => band.unknown + band.ours + band.other);
	const maxY = Math.max(...totals, 1);
	const colW = (w - p * 2) / rows.length;
	const bw = Math.max(2, colW * 0.8);
	const plotBottom = plotH - p;
	const plotInner = plotH - p * 2;
	const bars = rows.map((band, i) => {
		const bx = p + i * colW + (colW - bw) / 2;
		let stacked = 0;
		return ANON_BAR_BANDS.map((series) => {
			const v = band[series.id];
			const yTop = plotBottom - plotInner * ((stacked + v) / maxY);
			const bh = plotInner * (v / maxY);
			stacked += v;
			if (v <= 0) return "";
			const title = `${i}:00 ${series.label}: ${v}`;
			return `<rect x="${bx.toFixed(1)}" y="${yTop.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" fill="${series.color}"><title>${escSvg(title)}</title></rect>`;
		}).join("");
	}).join("");
	const legend = ANON_BAR_BANDS.map((series, i) => {
		const x = p + i * 220;
		const y = plotH + 16;
		return `<rect x="${x}" y="${y}" width="14" height="10" fill="${series.color}"/><text x="${x + 20}" y="${y + 10}" font-size="13" fill="#64748b">${escSvg(series.label)}</text>`;
	}).join("");
	return `<svg viewBox="0 0 ${w} ${h}" width="100%" height="${CHART_RENDER_H}" preserveAspectRatio="xMidYMid meet" aria-label="${escSvg(label)}">
		<line x1="${p}" y1="${plotBottom}" x2="${w - p}" y2="${plotBottom}" stroke="#e2e8f0"/>
		<line x1="${p}" y1="${p}" x2="${p}" y2="${plotBottom}" stroke="#e2e8f0"/>
		${bars}
		<text x="${p}" y="${plotH - 12}" font-size="${CHART_FONT}" fill="#64748b">0:00</text>
		<text x="${w - p}" y="${plotH - 12}" text-anchor="end" font-size="${CHART_FONT}" fill="#64748b">23:00</text>
		<text x="${p}" y="${p - 10}" font-size="${CHART_FONT}" fill="#64748b">max ${maxY}</text>
		${legend}
	</svg>`;
}
