/**
 * Seedream 5.0 Pro edit pass on the cropped crane-tattoo image.
 *
 * Uses FAL_KEY from .env at the repo root. Does not call the app server.
 *   node scripts/fal-crane-edit.js --edit=curve-crop
 *   node scripts/fal-crane-edit.js --edit=curve-strong
 *   node scripts/fal-crane-edit.js --edit=lean-back
 *   node scripts/fal-crane-edit.js --edit=shift-light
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

const ENDPOINT = "bytedance/seedream/v5/pro/edit";
const WIDTH = 1280;
const HEIGHT = 1600;
const COST_USD = 0.0675;

const outDir = path.join(root, "scripts/.local/crane-tattoo/zoom");
const edits = {
	"curve-crop": {
		id: "10-curve-edit",
		source: path.join(outDir, "10-center-crop.png"),
		prompt: "Edit this photograph. Accentuate the curve of the pose: push her left hip further out and up, deepen the inward curve of the waist on the same side, and let the torso lean slightly the opposite way so the body's center line bends in a stronger S-curve. Tilt the black waistband to follow the raised hip. Keep everything else the same: the same woman and soft full body type, the same skin texture, the same warm directional light and dark background, the same tight crop. Keep the origami crane tattoo exactly as it is, thin black outlines only, same size and position on the lower left abdomen. No text, no logo."
	},
	"curve-strong": {
		id: "10-curve-strong",
		source: path.join(root, "scripts/.local/crane-tattoo/10-curvy-silhouette.png"),
		prompt: "Repose the woman in this photograph into a dramatic, exaggerated contrapposto. Redraw the outline of her body: her waist becomes much narrower and curves deeply inward on both sides, her hips become wider and rounder, and her right hip swings far out to the right side of the frame and rises. Her ribcage shifts left, so the line from her sternum through her navel bends in a strong, obvious S-curve instead of running straight down. Her shoulders tilt opposite to her hips. The black waistband tilts steeply, high on the raised hip and low on the other side. The curves of waist and hip should be the dominant shapes in the frame. Preserve the soft full body type with no muscle definition, the warm directional side light, the dark background, and the thin black outline origami crane tattoo on the lower abdomen. No text, no logo."
	},
	"lean-back": {
		id: "10-lean-back",
		source: path.join(outDir, "10-curve-strong.png"),
		prompt: "Edit this photograph. Keep the strong S-curve of the hips and waist exactly as it is. Change the upper body: her torso leans back away from the camera in a gentle arch, ribcage tilted back and up, shoulders falling back toward the top of the frame, so the whole body forms one long continuous curve from the ribs, through the waist, and out over the raised hip. Soften the upper torso: smooth, rounded skin with no rib or muscle definition, matching the soft full lower body. Reposition and enlarge the origami crane tattoo so it is artfully placed: the crane follows the curve of her body, angled along the diagonal from the waist toward the raised hip as if flying along that line, its long triangular wings echoing the curve, large enough to occupy a meaningful area of skin on the lower left abdomen. Keep it thin black outline only, straight sharp fold lines, no fill, no shading, clearly origami. Keep the warm directional side light, soft tonal gradients, the black waistband, and the dark background. No text, no logo."
	},
	"shift-light": {
		id: "trail-warm-shift-light",
		source: path.join(outDir, "trail-warm-up4x-ink.png"),
		width: 1920,
		height: 2400,
		cost: 0.135,
		costBasis: "Published tentative Seedream 5.0 Pro edit price for one input image and one output above 1536×1536 area. Final pricing is not confirmed by fal.",
		prompt: "Edit this photograph. Shift the whole composition slightly to the left, by about five percent of the frame width, so the body sits a little further left in the frame, and continue the warm background naturally along the right edge. Make the lighting very slightly more dramatic: a touch deeper shadows, a touch brighter warm highlights along the skin, a little more contrast. Give it a slightly more photorealistic look with natural skin texture and fine photographic detail. Keep everything else the same: the same pose, body shape, framing, black waistband, and the warm amber to deep maroon background. Keep the tattoo exactly as it is: the same thin blue-black fine-line origami crane and the same small outline triangles in the same places on the body, with the same line weight and ink color. No text, no logo."
	},
	"hyperreal-sorceress": {
		id: "sorceress-hyperreal",
		source: path.join(root, "scripts/.local/hyperreal/sorceress-source.jpg"),
		outDir: path.join(root, "scripts/.local/hyperreal"),
		width: 1080,
		height: 1920,
		prompt: "Transform this painted illustration into a hyperrealistic photograph while keeping the exact same composition, pose, framing, form, and color palette. The same woman with smooth teal-blue skin rendered as real skin with natural pores and subtle subsurface light, glowing golden-yellow eyes, a small gold diamond mark on her forehead, and voluminous tight curls of vivid glowing orange-red hair with real individual strands. The same black flowing dress and draped black cloak rendered as real silk and velvet fabric with gold trim, the same gold coin necklace with a large amber gemstone pendant, and the same faint glowing gold swirl markings on her outstretched arm and hand. Behind her, the same large ornate circular gold frame with small round inset ornaments, rendered as real aged brass metalwork, against the same near-black background with tiny floating gold specks. Cinematic studio lighting with the same warm glow from the hair and cool teal tones, sharp focus, fine photographic detail, shot on a full-frame camera. Keep all colors the same. No text, no logo."
	}
};

const editArg = process.argv.find((arg) => arg.startsWith("--edit="));
const editName = editArg ? editArg.slice("--edit=".length) : "curve-crop";
const edit = edits[editName];
if (!edit) {
	console.error(`Unknown edit "${editName}". Use one of: ${Object.keys(edits).join(", ")}`);
	process.exit(1);
}
const id = edit.id;
const sourceFile = edit.source;
const targetDir = edit.outDir || outDir;
const targetManifest = path.join(targetDir, "manifest.json");
fs.mkdirSync(targetDir, { recursive: true });
const outFile = path.join(targetDir, `${id}.png`);
const PROMPT = edit.prompt;

const PARAMS = {
	image_size: { width: edit.width || WIDTH, height: edit.height || HEIGHT },
	num_images: 1,
	output_format: "png",
	watermark: false,
	sync_mode: false,
	enable_safety_checker: false,
	enhance_prompt_mode: "standard"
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
	const previous = fs.existsSync(targetManifest)
		? JSON.parse(fs.readFileSync(targetManifest, "utf8"))
		: { results: [] };
	const results = previous.results.filter((item) => item.id !== entry.id);
	results.push(entry);
	fs.writeFileSync(targetManifest, JSON.stringify({ results }, null, "\t") + "\n");
}

if (fs.existsSync(outFile)) {
	console.log(`skip ${id}, ${outFile} already exists`);
	process.exit(0);
}

const sourceType = /\.jpe?g$/i.test(sourceFile) ? "image/jpeg" : "image/png";
const source = new Blob([fs.readFileSync(sourceFile)], { type: sourceType });
const sourceUrl = await fal.storage.upload(source);
console.log("uploaded source");

try {
	const result = await fal.subscribe(ENDPOINT, {
		input: {
			prompt: PROMPT,
			image_urls: [sourceUrl],
			...PARAMS
		},
		logs: true
	});
	const image = result.data?.images?.[0];
	if (!image?.url) {
		writeManifest({ id, model: ENDPOINT, prompt: PROMPT, parameters: PARAMS, source: sourceFile, requestId: result.requestId || null, error: "Result had no image URL. Not submitted again." });
		console.error(`${id} returned no image. Not submitted again.`);
		process.exit(1);
	}
	const response = await fetch(assertFalMediaUrl(image.url));
	if (!response.ok) {
		writeManifest({ id, model: ENDPOINT, prompt: PROMPT, parameters: PARAMS, source: sourceFile, requestId: result.requestId, imageUrl: image.url, error: `Image download failed with HTTP ${response.status}. Not submitted again.` });
		console.error(`${id} download failed. Not submitted again.`);
		process.exit(1);
	}
	fs.writeFileSync(outFile, Buffer.from(await response.arrayBuffer()));
	writeManifest({
		id,
		model: ENDPOINT,
		prompt: PROMPT,
		parameters: PARAMS,
		source: sourceFile,
		requestId: result.requestId,
		imageUrl: image.url,
		file: outFile,
		cost: {
			currency: "USD",
			amount: edit.cost || COST_USD,
			basis: edit.costBasis || "Published tentative Seedream 5.0 Pro edit price for one input image and one output at or under 1536×1536 area. Final pricing is not confirmed by fal."
		}
	});
	console.log(`saved ${id} ${result.requestId}`);
} catch (err) {
	const status = err instanceof ApiError ? err.status : null;
	const requestId = err instanceof ApiError ? err.requestId : null;
	const body = err instanceof ApiError ? err.body : null;
	const message = err instanceof Error ? err.message : "edit failed";
	writeManifest({ id, model: ENDPOINT, prompt: PROMPT, parameters: PARAMS, source: sourceFile, requestId, status, error: message, body });
	console.error(`${id} ${status || "error"} ${message}`);
	if (requestId) console.log(`request ${requestId}`);
	process.exit(1);
}
