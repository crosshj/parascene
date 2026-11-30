import assert from 'node:assert/strict';
import test from 'node:test';
import catalog from '../server/data/advancedCreateConfig.json' with { type: 'json' };
import { resolveAdvancedCreate } from '../shared/index.js';

test('every catalog family and variant has a previewable route', () => {
	for (const [output, group] of Object.entries(catalog)) {
		for (const model of group.models || [group]) {
			const selector = model.fields.find(field => ['variant', 'finetune'].includes(field.key));
			for (const option of selector?.options || [null]) {
				const values = selector ? { [selector.key]: option.value } : {};
				const call = resolveAdvancedCreate(catalog, { output, family: model.id, values }, { validate: false });
				assert.ok(call.serverId);
				assert.ok(call.methodKey);
				assert.equal(call.args.variant, undefined);
				assert.equal(call.args.finetune, undefined);
			}
		}
	}
});

test('the backend picks image editing, retains multiple inputs and excludes inactive fields', () => {
	const intent = { output: 'image', family: 'flux', values: { prompt: 'Try again', input_images: '/a.png', max_bid: '99', model: 'ignored' }, extraImages: ['/b.png'] };
	const call = resolveAdvancedCreate(catalog, intent);
	assert.equal(call.methodKey, 'image2image');
	assert.equal(call.args.model, 'flux3_klein_i2i');
	assert.deepEqual(call.args.input_images, ['/a.png', '/b.png']);
	assert.equal(call.args.max_bid, undefined);
	assert.equal(call.args.prompt, 'Try again');
});

test('upload requires its image and resolves without an execution model', () => {
	assert.throws(() => resolveAdvancedCreate(catalog, { output: 'upload' }), /image/i);
	const call = resolveAdvancedCreate(catalog, { output: 'upload', values: { image_url: '/image.png' } });
	assert.equal(call.methodKey, 'uploadImage');
	assert.equal(call.args.model, undefined);
	assert.equal(call.credits, 0);
});

test('provider argument names preserve the distinction between a reference and a start image', () => {
	const reference = resolveAdvancedCreate(catalog, { output: 'image', family: '1-replicate-luma-photon', values: { prompt: 'a landscape', reference: '/ref.png' } });
	assert.equal(reference.role, 'ref');
	assert.deepEqual(reference.args.input_images, ['/ref.png']);
	const video = resolveAdvancedCreate(catalog, { output: 'video', family: '6-wan', values: { variant: '2.2-fast', prompt: 'pan right', input_images: '/start.png' } });
	assert.equal(video.args.image, '/start.png');
	assert.equal(video.fields.image.type, 'image_url');
});
