import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import { canonicalEmailAppPath, emailAppUrl } from "../server/services/account/emailAppLinks.js";
import { runNotificationsCron } from "../server/services/account/notificationsCron.js";
import createLegacyAppRedirects from "../server/routes/legacyAppRedirects.js";

test("legacy consumer email paths map onto current app routes", () => {
	assert.equal(canonicalEmailAppPath("/connect"), "/chat");
	assert.equal(canonicalEmailAppPath("/connect#chat"), "/chat");
	assert.equal(canonicalEmailAppPath("/connect#challenges"), "/challenges");
	assert.equal(canonicalEmailAppPath("/chat/c/feedback"), "/ch/feedback");
	assert.equal(canonicalEmailAppPath("/chat/dm/jordan"), "/dm/jordan");
	assert.equal(canonicalEmailAppPath("/creation/123"), "/creations/123");
	assert.equal(canonicalEmailAppPath("/creations/123"), "/creations/123");
	assert.equal(canonicalEmailAppPath("/dm/jordan"), "/dm/jordan");
	assert.equal(canonicalEmailAppPath("/reset-password?rt=sample"), "/auth#forgot");
	assert.equal(canonicalEmailAppPath("/chat/notes"), "/notes");
});

test("email URLs keep the mail origin and rewrite dead paths", () => {
	assert.equal(
		emailAppUrl("https://www.parascene.com", "/chat/dm/jordan"),
		"https://www.parascene.com/dm/jordan"
	);
	assert.equal(
		emailAppUrl("https://www.parascene.com/", "https://www.parascene.com/connect"),
		"https://www.parascene.com/chat"
	);
	assert.equal(
		emailAppUrl("https://www.parascene.com", "https://www.parascene.com/connect#challenges"),
		"https://www.parascene.com/challenges"
	);
	assert.equal(
		emailAppUrl("https://www.parascene.com", "https://example.com/connect"),
		"https://example.com/connect"
	);
});

async function withRedirectApp(users, run) {
	const app = express();
	app.use((req, _res, next) => {
		req.auth = req.headers["x-user-id"] ? { userId: Number(req.headers["x-user-id"]) } : null;
		next();
	});
	app.use(createLegacyAppRedirects({ users }));
	app.use((req, res) => res.status(418).send("app shell fallback"));
	const server = app.listen(0, "127.0.0.1");
	await new Promise((resolve, reject) => {
		server.once("listening", resolve);
		server.once("error", reject);
	});
	try {
		await run(`http://127.0.0.1:${server.address().port}`);
	} finally {
		await new Promise((resolve) => server.close(resolve));
	}
}

test("already-sent email paths redirect onto current app routes", async () => {
	await withRedirectApp({ byId: async () => ({ role: "consumer" }) }, async (origin) => {
		const dm = await fetch(`${origin}/chat/dm/jordan`, { redirect: "manual" });
		assert.equal(dm.status, 302);
		assert.equal(dm.headers.get("location"), "/dm/jordan");
		const channel = await fetch(`${origin}/chat/c/feedback`, { redirect: "manual" });
		assert.equal(channel.headers.get("location"), "/ch/feedback");
		const creation = await fetch(`${origin}/creation/123`, { redirect: "manual" });
		assert.equal(creation.headers.get("location"), "/creations/123");
		const reset = await fetch(`${origin}/reset-password?rt=sample`, { redirect: "manual" });
		assert.equal(reset.headers.get("location"), "/auth#forgot");
		const connect = await fetch(`${origin}/connect`);
		assert.equal(connect.status, 200);
		const html = await connect.text();
		assert.match(html, /location\.hash === "#challenges"/);
		assert.match(html, /"\/chat"/);
		const live = await fetch(`${origin}/dm/jordan`);
		assert.equal(live.status, 418);
	});
});

test("admin Connect stays on the admin page", async () => {
	await withRedirectApp({ byId: async () => ({ role: "admin" }) }, async (origin) => {
		const response = await fetch(`${origin}/connect`, { headers: { "x-user-id": "1" } });
		assert.equal(response.status, 418);
	});
});

function memoryClient() {
	const tables = {
		prsn_policy_knobs: [
			{ key: "email_dry_run", value: "false" },
			{ key: "email_use_test_recipient", value: "false" },
			{ key: "digest_utc_windows", value: "15:00" },
			{ key: "max_digests_per_user_per_day", value: "2" },
			{ key: "digest_activity_hours_lookback", value: "24" }
		],
		prsn_users: [
			{ id: 9, email: "chatter@example.com", role: "consumer", last_active_at: "2026-12-18T00:00:00.000Z", created_at: "2026-11-01T00:00:00.000Z" },
			{ id: 1, email: "jordan@example.com", role: "consumer", last_active_at: "2026-12-18T00:00:00.000Z", created_at: "2026-11-01T00:00:00.000Z" }
		],
		prsn_user_profiles: [
			{ user_id: 9, user_name: "chatter", display_name: "Chatter" },
			{ user_id: 1, user_name: "jordan", display_name: "Jordan" }
		],
		prsn_notifications: [
			{
				user_id: 9,
				title: "New mention",
				message: "Jordan mentioned you.",
				link: "/chat/dm/jordan",
				created_at: "2026-12-19T12:00:00.000Z",
				acknowledged_at: null
			}
		],
		prsn_created_images: [],
		prsn_comments_created_image: [],
		prsn_email_sends: [],
		prsn_email_user_campaign_state: [
			{ user_id: 1, welcome_email_sent_at: "2026-11-02T00:00:00.000Z", first_creation_nudge_sent_at: "2026-11-03T00:00:00.000Z" },
			{ user_id: 9, welcome_email_sent_at: "2026-11-02T00:00:00.000Z", first_creation_nudge_sent_at: "2026-11-03T00:00:00.000Z" }
		]
	};

	function from(name) {
		const filters = [];
		let countMode = false;
		let limitCount = null;
		const api = {
			select(_columns, options) {
				countMode = Boolean(options?.head);
				return api;
			},
			not(column) { filters.push((row) => row[column] != null); return api; },
			is(column, value) { filters.push((row) => (value == null ? row[column] == null : row[column] === value)); return api; },
			eq(column, value) { filters.push((row) => row[column] === value); return api; },
			lte(column, value) { filters.push((row) => String(row[column] || "") <= String(value)); return api; },
			gte(column, value) { filters.push((row) => String(row[column] || "") >= String(value)); return api; },
			in(column, values) {
				const allowed = new Set((values || []).map((value) => String(value)));
				filters.push((row) => allowed.has(String(row[column])));
				const data = (tables[name] || []).filter((row) => filters.every((check) => check(row)));
				return Promise.resolve({ data, error: null });
			},
			order() { return api; },
			limit(value) { limitCount = value; return api; },
			range(fromIndex, toIndex) {
				const data = (tables[name] || []).filter((row) => filters.every((check) => check(row))).slice(fromIndex, toIndex + 1);
				return Promise.resolve({ data, error: null });
			},
			insert(row) {
				tables[name].push(Array.isArray(row) ? row[0] : row);
				return Promise.resolve({ error: null });
			},
			upsert(row) {
				const existing = (tables[name] || []).find((item) => item.user_id === row.user_id);
				if (existing) Object.assign(existing, row);
				else tables[name].push({ ...row });
				return Promise.resolve({ error: null });
			},
			then(resolve, reject) {
				const data = (tables[name] || []).filter((row) => filters.every((check) => check(row)));
				const sliced = limitCount == null ? data : data.slice(0, limitCount);
				const result = countMode
					? { data: null, error: null, count: sliced.length }
					: { data: sliced, error: null };
				return Promise.resolve(result).then(resolve, reject);
			}
		};
		return api;
	}

	return {
		from,
		async rpc(name) {
			if (name === "prsn_chat_user_ids_with_digestible_unread") {
				return { data: [{ user_id: 9 }], error: null };
			}
			if (name === "prsn_chat_digest_unread_threads") {
				return {
					data: [{
						thread_id: 22,
						thread_type: "dm",
						channel_slug: null,
						dm_pair_key: "1:9",
						unread_count: 2
					}],
					error: null
				};
			}
			return { data: [], error: null };
		},
		tables
	};
}

test("digest emails link unread DMs and legacy notification paths to current chat routes", async () => {
	const previousKey = process.env.RESEND_API_KEY;
	const previousFrom = process.env.RESEND_SYSTEM_EMAIL;
	const previousOrigin = process.env.APP_ORIGIN;
	process.env.RESEND_API_KEY = "test-key";
	process.env.RESEND_SYSTEM_EMAIL = "mail@example.com";
	process.env.APP_ORIGIN = "https://www.parascene.com";
	try {
		const delivered = [];
		const result = await runNotificationsCron({
			client: memoryClient(),
			now: new Date("2026-12-19T15:30:00.000Z"),
			force: true,
			deliver: async (message) => { delivered.push(message); }
		});
		assert.equal(result.sent, 1);
		assert.equal(delivered[0].template, "digestActivity");
		assert.equal(delivered[0].data.notificationItems[0].url, "https://www.parascene.com/dm/jordan");
		assert.equal(delivered[0].data.chatThreadItems[0].thread_url, "https://www.parascene.com/dm/jordan");
		assert.equal(delivered[0].data.chatThreadItems[0].title, "DM · @jordan");
		assert.equal(delivered[0].data.feedUrl, "https://www.parascene.com/dm/jordan");
	} finally {
		if (previousKey === undefined) delete process.env.RESEND_API_KEY;
		else process.env.RESEND_API_KEY = previousKey;
		if (previousFrom === undefined) delete process.env.RESEND_SYSTEM_EMAIL;
		else process.env.RESEND_SYSTEM_EMAIL = previousFrom;
		if (previousOrigin === undefined) delete process.env.APP_ORIGIN;
		else process.env.APP_ORIGIN = previousOrigin;
	}
});
