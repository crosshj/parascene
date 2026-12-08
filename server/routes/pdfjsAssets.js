import express from "express";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const ASSET_DIRS = ["build", "cmaps", "standard_fonts", "wasm", "iccs"];

function pdfjsRoot() {
	const require = createRequire(import.meta.url);
	return path.dirname(require.resolve("pdfjs-dist/package.json"));
}

function setAssetHeaders(res, filePath) {
	if (filePath.endsWith(".mjs") || filePath.endsWith(".js")) {
		res.set("Content-Type", "text/javascript; charset=utf-8");
	} else if (filePath.endsWith(".wasm")) {
		res.set("Content-Type", "application/wasm");
	}
}

export function createPdfjsAssetRoutes() {
	const root = pdfjsRoot();
	const version = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).version;
	const router = express.Router();
	const staticOptions = {
		index: false,
		fallthrough: false,
		immutable: true,
		maxAge: "365d",
		setHeaders: setAssetHeaders,
	};
	router.get("/version", (_req, res) => {
		res.set("Cache-Control", "no-cache");
		res.type("text/plain").send(version);
	});
	for (const dir of ASSET_DIRS) {
		const directory = path.join(root, dir);
		if (!fs.existsSync(directory)) continue;
		router.use(`/v${version}/${dir}`, express.static(directory, staticOptions));
	}
	return router;
}
