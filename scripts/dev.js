import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptsDir = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.join(scriptsDir, "..");
const npmCommand = process.platform === "win32" ? "npm.cmd" : "npm";
const nodemonScript = path.join(appRoot, "node_modules", "nodemon", "bin", "nodemon.js");
const children = [];

console.log(`[dev] starting at http://localhost:${process.env.PORT || 3000}/`);
console.log("[dev] Rollup, Express and Agent worker output will follow; refresh the browser after client changes.");

function start(command, args, label) {
	const child = spawn(command, args, {
		cwd: appRoot,
		env: { ...process.env, AGENT_ENV: "local", NODE_ENV: process.env.NODE_ENV || "development", LOCAL_REPORTS_ENABLED: "1", LOCAL_FINANCE_ENABLED: "1" },
		stdio: "inherit"
	});
	child.on("exit", (code, signal) => {
		if (signal) {
			console.error(`[dev] ${label} stopped (${signal})`);
		} else if (code !== 0) {
			console.error(`[dev] ${label} stopped with exit code ${code}`);
		}
	});
	children.push(child);
}

start(npmCommand, ["run", "build", "--", "--watch"], "Rollup watch");
start(process.execPath, [nodemonScript, "--watch", "server", "--watch", "shared", "server/server.js"], "Express server");

// Use the same runtime configuration as Express, with a separate local-only queue.
start(process.execPath, ["--watch", "--require", "dotenv/config", "server/services/agent/worker.js"], "Agent worker");

function stop() {
	for (const child of children) {
		if (!child.killed) child.kill("SIGTERM");
	}
}

process.once("SIGINT", () => {
	stop();
	process.exit(0);
});
process.once("SIGTERM", () => {
	stop();
	process.exit(0);
});
