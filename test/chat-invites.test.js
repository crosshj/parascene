import test from 'node:test';
import assert from 'node:assert/strict';
import { inviteTokenFromHash, parseInviteCommand, parseInviteRecipients, privateChannelPath } from '../client/shared/chatInvites.js';

test('parseInviteCommand matches a bare link invite and @username DM invites', () => {
	assert.equal(parseInviteCommand('hello'), null);
	assert.deepEqual(parseInviteCommand('/invite'), { kind: 'link' });
	assert.deepEqual(parseInviteCommand('  /INVITE  '), { kind: 'link' });
	assert.deepEqual(parseInviteCommand('/invite @Ada, bob not-a-name'), {
		kind: 'dm',
		recipients: [{ user_name: 'ada' }, { user_name: 'bob' }],
	});
	assert.deepEqual(parseInviteRecipients('@ab'), []);
});

test('invite links keep the ci token and point at the private channel', () => {
	assert.equal(inviteTokenFromHash('#ci=abc.def'), 'abc.def');
	assert.equal(inviteTokenFromHash('#ci=abc%2Bdef'), 'abc+def');
	assert.equal(inviteTokenFromHash(''), '');
	assert.equal(privateChannelPath(42), '/chat/t/42');
	assert.equal(privateChannelPath(0), '');
});
