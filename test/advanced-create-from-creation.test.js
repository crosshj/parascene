import test from 'node:test';
import assert from 'node:assert/strict';
import { alignHandoffValues, formFromCreation } from '../client/components/AdvancedCreate/fromCreation.js';

const catalog = {
	image: {
		models: [{
			id: 'flux',
			serverId: 6,
			fields: [{
				key: 'variant',
				type: 'select',
				options: [{
					value: '2',
					label: '2',
					serverId: 6,
					routes: { text: { method: 'text2image', model: 'flux-dev' } },
					fields: [
						{ key: 'prompt', type: 'text' },
						{ key: 'steps', type: 'number', argument: 'num_inference_steps' },
						{ key: 'aspect_ratio', type: 'select', options: [{ value: '9:16' }] },
					],
				}],
			}],
		}],
	},
};

const snapshot = {
	serverId: 6,
	methodKey: 'text2image',
	output: 'image',
	userPrompt: 'a cat',
	args: { model: 'flux-dev', prompt: 'ignored', num_inference_steps: 20, aspect_ratio: '9:16', input_images: ['/source.png'] },
};

test('mutate keeps the creation settings and uses that creation as the image', () => {
	const mapped = formFromCreation(catalog, snapshot, { image: '/out.png', sourceId: 41, groupId: 7, published: true });
	assert.equal(mapped.output, 'image');
	assert.equal(mapped.handoff.values.variant, '2');
	assert.equal(mapped.handoff.values.prompt, 'a cat');
	assert.equal(mapped.handoff.values.steps, '20');
	assert.equal(mapped.handoff.values.aspect_ratio, '9:16');
	assert.equal(mapped.handoff.image, '/out.png');
	assert.deepEqual(mapped.handoff.extraImages, []);
	assert.deepEqual(mapped.handoff.sources['/out.png'], { sourceId: 41, groupId: 7, published: true });
});

test('recreate keeps a blue checkpoint negative prompt', () => {
	const blue = {
		image: {
			models: [{
				id: 'stable-diffusion',
				serverId: 6,
				routes: { text: { method: 'text2image', modelField: 'finetune' } },
				fields: [{
					key: 'finetune',
					type: 'select',
					options: [{ value: 'checkpoints/1.5/deliberate_v11.safetensors', label: 'Deliberate' }],
				}, { key: 'prompt', type: 'text' }],
			}],
		},
	};
	const mapped = formFromCreation(blue, {
		serverId: 6,
		methodKey: 'text2image',
		output: 'image',
		args: { model: 'checkpoints/1.5/deliberate_v11.safetensors', prompt: 'a fox', negative_prompt: ' blurry ' },
	});
	assert.equal(mapped.handoff.values.negative_prompt, 'blurry');
	const flux = formFromCreation(catalog, {
		...snapshot,
		args: { ...snapshot.args, negative_prompt: 'blurry' },
	});
	assert.equal(flux.handoff.values.negative_prompt, undefined);
});

test('recreate keeps the inputs the creation used', () => {
	const mapped = formFromCreation(catalog, snapshot);
	assert.equal(mapped.handoff.image, '/source.png');
	assert.equal(mapped.handoff.values.prompt, 'a cat');
});

test('a saved handoff maps provider argument names onto form fields', () => {
	const aligned = alignHandoffValues(catalog, 'image', {
		preset: { serverId: 6, methodKey: 'text2image', model: 'flux-dev' },
		values: { prompt: 'a cat', num_inference_steps: '20' },
		image: '/source.png',
		extraImages: [],
		sources: {},
	});
	assert.equal(aligned.values.steps, '20');
	assert.equal(aligned.values.prompt, 'a cat');
	assert.equal(aligned.values.variant, '2');
});
