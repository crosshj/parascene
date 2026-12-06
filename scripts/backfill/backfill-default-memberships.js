#!/usr/bin/env node
/**
 * Give existing accounts the default DMs, channels and servers that new accounts get at signup.
 * Dry run by default: prints how many memberships each account is missing.
 *
 * Usage:
 *   node scripts/backfill/backfill-default-memberships.js
 *   node scripts/backfill/backfill-default-memberships.js --apply
 */
import ws from "ws";
import { loadEnv } from "../repo-root.cjs";
import { createSupabaseContext } from "../../server/db/supabase.js";
import {
	applyDefaultMemberships,
	DEFAULT_CHANNEL_SLUGS,
	DEFAULT_DM_USERNAMES,
	loadDefaultMembershipTargets,
} from "../../server/services/account/defaultMemberships.js";

loadEnv();
globalThis.WebSocket ??= ws;

const apply = process.argv.includes("--apply");
const { client } = createSupabaseContext();

async function all(table, columns, filter = (query) => query) {
	const rows = [];
	for (let from = 0; ; from += 1000) {
		const { data, error } = await filter(client.from(table).select(columns)).range(from, from + 999);
		if (error) throw error;
		rows.push(...(data || []));
		if (!data || data.length < 1000) return rows;
	}
}

const targets = await loadDefaultMembershipTargets(client);
const users = await all("prsn_users", "id");
const channelMembers = await all("prsn_chat_members", "thread_id, user_id", (query) => query.in("thread_id", targets.channelIds));
const serverMembers = await all("prsn_server_members", "server_id, user_id", (query) => query.in("server_id", targets.servers.map((server) => server.id)));
const dmThreads = (await all("prsn_chat_threads", "id, dm_pair_key", (query) => query.eq("type", "dm")))
	.filter((row) => String(row.dm_pair_key || "").split(":").map(Number).some((id) => targets.dmUserIds.includes(id)));
const dmKeys = new Map(dmThreads.map((row) => [row.dm_pair_key, Number(row.id)]));
const dmMembers = [];
for (let index = 0; index < dmThreads.length; index += 200) {
	const ids = dmThreads.slice(index, index + 200).map((row) => Number(row.id));
	dmMembers.push(...await all("prsn_chat_members", "thread_id, user_id", (query) => query.in("thread_id", ids)));
}
const hasMember = new Set([...channelMembers, ...dmMembers].map((row) => `${row.thread_id}:${row.user_id}`));
const hasServer = new Set(serverMembers.map((row) => `${row.server_id}:${row.user_id}`));

console.log(`Defaults: DMs with ${DEFAULT_DM_USERNAMES.join(", ")} (ids ${targets.dmUserIds.join(", ")}); channels ${DEFAULT_CHANNEL_SLUGS.map((slug) => `#${slug}`).join(", ")}; servers ${targets.servers.map((server) => server.id).join(", ")}`);

const missing = { channels: 0, dms: 0, servers: 0, accounts: 0 };
const pending = [];
for (const { id: rawId } of users) {
	const id = Number(rawId);
	const channels = targets.channelIds.filter((threadId) => !hasMember.has(`${threadId}:${id}`)).length;
	const dms = targets.dmUserIds.filter((other) => {
		if (other === id) return false;
		const threadId = dmKeys.get(`${Math.min(id, other)}:${Math.max(id, other)}`);
		return !threadId || !hasMember.has(`${threadId}:${id}`);
	}).length;
	const servers = targets.servers.filter((server) => server.ownerId !== id && !hasServer.has(`${server.id}:${id}`)).length;
	if (!channels && !dms && !servers) continue;
	missing.channels += channels;
	missing.dms += dms;
	missing.servers += servers;
	missing.accounts++;
	pending.push(id);
}

console.log(`${users.length} accounts; ${missing.accounts} need changes: ${missing.channels} channel joins, ${missing.dms} DMs, ${missing.servers} server joins.`);

if (!apply) {
	console.log("Dry run. Re-run with --apply to write these memberships.");
	process.exit(0);
}

let done = 0;
for (const id of pending) {
	await applyDefaultMemberships({ client, userId: id, targets });
	done++;
	if (done % 50 === 0) console.log(`${done}/${pending.length}`);
}
console.log(`Applied defaults to ${done} accounts.`);
