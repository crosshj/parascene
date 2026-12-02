import test from 'node:test';
import assert from 'node:assert/strict';
import { contentTypeForImportedAudio, filenameForAudioUrl } from '../shared/importAudioUrl.js';
import { downloadPublicAudio } from '../server/services/create/importAudioUrlCreation.js';
import { coverBufferFromBase64, previewImportAudioCover } from '../server/services/create/importAudioFileCreation.js';

const PUBLIC = [{ address: '93.184.216.34', family: 4 }];

function lookupPublic() {
	return Promise.resolve(PUBLIC);
}

function audioResponse(body, { status = 200, type = 'audio/mpeg', length, location } = {}) {
	const headers = {};
	if (type) headers['content-type'] = type;
	if (length != null) headers['content-length'] = String(length);
	if (location) headers.location = location;
	return new Response(body, { status, headers });
}

test('an imported audio file gets a procedural cover from the same generator', async () => {
	const cover = await previewImportAudioCover({ userId: 7, title: 'song.mp3' });
	assert.match(cover.poster, /^data:image\/jpeg;base64,/);
	assert.equal(cover.width, 1024);
	assert.equal(cover.height, 1024);
	const again = await previewImportAudioCover({ userId: 7, title: 'song.mp3' });
	assert.equal(again.poster, cover.poster);
});

test('a chosen thumbnail decodes and junk is rejected', () => {
	const decoded = coverBufferFromBase64(`data:image/jpeg;base64,${Buffer.from('not-really').toString('base64')}`);
	assert.equal(decoded.toString(), 'not-really');
	assert.equal(coverBufferFromBase64(''), null);
	assert.throws(() => coverBufferFromBase64('@@@'), (err) => err.status === 400);
});

test('an audio file url keeps its type through a redirect that drops the extension', async () => {
	assert.equal(contentTypeForImportedAudio('application/octet-stream', 'https://cdn.example.com/song.mp3'), 'audio/mpeg');
	assert.equal(contentTypeForImportedAudio('video/mp4', 'https://cdn.example.com/song.m4a'), 'audio/mp4');
	assert.equal(contentTypeForImportedAudio('text/html', 'https://cdn.example.com/song.mp3'), '');
	assert.equal(contentTypeForImportedAudio('video/webm', 'https://cdn.example.com/clip.webm'), '');
	assert.equal(filenameForAudioUrl('https://cdn.example.com/a/song.mp3?token=1'), 'song.mp3');

	const fetched = [];
	const file = await downloadPublicAudio('https://cdn.example.com/song.mp3?token=1', {
		lookupImpl: lookupPublic,
		fetchImpl: async (url) => {
			fetched.push(String(url));
			if (fetched.length === 1) return audioResponse(null, { status: 302, location: 'https://files.example.com/object' });
			return audioResponse(Buffer.from('ID3fake'), { type: 'application/octet-stream' });
		},
	});
	assert.deepEqual(fetched, [
		'https://cdn.example.com/song.mp3?token=1',
		'https://files.example.com/object',
	]);
	assert.equal(file.contentType, 'audio/mpeg');
	assert.equal(file.filename, 'song.mp3');
	assert.equal(file.buffer.toString(), 'ID3fake');
});

test('audio url download rejects private hosts, markup, and oversize files', async () => {
	await assert.rejects(
		() => downloadPublicAudio('http://127.0.0.1/song.mp3', { lookupImpl: lookupPublic, fetchImpl: async () => audioResponse(Buffer.from('ID3')) }),
		(err) => err.status === 400,
	);
	await assert.rejects(
		() => downloadPublicAudio('https://cdn.example.com/song.mp3', {
			lookupImpl: async () => [{ address: '10.1.2.3', family: 4 }],
			fetchImpl: async () => audioResponse(Buffer.from('ID3')),
		}),
		(err) => err.status === 400,
	);
	await assert.rejects(
		() => downloadPublicAudio('https://cdn.example.com/page', { lookupImpl: lookupPublic, fetchImpl: async () => audioResponse(Buffer.from('ID3')) }),
		(err) => err.status === 400,
	);
	await assert.rejects(
		() => downloadPublicAudio('https://cdn.example.com/song.mp3', {
			lookupImpl: lookupPublic,
			fetchImpl: async () => audioResponse('<!doctype html><html></html>', { type: 'audio/mpeg' }),
		}),
		(err) => err.status === 400,
	);
	await assert.rejects(
		() => downloadPublicAudio('https://cdn.example.com/song.mp3', {
			lookupImpl: lookupPublic,
			fetchImpl: async () => audioResponse(Buffer.from('ID3'), { length: 51 * 1024 * 1024 }),
		}),
		(err) => err.status === 413,
	);
	await assert.rejects(
		() => downloadPublicAudio('https://cdn.example.com/song.mp3', {
			lookupImpl: lookupPublic,
			fetchImpl: async (url) => {
				if (String(url).includes('song.mp3')) return audioResponse(null, { status: 302, location: 'http://127.0.0.1/secret.mp3' });
				return audioResponse(Buffer.from('ID3'));
			},
		}),
		(err) => err.status === 400,
	);
});
