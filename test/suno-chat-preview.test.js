import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';

const VOICE_ID = 'acf48fe4-2943-4eee-bf02-aff99c1b8878';
const SUNO_MARK = 'M16.5 0C20.642';
const BROKEN_MARK = 'M9 3H5a2 2 0';

test('suno song cards wait for a real title instead of the id label', async () => {
	const songId = 'c728a7a3-d514-47aa-80d5-f76f0fb41d74';
	const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://www.parascene.com/' });
	const previous = {
		window: globalThis.window,
		document: globalThis.document,
		Element: globalThis.Element,
		Document: globalThis.Document,
		HTMLElement: globalThis.HTMLElement,
		HTMLAnchorElement: globalThis.HTMLAnchorElement,
		localStorage: globalThis.localStorage,
		fetch: globalThis.fetch,
	};
	globalThis.window = dom.window;
	globalThis.document = dom.window.document;
	globalThis.Element = dom.window.Element;
	globalThis.Document = dom.window.Document;
	globalThis.HTMLElement = dom.window.HTMLElement;
	globalThis.HTMLAnchorElement = dom.window.HTMLAnchorElement;
	globalThis.localStorage = dom.window.localStorage;
	globalThis.fetch = async () => {
		throw new Error('song cards should not resolve before the player loads');
	};
	try {
		const { processUserText, hydrateSunoEmbeds } = await import('../client/shared/userText.js?suno-song-title');
		const root = dom.window.document.createElement('div');
		root.innerHTML = processUserText(`https://suno.com/song/${songId}`);
		dom.window.document.body.append(root);
		hydrateSunoEmbeds(root);
		const iframe = root.querySelector('iframe');
		assert.ok(iframe);
		assert.match(iframe.getAttribute('src'), new RegExp(`/suno-card\\.html\\?id=${songId}$`));
		assert.equal(iframe.getAttribute('title'), 'Suno song');
	} finally {
		for (const [key, value] of Object.entries(previous)) {
			if (value === undefined) delete globalThis[key];
			else globalThis[key] = value;
		}
		dom.window.close();
	}
});

test('suno voice links render a preview and unknown links render the mark', async () => {
	const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://www.parascene.com/' });
	const previous = {
		window: globalThis.window,
		document: globalThis.document,
		Element: globalThis.Element,
		Document: globalThis.Document,
		HTMLElement: globalThis.HTMLElement,
		HTMLAnchorElement: globalThis.HTMLAnchorElement,
		localStorage: globalThis.localStorage,
		fetch: globalThis.fetch,
	};
	globalThis.window = dom.window;
	globalThis.document = dom.window.document;
	globalThis.Element = dom.window.Element;
	globalThis.Document = dom.window.Document;
	globalThis.HTMLElement = dom.window.HTMLElement;
	globalThis.HTMLAnchorElement = dom.window.HTMLAnchorElement;
	globalThis.localStorage = dom.window.localStorage;
	const payloads = new Map([
		['https://suno.com/s/A7YSyKz1BBcNOHT9', {
			kind: 'voice',
			voiceId: VOICE_ID,
			title: 'J-Tigers | Suno voice',
			ogImage: 'https://cdn1.suno.ai/ce504c9f.jpeg',
			url: `https://suno.com/voice/${VOICE_ID}`,
		}],
		['https://suno.com/s/unknownslug', {
			kind: 'unknown',
			url: 'https://suno.com/s/unknownslug',
		}],
	]);
	globalThis.fetch = async (url) => {
		const key = String(url);
		const match = [...payloads.entries()].find(([page]) => key.includes(encodeURIComponent(page)));
		return { ok: true, json: async () => match?.[1] ?? null };
	};
	try {
		const { processUserText, hydrateSunoEmbeds } = await import('../client/shared/userText.js?suno-voice-preview');
		const voiceHtml = processUserText(`https://suno.com/voice/${VOICE_ID}`);
		assert.match(voiceHtml, /data-suno-kind="voice"/);
		assert.match(voiceHtml, new RegExp(`data-suno-voice-id="${VOICE_ID}"`));
		const derpHtml = processUserText('https://suno.com/s/derp');
		assert.match(derpHtml, /data-suno-kind="share"/);
		assert.match(derpHtml, /data-suno-slug="derp"/);
		const root = dom.window.document.createElement('div');
		root.innerHTML = `${processUserText('https://suno.com/s/A7YSyKz1BBcNOHT9')}<br>${processUserText('https://suno.com/s/unknownslug')}<br>${derpHtml}`;
		dom.window.document.body.append(root);
		hydrateSunoEmbeds(root);
		await new Promise((resolve) => setTimeout(resolve, 30));
		const voiceCard = root.querySelector('.connect-chat-suno-preview--voice');
		assert.ok(voiceCard);
		assert.equal(voiceCard.querySelector('img').getAttribute('src'), 'https://cdn1.suno.ai/ce504c9f.jpeg');
		assert.match(voiceCard.textContent, /J-Tigers \| Suno voice/);
		assert.equal(voiceCard.querySelector('.chat-doom-play-overlay'), null);
		const unknownCards = [...root.querySelectorAll('.connect-chat-suno-preview--unknown')];
		assert.equal(unknownCards.length, 2);
		const unknown = unknownCards.find((card) => card.getAttribute('href') === 'https://suno.com/s/unknownslug');
		const derp = unknownCards.find((card) => card.getAttribute('href') === 'https://suno.com/s/derp');
		assert.ok(unknown);
		assert.ok(derp);
		assert.equal(voiceCard.getAttribute('href'), `https://suno.com/voice/${VOICE_ID}`);
		assert.match(unknown.innerHTML, new RegExp(SUNO_MARK));
		assert.match(derp.innerHTML, new RegExp(SUNO_MARK));
		assert.doesNotMatch(derp.innerHTML, new RegExp(BROKEN_MARK));
		assert.doesNotMatch(unknown.innerHTML, new RegExp(BROKEN_MARK));
		assert.equal(unknown.querySelector('.connect-chat-media-broken'), null);
	} finally {
		for (const [key, value] of Object.entries(previous)) {
			if (value === undefined) delete globalThis[key];
			else globalThis[key] = value;
		}
		dom.window.close();
	}
});
