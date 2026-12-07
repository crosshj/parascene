import test from 'node:test';
import assert from 'node:assert/strict';
import { challengeEntryBannerModel, listEnteredChallenges } from '../shared/challengeSubmitMeta.js';
import { creationCardMarkup } from '../client/shared/creationGrid.js';

test('creation detail names the challenge it was submitted to', () => {
	const entries = listEnteredChallenges({
		challenge_entry: {
			entries: [{ challenge_id: 'musical-instruments', title: 'Musical Instruments', ended: false }]
		},
		meta: { challenge_submissions: [{ challenge_id: 'musical-instruments' }] }
	});
	const banner = challengeEntryBannerModel({
		entries,
		allEnded: false,
		isOwner: true,
		isPublished: false
	});
	assert.equal(banner.title, 'Musical Instruments');
	assert.equal(banner.kind, 'Challenge entry');
	assert.match(banner.detail, /entered in Musical Instruments/);
	assert.deepEqual(banner.links, [{
		href: '/challenges/details/musical-instruments',
		label: 'View challenge'
	}]);
});

test('a missing challenge title still links to that challenge', () => {
	const entries = listEnteredChallenges({
		challenge_entry: {
			entries: [{ challenge_id: 'musical-instruments', title: 'Challenge: musical-instruments' }]
		}
	});
	assert.deepEqual(entries, [{ challengeId: 'musical-instruments', title: '' }]);
	const banner = challengeEntryBannerModel({
		entries,
		allEnded: false,
		isOwner: false,
		isPublished: false
	});
	assert.equal(banner.title, 'Challenge entry');
	assert.equal(banner.links[0].href, '/challenges/details/musical-instruments');
});

test('my creations tiles show the stored challenge name', () => {
	const markup = creationCardMarkup({
		id: 9,
		status: 'completed',
		published: false,
		media_type: 'image',
		url: '/api/creations/media/a.png?creation_id=9',
		meta: {
			challenge_submissions: [{ challenge_id: 'musical-instruments', title: 'Musical <Instruments>' }]
		}
	});
	assert.match(markup, /creation-challenge-entered-badge--named/);
	assert.match(markup, /Musical &lt;Instruments&gt;/);
	assert.doesNotMatch(markup, /Musical <Instruments>/);
});
