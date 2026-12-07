import test from "node:test";
import assert from "node:assert/strict";
import {
	ACTION_DEFINITION_EFFECTIVE_DAY,
	CHALLENGE_VOTE_VERSIONS_KEY,
	actionDauSeries,
	actionMix,
	actionVolumeSeries,
	actionsPerActiveSeries,
	challengeVoteEventsFromReactions,
	chatMessageCountsAsChat,
	monthlyActiveSeries,
	shiftDayKey,
	stackedArea,
	usEastDayKey,
	weeklyActiveSeries
} from "../scripts/analytics/overview/metrics.js";

const EFFECTIVE = ACTION_DEFINITION_EFFECTIVE_DAY;
const BEFORE = shiftDayKey(EFFECTIVE, -1);

function store(overrides = {}) {
	return {
		meta: {
			actionDefinition: {
				effectiveDay: EFFECTIVE,
				chatExcludesSubmissions: true
			}
		},
		users: [],
		userDay: [],
		challengeSubs: [],
		challengeVoteEvents: [],
		...overrides
	};
}

test("chat classification drops submissions, system events, and the finance ledger", () => {
	assert.equal(chatMessageCountsAsChat({ body: "hello" }), true);
	assert.equal(chatMessageCountsAsChat({ body: JSON.stringify({ kind: "challenge_config", challenge_id: "c" }) }), true);
	assert.equal(chatMessageCountsAsChat({ body: JSON.stringify({ kind: "challenge_submission", challenge_id: "c" }) }), false);
	assert.equal(chatMessageCountsAsChat({ body: "note", meta: { finance_ledger: "finance_ledger_v1" } }), false);
	assert.equal(chatMessageCountsAsChat({ body: "invited", meta: { system_event: { kind: "channel_invite_sent" } } }), false);
	assert.equal(chatMessageCountsAsChat({ body: "{not json" }), true);
});

test("dated challenge votes are idempotent and skip withdrawn or untimed scores", () => {
	const at = Date.parse(`${EFFECTIVE}T17:00:00.000Z`);
	const reactions = {
		[CHALLENGE_VOTE_VERSIONS_KEY]: {
			9: { at, id: "a", score: 8 },
			10: { at, id: "b", score: 0 },
			11: { id: "c", score: 4 }
		}
	};
	const once = challengeVoteEventsFromReactions(reactions, { challengeId: "c1", submitterId: 3 });
	const twice = challengeVoteEventsFromReactions(reactions, { challengeId: "c1", submitterId: 3 });
	assert.deepEqual(twice, once);
	assert.equal(once.length, 1);
	assert.equal(once[0].u, 9);
	assert.equal(once[0].d, usEastDayKey(new Date(at)));
	assert.equal(once[0].c, "c1");
	assert.equal(once[0].to, 3);
});

test("earlier chat and follows count in the additional band", () => {
	const data = store({
		userDay: [
			{ u: 1, d: BEFORE, c: { creation: 1, chat: 4, follows: 2, mutations: 3, session: 9 } },
			{ u: 2, d: BEFORE, c: { chat: 6 } }
		]
	});
	const [day] = actionDauSeries(data, BEFORE, BEFORE);
	assert.equal(day.legacy, 1);
	assert.equal(day.additional, 1);
	assert.equal(day.dau, 2);
	assert.equal(day.legacyVolume, 1);
	assert.equal(day.additionalVolume, 12);
	assert.equal(day.volume, 13);
	const mix = actionMix(data, BEFORE, BEFORE);
	assert.equal(mix.chat, 10);
	assert.equal(mix.follows, 2);
	assert.equal(mix.creation, 1);
});

test("expanded users and volume stack without counting a legacy user twice", () => {
	const data = store({
		userDay: [
			{ u: 1, d: EFFECTIVE, c: { like: 1, chat: 3 } },
			{ u: 2, d: EFFECTIVE, c: { chat: 2, follows: 1 } },
			{ u: 3, d: EFFECTIVE, c: { session: 4, mutations: 2 } }
		],
		challengeSubs: [{ u: 2, d: EFFECTIVE, c: "spring" }],
		challengeVoteEvents: [{ u: 4, d: EFFECTIVE, c: "spring", to: 8 }]
	});
	const [day] = actionDauSeries(data, EFFECTIVE, EFFECTIVE);
	assert.equal(day.legacy, 1);
	assert.equal(day.additional, 2);
	assert.equal(day.dau, 3);
	assert.equal(day.legacyVolume, 1);
	assert.equal(day.additionalVolume, 3 + 2 + 1 + 1 + 1);
	assert.equal(day.volume, day.legacyVolume + day.additionalVolume);
	const [volume] = actionVolumeSeries(data, EFFECTIVE, EFFECTIVE);
	assert.equal(volume.legacy + volume.additional, volume.volume);
	const rate = actionsPerActiveSeries(data, EFFECTIVE, EFFECTIVE)[0];
	assert.equal(rate.per_active, rate.volume / rate.active);
	assert.equal(rate.additional, undefined);
});

test("submission messages are not added on top of chat until the refresh splits them", () => {
	const split = store({
		userDay: [{ u: 1, d: EFFECTIVE, c: { chat: 1 } }],
		challengeSubs: [{ u: 1, d: EFFECTIVE, c: "spring" }]
	});
	assert.equal(actionVolumeSeries(split, EFFECTIVE, EFFECTIVE)[0].additional, 2);

	const combined = store({
		meta: { actionDefinition: { effectiveDay: EFFECTIVE } },
		userDay: [{ u: 1, d: EFFECTIVE, c: { chat: 2 } }],
		challengeSubs: [{ u: 1, d: EFFECTIVE, c: "spring" }]
	});
	assert.equal(actionVolumeSeries(combined, EFFECTIVE, EFFECTIVE)[0].additional, 2);
	assert.equal(actionMix(combined, EFFECTIVE, EFFECTIVE).chat, 1);
	assert.equal(actionMix(combined, EFFECTIVE, EFFECTIVE).challenge_submission, 1);
	assert.equal(actionMix(split, EFFECTIVE, EFFECTIVE).challenge_submission, 1);
});

test("a rolling week keeps a legacy user in the base and still counts earlier chat", () => {
	const weekStart = shiftDayKey(EFFECTIVE, -1);
	const data = store({
		userDay: [
			{ u: 1, d: BEFORE, c: { creation: 1 } },
			{ u: 1, d: EFFECTIVE, c: { chat: 2 } },
			{ u: 2, d: EFFECTIVE, c: { follows: 1 } },
			{ u: 2, d: shiftDayKey(EFFECTIVE, 1), c: { chat: 1 } },
			{ u: 3, d: BEFORE, c: { chat: 5 } }
		]
	});
	const week = weeklyActiveSeries(data, weekStart, shiftDayKey(EFFECTIVE, 1)).find((row) => row.week === weekStart);
	assert.ok(week);
	assert.equal(week.legacy, 1);
	assert.equal(week.additional, 2);
	assert.equal(week.wau, 3);
	assert.equal(week.additionalVolume, 9);
	assert.equal(week.legacyVolume, 1);
});

test("a saved vote counts on its own earlier day", () => {
	const early = shiftDayKey(EFFECTIVE, -40);
	const earlyAt = Date.parse(`${early}T17:00:00.000Z`);
	const data = store({
		userDay: [{ u: 1, d: early, c: { publish: 1, chat: 2 } }],
		challengeVoteEvents: challengeVoteEventsFromReactions(
			{ [CHALLENGE_VOTE_VERSIONS_KEY]: { 6: { at: earlyAt, id: "old", score: 5 } } },
			{ challengeId: "old", submitterId: 1 }
		)
	});
	const months = monthlyActiveSeries(data, early, EFFECTIVE);
	const earlyMonth = months.find((row) => row.month === early.slice(0, 7));
	assert.equal(earlyMonth.legacy, 1);
	assert.equal(earlyMonth.additional, 1);
	assert.equal(earlyMonth.mau, 2);
	assert.equal(earlyMonth.additionalVolume, 3);
});

test("the definition marker is drawn on the transition and omitted outside it", () => {
	const data = store({
		userDay: [
			{ u: 1, d: BEFORE, c: { creation: 1 } },
			{ u: 2, d: EFFECTIVE, c: { chat: 1 } }
		]
	});
	const spanning = actionDauSeries(data, shiftDayKey(EFFECTIVE, -2), shiftDayKey(EFFECTIVE, 1));
	const svg = stackedArea(spanning, { markerDay: EFFECTIVE, granularity: "day", labelKey: "day" });
	assert.match(svg, /Definition expanded/);
	assert.match(svg, />Legacy</);
	assert.match(svg, />Additional</);
	assert.ok((svg.match(/<path /g) || []).length >= 2);

	const before = actionDauSeries(data, shiftDayKey(EFFECTIVE, -4), BEFORE);
	const beforeSvg = stackedArea(before, { markerDay: EFFECTIVE, granularity: "day", labelKey: "day" });
	assert.doesNotMatch(beforeSvg, /Definition expanded/);
	assert.equal(before.every((row) => Number.isFinite(row.additional)), true);

	const after = actionDauSeries(data, EFFECTIVE, shiftDayKey(EFFECTIVE, 1));
	const afterSvg = stackedArea(after, { markerDay: EFFECTIVE, granularity: "day", labelKey: "day" });
	assert.match(afterSvg, /Definition expanded/);

	const later = actionDauSeries(data, shiftDayKey(EFFECTIVE, 1), shiftDayKey(EFFECTIVE, 3));
	const laterSvg = stackedArea(later, { markerDay: EFFECTIVE, granularity: "day", labelKey: "day" });
	assert.doesNotMatch(laterSvg, /Definition expanded/);
});
