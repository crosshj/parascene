import express from "express";
import path from "node:path";
import { PARASCENE_BLUE_SERVER_ID } from "../../shared/index.js";
import { LOG_FILE_NAME } from "../services/logs/fileLog.js";
import { parseLogQuery, readLogEntries } from "../services/logs/readLog.js";

const BLUE_LOG_TIMEOUT_MS = 20_000;
const PASSTHROUGH_PARAMS = ["since", "until", "level", "q", "limit", "source"];

/**
 * GET /api/admin/logs — this instance's app log (prod or beta, whichever host answers).
 * GET /api/admin/logs?target=blue[&source=service|cloudflared] — Parascene Blue's supervisor log.
 * Admin session or an admin's psn_ API key. Integration tokens are refused.
 */
export default function createAdminLogsRoutes({ client, users }) {
	const router = express.Router();

	async function requireAdmin(req, res) {
		if (!req.auth?.userId || req.auth.integrationAccess) {
			res.status(401).json({ error: "Unauthorized" });
			return null;
		}
		const user = await users.byId(req.auth.userId);
		if (user?.role !== "admin") {
			res.status(403).json({ error: "Admin role required" });
			return null;
		}
		return user;
	}

	async function readBlueLogs(query) {
		const { data: server, error } = await client
			.from("prsn_servers")
			.select("server_url, auth_token")
			.eq("id", PARASCENE_BLUE_SERVER_ID)
			.maybeSingle();
		if (error) throw error;
		if (!server?.server_url) return { status: 404, body: { error: "Blue server not configured" } };
		const url = new URL("/logs", server.server_url);
		for (const key of PASSTHROUGH_PARAMS) {
			if (query[key] != null && query[key] !== "") url.searchParams.set(key, String(query[key]));
		}
		try {
			const response = await fetch(url, {
				headers: { Authorization: `Bearer ${server.auth_token || ""}`, Accept: "application/json" },
				signal: AbortSignal.timeout(BLUE_LOG_TIMEOUT_MS),
			});
			const text = await response.text();
			let body;
			try {
				body = JSON.parse(text);
			} catch {
				body = { error: "Blue returned a non-JSON response", status: response.status, body: text.slice(0, 500) };
			}
			return { status: response.ok ? 200 : 502, body: { target: "blue", upstream_status: response.status, ...body } };
		} catch (err) {
			return {
				status: 502,
				body: { target: "blue", error: "Blue log request failed", code: err?.cause?.code || err?.name, message: err?.message },
			};
		}
	}

	router.get("/api/admin/logs", async (req, res, next) => {
		try {
			if (!(await requireAdmin(req, res))) return;
			res.setHeader("Cache-Control", "no-store");
			if (req.query.target === "blue") {
				const out = await readBlueLogs(req.query);
				return res.status(out.status).json(out.body);
			}
			const dir = process.env.LOG_DIR;
			if (!dir) return res.status(503).json({ error: "File logging is not enabled (LOG_DIR unset)" });
			const query = parseLogQuery(req.query);
			const result = await readLogEntries(path.join(dir, LOG_FILE_NAME), query);
			return res.json({
				target: process.env.APP_VERSION || "dev",
				commit: process.env.BUILD_COMMIT || null,
				count: result.entries.length,
				truncated: result.truncated,
				files: result.files,
				entries: result.entries,
			});
		} catch (err) {
			return next(err);
		}
	});

	return router;
}
