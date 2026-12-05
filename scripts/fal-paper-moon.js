/**
 * Paper Moon: four Seedream 5.0 Pro candidates for the origami-crane duel.
 *
 * Uses FAL_KEY from .env at the repo root. Does not call the app server.
 *   node scripts/fal-paper-moon.js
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

const outDir = path.join(root, "scripts/.local/paper-moon");

const candidates = [
	{
		id: "01-throat-moon",
		note: "Steep overhead. The throat hollow is a small moon; the shadow is a full crane in flight.",
		prompt: "Fine-art album cover, not a perfume advertisement. An extraordinarily beautiful adult woman lies on her back in total darkness, photographed from a steep overhead angle with dramatic foreshortening, her face near the lens and her torso falling away. No clothing. Exposed shoulders, elongated neck, uncovered torso, luminous skin with real pores and fine texture, black hair dissolving into the black ground. A small immaculate white origami crane rests in the hollow of her throat, sharp paper creases, the paper touching skin with believable weight. That tiny crane casts an impossibly large, hard-edged shadow of a real crane in flight across her skin. Surreal scale, anatomical beauty, chiaroscuro, vast black negative space. No jewelry, no text, no logo."
	},
	{
		id: "02-diagonal-flight",
		note: "Three-quarter overhead, body turned, shadow crossing the torso on a diagonal.",
		prompt: "Conceptual album-cover photograph, surreal, not commercial fashion. An adult woman reclines in darkness, shot from an unconventional three-quarter overhead angle. Her torso is rolled partway onto one side, one shoulder lifted, one arm folded loosely above her head, neck long, black hair pooling into shadow. No clothing, her skin is the canvas, natural texture, not airbrushed. A tiny perfect white origami crane sits in the hollow of her throat and physically touches the skin. Its shadow is impossibly a life-size crane in flight, wings spread, crossing her collarbones and ribs on a strong diagonal. One hard light, deep black surroundings, bold negative space. No props, no text."
	},
	{
		id: "03-eclipse-crop",
		note: "Low side angle. Profile and neck lead; the crane's shadow leaves the body and enters the black.",
		prompt: "Conceptual album-cover photograph, surreal, not commercial fashion. An adult woman reclines in darkness, shot from a low side angle so her profile, ear, and long neck lead the frame and one arm extends into the black. No clothing, her skin is the canvas, natural texture, not airbrushed. A tiny perfect white origami crane sits in the hollow of her throat and physically touches the skin. Its shadow is impossibly a life-size crane in flight, wings spread, crossing from her throat into the empty black space beside her. One hard light from the side, deep black surroundings, bold negative space. No props, no text."
	},
	{
		id: "04-raking-crown",
		note: "Above and behind the shoulder. She is curled on her side; the shadow crosses her back into darkness.",
		prompt: "Fine-art album cover, not a perfume advertisement. An extraordinarily beautiful adult woman lies curled on her side in total darkness, photographed from above and slightly behind her shoulder, her face in profile. No clothing. Exposed shoulders, elongated neck, uncovered back, luminous skin with real pores and fine texture, black hair dissolving into the black ground. A small immaculate white origami crane rests in the hollow of her throat, sharp paper creases, the paper touching skin with believable weight. That tiny crane casts an impossibly large, hard-edged shadow of a real crane in flight across her back and the darkness beyond it. Surreal scale, anatomical beauty, chiaroscuro, vast black negative space. No jewelry, no text, no logo."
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
<title>Paper Moon candidates</title>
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
	<h1>Paper Moon — Seedream 5.0 Pro</h1>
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
