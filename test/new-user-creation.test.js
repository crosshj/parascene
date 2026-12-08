import test from 'node:test';
import assert from 'node:assert/strict';
import { isWelcomeLockVisible } from '../shared/newUserCreation.js';
import { creationCardMarkup } from '../client/shared/creationGrid.js';

const welcome = {
	id: 1,
	user_id: 4,
	status: 'completed',
	published: true,
	title: 'Welcome @ada',
	filename: 'welcome_4.png',
	meta: { new_user: true },
	url: '/api/creations/media/a.png',
};

test('welcome lock is visible only to the owner', () => {
	assert.equal(isWelcomeLockVisible(welcome, 4), true);
	assert.equal(isWelcomeLockVisible(welcome, '4'), true);
	assert.equal(isWelcomeLockVisible(welcome, 9), false);
	assert.equal(isWelcomeLockVisible(welcome, null), false);
	assert.equal(isWelcomeLockVisible({ ...welcome, title: 'A painting', filename: 'cat.png', meta: {} }, 4), false);
});

test('creation cards hide the welcome lock from everyone except the owner', () => {
	globalThis.__PARASCENE_BOOTSTRAP__ = { user: { id: 9 } };
	assert.doesNotMatch(creationCardMarkup(welcome), /Welcome post/);

	globalThis.__PARASCENE_BOOTSTRAP__ = { user: { id: 4 } };
	assert.match(creationCardMarkup(welcome), /aria-label="Welcome post"/);

	delete globalThis.__PARASCENE_BOOTSTRAP__;
	assert.doesNotMatch(creationCardMarkup(welcome), /Welcome post/);
});
