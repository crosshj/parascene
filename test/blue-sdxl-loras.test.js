import assert from 'node:assert/strict';
import test from 'node:test';
import {
	appendTriggerWords,
	attachRequestedLoras,
	attachRequestedNegativePrompt,
	isBlueNegativePromptRoute,
	isBlueSdxlRoute,
	missingTriggerWords,
	lorasUsedFromArgs,
	normalizeLoraStack,
} from '../shared/blueSdxlLoras.js';

const xl = {
	serverId: 6,
	methodKey: 'text2image',
	args: { model: 'checkpoints/xl/dreamshaperXL_turboDpmppSDE.safetensors' },
};

test('blue sdxl and pony text routes accept a lora stack', () => {
	assert.equal(isBlueSdxlRoute(xl), true);
	assert.equal(isBlueSdxlRoute({
		...xl,
		args: { model: 'checkpoints/pony/cyberrealisticPony_v130.safetensors' },
	}), true);
	assert.equal(isBlueSdxlRoute({ ...xl, methodKey: 'image2image' }), false);
	assert.equal(isBlueSdxlRoute({
		...xl,
		args: { model: 'checkpoints/1.5/deliberate_v11.safetensors' },
	}), false);
	assert.equal(isBlueSdxlRoute({ ...xl, serverId: 1 }), false);
});

test('the stack keeps catalog order and drops unknown or zero strengths', () => {
	assert.deepEqual(normalizeLoraStack([
		{ id: 'hand_detail_xl', strength: 1.26 },
		{ id: 'missing', strength: 1 },
		{ id: 'detail_tweaker_xl', strength: 0 },
		{ id: 'xl_more_art_full', strength: 9 },
		{ id: 'hand_detail_xl', strength: 0.2 },
	]), [
		{ id: 'xl_more_art_full', strength: 2 },
		{ id: 'hand_detail_xl', strength: 1.3 },
	]);
});

test('loras are attached only for a blue sdxl text call', () => {
	const requested = [{ id: 'super_eye_detailer_xl', strength: -1.54 }];
	assert.deepEqual(attachRequestedLoras(xl, requested), [
		{ id: 'super_eye_detailer_xl', strength: -1.5 },
	]);
	assert.deepEqual(attachRequestedLoras({ ...xl, methodKey: 'image2image' }, requested), []);
});

test('sd 1.5 and sdxl routes keep a negative prompt', () => {
	const sd15 = { serverId: 6, methodKey: 'text2image', args: { model: 'checkpoints/1.5/deliberate_v11.safetensors' } };
	const image = { ...xl, methodKey: 'image2image' };
	assert.equal(isBlueNegativePromptRoute(sd15), true);
	assert.equal(isBlueNegativePromptRoute(xl), true);
	assert.equal(isBlueNegativePromptRoute({
		...xl,
		args: { model: 'checkpoints/pony/cyberrealisticPony_v130.safetensors' },
	}), true);
	assert.equal(isBlueNegativePromptRoute(image), true);
	assert.equal(isBlueNegativePromptRoute({ ...sd15, methodKey: 'image2image' }), false);
	assert.equal(isBlueNegativePromptRoute({ ...xl, serverId: 1 }), false);
	assert.equal(attachRequestedNegativePrompt(sd15, '  blurry, extra fingers  '), 'blurry, extra fingers');
	assert.equal(attachRequestedNegativePrompt(image, 'blurry'), 'blurry');
	assert.equal(attachRequestedNegativePrompt({ ...xl, serverId: 1 }, 'blurry'), '');
	assert.equal(attachRequestedNegativePrompt(xl, '   '), '');
});

test('stored creation args keep the lora labels and thumbs', () => {
	const used = lorasUsedFromArgs({
		loras: [
			{ id: 'hand_detail_xl', strength: 0.8 },
			{ id: 'missing_lora', strength: 1.2 },
			{ id: 'detail_tweaker_xl', strength: 0 },
		],
	});
	assert.deepEqual(used.map((item) => item.id), ['hand_detail_xl', 'missing_lora']);
	assert.equal(used[0].label, 'Hand Detail XL');
	assert.equal(used[0].thumb, '/images/loras/hand-detail-xl.jpg');
	assert.equal(used[1].label, 'missing_lora');
	assert.equal(used[1].thumb, '');
});

test('trigger words are appended once', () => {
	assert.equal(appendTriggerWords('a portrait', ['hand', 'Aerial']), 'a portrait, hand, Aerial');
	assert.equal(appendTriggerWords('a hand', ['hand']), 'a hand');
	assert.deepEqual(missingTriggerWords('detailed eyes', ['detailed eyes', 'freckles']), ['freckles']);
});
