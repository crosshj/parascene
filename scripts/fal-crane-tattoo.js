/**
 * Origami crane tattoo: tight Seedream crops.
 *
 * Uses FAL_KEY from .env at the repo root. Does not call the app server.
 *   node scripts/fal-crane-tattoo.js --set=lineart
 *   node scripts/fal-crane-tattoo.js --set=denim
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

const lineArt = [
	{
		id: "01-lower-stomach",
		note: "Stomach fills the frame, straight on. Outline crane on the lower left abdomen.",
		prompt: "Extreme close-up of an adult woman's stomach. Skin fills the entire frame edge to edge: navel, soft curve of the waist, lower abdomen. No face, no background. On the lower left abdomen is a fine-line tattoo of a traditional origami crane drawn only as thin black outlines: straight lines tracing the folds and triangular wings, no fill, no shading, no color inside the shapes. It reads clearly as folded paper geometry, not a real bird. A thin black waistband edge crosses the bottom of the frame. Warm low side light on luminous skin texture, deep shadow falling off one side. Dark editorial art photography. No text, no logo."
	},
	{
		id: "05-stomach-curve",
		note: "Same straight-on stomach shot as 01, with a contrapposto curve through the navel line.",
		prompt: "Extreme close-up of an adult woman's stomach, straight on. Skin fills the entire frame edge to edge: navel, waist, lower abdomen. No face, no background. She stands in strong contrapposto: weight on one leg, her left hip pushed out and up, her ribcage shifted the opposite way. The center line of her body runs from the top of the frame through the navel in a clear S-curve, not straight. One side of the waist is pinched into a deep curve, the other side is long and stretched. On the lower left abdomen, on the raised hip, is a fine-line tattoo of a traditional origami crane drawn only as thin black outlines: straight fold lines and triangular wings, no fill, no shading. Clearly folded paper, not a real bird. A thin black waistband edge tilts across the bottom of the frame, following the angle of the hips. Warm low side light on luminous skin texture, deep shadow on one side. Dark editorial art photography. No text, no logo."
	},
	{
		id: "07-curve-large",
		note: "05 pushed further: deeper contrapposto, and the outline crane spans from hip bone to navel.",
		prompt: "Extreme close-up of an adult woman's stomach. Skin fills the entire frame edge to edge: ribs, navel, waist, lower abdomen. No face, no background. She stands in deep contrapposto: her left hip pushed far out and up, her ribcage swung hard the opposite way, so the center line of her body bends through the navel in a strong S-curve. The waist on one side folds into a deep pinched curve, the other side stretches long. A large fine-line tattoo of a traditional origami crane covers most of the lower left abdomen, from the hip bone up to the level of the navel, one wing tip reaching toward the center line. Thin black outlines only: straight fold lines and long triangular wings, no fill, no shading. Clearly folded paper, not a real bird. A black waistband edge tilts steeply across the bottom of the frame. Warm hard side light raking across the skin, deep shadow swallowing one side. Dark editorial art photography. No text, no logo."
	},
	{
		id: "08-curve-oblique",
		note: "Slight oblique angle on the raised hip. Very large outline crane wrapping the curve of the hip.",
		prompt: "Extreme close-up of an adult woman's stomach and raised left hip, camera slightly oblique so the hip swells toward the lens. Skin fills the entire frame. No face, no background. Strong contrapposto, torso twisted against the hips, the center line of her body sweeping in a curve through the navel and off the frame. A very large fine-line tattoo of a traditional origami crane occupies the whole lower left abdomen and wraps around the curve of the hip, its wings spanning nearly a third of the frame width. Thin black outlines only: straight fold lines, sharp triangular wings and tail, no fill, no shading. Clearly folded paper, not a real bird. A black waistband edge cuts low across the hip at an angle. Single hard light from the side tracing the waist and hip, rich shadows. Dark editorial art photography. No text, no logo."
	},
	{
		id: "09-curvy-three-quarter",
		note: "Full curvaceous figure, three-quarter angle, camera pulled back to the whole waist-to-hip curve.",
		prompt: "Intimate close fashion portrait of an adult woman with a naturally full, curvaceous hourglass figure, framed from just below the chest to the upper thighs. No face. Wide rounded hips, a defined but soft waist, gentle fullness across the lower abdomen, natural softness and smooth anatomical transitions. No visible abdominal muscles, no protruding hip bones, no rib definition, not a skinny model. Three-quarter camera angle, camera pulled back slightly to capture the full curve of waist and hips. Asymmetrical standing pose: weight on one leg, left hip raised, torso turned gently against the hips, creating a strong sculptural silhouette. On the lower left abdomen is a minimalist fine-line tattoo of a traditional origami crane in thin black outlines only, sharp straight fold lines and triangular wings, no fill, no shading, clearly folded paper. A black waistband sits low on the hips. Directional side light with soft tonal gradients rolling across rounded skin, dark background. The contrast between soft rounded anatomy and sharp geometric linework defines the image. Dark editorial art photography. No text, no logo."
	},
	{
		id: "10-curvy-silhouette",
		note: "Same figure turned further, hip toward the light, a stronger rim-lit silhouette against black.",
		prompt: "Intimate close fashion portrait of an adult woman with a naturally full, curvaceous hourglass figure, framed from the lower ribs to mid-thigh. No face. Wide rounded hips, soft defined waist, gentle fullness across the lower abdomen, smooth natural transitions. No muscle definition, no hip bones showing, no ribs, not athletic. Camera at a three-quarter angle from her left, pulled back enough to show the full sweep of waist into hip. Asymmetrical standing pose: weight shifted onto her right leg, left hip rounded out toward the light, shoulders turned slightly away, one arm relaxed out of frame. A minimalist black fine-line origami crane tattoo on the lower left abdomen, thin outlines only, crisp straight fold lines and pointed triangular wings, unfilled, unmistakably folded paper. Black low-rise waistband. Warm directional light from one side with soft gradients across the curves and a gentle rim along the hip, the far side dissolving into a dark background. Soft rounded anatomy against sharp geometric linework. Dark editorial art photography. No text, no logo."
	},
	{
		id: "02-hip-crop",
		note: "Stomach and hip bone at an oblique angle. Larger outline crane following the hip.",
		prompt: "Extreme close-up of an adult woman's lower stomach and hip bone, seen from a low oblique angle as her body twists. Skin fills the whole frame, the waist curve cutting a diagonal. No face. Beside the hip bone is a large fine-line tattoo of an origami crane in thin black outline only: crisp straight fold lines and triangular wings, completely unfilled, no shading. Unmistakably folded paper, not a real bird. A thin black waistband edge at the frame's lower corner. Hard raking light, luminous skin, falling into black shadow. Dark editorial art photography. No text, no logo."
	},
	{
		id: "03-tramp-stamp",
		note: "Lower back fills the frame, straight on. Centered outline crane above the waistband.",
		prompt: "Extreme close-up from behind of an adult woman's lower back. Skin fills the entire frame edge to edge: the spine groove, the two dimples of the lower back, the waist curving in at both sides. No face, no background. Centered just above a low black waistband is a fine-line tattoo of an origami crane, wings spread symmetrically, drawn only as thin black outlines of the folds: no fill, no shading, no color. Clearly folded paper geometry, not a real bird. Soft overhead light on luminous skin, edges fading to shadow. Dark editorial art photography. No text, no logo."
	},
	{
		id: "04-arch",
		note: "Lower back from a low oblique angle with a deep arch. Outline crane in thin red line.",
		prompt: "Extreme close-up from a low oblique angle behind an adult woman, her lower back deeply arched so the skin curves steeply through the frame. Skin fills the whole frame, the spine groove leading the eye. No face, no background. On the lower back above a thin black waistband is a fine-line tattoo of an origami crane in thin deep-red outline only: straight fold lines, triangular wings, totally unfilled, no shading. Unmistakably folded paper, not a real bird. Single hard side light, luminous skin, the far side dropping into black. Dark editorial art photography. No text, no logo."
	}
];

const DENIM_TATTOO = "On her left lower abdomen, just above the waistband, is a distinctive geometric origami crane tattoo: bold black linework, angular folded-paper shading on alternating facets, and a single selective vermilion accent on one wing. It reads clearly as folded paper, not a real bird.";

const denim = [
	{
		id: "01-three-quarter",
		note: "Three-quarter view from her left. Hip raised toward camera, ribcage swung away, waist pinched on the near side.",
		prompt: `Tightly cropped fashion editorial of an adult woman with a pronounced hourglass silhouette, frame running from just below the chest to mid-thigh. No face. Oblique three-quarter camera angle from her left side. Exaggerated contrapposto: her left hip raised and pushed toward the camera, her ribcage swung the opposite way, torso twisted against the hips, waist sharply curved. She wears low-rise black denim with silver rivets and a silver button, a cropped black top just out of frame. ${DENIM_TATTOO} Hard directional light from the side tracing the curve of waist and hip, deep shadows. Strong diagonal composition, rebellious underground fashion aesthetic, confident body language. Not straight-on, not symmetrical. No text, no logo.`
	},
	{
		id: "02-low-angle",
		note: "Low camera looking up the hip. Thumb hooked in the belt loop, torso leaning back and away.",
		prompt: `Tightly cropped fashion editorial of an adult woman with a pronounced hourglass silhouette, shot from a low oblique angle looking up along her raised left hip. No face. Exaggerated contrapposto, hip thrust high, her torso leaning back and twisting away from the hips so the waist bends in a sharp curve. One thumb is hooked into the belt loop of low-rise black denim with silver hardware. ${DENIM_TATTOO} Single hard light from above and behind, rim light along the waist and hip, the rest falling into deep shadow. Steep diagonal composition, rebellious underground fashion aesthetic, confident body language. Not straight-on, not symmetrical. No text, no logo.`
	},
	{
		id: "03-profile-twist",
		note: "Near-profile. Hips side-on, torso turned back toward camera, long diagonal from ribs to raised hip.",
		prompt: `Tightly cropped fashion editorial of an adult woman with a pronounced hourglass silhouette. No face. Camera nearly in profile: her hips turned side-on to the lens while her torso twists back toward the camera, creating a strong spiral through the waist. Left hip raised, waist cinched into a deep curve, a long diagonal line from ribcage to hip. Low-rise black denim with silver studs and a silver zipper pull, sitting low on the raised hip. ${DENIM_TATTOO} Directional light raking across the body so the curves of waist and hip are traced in highlight against black. Dramatic diagonal composition, rebellious underground fashion aesthetic, confident body language. Not straight-on, not symmetrical. No text, no logo.`
	},
	{
		id: "04-tilted-frame",
		note: "Camera tilted with the hip line. Hand on the raised hip, a chain on the belt loop, hard shadows.",
		prompt: `Tightly cropped fashion editorial of an adult woman with a pronounced hourglass silhouette, camera tilted so the hip line cuts the frame on a hard diagonal. No face. Oblique three-quarter angle. Exaggerated contrapposto: weight on one leg, left hip raised, waist sharply curved, torso twisted the other way. One hand rests on the raised hip, fingers at the waistband. Low-rise black denim with silver hardware and a thin silver chain hanging from a belt loop. ${DENIM_TATTOO} High-contrast directional light, sculptural shadows along the waist, black background. Gritty rebellious underground fashion aesthetic, confident body language. Not straight-on, not symmetrical. No text, no logo.`
	}
];

const sets = {
	lineart: { dir: "scripts/.local/crane-tattoo", candidates: lineArt },
	denim: { dir: "scripts/.local/crane-denim", candidates: denim }
};

const setArg = process.argv.find((arg) => arg.startsWith("--set="));
const setName = setArg ? setArg.slice("--set=".length) : "lineart";
const set = sets[setName];
if (!set) {
	console.error(`Unknown set "${setName}". Use one of: ${Object.keys(sets).join(", ")}`);
	process.exit(1);
}
const outDir = path.join(root, set.dir);
const candidates = set.candidates;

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

function withPrevious(record) {
	const current = new Map(record.results.map((item) => [item.id, item]));
	const merged = candidates
		.map((candidate) => current.get(candidate.id) || alreadySaved.get(candidate.id))
		.filter(Boolean);
	for (const [id, item] of alreadySaved) {
		if (!current.has(id) && !candidates.some((candidate) => candidate.id === id)) merged.push(item);
	}
	return { ...record, results: merged };
}

function writeManifest(record) {
	fs.writeFileSync(path.join(outDir, "manifest.json"), JSON.stringify(withPrevious(record), null, "\t") + "\n");
}

function writeSheet(record) {
	const cards = withPrevious(record).results.filter((item) => item.file).map((item) => {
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
<title>Crane tattoo candidates</title>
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
	<h1>Origami crane tattoo — Seedream 5.0 Pro</h1>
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
