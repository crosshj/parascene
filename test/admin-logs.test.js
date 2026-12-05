import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import express from "express";
import createAdminLogsRoutes from "../server/routes/adminLogs.js";
import { installFileLog, LOG_FILE_NAME } from "../server/services/logs/fileLog.js";
import { parseLogQuery, parseLogTime, readLogEntries } from "../server/services/logs/readLog.js";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "prsn-logs-"));

function line(timestamp, level, msg) {
	return `${JSON.stringify({ timestamp, level, msg })}\n`;
}

test("parseLogTime accepts relative and absolute times", () => {
	const now = Date.parse("2026-12-04T12:00:00Z");
	assert.equal(parseLogTime("15m", now), now - 15 * 60_000);
	assert.equal(parseLogTime("2026-12-04T11:00:00Z", now), now - 3_600_000);
	assert.equal(parseLogTime("", now), null);
	assert.equal(parseLogQuery({ limit: "99999" }).limit, 2000);
});

test("readLogEntries reads newest first across rotated files and stops at since", async () => {
	const sub = fs.mkdtempSync(path.join(dir, "read-"));
	const base = path.join(sub, "app.log");
	fs.writeFileSync(`${base}.1`, line("2026-12-04T10:00:00Z", "info", "old a") + line("2026-12-04T10:30:00Z", "error", "old b"));
	fs.writeFileSync(base, line("2026-12-04T11:00:00Z", "warn", "new a") + "plain text\n" + line("2026-12-04T11:30:00Z", "info", "new b"));

	const all = await readLogEntries(base, parseLogQuery({}));
	assert.deepEqual(all.entries.map((e) => e.msg), ["new b", "plain text", "new a", "old b", "old a"]);

	const since = await readLogEntries(base, parseLogQuery({ since: "2026-12-04T10:15:00Z" }));
	assert.deepEqual(since.entries.map((e) => e.msg), ["new b", "plain text", "new a", "old b"]);

	const errors = await readLogEntries(base, parseLogQuery({ level: "warn" }));
	assert.deepEqual(errors.entries.map((e) => e.msg), ["new a", "old b"]);

	const q = await readLogEntries(base, parseLogQuery({ q: "OLD", limit: "1" }));
	assert.deepEqual(q.entries.map((e) => e.msg), ["old b"]);
});

test("readLogEntries handles lines that cross chunk boundaries", async () => {
	const sub = fs.mkdtempSync(path.join(dir, "chunk-"));
	const base = path.join(sub, "app.log");
	const big = "x".repeat(700_000);
	fs.writeFileSync(base, line("2026-12-04T10:00:00Z", "info", `a${big}`) + line("2026-12-04T10:01:00Z", "info", `b${big}`));
	const out = await readLogEntries(base, parseLogQuery({}));
	assert.deepEqual(out.entries.map((e) => e.msg[0]), ["b", "a"]);
	assert.equal(out.entries[0].msg.length, big.length + 1);
});

test("installFileLog tees console into rotating JSON lines", async () => {
	const sub = fs.mkdtempSync(path.join(dir, "tee-"));
	const original = console.log;
	console.log = () => {};
	try {
		installFileLog({ dir: sub, maxBytes: 400, keep: 3 });
		for (let i = 0; i < 20; i++) console.log("[Test] message %d", i);
		console.error(new Error("boom"));
	} finally {
		console.log = original;
	}
	const names = fs.readdirSync(sub).sort();
	assert.deepEqual(names, [LOG_FILE_NAME, `${LOG_FILE_NAME}.1`, `${LOG_FILE_NAME}.2`]);
	const out = await readLogEntries(path.join(sub, LOG_FILE_NAME), parseLogQuery({}));
	assert.equal(out.entries[0].level, "error");
	assert.match(out.entries[0].msg, /Error: boom/);
	assert.equal(out.entries[1].msg, "[Test] message 19");
});

async function withServer(auth, fn) {
	const app = express();
	app.use((req, _res, next) => {
		req.auth = auth;
		next();
	});
	const users = { byId: async (id) => (id === 1 ? { id, role: "admin" } : { id, role: "consumer" }) };
	app.use(createAdminLogsRoutes({ client: null, users }));
	const server = app.listen(0);
	try {
		await fn(`http://127.0.0.1:${server.address().port}`);
	} finally {
		server.close();
	}
}

test("GET /api/admin/logs requires an admin and refuses integration tokens", async () => {
	const sub = fs.mkdtempSync(path.join(dir, "route-"));
	fs.writeFileSync(path.join(sub, LOG_FILE_NAME), line("2026-12-04T11:00:00Z", "info", "hello"));
	const previous = process.env.LOG_DIR;
	process.env.LOG_DIR = sub;
	try {
		await withServer(null, async (base) => {
			assert.equal((await fetch(`${base}/api/admin/logs`)).status, 401);
		});
		await withServer({ userId: 1, integrationAccess: true }, async (base) => {
			assert.equal((await fetch(`${base}/api/admin/logs`)).status, 401);
		});
		await withServer({ userId: 2, apiKeyAuth: true }, async (base) => {
			assert.equal((await fetch(`${base}/api/admin/logs`)).status, 403);
		});
		await withServer({ userId: 1, apiKeyAuth: true }, async (base) => {
			const res = await fetch(`${base}/api/admin/logs?q=hello`);
			assert.equal(res.status, 200);
			const body = await res.json();
			assert.equal(body.count, 1);
			assert.equal(body.entries[0].msg, "hello");
		});
	} finally {
		if (previous === undefined) delete process.env.LOG_DIR;
		else process.env.LOG_DIR = previous;
	}
});
