import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { hydrateConsecutiveInlineImageGroups, processUserText } from '../client/shared/userText.js';

test('a collapsed chat playlist switches every track and keeps the selection on rehydration', (t) => {
	const dom = new JSDOM('', { url: 'https://example.com' });
	t.after(() => dom.window.close());
	for (const key of ['window', 'document', 'Element', 'Document', 'HTMLElement', 'HTMLAnchorElement', 'HTMLBRElement', 'Node']) {
		globalThis[key] = dom.window[key];
		t.after(() => { delete globalThis[key]; });
	}
	const host = dom.window.document.body;
	const urls = ['one', 'two', 'three', 'four'].map(name =>
		`https://example.com/api/images/generic/profile/1/misc_${name}.mp3`);
	host.innerHTML = processUserText(urls.join('\n'), { messageMarkdown: true });
	const players = [...host.querySelectorAll('iframe')];
	assert.equal(players.length, 4);
	hydrateConsecutiveInlineImageGroups(host);
	const playlist = host.querySelector('ol[aria-label="Audio playlist"]');
	assert.ok(playlist.previousElementSibling.contains(players[0]));
	const buttons = playlist.querySelectorAll('button');
	assert.equal(buttons.length, urls.length);
	for (const index of [0, 3, 1, 2, 0]) {
		buttons[index].click();
		hydrateConsecutiveInlineImageGroups(host);
		assert.equal(buttons[index].lastElementChild.textContent, players[index].title);
		assert.deepEqual([...playlist.querySelectorAll('[aria-current]')], [buttons[index]]);
		assert.equal(host.querySelectorAll('iframe').length, 1);
		assert.equal(host.querySelector('iframe'), players[index]);
	}
});
