import express from "express";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

export function reportsDevEnabled(env = process.env) {
	return !env.VERCEL && (env.NODE_ENV !== "production" || env.LOCAL_REPORTS_ENABLED === "1");
}

function defaultRunRefresh({ root, full = false } = {}) {
	const script = path.join(root, "scripts", "analytics", "overview-refresh.js");
	const args = [script, ...(full ? ["--full"] : [])];
	return new Promise((resolve, reject) => {
		const child = spawn(process.execPath, args, {
			cwd: root,
			env: process.env,
			stdio: ["ignore", "pipe", "pipe"]
		});
		let output = "";
		child.stdout.on("data", (chunk) => {
			output += chunk;
		});
		child.stderr.on("data", (chunk) => {
			output += chunk;
		});
		child.once("error", reject);
		child.once("exit", (code) => {
			if (code === 0) resolve({ output: output.trim() });
			else reject(new Error(output.trim() || `overview-refresh exited with code ${code}`));
		});
	});
}

/**
 * Local analytics overview, served as HTML at /reports/ by the app server.
 * Mount this before the SPA fallback so report requests stay out of the app shell.
 */
export function createReportsRoutes({
	root = repoRoot,
	enabled = reportsDevEnabled(),
	runRefresh = defaultRunRefresh
} = {}) {
	if (!enabled) return null;
	const router = express.Router();
	const overview = express.Router();
	const reportsAppDir = path.join(root, "scripts", "analytics", "overview");
	const reportsCssFile = path.join(root, "scripts", "analytics", "report.css");
	const reportsStoreFile = path.join(root, ".output", "overview", "store.json");
	let refreshRunning = false;
	overview.get("/store.json", (req, res, next) => {
		res.set("Cache-Control", "no-store");
		res.sendFile(reportsStoreFile, (error) => {
			if (!error) return;
			if (error.code === "ENOENT") {
				return res.status(404).json({
					error: "Report data store not found. Use Refresh on this page, or run node scripts/analytics/overview-refresh.js."
				});
			}
			next(error);
		});
	});
	overview.get("/report.css", (req, res) => res.sendFile(reportsCssFile));
	overview.post("/refresh", async (req, res) => {
		if (refreshRunning) {
			return res.status(409).json({ error: "Refresh already running" });
		}
		const full = req.query.full === "1" || req.query.full === "true";
		refreshRunning = true;
		try {
			const result = await runRefresh({ root, full });
			res.json({
				ok: true,
				mode: full ? "full" : "incremental",
				output: result?.output || ""
			});
		} catch (error) {
			res.status(500).json({
				error: error?.message || String(error)
			});
		} finally {
			refreshRunning = false;
		}
	});
	overview.use(express.static(reportsAppDir, { index: "index.html", fallthrough: false }));
	overview.use((error, req, res, next) => {
		if (error.status !== 404 || res.headersSent) return next(error);
		res.status(404).json({ error: "Report resource not found" });
	});
	router.use("/reports", (req, res, next) => {
		const remote = req.socket.remoteAddress;
		if (!["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(remote)) {
			return res.status(404).json({ error: "Report resource not found" });
		}
		next();
	}, overview);
	return router;
}
