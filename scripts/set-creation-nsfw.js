#!/usr/bin/env node
/**
 * Set or clear meta.nsfw on a creation, then refresh the feed cache.
 *
 *   node scripts/set-creation-nsfw.js 38491
 *   node scripts/set-creation-nsfw.js /creations/38491
 *   node scripts/set-creation-nsfw.js 38491 --off
 */
import { loadEnv } from "./repo-root.cjs";

loadEnv();

import { createSupabaseContext } from "../server/db/supabase.js";
import { createCreateStore } from "../server/db/create.js";
import { bumpFeedVersionCounter } from "../server/services/feed/feedVersion.js";
import { invalidateFeedCatalogSnapshot } from "../server/services/feed/ranking/catalogSnapshot.js";

function creationIdFromArg(arg) {
	const text = String(arg || "").trim();
	if (/^\d+$/.test(text)) return Number(text);
	const match = text.match(/\/creations\/(\d+)(?:\/|$|\?|#)/);
	if (match) return Number(match[1]);
	return null;
}

function parseArgs(argv) {
	let off = false;
	const ids = [];
	for (const arg of argv) {
		if (arg === "--off") {
			off = true;
			continue;
		}
		const id = creationIdFromArg(arg);
		if (!id) {
			throw new Error(`Not a creation id or /creations/<id> path: ${arg}`);
		}
		ids.push(id);
	}
	return { off, ids };
}

function parseMeta(raw) {
	if (raw == null) return {};
	if (typeof raw === "object") return raw;
	if (typeof raw !== "string") return {};
	try {
		const parsed = JSON.parse(raw);
		return parsed && typeof parsed === "object" ? parsed : {};
	} catch {
		return {};
	}
}

async function main() {
	const { off, ids } = parseArgs(process.argv.slice(2));
	if (!ids.length) {
		console.error("Usage: node scripts/set-creation-nsfw.js <creation id or /creations/id> [--off]");
		process.exit(1);
	}
	const want = !off;
	const { client } = createSupabaseContext();
	const { queries } = createCreateStore({ client });
	let changed = 0;
	for (const id of ids) {
		const row = await queries.selectCreatedImageByIdAnyUser.get(id);
		if (!row) {
			console.error(`${id} not found`);
			process.exitCode = 1;
			continue;
		}
		const meta = parseMeta(row.meta);
		if (meta.nsfw === want) {
			console.log(`${id} nsfw ${want} (already)`);
			continue;
		}
		const result = await queries.updateCreatedImageMetaAnyUser.run(id, { ...meta, nsfw: want });
		if (!result?.changes) {
			console.error(`${id} update failed`);
			process.exitCode = 1;
			continue;
		}
		changed += 1;
		console.log(`${id} nsfw ${want} (updated)`);
	}
	if (!changed) return;
	await bumpFeedVersionCounter(queries);
	let catalog = "no_redis";
	try {
		catalog = (await invalidateFeedCatalogSnapshot()) ? "cleared" : "no_redis";
	} catch (err) {
		catalog = "invalidate_failed";
		console.error("[set-creation-nsfw] catalog", err?.message || err);
	}
	console.log(`feed cache refreshed (${catalog})`);
}

main().catch((err) => {
	console.error("[set-creation-nsfw]", err?.message || err);
	process.exit(1);
});
