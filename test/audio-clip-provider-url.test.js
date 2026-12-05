import assert from "node:assert/strict";
import test from "node:test";
import { resolveAudioClipProviderArgs } from "../server/services/create/audioClips.js";

const GENERIC_URL = "https://www.parascene.com/api/images/generic/prompt-audio/43_1789719167688_czn3eal.webm";

function queriesWithClip() {
	const clip = { id: 1234, storage_key: "prompt-audio/43_1789719167688_czn3eal.webm", source_type: "recorded" };
	return {
		selectAudioClipByStorageKey: {
			get: async (key) => (key === clip.storage_key ? clip : null),
		},
		selectAudioClipById: {
			get: async (id) => (Number(id) === clip.id ? clip : null),
		},
	};
}

test("a raw generic prompt-audio URL is swapped for a signed clip share URL", async () => {
	const out = await resolveAudioClipProviderArgs(
		queriesWithClip(),
		142,
		{ model: "ltx_a2v", input_audio_urls: [GENERIC_URL] },
		"https://sh.parascene.com"
	);
	assert.equal(out.ok, true);
	assert.equal(out.args.audio_clip_id, 1234);
	assert.match(out.args.input_audio_urls, /^https:\/\/sh\.parascene\.com\/api\/share\/.+\/clip-audio$/);
	assert.doesNotMatch(String(out.args.input_audio_urls), /\/api\/images\/generic\//);
});

test("an unknown generic URL is left alone", async () => {
	const url = "https://www.parascene.com/api/images/generic/prompt-audio/unknown.webm";
	const out = await resolveAudioClipProviderArgs(queriesWithClip(), 142, { input_audio_urls: [url] });
	assert.equal(out.ok, true);
	assert.deepEqual(out.args.input_audio_urls, [url]);
	assert.equal(out.args.audio_clip_id, undefined);
});
