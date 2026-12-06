import assert from "node:assert/strict";
import http from "node:http";
import path from "node:path";
import test from "node:test";
import express from "express";
import { fileURLToPath } from "node:url";
import createPageRoutes from "../server/routes/pages.js";
import createProfileRoutes from "../server/routes/profile.js";

test("GET /welcome sends people home", async () => {
	const pagesDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "../server/pages");
	const app = express();
	app.use(createPageRoutes({ pagesDir, users: {} }));
	const server = http.createServer(app);
	await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
	try {
		const port = server.address().port;
		const home = await fetch(`http://127.0.0.1:${port}/welcome`, { redirect: "manual" });
		assert.equal(home.status, 302);
		assert.equal(home.headers.get("location"), "/");

		const feed = await fetch(`http://127.0.0.1:${port}/welcome?returnUrl=${encodeURIComponent("/feed?tab=1")}`, { redirect: "manual" });
		assert.equal(feed.status, 302);
		assert.equal(feed.headers.get("location"), "/feed?tab=1");

		const loop = await fetch(`http://127.0.0.1:${port}/welcome?returnUrl=${encodeURIComponent("/welcome")}`, { redirect: "manual" });
		assert.equal(loop.status, 302);
		assert.equal(loop.headers.get("location"), "/");
	} finally {
		await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
	}
});

test("PUT /api/profile welcome_complete publishes the portrait", async () => {
	const published = [];
	const feeds = [];
	const inserted = [];
	let profile = null;
	const queries = {
		selectUserById: { get: async () => ({ id: 9, email: "new@example.com", role: "consumer", meta: {} }) },
		selectUserProfileByUserId: { get: async () => profile },
		selectUserProfileByUsername: { get: async () => null },
		upsertUserProfile: { run: async (_id, payload) => { profile = { user_id: 9, ...payload }; } },
		selectTryRequestsByCid: { all: async () => [] },
		selectCreatedImageAnonByFilename: { get: async () => ({ id: 3, filename: "anon.png", status: "completed", meta: {} }) },
		insertCreatedImage: { run: async (...args) => { inserted.push(args); return { insertId: 77 }; } },
		publishCreatedImage: { run: async (...args) => { published.push(args); return { changes: 1 }; } },
		insertFeedItem: { run: async (...args) => { feeds.push(args); return { insertId: 1 }; } },
		updateTryRequestsTransitionedByCreatedImageAnonId: { run: async () => ({}) },
		deleteCreatedImageAnon: { run: async () => ({}) }
	};
	const storage = {
		getImageBufferAnon: async () => Buffer.from("not-a-real-image"),
		uploadImage: async (_buffer, filename) => `/api/images/created/${filename}`,
		deleteImageAnon: async () => {}
	};
	const app = express();
	app.use(express.json());
	app.use((req, _res, next) => { req.auth = { userId: 9 }; next(); });
	app.use(createProfileRoutes({ queries, storage, users: { invalidateCache() {} }, client: {} }));
	const server = http.createServer(app);
	await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
	try {
		const port = server.address().port;
		const response = await fetch(`http://127.0.0.1:${port}/api/profile`, {
			method: "PUT",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({
				user_name: "ada",
				display_name: "Ada",
				character_description: "A painter",
				avatar_url: "/api/try/images/anon.png",
				avatar_prompt: "Portrait of a painter",
				welcome_complete: true
			})
		});
		const body = await response.json();
		assert.equal(response.status, 200);
		assert.equal(body.ok, true);
		assert.equal(body.profile.user_name, "ada");
		assert.equal(inserted.length, 1);
		assert.equal(String(inserted[0][1]).startsWith("welcome_9_"), true);
		assert.equal(inserted[0][7].new_user, true);
		assert.equal(published.length, 1);
		assert.equal(published[0][2], "Welcome @ada");
		assert.equal(feeds.length, 1);
		assert.equal(feeds[0][0], "Welcome @ada");
		assert.equal(feeds[0][4], 77);
	} finally {
		await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
	}
});
