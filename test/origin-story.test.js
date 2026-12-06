import assert from "node:assert/strict";
import test from "node:test";
import { createOriginStoryGate, originStoryState, requiredOriginStep, settleOriginStory } from "../server/services/account/originStory.js";

function jsonPath(meta, path) {
	const parts = path.replace(/^meta->/, "").split(/->>?/);
	let value = meta;
	for (const part of parts) value = value == null ? undefined : value[part];
	return value ?? null;
}

// Mirrors the PostgREST calls settleOriginStory makes against prsn_users.
function fakeUsersClient(row) {
	return {
		row,
		from() {
			const filters = [];
			let patch = null;
			const builder = {
				update(value) { patch = value; return builder; },
				eq() { return builder; },
				is(path, value) { filters.push([path, value]); return builder; },
				select() { return builder; },
				async maybeSingle() { return { data: { id: row.id, meta: row.meta }, error: null }; },
				then(resolve) {
					const matches = filters.every(([path]) => jsonPath(row.meta, path) == null);
					if (patch && matches) row.meta = structuredClone(patch.meta);
					resolve({ data: patch && matches ? [{ id: row.id, meta: row.meta }] : [], error: null });
				}
			};
			return builder;
		}
	};
}

const newUser = { id: 7, meta: { origin_story: { account: "2026-12-05T00:00:00.000Z" } } };

test("origin story counts finished steps and the next payout", () => {
	const state = originStoryState(newUser, { user_name: "mina" });
	assert.equal(state.done, 2);
	assert.equal(state.earned, 50);
	assert.equal(state.possible, 100);
	assert.deepEqual(state.next, { key: "avatar", credits: 50 });
	assert.equal(originStoryState(newUser, { user_name: "mina", avatar_url: "/a.png" }).complete, true);
});

test("accounts with a username from before the origin story are not enrolled", () => {
	const legacy = { id: 3, meta: {} };
	assert.equal(originStoryState(legacy, { user_name: "old" }), null);
	assert.equal(requiredOriginStep(legacy, { user_name: "old" }), null);
	assert.equal(requiredOriginStep(legacy, { user_name: null }), "username");
});

test("gates need both a username and an avatar, asking for the username first", () => {
	assert.equal(requiredOriginStep(newUser, {}), "username");
	assert.equal(requiredOriginStep(newUser, { avatar_url: "/a.png" }), "username");
	assert.equal(requiredOriginStep(newUser, { user_name: "mina" }), "avatar");
	assert.equal(requiredOriginStep(newUser, { user_name: "mina", avatar_url: "/a.png" }), null);
});

test("settlement pays each step once, even across concurrent reads", async () => {
	const row = structuredClone(newUser);
	const client = fakeUsersClient(row);
	const paid = [];
	const credits = { get: async () => ({}) };
	const adjust = async (userId, amount) => { paid.push([userId, amount]); };
	const profile = { user_name: "mina", avatar_url: "/a.png" };
	await Promise.all([
		settleOriginStory({ client, credits, adjust, user: structuredClone(newUser), profile }),
		settleOriginStory({ client, credits, adjust, user: structuredClone(newUser), profile })
	]);
	await settleOriginStory({ client, credits, adjust, user: { id: 7, meta: row.meta }, profile });
	assert.deepEqual(paid.sort((a, b) => a[1] - b[1]), [[7, 25], [7, 50]]);
	assert.ok(row.meta.origin_story.username);
	assert.ok(row.meta.origin_story.avatar);
});

test("legacy accounts without a username record existing steps without a backfill", async () => {
	const row = { id: 9, meta: { plan: "free" } };
	const client = fakeUsersClient(row);
	const paid = [];
	await settleOriginStory({ client, credits: { get: async () => ({}) }, adjust: async (id, amount) => paid.push(amount), user: { ...row }, profile: { avatar_url: "/old.png" } });
	assert.deepEqual(paid, []);
	assert.equal(row.meta.plan, "free");
	assert.equal(row.meta.origin_story.avatar, "existing");
});

test("the gate rejects comments without a username and names the step", async () => {
	const gate = createOriginStoryGate({ users: { getCachedBootstrap: () => ({ user: newUser, profile: {} }) } });
	const res = {
		headers: {}, statusCode: 200, body: null,
		set(name, value) { this.headers[name] = value; return this; },
		status(code) { this.statusCode = code; return this; },
		json(body) { this.body = body; return this; }
	};
	let passed = false;
	await gate({ method: "POST", path: "/api/created-images/4/comments", auth: { userId: 7 }, body: {} }, res, () => { passed = true; });
	assert.equal(passed, false);
	assert.equal(res.statusCode, 403);
	assert.equal(res.headers["X-Origin-Step"], "username");
	assert.equal(res.body.step, "username");

	const usernameOnly = createOriginStoryGate({ users: { getCachedBootstrap: () => ({ user: newUser, profile: { user_name: "mina" } }) } });
	await usernameOnly({ method: "POST", path: "/api/chat/threads/12/messages", auth: { userId: 7 }, body: {} }, res, () => { passed = true; });
	assert.equal(passed, false);
	assert.equal(res.headers["X-Origin-Step"], "avatar");

	let browsing = false;
	await gate({ method: "GET", path: "/api/created-images/4/comments", auth: { userId: 7 } }, res, () => { browsing = true; });
	assert.equal(browsing, true);

	let notes = false;
	await gate({ method: "POST", path: "/api/chat/dm", auth: { userId: 7 }, body: { other_user_id: 7 } }, res, () => { notes = true; });
	assert.equal(notes, true);
});
