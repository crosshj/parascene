/**
 * Paper Rider: four Seedream 5.0 Pro album-cover candidates.
 *
 * Uses FAL_KEY from .env at the repo root. Does not call the app server.
 *   node scripts/fal-paper-rider.js
 */

import dotenv from "dotenv";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fal, ApiError } from "@fal-ai/client";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
dotenv.config({ path: path.join(root, ".env") });

const key = process.env.FAL_KEY?.trim();
if (!key) {
	console.error("Missing FAL_KEY in .env at the repo root.");
	process.exit(1);
}
fal.config({ credentials: key });

const ENDPOINT = "bytedance/seedream/v5/pro/text-to-image";
const WIDTH = 1280;
const HEIGHT = 1600;
const PIXELS = WIDTH * HEIGHT;
const SMALL_TIER_PIXELS = 1536 * 1536;
const COST_USD = PIXELS <= SMALL_TIER_PIXELS ? 0.0675 : 0.135;

const PARAMS = {
	image_size: { width: WIDTH, height: HEIGHT },
	num_images: 1,
	output_format: "png",
	watermark: false,
	sync_mode: false,
	enable_safety_checker: false,
	enhance_prompt_mode: "standard"
};

const outDir = path.join(root, "scripts/.local/paper-rider");

const candidates = [
	{
		id: "01-underwing",
		note: "Worm's-eye view. One triangular wing fills the frame; the rider is small on the paper back.",
		prompt: "Iconic album-cover illustration, not a photograph. A monumental white origami crane soars through a surreal crimson sky, seen from a dramatic low angle directly underneath it. The crane is traditional Japanese origami made from a single sheet of paper: simple angular geometry, one enormous triangular wing cutting the frame on a diagonal, sharp folds, a pointed beak, not a mechanical creature. An extraordinarily beautiful adult woman rides on its folded paper back, barefoot, exposed shoulders, bare legs, minimal black silk clothing streaming in the wind. She is small against the huge paper wing. A colossal blood-red eclipse sits behind the crane. Palette of ivory white, vermilion red, and absolute black. Sophisticated painterly fantasy, Japanese graphic minimalism, romantic sublime, restrained anime realism. Bold silhouette, mythological, strange. No text, no logo."
	},
	{
		id: "02-bank",
		note: "Side view, crane banked on a steep diagonal. Classic origami read in profile.",
		prompt: "Iconic album-cover illustration, not a photograph. A huge simple white origami crane banks across the frame on a steep diagonal, seen from the side and slightly below. It is unmistakably one sheet of traditional Japanese origami: two flat triangular wings, a folded neck, a sharp tail, clean creases, no feathers and no machinery. An extraordinarily beautiful adult woman rides on the center fold of its back, in profile, barefoot, exposed shoulders, bare legs, a long ribbon of minimal black silk blowing behind her. A colossal blood-red eclipse is cropped by the upper corner of the frame. Sweeping diagonal composition, extreme scale, ivory white, vermilion, and absolute black. Painterly fantasy with Japanese graphic minimalism and restrained anime realism. Mythological and exhilarating. No text, no logo."
	},
	{
		id: "03-eclipse-disc",
		note: "The eclipse is almost the whole picture. The crane is a small crisp white mark crossing it.",
		prompt: "Japanese graphic album cover, flat and monumental, not a photograph. A colossal blood-red eclipse fills most of the vertical frame as a perfect vermilion disc against absolute black. Crossing the lower third is a white origami crane, still enormous next to its rider but small against the eclipse. The crane is remarkably simple traditional origami: a few sharp triangles, one sheet of paper, clean folds, pointed beak. An extraordinarily beautiful adult woman rides on its folded paper back, barefoot, exposed shoulders, bare legs, minimal black silk clothing. She is clearly readable and tiny beside the red disc. Ivory, vermilion, black. Sophisticated painterly fantasy, romantic sublime, restrained anime realism, bold silhouette. Mythological and strange. No text, no logo."
	},
	{
		id: "04-crease",
		note: "Close to the paper. The rider is large; the simple wings and beak recede toward the eclipse.",
		prompt: "Iconic album-cover illustration, not a photograph. Camera close to the back of a monumental white origami crane, so the folded paper is a huge ivory plane of two or three sharp creases. An extraordinarily beautiful adult woman sits on that paper, large in the frame, barefoot, exposed shoulders, bare legs, minimal black silk clothing flowing in the wind. Farther ahead, the crane's head and two simple triangular wings stay small and unmistakably traditional Japanese origami, one sheet, no feathers, no machinery, flying toward a colossal blood-red eclipse. Extreme perspective and scale, diagonal thrust, ivory white, vermilion red, absolute black. Painterly fantasy, Japanese graphic minimalism, romantic sublime, restrained anime realism. Mythological and strange. No text, no logo."
	}
];

function assertFalMediaUrl(raw) {
	const url = new URL(raw);
	const host = url.hostname;
	const allowed = host === "fal.media" || host.endsWith(".fal.media");
	if (url.protocol !== "https:" || !allowed) {
		throw new Error(`Refusing image URL host ${host}`);
	}
	return url;
}

function costRecord() {
	return {
		currency: "USD",
		amount: COST_USD,
		basis: "Published tentative Seedream 5.0 Pro area price. 1280×1600 is 2,048,000 pixels, at or under 1536×1536 (2,359,296), so the lower tier. Final pricing is not confirmed by fal.",
		pixels: PIXELS
	};
}

function writeManifest(record) {
	fs.writeFileSync(path.join(outDir, "manifest.json"), JSON.stringify(record, null, "\t") + "\n");
}

function writeSheet(record) {
	const cards = record.results.filter((item) => item.file).map((item) => {
		const img = item.file ? path.basename(item.file) : "";
		const cost = item.cost ? `$${item.cost.amount.toFixed(4)}` : "";
		return `<figure>
			<img src="${img}" alt="${item.id}">
			<figcaption>
				<strong>${item.id}</strong>
				<span>${item.note || ""}</span>
				<span>${item.requestId || ""} ${cost}</span>
			</figcaption>
		</figure>`;
	}).join("\n");
	const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Paper Rider candidates</title>
<style>
	body { margin: 0; background: #111; color: #eee; font: 14px/1.4 sans-serif; }
	h1 { font-size: 18px; font-weight: 600; margin: 24px; }
	.grid { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; padding: 0 24px 48px; }
	figure { margin: 0; }
	img { width: 100%; height: auto; display: block; background: #000; }
	figcaption { display: flex; flex-direction: column; gap: 4px; padding-top: 8px; }
	span { color: #aaa; }
</style>
</head>
<body>
	<h1>Paper Rider — Seedream 5.0 Pro</h1>
	<div class="grid">
		${cards}
	</div>
</body>
</html>
`;
	fs.writeFileSync(path.join(outDir, "index.html"), html);
}

async function generateOne(candidate) {
	const logs = [];
	const result = await fal.subscribe(ENDPOINT, {
		input: {
			prompt: candidate.prompt,
			...PARAMS
		},
		logs: true,
		onQueueUpdate(update) {
			if (update.status === "IN_PROGRESS" && Array.isArray(update.logs)) {
				for (const entry of update.logs) {
					if (entry?.message) logs.push(entry.message);
				}
			}
		}
	});
	const image = result.data?.images?.[0];
	if (!image?.url || !result.requestId) {
		return {
			id: candidate.id,
			note: candidate.note,
			prompt: candidate.prompt,
			requestId: result.requestId || null,
			logs,
			error: "Result had no image URL or request id. Not submitted again."
		};
	}
	const url = assertFalMediaUrl(image.url);
	const response = await fetch(url);
	if (!response.ok) {
		return {
			id: candidate.id,
			note: candidate.note,
			prompt: candidate.prompt,
			requestId: result.requestId,
			imageUrl: image.url,
			logs,
			error: `Image download failed with HTTP ${response.status}. Not submitted again.`
		};
	}
	const file = path.join(outDir, `${candidate.id}.png`);
	fs.writeFileSync(file, Buffer.from(await response.arrayBuffer()));
	return {
		id: candidate.id,
		note: candidate.note,
		model: ENDPOINT,
		prompt: candidate.prompt,
		parameters: PARAMS,
		requestId: result.requestId,
		imageUrl: image.url,
		width: image.width ?? null,
		height: image.height ?? null,
		file,
		logs,
		cost: costRecord()
	};
}

function savedResult(item) {
	return Boolean(item?.file && fs.existsSync(item.file));
}

const manifestPath = path.join(outDir, "manifest.json");
const previous = fs.existsSync(manifestPath)
	? JSON.parse(fs.readFileSync(manifestPath, "utf8"))
	: null;
const alreadySaved = new Map(
	(previous?.results || []).filter(savedResult).map((item) => [item.id, item])
);

const record = {
	model: ENDPOINT,
	parameters: PARAMS,
	costEachUsd: COST_USD,
	results: []
};

fs.mkdirSync(outDir, { recursive: true });

if (process.argv.includes("--sheet")) {
	writeSheet({ results: [...alreadySaved.values()] });
	console.log(outDir);
	process.exit(0);
}

for (const candidate of candidates) {
	const prior = alreadySaved.get(candidate.id);
	if (prior) {
		record.results.push(prior);
		console.log(`skip ${candidate.id}`);
		continue;
	}
	console.log(`start ${candidate.id}`);
	try {
		const item = await generateOne(candidate);
		record.results.push(item);
		writeManifest(record);
		writeSheet(record);
		if (item.error) {
			console.error(`${candidate.id} ${item.error}`);
			if (item.requestId) console.log(`request ${item.requestId}`);
			continue;
		}
		console.log(`saved ${candidate.id} ${item.requestId}`);
	} catch (err) {
		const status = err instanceof ApiError ? err.status : null;
		const body = err instanceof ApiError ? err.body : null;
		const requestId = err instanceof ApiError ? err.requestId : null;
		const message = err instanceof Error ? err.message : "generation failed";
		record.results.push({
			id: candidate.id,
			note: candidate.note,
			prompt: candidate.prompt,
			parameters: PARAMS,
			requestId: requestId || null,
			status,
			error: message,
			body
		});
		writeManifest(record);
		writeSheet(record);
		console.error(`${candidate.id} ${status || "error"} ${message}`);
		if (requestId) console.log(`request ${requestId}`);
		if (status === 403) break;
	}
}

const spent = record.results.filter((item) => item.file).length * COST_USD;
console.log(`done ${record.results.filter((item) => item.file).length} images, estimated $${spent.toFixed(4)}`);
console.log(outDir);
