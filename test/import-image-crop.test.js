import assert from 'node:assert/strict';
import test from 'node:test';
import { coverCropRect } from '../client/components/AdvancedCreate/importImageCrop.js';

test('cover crop keeps the framed region and pans the overflow', () => {
	const centered = coverCropRect(200, 100, '1:1', 50, 50);
	assert.equal(centered.width, 100);
	assert.equal(centered.height, 100);
	assert.equal(centered.x, 50);
	assert.equal(centered.y, 0);

	assert.equal(coverCropRect(200, 100, '1:1', 0, 50).x, 0);
	assert.equal(coverCropRect(200, 100, '1:1', 100, 50).x, 100);

	const tall = coverCropRect(100, 200, '1:1', 50, 0);
	assert.equal(tall.width, 100);
	assert.equal(tall.height, 100);
	assert.equal(tall.x, 0);
	assert.equal(tall.y, 0);

	const exact = coverCropRect(100, 100, '1:1', 10, 90);
	assert.equal(exact.x, 0);
	assert.equal(exact.y, 0);
	assert.equal(exact.width, 100);
	assert.equal(exact.height, 100);
});
