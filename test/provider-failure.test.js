import assert from "node:assert/strict";
import test from "node:test";
import {
	cloudflareFailureMessage,
	parseCloudflareErrorPage,
	transportErrorCode,
} from "../server/services/create/providerFailure.js";

const HOST_ERROR_PAGE = `<!DOCTYPE html>
<!--[if lt IE 7]> <html class="no-js ie6 oldie" lang="en-US"> <![endif]-->
<html class="no-js" lang="en-US"><head><title>parascene.com | 502: Bad gateway</title>
<style>body{color:red}</style></head><body>
<span class="inline-block">Bad gateway</span> <span class="code-label">Error code 502</span>
<div>Visit <a href="https://www.cloudflare.com/">cloudflare.com</a> for more information.</div>
<div id="cf-browser-status"><span>You</span> <span>Browser</span> <span>Working</span></div>
<div id="cf-cloudflare-status"><span>Atlanta</span> <span>Cloudflare</span> <span>Working</span></div>
<div id="cf-host-status"><span>blue.parascene.com</span> <span>Host</span> <span>Error</span></div>
<p>Cloudflare Ray ID: <strong>a6453bd18fdebd5b</strong> &bull; Your IP: 35.168.177.166</p>
</body></html>`;

test("Cloudflare host-error page is reduced to code, ray and verdict", () => {
	const cf = parseCloudflareErrorPage(HOST_ERROR_PAGE);
	assert.equal(cf.cf_code, "502");
	assert.equal(cf.cf_ray, "a6453bd18fdebd5b");
	assert.equal(cf.cf_verdict, "host");
	assert.equal(cf.cf_colo, "Atlanta");
	assert.match(cloudflareFailureMessage(cf, 502), /Cloudflare 502, the provider did not answer.*a6453bd18fdebd5b/);
});

test("non-Cloudflare bodies are not treated as Cloudflare pages", () => {
	assert.equal(parseCloudflareErrorPage('{"error":"fetch failed"}'), null);
	assert.equal(parseCloudflareErrorPage("<html><body>nginx 502</body></html>"), null);
});

test("thrown fetch exposes the cause code; timeouts are not transport errors", () => {
	const err = new TypeError("fetch failed");
	err.cause = Object.assign(new Error("Connect Timeout Error"), { code: "UND_ERR_CONNECT_TIMEOUT" });
	assert.equal(transportErrorCode(err), "UND_ERR_CONNECT_TIMEOUT");

	const abort = new Error("aborted");
	abort.name = "AbortError";
	assert.equal(transportErrorCode(abort), null);

	assert.equal(transportErrorCode(new Error("Model does not support an end frame.")), null);
});
