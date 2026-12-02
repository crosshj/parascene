import { lookup } from "node:dns/promises";
import { createWriteStream } from "node:fs";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import net from "node:net";
import Busboy from "busboy";
import sharp from "sharp";
import { IMPORT_VIDEO_MAX_BYTES, importedVideoFilters, isDirectVideoFileUrl, planImportedVideo } from "../../../shared/importVideoBudget.js";
import { createPlaceholderImageBuffer } from "./creationJob.js";
import { loadBlueCdnContext, mintCdnFetchLink, mintCdnUpload } from "./blueCdn.js";

const execFileAsync = promisify(execFile);
const FFMPEG_BIN = process.env.FFMPEG_BIN || "ffmpeg";
const FFPROBE_BIN = process.env.FFPROBE_BIN || "ffprobe";
const SOURCE_MAX_BYTES = 1024 * 1024 * 1024;

function httpError(status, message) {
	const error = new Error(message);
	error.status = status;
	return error;
}

function isPrivateAddress(address) {
	const version = net.isIP(address);
	if (version === 4) {
		const [a, b] = address.split(".").map(Number);
		if (a === 0 || a === 10 || a === 127) return true;
		if (a === 169 && b === 254) return true;
		if (a === 172 && b >= 16 && b <= 31) return true;
		if (a === 192 && b === 168) return true;
		if (a === 100 && b >= 64 && b <= 127) return true;
		return false;
	}
	if (version === 6) {
		const lower = address.toLowerCase();
		return lower === "::1" || lower.startsWith("fc") || lower.startsWith("fd") || lower.startsWith("fe80");
	}
	return true;
}

async function assertPublicHttpUrl(value) {
	let parsed;
	try {
		parsed = new URL(String(value || "").trim());
	} catch {
		throw httpError(400, "Paste a video link.");
	}
	if (parsed.protocol !== "http:" && parsed.protocol !== "https:") throw httpError(400, "Paste a video link.");
	if (!isDirectVideoFileUrl(parsed.toString())) throw httpError(400, "Paste a video link.");
	const host = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
	if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) {
		throw httpError(400, "Paste a video link.");
	}
	const addresses = net.isIP(host) ? [host] : (await lookup(host, { all: true, verbatim: true })).map((entry) => entry.address);
	if (!addresses.length || addresses.some((address) => isPrivateAddress(address))) {
		throw httpError(400, "Paste a video link.");
	}
	return parsed.toString();
}

function displaySize(stream) {
	let width = Number(stream?.width) || 0;
	let height = Number(stream?.height) || 0;
	const rotation = Number(stream?.tags?.rotate ?? stream?.side_data_list?.find((item) => item && item.rotation != null)?.rotation ?? 0);
	if (Math.abs(rotation) % 180 === 90) [width, height] = [height, width];
	return { width, height };
}

async function probeVideo(sourcePath) {
	let probe;
	try {
		const result = await execFileAsync(FFPROBE_BIN, [
			"-v", "error", "-show_streams", "-show_format", "-of", "json", sourcePath
		], { maxBuffer: 1024 * 1024, timeout: 30_000 });
		probe = JSON.parse(result.stdout || "{}");
	} catch {
		throw httpError(400, "Could not read that video.");
	}
	const video = (probe.streams || []).find((stream) => stream?.codec_type === "video");
	if (!video) throw httpError(400, "Could not read that video.");
	const { width, height } = displaySize(video);
	const duration = Number(probe.format?.duration || video.duration);
	const hasAudio = (probe.streams || []).some((stream) => stream?.codec_type === "audio");
	return { width, height, duration, hasAudio };
}

async function renderImportedVideo(sourcePath, plan, hasAudio) {
	const directory = path.dirname(sourcePath);
	const outputPath = path.join(directory, "imported.mp4");
	const posterPath = path.join(directory, "poster.png");
	const filters = importedVideoFilters(plan);
	const args = ["-y", "-v", "error", "-i", sourcePath, "-filter_complex", hasAudio ? `${filters.video};${filters.audio}` : filters.video, "-map", "[v]"];
	if (hasAudio) args.push("-map", "[a]", "-c:a", "aac", "-b:a", "128k");
	else args.push("-an");
	args.push("-c:v", "libx264", "-preset", "veryfast", "-crf", "25", "-pix_fmt", "yuv420p", "-movflags", "+faststart", outputPath);
	try {
		await execFileAsync(FFMPEG_BIN, args, { maxBuffer: 1024 * 1024, timeout: 5 * 60_000 });
	} catch {
		throw httpError(422, "Could not prepare that video.");
	}
	const info = await stat(outputPath);
	if (!info.size) throw httpError(422, "Could not prepare that video.");
	if (info.size > IMPORT_VIDEO_MAX_BYTES) throw httpError(413, "That clip is too long.");
	let poster = null;
	try {
		await execFileAsync(FFMPEG_BIN, [
			"-y", "-v", "error",
			"-ss", plan.frame.toFixed(3),
			"-i", sourcePath,
			"-frames:v", "1",
			"-vf", filters.poster,
			posterPath
		], { maxBuffer: 1024 * 1024, timeout: 60_000 });
		poster = await readFile(posterPath);
		if (!poster.length) poster = null;
	} catch {
		poster = null;
	}
	return { video: await readFile(outputPath), poster };
}

function titleFromFilename(filename) {
	const base = path.basename(String(filename || "Video")).replace(/[\u0000-\u001f]/g, "");
	const stem = base.replace(/\.[a-z0-9]{1,8}$/i, "").trim();
	return (stem || "Video").slice(0, 200);
}

async function writeLimited(stream, sourcePath) {
	let total = 0;
	const limiter = new Transform({
		transform(chunk, _encoding, callback) {
			total += chunk.length;
			if (total > SOURCE_MAX_BYTES) callback(httpError(413, "Video files must be 1 GB or smaller."));
			else callback(null, chunk);
		}
	});
	await pipeline(stream, limiter, createWriteStream(sourcePath));
}

function storedVideoKey(value) {
	const raw = String(value || "").trim();
	if (!raw || raw.startsWith("blob:") || raw.startsWith("data:")) return "";
	let pathname = raw;
	try {
		pathname = new URL(raw, "http://local").pathname;
	} catch {
		return "";
	}
	const markers = ["/api/creations/media/", "/api/videos/created/"];
	for (const marker of markers) {
		const index = pathname.indexOf(marker);
		if (index < 0) continue;
		let key = "";
		try {
			key = decodeURIComponent(pathname.slice(index + marker.length));
		} catch {
			return "";
		}
		if (!key || key.includes("..") || key.includes("\\")) return "";
		return key;
	}
	return "";
}

async function downloadVideo(url, sourcePath) {
	let current = await assertPublicHttpUrl(url);
	for (let hop = 0; hop < 4; hop += 1) {
		const response = await fetch(current, { redirect: "manual", signal: AbortSignal.timeout(120_000) });
		if ([301, 302, 303, 307, 308].includes(response.status)) {
			const next = response.headers.get("location");
			if (!next) throw httpError(400, "Could not download that video.");
			current = await assertPublicHttpUrl(new URL(next, current).toString());
			continue;
		}
		if (!response.ok || !response.body) throw httpError(400, "Could not download that video.");
		const type = String(response.headers.get("content-type") || "").toLowerCase();
		if (type && !type.startsWith("video/") && !type.includes("octet-stream") && !type.includes("mp4") && !type.includes("webm") && !type.includes("quicktime")) {
			throw httpError(400, "That link is not a video file.");
		}
		const declared = Number(response.headers.get("content-length"));
		if (Number.isFinite(declared) && declared > SOURCE_MAX_BYTES) throw httpError(413, "Video files must be 1 GB or smaller.");
		await writeLimited(Readable.fromWeb(response.body), sourcePath);
		return;
	}
	throw httpError(400, "Could not download that video.");
}

export async function receiveImportVideo(req) {
	const directory = await mkdtemp(path.join(tmpdir(), "parascene-import-video-"));
	const sourcePath = path.join(directory, "source.bin");
	const fields = {};
	let wroteFile = false;
	let limited = false;
	try {
		await new Promise((resolve, reject) => {
			const busboy = Busboy({ headers: req.headers, limits: { fileSize: SOURCE_MAX_BYTES, files: 1, fields: 24 } });
			const writes = [];
			busboy.on("field", (name, value) => { fields[name] = value; });
			busboy.on("file", (name, file) => {
				if (name !== "video") {
					file.resume();
					return;
				}
				wroteFile = true;
				file.on("limit", () => { limited = true; });
				writes.push(writeLimited(file, sourcePath).catch(reject));
			});
			busboy.on("error", reject);
			busboy.on("finish", () => Promise.all(writes).then(resolve, reject));
			req.pipe(busboy);
		});
	} catch (error) {
		await rm(directory, { recursive: true, force: true }).catch(() => undefined);
		throw error;
	}
	if (limited) {
		await rm(directory, { recursive: true, force: true }).catch(() => undefined);
		throw httpError(413, "Video files must be 1 GB or smaller.");
	}
	return { directory, sourcePath, fields, wroteFile };
}

export async function importVideoCreation({
	userId,
	directory,
	sourcePath,
	fields = {},
	wroteFile = false,
	queries,
	storage
}) {
	const uid = Number(userId);
	if (!Number.isFinite(uid) || uid <= 0) throw httpError(401, "Unauthorized");
	if (typeof storage?.uploadVideo !== "function" || typeof storage?.uploadImage !== "function") {
		throw httpError(503, "Video upload not available");
	}
	if (typeof queries?.insertCreatedImage?.run !== "function") throw httpError(503, "Create storage not available");
	try {
		return await storeImportedVideo({ uid, directory, sourcePath, fields, wroteFile, queries, storage });
	} finally {
		await rm(directory, { recursive: true, force: true }).catch(() => undefined);
	}
}

async function storeImportedVideo({ uid, sourcePath, fields, wroteFile, queries, storage }) {

	const url = typeof fields.url === "string" ? fields.url.trim() : "";
	if (!wroteFile) {
		if (!url) throw httpError(400, "Choose a video.");
		await downloadVideo(url, sourcePath);
	}
	const sourceInfo = await stat(sourcePath).catch(() => null);
	if (!sourceInfo?.size) throw httpError(400, "Choose a video.");

	const probed = await probeVideo(sourcePath);
	const plan = planImportedVideo({
		width: probed.width,
		height: probed.height,
		duration: probed.duration,
		ratio: fields.ratio,
		panX: fields.pan_x,
		panY: fields.pan_y,
		start: fields.start,
		end: fields.end,
		frame: fields.frame,
	});
	const rendered = await renderImportedVideo(sourcePath, plan, probed.hasAudio);
	const filename = typeof fields.filename === "string" && fields.filename.trim() ? fields.filename.trim() : "video.mp4";
	const title = titleFromFilename(filename);
	const timestamp = Date.now();
	const random = Math.random().toString(36).substring(2, 9);
	const videoFilename = `video/${uid}_${timestamp}_${random}.mp4`;
	const videoUrl = await storage.uploadVideo(rendered.video, videoFilename, { contentType: "video/mp4" });

	let poster = rendered.poster;
	let usedPlaceholder = false;
	if (!poster) {
		poster = await createPlaceholderImageBuffer();
		usedPlaceholder = true;
	}
	let width = plan.output.width;
	let height = plan.output.height;
	try {
		const meta = await sharp(poster, { failOn: "none" }).metadata();
		if (meta.width > 0) width = meta.width;
		if (meta.height > 0) height = meta.height;
		poster = await sharp(poster, { failOn: "none" }).png().toBuffer();
	} catch {
		// Keep the rendered still.
	}
	const stillFilename = `${uid}_${timestamp}_${random}.png`;
	const filePath = await storage.uploadImage(poster, stillFilename);
	const creationToken = typeof fields.creation_token === "string" ? fields.creation_token.trim() : "";
	const meta = {
		media_type: "video",
		video: {
			filename: videoFilename,
			file_path: videoUrl,
			content_type: "video/mp4",
			duration: plan.duration,
		},
		import: {
			provider: wroteFile ? "file" : "url",
			filename: path.basename(String(filename)).replace(/[\u0000-\u001f]/g, "").slice(0, 200) || "video.mp4",
			...(url ? { url } : {}),
			ratio: plan.ratio,
			pan_x: plan.panX,
			pan_y: plan.panY,
			start: plan.start,
			end: plan.end,
			frame: plan.frame,
		},
		completed_at: new Date().toISOString(),
		...(usedPlaceholder ? { cover_placeholder: true } : {}),
		...(creationToken ? { creation_token: creationToken } : {}),
	};
	const insertResult = await queries.insertCreatedImage.run(uid, stillFilename, filePath, width, height, null, "completed", meta);
	const creationId = Number(insertResult?.insertId);
	if (!Number.isFinite(creationId) || creationId <= 0) throw httpError(500, "Failed to create video");
	if (title && typeof queries.updateCreatedImage?.run === "function") {
		try {
			await queries.updateCreatedImage.run(creationId, uid, title, null, false);
		} catch {
			// Title is best-effort.
		}
	}
	return {
		id: creationId,
		status: "completed",
		media_type: "video",
		title,
		url: filePath,
		video_url: videoUrl,
	};
}

/** Trim and crop a staged video into a file a model can receive. Does not create a creation. */
export async function prepareInputVideo({
	userId,
	directory,
	sourcePath,
	fields = {},
	wroteFile = false,
	storage,
	queries
}) {
	const uid = Number(userId);
	if (!Number.isFinite(uid) || uid <= 0) throw httpError(401, "Unauthorized");
	try {
		const url = typeof fields.url === "string" ? fields.url.trim() : "";
		if (!wroteFile) {
			if (!url) throw httpError(400, "Choose a video.");
			const stored = storedVideoKey(url);
			if (stored) {
				if (typeof storage?.getVideoBuffer !== "function") throw httpError(503, "Video upload not available");
				const buffer = await storage.getVideoBuffer(stored).catch(() => {
					throw httpError(400, "Could not read that video.");
				});
				if (!buffer?.length) throw httpError(400, "Could not read that video.");
				if (buffer.length > SOURCE_MAX_BYTES) throw httpError(413, "Video files must be 1 GB or smaller.");
				await writeFile(sourcePath, buffer);
			} else {
				await downloadVideo(url, sourcePath);
			}
		}
		const sourceInfo = await stat(sourcePath).catch(() => null);
		if (!sourceInfo?.size) throw httpError(400, "Choose a video.");
		const probed = await probeVideo(sourcePath);
		const plan = planImportedVideo({
			width: probed.width,
			height: probed.height,
			duration: probed.duration,
			ratio: fields.ratio,
			panX: fields.pan_x,
			panY: fields.pan_y,
			start: fields.start,
			end: fields.end,
			frame: fields.frame,
		});
		const rendered = await renderImportedVideo(sourcePath, plan, probed.hasAudio);
		const ctx = await loadBlueCdnContext(queries);
		const minted = await mintCdnUpload(ctx, {
			pin: false,
			contentType: "video/mp4",
			filename: "input.mp4"
		});
		const putRes = await fetch(minted.upload_url, {
			method: "PUT",
			headers: { "Content-Type": "video/mp4" },
			body: rendered.video
		});
		if (!putRes.ok) throw httpError(502, "Could not store that video.");
		const link = await mintCdnFetchLink(ctx, minted.object_id);
		return { url: link.url, duration: plan.duration };
	} finally {
		await rm(directory, { recursive: true, force: true }).catch(() => undefined);
	}
}
