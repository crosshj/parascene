import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createAppRoutes } from '../client/app/routes.js';
import { createRouter } from '../client/core/router.js';
import { createChallengeVoteModal } from '../client/views/Challenges/challengeVoteModal.js';

const dom = new JSDOM('<!doctype html><body></body>', {
	url: 'http://localhost/challenges/details/abc',
	pretendToBeVisual: true,
});
const { window } = dom;
globalThis.window = window;
globalThis.document = window.document;
globalThis.location = window.location;
globalThis.history = window.history;
globalThis.HTMLElement = window.HTMLElement;
globalThis.HTMLButtonElement = window.HTMLButtonElement;
globalThis.Element = window.Element;
globalThis.Node = window.Node;
globalThis.CustomEvent = window.CustomEvent;
globalThis.requestAnimationFrame = window.requestAnimationFrame.bind(window);
globalThis.cancelAnimationFrame = window.cancelAnimationFrame.bind(window);

const definitions = [
	{ path: '/challenges', view: {}, title: 'Challenges' },
	{ path: '/challenges/details/:challengeId', view: {}, title: 'Challenge details' },
	{ path: '*', view: {}, title: 'Not Found' },
];

function wait(ms) {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

function app() {
	const routes = createAppRoutes({ definitions });
	const router = createRouter({
		routes,
		state: { actions: { navigationResolved() {} } },
		layout: { async apply() {}, destroy() {} },
	});
	const modal = createChallengeVoteModal({
		toggleReaction: async () => ({ ok: true }),
	});
	return { router, modal };
}

test('phone back closes the vote modal and stays on the challenge', async () => {
	const { router, modal } = app();
	await router.start();
	const challengeUrl = window.location.pathname;
	modal.open([]);
	await wait(80);

	assert.equal(modal.isOpen(), true);
	assert.equal(window.history.state?.parasceneDialog, 'challenge-vote');
	assert.equal(window.location.pathname, challengeUrl);

	window.history.back();
	await wait(50);

	assert.equal(modal.isOpen(), false);
	assert.equal(window.location.pathname, challengeUrl);
	assert.notEqual(window.history.state?.parasceneDialog, 'challenge-vote');
	router.destroy();
	modal.destroy();
});

test('closing the vote modal steps back onto the same challenge', async () => {
	const { router, modal } = app();
	await router.start();
	const challengeUrl = window.location.pathname;
	modal.open([]);
	await wait(80);

	window.document.querySelector('[data-challenge-vote-dismiss]').click();
	assert.equal(modal.isOpen(), false);
	await wait(80);

	assert.equal(window.location.pathname, challengeUrl);
	assert.notEqual(window.history.state?.parasceneDialog, 'challenge-vote');
	router.destroy();
	modal.destroy();
});
