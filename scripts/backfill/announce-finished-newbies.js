#!/usr/bin/env node
/**
 * Publishes the "Welcome @handle" post for origin-story signups who finished
 * both steps but never got one, so they show up in the home Newbies row.
 * Steps recorded as "existing" were done before the origin story, so those accounts are skipped.
 * Dry run by default: lists who would be announced.
 *
 * Usage:
 *   node scripts/backfill/announce-finished-newbies.js
 *   node scripts/backfill/announce-finished-newbies.js --apply
 */
import ws from "ws";
import { loadEnv } from "../repo-root.cjs";
import { createDb } from "../../server/db/index.js";
import { originStoryState } from "../../server/services/account/originStory.js";
import { announceNewbie } from "../../server/services/account/newbieAnnouncement.js";
import { isNewUserCreation } from "../../shared/newUserCreation.js";

loadEnv();
globalThis.WebSocket ??= ws;

const apply = process.argv.includes("--apply");
const { account } = createDb();
const { client, queries, storage } = account;

const users = [];
for (let from = 0; ; from += 1000) {
	const { data, error } = await client.from("prsn_users").select("id, created_at, meta").not("meta->origin_story", "is", null).order("id", { ascending: true }).range(from, from + 999);
	if (error) throw error;
	users.push(...(data || []));
	if (!data || data.length < 1000) break;
}

const pending = [];
for (const user of users) {
	const record = user.meta?.origin_story;
	if (record?.username === "existing" || record?.avatar === "existing") continue;
	const { data: profile, error } = await client.from("prsn_user_profiles").select("user_id, user_name, display_name, avatar_url, meta").eq("user_id", user.id).maybeSingle();
	if (error) throw error;
	if (!originStoryState(user, profile)?.complete) continue;
	const creations = await queries.selectCreatedImagesForUser.all(user.id, { limit: 200, includeUnavailable: true });
	if ((creations || []).some((row) => isNewUserCreation(row))) continue;
	const avatar = (creations || []).find((row) => !row.published && String(row.filename || "").startsWith(`profile_avatar_${user.id}_`));
	pending.push({ user, profile, creationId: avatar?.id ?? null });
}

console.log(`${users.length} origin-story accounts; ${pending.length} finished without a welcome post.`);
for (const { user, profile, creationId } of pending) console.log(`  ${user.id}: @${profile.user_name} (joined ${user.created_at}) ${creationId ? `publishes avatar creation ${creationId}` : "uses saved avatar"}`);

if (!apply) {
	console.log("Dry run. Re-run with --apply to publish their welcome posts.");
	process.exit(0);
}

let announced = 0;
for (const { user, profile, creationId } of pending) {
	const id = await announceNewbie({ queries, storage, user, profile, creationId });
	if (id) announced += 1;
	else console.warn(`  ${user.id}: skipped (no avatar image available)`);
}
console.log(`Announced ${announced} newcomers.`);
process.exit(0);
