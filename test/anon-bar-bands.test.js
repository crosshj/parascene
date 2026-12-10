import test from "node:test";
import assert from "node:assert/strict";
import { anonBarBand, hourBandBars } from "../scripts/analytics/overview/metrics.js";

test("anonymous bar bands separate unknown, our hosts, and probe or other", () => {
	assert.equal(anonBarBand({}), "unknown");
	assert.equal(anonBarBand({ host: "www.parascene.com", path: "/" }), "ours");
	assert.equal(anonBarBand({ host: "sh.parascene.com", path: "/s/1/token" }), "ours");
	assert.equal(anonBarBand({ host: "www.parascene.com", path: "/api/.env" }), "other");
	assert.equal(anonBarBand({ host: "35.168.177.166", path: "/api/config" }), "other");
	assert.equal(anonBarBand({ path: "/wp-admin" }), "other");
});

test("anonymous hour chart draws a band and a key", () => {
	const svg = hourBandBars([{ unknown: 4, ours: 1, other: 2 }]);
	assert.match(svg, /Unknown/);
	assert.match(svg, /Our hosts/);
	assert.match(svg, /Probe \/ other/);
	assert.match(svg, /fill="#94a3b8"/);
	assert.match(svg, /fill="#64748b"/);
	assert.match(svg, /fill="#334155"/);
});
