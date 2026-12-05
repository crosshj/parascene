import fs from "node:fs";
import path from "node:path";
import { format } from "node:util";

/**
 * Tee console output into JSON lines under LOG_DIR so logs outlive the container.
 * Files: app.log (current), app.log.1 … app.log.{keep-1} (older). Off when LOG_DIR is unset.
 */

export const LOG_FILE_NAME = "app.log";
const CONSOLE_LEVELS = { debug: "debug", log: "info", info: "info", warn: "warn", error: "error" };
const MAX_LINE_CHARS = 16_000;

export function installFileLog({
	dir = process.env.LOG_DIR,
	maxBytes = Number(process.env.LOG_MAX_BYTES) || 25 * 1024 * 1024,
	keep = Number(process.env.LOG_KEEP_FILES) || 4,
} = {}) {
	if (!dir || globalThis.__prsnFileLog) return globalThis.__prsnFileLog || null;
	fs.mkdirSync(dir, { recursive: true });
	const file = path.join(dir, LOG_FILE_NAME);
	let size = 0;
	try {
		size = fs.statSync(file).size;
	} catch {
		size = 0;
	}
	let fd = fs.openSync(file, "a");

	function rotate() {
		fs.closeSync(fd);
		for (let i = keep - 1; i >= 1; i--) {
			const from = i === 1 ? file : `${file}.${i - 1}`;
			try {
				fs.renameSync(from, `${file}.${i}`);
			} catch {
				// missing older file
			}
		}
		fd = fs.openSync(file, "a");
		size = 0;
	}

	function write(level, args) {
		try {
			let msg = format(...args);
			if (msg.length > MAX_LINE_CHARS) msg = `${msg.slice(0, MAX_LINE_CHARS)}…`;
			const line = `${JSON.stringify({ timestamp: new Date().toISOString(), level, msg })}\n`;
			if (size + line.length > maxBytes) rotate();
			fs.writeSync(fd, line);
			size += Buffer.byteLength(line);
		} catch {
			// logging must never break the request
		}
	}

	for (const [method, level] of Object.entries(CONSOLE_LEVELS)) {
		const original = console[method].bind(console);
		console[method] = (...args) => {
			original(...args);
			write(level, args);
		};
	}

	globalThis.__prsnFileLog = { dir, file };
	write("info", [
		`[log] file logging started env=${process.env.APP_VERSION || "dev"} commit=${process.env.BUILD_COMMIT || "unknown"}`,
	]);
	return globalThis.__prsnFileLog;
}

installFileLog();
