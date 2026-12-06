#!/usr/bin/env node
/**
 * Channel members with no read marker see the channel's whole history as unread.
 * Sets each marker to the last message sent before the person joined, so only
 * messages after the join stay unread. DMs are left alone.
 * Dry run by default: prints how many memberships would change.
 *
 * Usage:
 *   node scripts/backfill/backfill-channel-read-markers.js
 *   node scripts/backfill/backfill-channel-read-markers.js --apply
 */
import ws from "ws";
import { loadEnv } from "../repo-root.cjs";
import { createSupabaseContext } from "../../server/db/supabase.js";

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

async function lastMessageBefore(threadId, joinedAt) {
	const { data, error } = await client.from("prsn_chat_messages").select("id").eq("thread_id", threadId).lt("created_at", joinedAt).order("id", { ascending: false }).limit(1).maybeSingle();
	if (error) throw error;
	return data?.id ?? null;
}

const channels = await all("prsn_chat_threads", "id, channel_slug", (query) => query.eq("type", "channel"));
const slugById = new Map(channels.map((row) => [Number(row.id), row.channel_slug]));
const members = [];
const channelIds = [...slugById.keys()];
for (let index = 0; index < channelIds.length; index += 200) {
	const ids = channelIds.slice(index, index + 200);
	members.push(...await all("prsn_chat_members", "thread_id, user_id, joined_at", (query) => query.in("thread_id", ids).is("last_read_message_id", null)));
}

const pending = [];
for (const member of members) {
	const marker = await lastMessageBefore(member.thread_id, member.joined_at);
	if (marker) pending.push({ ...member, marker });
}

const byChannel = new Map();
for (const row of pending) {
	const slug = `#${slugById.get(Number(row.thread_id)) || row.thread_id}`;
	byChannel.set(slug, (byChannel.get(slug) || 0) + 1);
}
console.log(`${members.length} channel memberships have no read marker; ${pending.length} joined after older messages and need one.`);
for (const [slug, count] of [...byChannel].sort((a, b) => b[1] - a[1])) console.log(`  ${slug}: ${count}`);

if (!apply) {
	console.log("Dry run. Re-run with --apply to set these markers.");
	process.exit(0);
}

let done = 0;
for (const row of pending) {
	const { error } = await client.from("prsn_chat_members").update({ last_read_message_id: row.marker }).eq("thread_id", row.thread_id).eq("user_id", row.user_id).is("last_read_message_id", null);
	if (error) throw error;
	done++;
	if (done % 100 === 0) console.log(`${done}/${pending.length}`);
}
console.log(`Set read markers on ${done} memberships.`);
