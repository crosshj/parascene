import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import express from 'express';
import { processUserText } from '../client/shared/userText.js';
import { createPdfjsAssetRoutes } from '../server/routes/pdfjsAssets.js';

const pdfUrl = 'https://beta-cdn.parascene.com/s/MjY6bWlzY18.7o32Ogy6MfQlf2ac/Parascene_Daily_Mission.pdf';
const zipUrl = 'https://beta-cdn.parascene.com/s/MjY6bWlzY18.7o32Ogy6MfQlf2ac/notes.zip';

test('pasted PDFs use the image preview card instead of a file chip', () => {
	const html = processUserText(pdfUrl);
	assert.match(html, /data-inline-pdf="1"/);
	assert.match(html, /user-text-inline-image-wrap is-loading/);
	assert.match(html, /class="user-text-inline-image user-text-inline-pdf"/);
	assert.match(html, /data-inline-image-loading="1"/);
	assert.match(html, /width="260" height="260"/);
	assert.doesNotMatch(html, /user-text-inline-file-wrap/);
	assert.match(html, /View Parascene_Daily_Mission\.pdf/);
});

test('other attachments stay file chips', () => {
	const html = processUserText(zipUrl);
	assert.match(html, /user-text-inline-file-wrap/);
	assert.doesNotMatch(html, /data-inline-pdf/);
});

test('pdf.js is loaded by a runtime import, not a bundled specifier', () => {
	const source = fs.readFileSync(new URL('../client/shared/pdfDocument.js', import.meta.url), 'utf8');
	assert.match(source, /import\(specifier\)/);
	assert.doesNotMatch(source, /pdfjs-dist/);
	assert.doesNotMatch(source, /import\s*\(\s*['"]/);
	assert.match(source, /\/vendor\/pdfjs\/version/);
});

test('pdf.js assets are served from their own versioned path', async () => {
	const app = express();
	app.use('/vendor/pdfjs', createPdfjsAssetRoutes());
	const server = app.listen(0, '127.0.0.1');
	await new Promise((resolve) => server.once('listening', resolve));
	try {
		const port = server.address().port;
		const versionResponse = await fetch(`http://127.0.0.1:${port}/vendor/pdfjs/version`);
		assert.equal(versionResponse.status, 200);
		assert.match(versionResponse.headers.get('cache-control') || '', /no-cache/);
		const version = (await versionResponse.text()).trim();
		assert.equal(version, JSON.parse(fs.readFileSync(new URL('../node_modules/pdfjs-dist/package.json', import.meta.url), 'utf8')).version);
		const file = await fetch(`http://127.0.0.1:${port}/vendor/pdfjs/v${version}/build/pdf.min.mjs`, { method: 'HEAD' });
		assert.equal(file.status, 200);
		assert.match(file.headers.get('content-type') || '', /javascript/);
		const worker = await fetch(`http://127.0.0.1:${port}/vendor/pdfjs/v${version}/build/pdf.worker.min.mjs`, { method: 'HEAD' });
		assert.equal(worker.status, 200);
		assert.match(worker.headers.get('content-type') || '', /javascript/);
	} finally {
		await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
	}
});
