/**
 * SeedVR2 upscale of a local image.
 *
 * Uses FAL_KEY from .env at the repo root. Does not call the app server.
 *   node scripts/fal-upscale.js <source.png> [--factor=4]
 * Writes <source>-up<factor>x.png next to the source and records it in manifest.json there.
 */

import dotenv from "dotenv";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { fal, ApiError } from "@fal-ai/client";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
dotenv.config({ path: path.join(root, ".env") });

const key = process.env.FAL_KEY?.trim();
if (!key) {
	console.error("Missing FAL_KEY in .env at the repo root.");
	process.exit(1);
}
fal.config({ credentials: key });

const ENDPOINT = "fal-ai/seedvr/upscale/image";
const USD_PER_MEGAPIXEL = 0.001;

const sourceArg = process.argv.slice(2).find((arg) => !arg.startsWith("--"));
if (!sourceArg) {
	console.error("Usage: node scripts/fal-upscale.js <source.png> [--factor=4]");
	process.exit(1);
}
const sourceFile = path.resolve(sourceArg);
const factorArg = process.argv.find((arg) => arg.startsWith("--factor="));
const FACTOR = factorArg ? Number(factorArg.slice("--factor=".length)) : 4;

const outDir = path.dirname(sourceFile);
const id = `${path.basename(sourceFile, path.extname(sourceFile))}-up${FACTOR}x`;
const outFile = path.join(outDir, `${id}.png`);
const manifestPath = path.join(outDir, "manifest.json");

const PARAMS = {
	upscale_mode: "factor",
	upscale_factor: FACTOR,
	noise_scale: 0.1,
	output_format: "png",
	sync_mode: false,
	enable_safety_checker: false
};

function assertFalMediaUrl(raw) {
	const url = new URL(raw);
	const host = url.hostname;
	const allowed = host === "fal.media" || host.endsWith(".fal.media");
	if (url.protocol !== "https:" || !allowed) {
		throw new Error(`Refusing image URL host ${host}`);
	}
	return url;
}

function writeManifest(entry) {
	const previous = fs.existsSync(manifestPath)
		? JSON.parse(fs.readFileSync(manifestPath, "utf8"))
		: { results: [] };
	const results = previous.results.filter((item) => item.id !== entry.id);
	results.push(entry);
	fs.writeFileSync(manifestPath, JSON.stringify({ results }, null, "\t") + "\n");
}

if (fs.existsSync(outFile)) {
	console.log(`skip ${id}, ${outFile} already exists`);
	process.exit(0);
}

const meta = await sharp(sourceFile).metadata();
const outMegapixels = (meta.width * FACTOR * meta.height * FACTOR) / 1e6;
const cost = {
	currency: "USD",
	amount: Number((outMegapixels * USD_PER_MEGAPIXEL).toFixed(4)),
	basis: `Published SeedVR2 price of $${USD_PER_MEGAPIXEL} per megapixel, applied to the ${outMegapixels.toFixed(2)} MP output.`
};

const source = new Blob([fs.readFileSync(sourceFile)], { type: "image/png" });
const sourceUrl = await fal.storage.upload(source);
console.log("uploaded source");

try {
	const result = await fal.subscribe(ENDPOINT, {
		input: { image_url: sourceUrl, ...PARAMS },
		logs: true
	});
	const image = result.data?.image;
	if (!image?.url) {
		writeManifest({ id, model: ENDPOINT, parameters: PARAMS, source: sourceFile, requestId: result.requestId || null, error: "Result had no image URL. Not submitted again." });
		console.error(`${id} returned no image. Not submitted again.`);
		process.exit(1);
	}
	const response = await fetch(assertFalMediaUrl(image.url));
	if (!response.ok) {
		writeManifest({ id, model: ENDPOINT, parameters: PARAMS, source: sourceFile, requestId: result.requestId, imageUrl: image.url, error: `Image download failed with HTTP ${response.status}. Not submitted again.` });
		console.error(`${id} download failed. Not submitted again.`);
		process.exit(1);
	}
	fs.writeFileSync(outFile, Buffer.from(await response.arrayBuffer()));
	writeManifest({ id, model: ENDPOINT, parameters: PARAMS, source: sourceFile, requestId: result.requestId, seed: result.data?.seed ?? null, imageUrl: image.url, file: outFile, cost });
	console.log(`saved ${id} ${result.requestId}`);
} catch (err) {
	const status = err instanceof ApiError ? err.status : null;
	const requestId = err instanceof ApiError ? err.requestId : null;
	const body = err instanceof ApiError ? err.body : null;
	const message = err instanceof Error ? err.message : "upscale failed";
	writeManifest({ id, model: ENDPOINT, parameters: PARAMS, source: sourceFile, requestId, status, error: message, body });
	console.error(`${id} ${status || "error"} ${message}`);
	if (requestId) console.log(`request ${requestId}`);
	process.exit(1);
}
