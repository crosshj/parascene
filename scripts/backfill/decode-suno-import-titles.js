#!/usr/bin/env node
/**
 * Suno imports stored titles with HTML entities left in (e.g. `Who&#x27;s`).
 * Decodes the creation title and meta.import.title for every Suno import.
 * Dry run by default: lists the titles that would change.
 *
 * Usage:
 *   node scripts/backfill/decode-suno-import-titles.js
 *   node scripts/backfill/decode-suno-import-titles.js --apply
 */
import ws from "ws";
import { loadEnv } from "../repo-root.cjs";
import { createSupabaseContext } from "../../server/db/supabase.js";
import { decodeHtmlEntities } from "../../shared/index.js";

loadEnv();
globalThis.WebSocket ??= ws;

const apply = process.argv.includes("--apply");
const { client } = createSupabaseContext();
const ENTITY_RE = /&(?:#x[0-9a-f]+|#\d+|[a-z]+);/i;

const rows = [];
for (let from = 0; ; from += 1000) {
	const { data, error } = await client.from("prsn_created_images").select("id, title, meta").filter("meta->import->>provider", "eq", "suno").order("id", { ascending: true }).range(from, from + 999);
	if (error) throw error;
	rows.push(...(data || []));
	if (!data || data.length < 1000) break;
}

const pending = [];
for (const row of rows) {
	const importTitle = row.meta?.import?.title;
	const titleChanged = typeof row.title === "string" && ENTITY_RE.test(row.title);
	const importChanged = typeof importTitle === "string" && ENTITY_RE.test(importTitle);
	if (!titleChanged && !importChanged) continue;
	pending.push({
		id: row.id,
		before: row.title || importTitle,
		title: titleChanged ? decodeHtmlEntities(row.title) : row.title,
		meta: importChanged ? { ...row.meta, import: { ...row.meta.import, title: decodeHtmlEntities(importTitle) } } : row.meta,
	});
}

console.log(`${rows.length} Suno imports; ${pending.length} have encoded titles.`);
for (const row of pending) console.log(`  ${row.id}: ${row.before} -> ${row.title ?? row.meta.import.title}`);

if (!apply) {
	console.log("Dry run. Re-run with --apply to fix these titles.");
	process.exit(0);
}

for (const row of pending) {
	const { error } = await client.from("prsn_created_images").update({ title: row.title, meta: row.meta }).eq("id", row.id);
	if (error) throw error;
}
console.log(`Fixed ${pending.length} titles.`);
