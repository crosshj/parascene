import test from 'node:test';
import assert from 'node:assert/strict';
import { directAudioUrl, directVideoUrl, wrongImportMessage } from '../client/shared/importPaste.js';
import { coverCrop, formatTimecode, importedVideoFilters, maxImportSpan, parseTimecode, planImportedVideo } from '../client/shared/importVideoBudget.js';

test('direct video links are accepted and other pages are not', () => {
	assert.equal(directVideoUrl('https://cdn.example.com/clip.mp4'), 'https://cdn.example.com/clip.mp4');
	assert.equal(directVideoUrl('https://cdn.example.com/clip.mp4?token=1'), 'https://cdn.example.com/clip.mp4?token=1');
	assert.equal(directVideoUrl('https://www.youtube.com/watch?v=abcdefghijk'), '');
	assert.equal(wrongImportMessage('video', 'https://cdn.example.com/clip.webm'), '');
	assert.equal(wrongImportMessage('video', 'https://ebird.org/home'), "Can't import that link here.");
	assert.equal(directAudioUrl('https://cdn.example.com/song.mp3?token=1'), 'https://cdn.example.com/song.mp3?token=1');
	assert.equal(directAudioUrl('https://suno.com/song/11111111-1111-4111-8111-111111111111'), '');
	assert.equal(wrongImportMessage('audio', 'https://cdn.example.com/song.wav'), '');
	assert.equal(wrongImportMessage('audio', 'https://ebird.org/home'), "Can't import that link here.");
	assert.equal(wrongImportMessage('audio', 'https://www.youtube.com/watch?v=abcdefghijk'), "Can't import a YouTube link here.");
	assert.equal(wrongImportMessage('video', 'https://cdn.example.com/song.mp3'), "Can't import that link here.");
});

test('timecode fields round-trip minutes, seconds, and milliseconds', () => {
	assert.equal(formatTimecode(33.75), '00:33.750');
	assert.equal(formatTimecode(170.25), '02:50.250');
	assert.equal(formatTimecode(204), '03:24.000');
	assert.equal(parseTimecode('00:33.750'), 33.75);
	assert.equal(parseTimecode('02:50.250'), 170.25);
	assert.equal(parseTimecode('03:24'), 204);
	assert.equal(parseTimecode('nope'), null);
});

test('a square crop keeps the chosen horizontal slice', () => {
	const centered = coverCrop(1920, 1080, '1:1', 50, 50);
	assert.equal(centered.height, 1080);
	assert.equal(centered.width, 1080);
	assert.equal(centered.x, 420);
	assert.equal(centered.y, 0);
	assert.equal(coverCrop(1920, 1080, '1:1', 0, 50).x, 0);
	assert.equal(coverCrop(1920, 1080, '1:1', 100, 50).x, 840);
});

test('the server plan trims to the selection and refuses an over-long clip', () => {
	const plan = planImportedVideo({
		width: 1920,
		height: 1080,
		duration: 204,
		ratio: '16:9',
		panX: 50,
		panY: 50,
		start: 33.75,
		end: 204,
		frame: 121.623,
	});
	assert.equal(plan.duration, 170.25);
	assert.equal(plan.crop.width, 1920);
	assert.equal(plan.crop.height, 1080);
	const filters = importedVideoFilters(plan);
	assert.match(filters.video, /trim=start=33\.750:end=204\.000/);
	assert.match(filters.video, /crop=1920:1080:0:0/);
	assert.match(filters.poster, /scale=1280:720/);
	assert.throws(() => planImportedVideo({
		width: 1920,
		height: 1080,
		duration: 1000,
		ratio: '16:9',
		start: 0,
		end: 1000,
	}), /too long/);
});

test('transcoded length is capped by the size budget', () => {
	const widescreen = maxImportSpan(1920, 1080, '16:9');
	const square = maxImportSpan(1280, 1280, '1:1');
	assert.equal(widescreen, 300);
	assert.ok(square < widescreen);
	assert.ok(square > 200);
});
