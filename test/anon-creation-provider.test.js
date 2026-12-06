import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { runAnonCreationJob } from "../server/services/create/creationJob.js";

const png = await sharp({ create: { width: 4, height: 4, channels: 3, background: "#7c3aed" } }).png().toBuffer();

function pngResponse() {
	return new Response(png, { status: 200, headers: { "content-type": "image/png" } });
}

function jsonResponse(body, status = 200) {
	return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function harness(servers) {
	const state = { completed: null, failed: null };
	const queries = {
		selectCreatedImageAnonById: { get: async () => ({ id: 9, status: "creating", meta: { started_at: new Date().toISOString() } }) },
		selectServerById: { get: async (id) => servers[id] || null },
		updateCreatedImageAnonJobCompleted: { run: async (_id, data) => { state.completed = data; } },
		updateCreatedImageAnonJobFailed: { run: async (_id, data) => { state.failed = data; } },
	};
	const storage = { uploadImageAnon: async (_buffer, filename) => `/anon/${filename}` };
	return { queries, storage, state };
}

const servers = {
	1: { id: 1, status: "active", server_url: "https://fallback.test", name: "Fallback" },
	6: { id: 6, status: "active", server_url: "https://blue.test", name: "Blue" },
};

test("anon job polls an async ack until the image arrives", async (t) => {
	const calls = [];
	t.mock.method(globalThis, "fetch", async (url, init) => {
		const body = JSON.parse(init.body);
		calls.push({ url, body });
		if (!body.args.job_id) return jsonResponse({ async: true, job_id: "j1", status: "pending", method: "text2image" });
		return calls.length < 3 ? jsonResponse({ async: true, job_id: "j1", status: "running" }) : pngResponse();
	});
	t.mock.timers.enable({ apis: ["setTimeout"] });
	const { queries, storage, state } = harness(servers);
	const run = runAnonCreationJob({ queries, storage, payload: { created_image_anon_id: 9, server_id: 6, method: "text2image", args: { prompt: "duck" } } });
	for (let i = 0; i < 5 && !state.completed; i++) {
		await new Promise((resolve) => setImmediate(resolve));
		t.mock.timers.tick(2000);
		await new Promise((resolve) => setImmediate(resolve));
	}
	await run;
	assert.ok(state.completed, "completed");
	assert.equal(calls.length, 3);
	assert.deepEqual(calls[1].body, { method: "text2image", async: true, args: { job_id: "j1" } });
});

test("anon job falls back when the primary provider fails", async (t) => {
	t.mock.method(globalThis, "fetch", async (url) => (url.includes("blue") ? jsonResponse({ error: "busy" }, 503) : pngResponse()));
	const { queries, storage, state } = harness(servers);
	await runAnonCreationJob({
		queries,
		storage,
		payload: {
			created_image_anon_id: 9,
			server_id: 6,
			method: "text2image",
			args: { prompt: "duck" },
			fallback: { server_id: 1, method: "replicate", args: { prompt: "duck" } },
		},
	});
	assert.equal(state.failed, null);
	assert.equal(state.completed.meta.server_id, 1);
	assert.equal(state.completed.meta.primary.server_id, 6);
});

test("anon job fails when there is no fallback", async (t) => {
	t.mock.method(globalThis, "fetch", async () => jsonResponse({ error: "busy" }, 503));
	const { queries, storage, state } = harness(servers);
	await runAnonCreationJob({ queries, storage, payload: { created_image_anon_id: 9, server_id: 6, method: "text2image", args: {} } });
	assert.equal(state.completed, null);
	assert.ok(state.failed);
});
