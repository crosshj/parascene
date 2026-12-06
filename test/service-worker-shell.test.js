import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { renderServiceWorker } from '../scripts/renderServiceWorker.js';

test('the shell worker is tied to the build and leaves API requests alone', () => {
	const source = renderServiceWorker({
		version: 'abc123',
		shell: ['/build/app.abc123.js', '/build/app.abc123.css', '/typography.css', '/entry-action.css']
	});
	assert.match(source, /const CACHE = "parascene-shell-abc123"/);
	assert.match(source, /\/build\/app\.abc123\.js/);
	assert.match(source, /\/typography\.css/);
	assert.match(source, /skipWaiting/);
	assert.match(source, /PARASCENE_CLEAR_DOCUMENTS/);
	assert.match(source, /request\.mode === 'navigate'\) \{\s*event\.respondWith\(document\(request\)\)/);
	assert.match(source, /!SHELL\.includes\(new URL\(request\.url\)\.pathname\)/);
	assert.equal(source.includes("request.mode === 'navigate').map"), false);
	assert.equal(source.includes('/api/'), false);
});

test('the app registers one stable worker url', () => {
	const source = fs.readFileSync(new URL('../client/app.js', import.meta.url), 'utf8');
	assert.match(source, /register\('\/sw\.js', \{ scope: '\/', updateViaCache: 'none' \}\)/);
	assert.equal(source.includes('sw.js?v='), false);
});
