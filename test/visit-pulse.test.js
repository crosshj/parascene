import test from 'node:test';
import assert from 'node:assert/strict';
import { createVisitPulseMiddleware } from '../server/routes/middleware/visitPulse.js';
import { anonymousPulseContext, buildSnapshotFromVisitors, latestAuthedVisitsFromRedis, latestVisitsFromPulseDays } from '../server/services/feed/visitPulse.js';
import { msUntilNextVisitPulseFlush, recoverableUsEastDayKeys, runVisitPulseFlush } from '../server/services/feed/visitPulseFlush.js';

function tick() {
	return new Promise((resolve) => setImmediate(resolve));
}

test('visit pulse records authed and anonymous visitors and skips static and polls', async () => {
	const seen = [];
	let nowMs = 1_000_000;
	const middleware = createVisitPulseMiddleware({
		recordPulse: async (key, at, day) => { seen.push({ key, at, day }); },
		dayKeyFor: () => '2026-11-18',
		now: () => nowMs
	});
	const next = () => {};
	middleware({ method: 'GET', path: '/api/feed', auth: { userId: 9 }, cookies: {} }, {}, next);
	middleware({ method: 'GET', path: '/app.js', auth: { userId: 9 } }, {}, next);
	middleware({ method: 'GET', path: '/api/notifications/unread-count', auth: { userId: 9 } }, {}, next);
	middleware({ method: 'GET', path: '/', clientId: 'cid-1' }, {}, next);
	await tick();
	assert.deepEqual(seen, [
		{ key: 'u:9', at: nowMs, day: '2026-11-18' },
		{ key: 'v:cid-1', at: nowMs, day: '2026-11-18' }
	]);
	middleware({ method: 'GET', path: '/api/creations/1', auth: { userId: 9 } }, {}, next);
	await tick();
	assert.equal(seen.length, 2);
	nowMs += 60_000;
	middleware({ method: 'GET', path: '/api/creations/1', auth: { userId: 9 } }, {}, next);
	await tick();
	assert.equal(seen.length, 3);
	assert.equal(seen[2].key, 'u:9');
});

test('anonymous pulse context keeps host, path, and user agent and drops the query', () => {
	const context = anonymousPulseContext({
		path: '/wp-admin',
		originalUrl: '/wp-admin?token=secret',
		hostname: 'www.parascene.com',
		get(name) { return name === 'user-agent' ? 'curl/8.7.1' : ''; }
	});
	assert.deepEqual(context, {
		path: '/wp-admin',
		host: 'www.parascene.com',
		user_agent: 'curl/8.7.1'
	});
});

test('anonymous visit records the request line and a logged-in visit does not', async () => {
	const seen = [];
	const middleware = createVisitPulseMiddleware({
		recordPulse: async (key, at, day, context) => { seen.push({ key, at, day, context }); },
		dayKeyFor: () => '2026-12-10',
		now: () => 1_000_000
	});
	const next = () => {};
	middleware({
		method: 'GET',
		path: '/.env',
		hostname: 'sh.parascene.com',
		clientId: 'cid-9',
		get(name) { return name === 'user-agent' ? 'curl/8.7.1' : ''; }
	}, {}, next);
	middleware({
		method: 'GET',
		path: '/api/feed',
		hostname: 'www.parascene.com',
		auth: { userId: 4 },
		get() { return 'Mozilla'; }
	}, {}, next);
	await tick();
	assert.equal(seen[0].key, 'v:cid-9');
	assert.deepEqual(seen[0].context, {
		path: '/.env',
		host: 'sh.parascene.com',
		user_agent: 'curl/8.7.1'
	});
	assert.equal(seen[1].key, 'u:4');
	assert.equal(seen[1].context, null);
	const snapshot = buildSnapshotFromVisitors('2026-12-10', [
		{ visitor_key: 'v:cid-9', hits: 1, ranges: [], ...seen[0].context },
		{ visitor_key: 'u:4', hits: 1, ranges: [], host: 'www.parascene.com', path: '/api/feed', user_agent: 'Mozilla' }
	]);
	assert.equal(snapshot.details.visitors[0].host, 'sh.parascene.com');
	assert.equal(snapshot.details.visitors[0].path, '/.env');
	assert.equal(snapshot.details.visitors[0].user_agent, 'curl/8.7.1');
	assert.equal(snapshot.details.visitors[1].path, undefined);
	assert.equal(snapshot.details.visitors[1].user_agent, undefined);
});

test('flush keeps stored visits when Redis visits are empty and still writes feed impressions', async () => {
	let saved = null;
	const queries = {
		selectVisitPulseDay: { get: async () => ({ day: '2026-11-17', unique_visitors: 4, authed_visitors: 1, anon_visitors: 3, total_hits: 8, total_active_blocks: 2, details: { visitors: [{ visitor_key: 'u:1' }] } }) },
		upsertVisitPulseDay: { run: async (row) => { saved = row; } }
	};
	const result = await runVisitPulseFlush({
		args: { day: '2026-11-17' },
		queries,
		loadVisit: async () => ({ day: '2026-11-17', unique_visitors: 0, authed_visitors: 0, anon_visitors: 0, total_hits: 0, total_active_blocks: 0, details: { visitors: [] } }),
		loadFeed: async () => ({ unique_impressors: 6, total_impressions: 20, dwell_impressions: 15, click_impressions: 5 }),
		loadLanding: async () => null
	});
	assert.equal(result.ok, true);
	assert.equal(result.preserved_visits, true);
	assert.equal(saved.unique_visitors, 4);
	assert.equal(saved.details.feed_impressions.unique_impressors, 6);
	assert.deepEqual(saved.details.visitors, [{ visitor_key: 'u:1' }]);
});

test('flush skips a day whose Redis window has expired and whose feed keys are gone', async () => {
	let writes = 0;
	const result = await runVisitPulseFlush({
		args: { day: '2026-11-10' },
		queries: {
			selectVisitPulseDay: { get: async () => ({ unique_visitors: 12, details: {} }) },
			upsertVisitPulseDay: { run: async () => { writes += 1; } }
		},
		loadVisit: async () => ({ unique_visitors: 0, details: {} }),
		loadFeed: async () => ({ unique_impressors: 0 }),
		loadLanding: async () => null
	});
	assert.equal(result.skipped, true);
	assert.equal(writes, 0);
});

test('boot catch-up covers the three US East days still inside the Redis TTL', () => {
	assert.deepEqual(
		recoverableUsEastDayKeys(3, new Date(Date.UTC(2026, 10, 18, 15, 0, 0))),
		['2026-11-17', '2026-11-16', '2026-11-15']
	);
});

test('nightly flush is 05:10 UTC', () => {
	const before = msUntilNextVisitPulseFlush(new Date(Date.UTC(2026, 10, 18, 5, 9, 0)));
	const after = msUntilNextVisitPulseFlush(new Date(Date.UTC(2026, 10, 18, 5, 11, 0)));
	assert.equal(before, 60_000);
	assert.equal(after, 24 * 60 * 60 * 1000 - 60_000);
});

test('flushed visit days keep the latest signed-in visit', () => {
	const latest = latestVisitsFromPulseDays([
		{ details: { visitors: [{ user_id: 210, ranges: [['2026-12-08T01:00:00.000Z', '2026-12-08T02:00:00.000Z']] }] } },
		{ details: '{"visitors":[{"user_id":210,"ranges":[["2026-12-10T18:44:16.085Z","2026-12-10T21:32:45.515Z"]]},{"user_id":0,"last_seen":"2026-12-10T22:00:00.000Z"}]}' }
	]);
	assert.equal(latest.get(210), '2026-12-10T21:32:45.515Z');
	assert.equal(latest.has(0), false);
});

test('live pulse hashes keep the later last_seen per user', async () => {
	const redis = {
		async scan(_cursor, options) {
			if (String(options.match).includes('2026-12-10')) {
				return ['0', ['pulse:day:2026-12-10:u:210', 'pulse:day:2026-12-10:u:4']];
			}
			return ['0', ['pulse:day:2026-12-09:u:210']];
		},
		pipeline() {
			const keys = [];
			return {
				hget(key) { keys.push(key); },
				async exec() {
					return keys.map((key) => key.includes('2026-12-09')
						? { result: '2026-12-10T00:11:07.787Z' }
						: (key.endsWith(':210') ? '2026-12-10T21:32:45.515Z' : '2026-12-06T01:39:19.843Z'));
				}
			};
		}
	};
	const latest = await latestAuthedVisitsFromRedis(redis, ['2026-12-10', '2026-12-09']);
	assert.equal(latest.get(210), '2026-12-10T21:32:45.515Z');
	assert.equal(latest.get(4), '2026-12-06T01:39:19.843Z');
});
