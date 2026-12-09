import assert from 'node:assert/strict';
import test from 'node:test';
import { advancedCreateCatalog as catalog } from '../server/data/advancedCreateCatalog.js';
import { isHighCreditCost } from '../client/components/AdvancedCreate/price.js';
import { catalogForPlan, isFounderOnlyCall, modelsForPlan, quoteGeneration, resolveAdvancedCreate } from '../shared/index.js';

test('every catalog family and variant has a previewable route', () => {
	for (const output of ['image', 'audio', 'video', 'upload']) {
		const group = catalog[output];
		for (const model of group.models || [group]) {
			const selector = model.fields.find(field => ['variant', 'finetune'].includes(field.key));
			for (const option of selector?.options || [null]) {
				const values = selector ? { [selector.key]: option.value } : {};
				const call = resolveAdvancedCreate(catalog, { output, family: model.id, values }, { validate: false });
				assert.ok(call.serverId);
				assert.match(call.server, /^(Parascene|Parascene Blue|Croskie|SHARKGOD GENS)$/);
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

test('blue create fields pass through and stay off routes that do not use them', () => {
	const seeded = resolveAdvancedCreate(catalog, { output: 'image', family: 'flux', values: { prompt: 'a fox', seed: '12' } });
	assert.equal(seeded.args.seed, 12);
	const replicate = resolveAdvancedCreate(catalog, { output: 'image', family: 'flux', values: { variant: 'pro', prompt: 'a fox', seed: '12' } });
	assert.equal(replicate.args.seed, undefined);
	const text = resolveAdvancedCreate(catalog, { output: 'video', family: '6-ltx', values: { variant: '2.5', prompt: 'waves' } }, { validate: false });
	assert.equal(text.methodKey, 'text2video');
	assert.equal(text.args.prompt_magic, undefined);
	assert.equal(text.args.duration_seconds, undefined);
	const clip = resolveAdvancedCreate(catalog, { output: 'video', family: '6-ltx', values: { variant: '2.5', prompt: 'waves', input_images: '/start.png', duration_seconds: '7.5', prompt_magic: 'false' } });
	assert.equal(clip.methodKey, 'image2video');
	assert.equal(clip.args.duration_seconds, 7.5);
	assert.equal(clip.args.prompt_magic, false);
	const spoken = resolveAdvancedCreate(catalog, { output: 'video', family: '6-ltx', values: { variant: '2.5', prompt: 'waves', input_audio_urls: '/voice.mp3' } });
	assert.equal(spoken.methodKey, 'audio2video');
	assert.equal(spoken.args.prompt_magic, true);
	const offset = resolveAdvancedCreate(catalog, { output: 'video', family: '6-wan', values: { variant: 'animate-2', prompt: 'walk', input_video_urls: '/clip.mp4', start_offset_seconds: '1.5' } });
	assert.equal(offset.args.start_offset_seconds, 1.5);
	assert.throws(() => resolveAdvancedCreate(catalog, { output: 'video', family: '6-ltx', values: { variant: '2.5', prompt: 'waves', duration_seconds: '40' } }), /at most 15/);
	const hidden = resolveAdvancedCreate(catalog, { output: 'audio', family: '1-minimax-speech-2-8-turbo', values: { prompt: 'hello', voice_id: 'abc' } });
	assert.equal(hidden.args.voice_id, undefined);
	const custom = resolveAdvancedCreate(catalog, { output: 'audio', family: '1-minimax-speech-2-8-turbo', values: { prompt: 'hello', voice: 'custom', voice_id: 'abc' } });
	assert.equal(custom.args.voice_id, 'abc');
	const song = resolveAdvancedCreate(catalog, { output: 'audio', family: 'minimax-music', values: { variant: '2.6', prompt: 'chorus', is_instrumental: 'true', lyrics_optimizer: 'true' } });
	assert.equal(song.args.is_instrumental, true);
	assert.equal(song.args.lyrics_optimizer, true);
});

test('minimax duration bands replace the flat variant price', () => {
	const price = (variant, duration, extra = {}) => resolveAdvancedCreate(catalog, {
		output: 'video', family: 'minimax-h3', values: { variant, prompt: 'a fox', ...extra, ...(duration == null ? {} : { duration_seconds: String(duration) }) },
	}, { validate: false }).credits;
	assert.equal(price('h3'), 10);
	assert.equal(price('h3', 5), 10);
	assert.equal(price('h3', 5.5), 30);
	assert.equal(price('h3', 10), 30);
	assert.equal(price('h3', 10.5), 50);
	assert.equal(price('h3', 12), 50);
	assert.equal(price('h3', 12.5), 60);
	assert.equal(price('h3', 15), 60);
	assert.equal(price('h3', 12, { input_images: '/start.png' }), 50);
	assert.equal(price('fast-h3'), 10);
	assert.equal(price('fast-h3', 12), 10);
	assert.equal(price('fast-h3', 15), 20);
	assert.equal(price('reference'), 20);
	assert.equal(price('reference', 9), 20);
	assert.equal(price('reference', 9.5), 40);
	assert.equal(price('reference', 11), 40);
	assert.equal(price('reference', 12), 50);
	assert.equal(price('reference', 13), 50);
	assert.equal(price('reference', 14), 60);
	assert.equal(price('reference', 15), 60);
	assert.equal(price('reference-pdd'), 10);
	assert.equal(price('reference-pdd', 5), 10);
	assert.equal(price('reference-pdd', 12), 20);
	assert.equal(price('reference-pdd', 12.5), 30);
	assert.equal(price('reference-pdd', 15), 30);
	assert.equal(price('reference-turbo'), 5);
	assert.equal(price('reference-turbo', 5), 5);
	assert.equal(price('reference-turbo', 12), 15);
	assert.equal(price('reference-turbo', 12.5), 25);
	assert.equal(price('reference-turbo', 15), 25);
	const image = resolveAdvancedCreate(catalog, { output: 'video', family: 'minimax-h3', values: { variant: 'h3', prompt: 'a fox', input_images: '/start.png', duration_seconds: '12' } });
	assert.equal(image.args.model, 'minimax_i2v');
	assert.equal(image.credits, 50);
	const ltx = (variant, duration, extra = {}) => resolveAdvancedCreate(catalog, {
		output: 'video', family: '6-ltx', values: { variant, prompt: 'waves', ...extra, ...(duration == null ? {} : { duration_seconds: String(duration) }) },
	}, { validate: false }).credits;
	assert.equal(ltx('2.5'), 5);
	assert.equal(ltx('2.5', 10), 5);
	assert.equal(ltx('2.5', 15), 5);
	assert.equal(ltx('2.3'), 5);
	assert.equal(ltx('2.3', 12), 5);
	assert.equal(ltx('2.3', 15), 10);
	assert.equal(ltx('2.5', 12, { input_audio_urls: '/voice.mp3' }), 5);
	assert.equal(ltx('2.3', 12, { input_images: '/start.png' }), 5);
	const wan = (variant, duration, extra = {}) => resolveAdvancedCreate(catalog, {
		output: 'video', family: '6-wan', values: { variant, prompt: 'pan', ...extra, ...(duration == null ? {} : { duration_seconds: String(duration) }) },
	}, { validate: false }).credits;
	assert.equal(wan('2.2'), 5);
	assert.equal(wan('2.2', 5), 5);
	assert.equal(wan('2.2', 9), 20);
	assert.equal(wan('2.2', 10), 20);
	assert.equal(wan('2.2', 12), 50);
	assert.equal(wan('2.2', 15), 50);
	assert.equal(wan('2.2', 10, { input_images: '/start.png' }), 20);
	assert.equal(wan('2.2-fast'), 5);
	const fast = resolveAdvancedCreate(catalog, { output: 'video', family: '6-wan', values: { variant: '2.2-fast', prompt: 'pan', input_images: '/start.png', duration_seconds: '7.5' } });
	assert.equal(fast.args.duration_seconds, 7.5);
	assert.equal(fast.credits, 5);
	assert.throws(() => resolveAdvancedCreate(catalog, { output: 'video', family: '6-wan', values: { variant: '2.2-fast', prompt: 'pan', input_images: '/start.png', duration_seconds: '40' } }), /at most 15/);
	assert.equal(wan('animate-2', 15), 60);
	assert.equal(wan('bernini-r', 15), 60);
	assert.equal(wan('scail2', 15), 60);
	assert.equal(ltx('id-lora', 15), 20);
	assert.equal(ltx('style-transition', 5), 20);
	assert.equal(ltx('ic-lora', 15), 60);
	assert.equal(ltx('ingredients', 10), 60);
	assert.equal(ltx('ltx25-ic-lora', 20), 60);
	assert.equal(ltx('ltx25-ingredients'), 60);
});

test('premium replicate image models cost more for everyone than for founders', () => {
	const price = (family, variant, founder = false) => resolveAdvancedCreate(catalog, {
		output: 'image', family, values: { variant, prompt: 'a fox' },
	}, { validate: false, founder });
	assert.equal(price('nano-banana', '1-replicatepro-google-nano-banana-pro').credits, 80);
	assert.equal(price('nano-banana', '1-replicatepro-google-nano-banana-pro').founderCredits, 13);
	assert.equal(price('nano-banana', '1-replicatepro-google-nano-banana-pro', true).credits, 13);
	assert.equal(price('nano-banana', '1-replicatepro-google-nano-banana-2').credits, 60);
	assert.equal(price('nano-banana', '1-replicatepro-google-nano-banana-2', true).credits, 9);
	assert.equal(price('nano-banana', '1-replicate-google-nano-banana').credits, 3);
	assert.equal(price('nano-banana', '1-replicate-google-nano-banana').founderCredits, null);
	assert.equal(price('gpt-image', '1-replicatepro-openai-gpt-image-1-5').credits, 80);
	assert.equal(price('gpt-image', '1-replicatepro-openai-gpt-image-1-5', true).credits, 8);
	assert.equal(price('gpt-image', '1-replicatepro-openai-gpt-image-2', true).credits, 9);
	assert.equal(price('flux', 'max').credits, 60);
	assert.equal(price('flux', 'max', true).credits, 8);
	assert.equal(price('flux', 'pro-multi-image-edit').credits, 60);
	assert.equal(price('flux', 'pro-multi-image-edit', true).credits, 15);
	const quoted = quoteGeneration(catalog, 'replicatePro', { model: 'black-forest-labs/flux-2-max' }, false);
	assert.equal(quoted.credits, 60);
	assert.equal(quoted.founderCredits, 8);
});

test('a large credit cost is marked from the amount alone', () => {
	assert.equal(isHighCreditCost(49), false);
	assert.equal(isHighCreditCost(50), true);
	assert.equal(isHighCreditCost(60), true);
	assert.equal(isHighCreditCost(null), false);
});

test('denoise is sent only when an SDXL start image is present', () => {
	const base = 'checkpoints/xl/sd_xl_base_1.0.safetensors';
	const text = resolveAdvancedCreate(catalog, {
		output: 'image', family: 'stable-diffusion',
		values: { finetune: base, prompt: 'a fox', denoise: '0.4' },
	});
	assert.equal(text.methodKey, 'text2image');
	assert.equal(text.args.denoise, undefined);
	const image = resolveAdvancedCreate(catalog, {
		output: 'image', family: 'stable-diffusion',
		values: { finetune: base, prompt: 'a fox', input_images: '/start.png', denoise: '0.4' },
	});
	assert.equal(image.methodKey, 'image2image');
	assert.equal(image.args.model, base);
	assert.equal(image.args.denoise, 0.4);
	const kontext = resolveAdvancedCreate(catalog, {
		output: 'image', family: 'flux',
		values: { variant: 'flux_kontext_i2i', prompt: 'a fox', input_images: '/start.png', denoise: '0.4' },
	});
	assert.equal(kontext.args.denoise, undefined);
});

test('provider argument names preserve the distinction between a reference and a start image', () => {
	const reference = resolveAdvancedCreate(catalog, { output: 'image', family: '1-replicate-luma-photon', values: { prompt: 'a landscape', reference: '/ref.png' } });
	assert.equal(reference.role, 'ref');
	assert.deepEqual(reference.args.input_images, ['/ref.png']);
	const video = resolveAdvancedCreate(catalog, { output: 'video', family: '6-wan', values: { variant: '2.2-fast', prompt: 'pan right', input_images: '/start.png' } });
	assert.equal(video.args.image, '/start.png');
	assert.equal(video.fields.image.type, 'image_url');
});

test('seedream prices come from the catalog, with a lower founder total', () => {
	const price = (family, founder, values) => resolveAdvancedCreate(catalog, {
		output: 'image', family, values: { prompt: 'a fox', ...values },
	}, { validate: false, founder });
	const pro = price('seedream', false, { variant: 'seedream-5-pro' });
	assert.equal(pro.methodKey, 'seedream5Pro');
	assert.equal(pro.args.model, 'bytedance/seedream-5-pro');
	assert.equal(pro.args.size, undefined);
	assert.equal(pro.credits, 60);
	assert.equal(pro.founderCredits, 8);
	assert.equal(price('seedream', true, { variant: 'seedream-5-pro' }).credits, 8);
	assert.equal(price('seedream', true, { variant: 'seedream-5-pro' }).founderCredits, null);
	assert.equal(price('seedream', false, { variant: 'seedream-4' }).credits, 3);
	assert.equal(price('seedream', false, { variant: 'seedream-4' }).methodKey, 'replicate');
	const edited = price('seedream', false, { variant: 'seedream-5-5', input_images: '/a.png' });
	assert.equal(edited.methodKey, 'seedream55');
	assert.equal(edited.credits, 16);
	assert.equal(edited.founderCredits, 4);
	const several = resolveAdvancedCreate(catalog, {
		output: 'image', family: 'seedream',
		values: { variant: 'seedream-5-5', prompt: 'a fox', input_images: '/a.png' },
		extraImages: ['/b.png', '/c.png'],
	}, { validate: false, founder: true });
	assert.equal(several.credits, 6);
	assert.deepEqual(several.args.input_images, ['/a.png', '/b.png', '/c.png']);
	assert.throws(() => resolveAdvancedCreate(catalog, {
		output: 'image', family: 'seedream',
		values: { variant: 'seedream-5-pro', prompt: 'a fox', input_images: '/a.png' },
		extraImages: Array.from({ length: 10 }, (_, index) => '/i' + index + '.png'),
	}), /10 reference/);
	const quoted = quoteGeneration(catalog, 'seedream55', {
		model: 'bytedance/seedream-5.5', input_images: ['/a.png'],
	}, false);
	assert.equal(quoted.credits, 16);
	assert.equal(quoted.founderCredits, 4);
});

test('nano banana 3 is fixed at the same 1K price as the other premium image shelf', () => {
	const price = (founder = false) => resolveAdvancedCreate(catalog, {
		output: 'image', family: 'nano-banana',
		values: { variant: '1-nano-banana-3', prompt: 'a fox', resolution: '8K' },
	}, { validate: false, founder });
	assert.equal(price().credits, 60);
	assert.equal(price().founderCredits, 9);
	assert.equal(price(true).credits, 9);
	assert.equal(price().methodKey, 'nanoBanana3');
	assert.equal(price().args.model, 'google/nano-banana-3');
	assert.equal(price().args.resolution, undefined);
	const quoted = quoteGeneration(catalog, 'nanoBanana3', {
		model: 'google/nano-banana-3', resolution: '8K',
	}, false);
	assert.equal(quoted.credits, 60);
	assert.equal(quoted.founderCredits, 9);
});

test('founder video models bill every second at the replicate rate and stay hidden otherwise', () => {
	const happy = (values, founder = true) => resolveAdvancedCreate(catalog, {
		output: 'video', family: 'happywan', values: { prompt: 'a fox', ...values },
	}, { validate: false, founder });
	assert.equal(happy({}).credits, 25);
	assert.equal(happy({}).args.model, 'alibaba/happywan');
	assert.equal(happy({}).args.resolution, undefined);
	assert.equal(happy({ resolution: '1080p', duration_seconds: '12', aspect_ratio: '16:9' }).credits, 60);
	assert.equal(happy({ resolution: '720p', duration_seconds: '10' }, false).credits, 50);
	assert.equal(happy({}).founderOnly, true);
	const seedance = (values) => resolveAdvancedCreate(catalog, {
		output: 'video', family: 'seedance-2-5', values: { prompt: 'a fox', ...values },
	}, { validate: false, founder: true });
	assert.equal(seedance({}).credits, 45);
	assert.equal(seedance({ resolution: '720p', duration_seconds: '4' }).credits, 36);
	assert.equal(seedance({ resolution: '720p', duration_seconds: '4' }).args.model, 'bytedance/seedance-2.5');
	assert.equal(seedance({ resolution: '4k', duration_seconds: '5' }).credits, 45);
	assert.throws(() => resolveAdvancedCreate(catalog, {
		output: 'video', family: 'happywan',
		values: { prompt: 'a fox', duration_seconds: '16' },
	}), /at most 15/);
	assert.throws(() => resolveAdvancedCreate(catalog, {
		output: 'video', family: 'seedance-2-5',
		values: { prompt: 'a fox', duration_seconds: '16' },
	}), /at most 15/);
	assert.throws(() => quoteGeneration(catalog, 'happywan', {
		model: 'alibaba/happywan', duration_seconds: 16,
	}, true), /not available/);
	assert.throws(() => quoteGeneration(catalog, 'seedance25', {
		model: 'bytedance/seedance-2.5', duration_seconds: 16,
	}, true), /not available/);
	const quoted = quoteGeneration(catalog, 'happywan', {
		resolution: '1080p', duration_seconds: 12,
	}, true);
	assert.equal(quoted.credits, 60);
	assert.equal(isFounderOnlyCall(catalog, 'happywan', {}), true);
	assert.equal(isFounderOnlyCall(catalog, 'seedance25', { model: 'bytedance/seedance-2.5' }), true);
	assert.equal(isFounderOnlyCall(catalog, 'nanoBanana3', { model: 'google/nano-banana-3' }), false);
	assert.equal(isFounderOnlyCall(catalog, 'replicate', { model: 'google/nano-banana' }), false);
	const videoModels = catalog.video.models;
	assert.equal(modelsForPlan(videoModels, false).some((model) => model.id === 'happywan'), false);
	assert.equal(modelsForPlan(videoModels, true).some((model) => model.id === 'seedance-2-5'), true);
	const hidden = catalogForPlan(catalog, false);
	assert.equal(hidden.video.models.some((model) => model.founderOnly), false);
	assert.equal(hidden.image.models.some((model) => model.id === 'nano-banana'), true);
	assert.equal(catalogForPlan(catalog, true).video.models.some((model) => model.id === 'happywan'), true);
});
