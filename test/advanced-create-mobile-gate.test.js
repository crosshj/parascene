import assert from 'node:assert/strict';
import test from 'node:test';
import { advancedCreatePaneEnabled, openAdvancedCreatePane, presentCreateQueue } from '../client/components/AdvancedCreate/open.js';

function installMatchMedia(mobile) {
	const query = '(max-width: 768px)';
	globalThis.matchMedia = (text) => ({
		matches: mobile ? String(text) === query : false,
		media: String(text),
		addEventListener() {},
		removeEventListener() {},
	});
}

test('mobile does not dispatch the create pane', () => {
	installMatchMedia(true);
	const events = [];
	const previous = globalThis.window;
	globalThis.window = {
		dispatchEvent(event) {
			events.push(event.type);
			return true;
		},
	};
	try {
		assert.equal(advancedCreatePaneEnabled(), false);
		assert.equal(openAdvancedCreatePane({ output: 'video', dismissOverlay: true }), false);
		assert.equal(presentCreateQueue({ dismissOverlay: true }), false);
		assert.deepEqual(events, []);
	} finally {
		globalThis.window = previous;
	}
});

test('desktop dispatches the create pane', () => {
	installMatchMedia(false);
	const events = [];
	const previous = globalThis.window;
	globalThis.window = {
		dispatchEvent(event) {
			events.push(event);
			return true;
		},
	};
	try {
		assert.equal(advancedCreatePaneEnabled(), true);
		assert.equal(openAdvancedCreatePane({ output: 'audio', handoff: { values: { prompt: 'rain' } } }), true);
		assert.equal(presentCreateQueue('video'), true);
		assert.deepEqual(events.map((event) => event.type), ['prsn:open-advanced-create', 'prsn:present-create-queue']);
		assert.equal(events[0].detail.output, 'audio');
		assert.equal(events[0].detail.handoff.values.prompt, 'rain');
		assert.equal(events[1].detail.output, 'video');
		assert.equal(events[1].detail.dismissOverlay, false);
	} finally {
		globalThis.window = previous;
	}
});
