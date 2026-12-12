import test from 'node:test';
import assert from 'node:assert/strict';
import { featuredProgramHref, featuredTag } from '../shared/featuredHref.js';
import { buildTagProgram, programLabel } from '../shared/featuredProgram.js';
import { youtubePlaybackEnded, youtubePlayerState } from '../client/views/UserProfile/tagProgram.js';

test('a playlist tag link carries the program path', () => {
	assert.equal(featuredProgramHref('/t/wolverine-story', { sections: [{ ids: [1] }] }), 'https://www.parascene.com/t/wolverine-story/pg');
	assert.equal(featuredProgramHref('https://www.parascene.com/t/wolverine-story/program', { sections: [{ ids: [1] }] }), 'https://www.parascene.com/t/wolverine-story/pg');
	assert.equal(featuredProgramHref('/t/wolverine-story', { sections: [] }), 'https://www.parascene.com/t/wolverine-story');
	assert.equal(featuredProgramHref('https://games.parascene.com/runner/', { sections: [{ ids: [1] }] }), 'https://games.parascene.com/runner/');
	assert.equal(featuredTag('https://www.parascene.com/t/wolverine-story/pg'), 'wolverine-story');
});

test('an episode title imported with the site name collapses to the episode', () => {
	assert.equal(programLabel('THE WOLVERINE EP 1- PARASCENE', 1), 'EP 1');
	assert.equal(programLabel('THE WOLVERINE EP 18.5 - PARASCENE', 19), 'EP 18.5');
	assert.equal(programLabel('Location and vehicle check', 1), 'Location and vehicle check');
	assert.equal(programLabel('ARISTOCRAT', 2), 'ARISTOCRAT');
	assert.equal(programLabel('', 3), 'Episode 3');
});

test('a playlist becomes the program and everything else stays in the other grid', () => {
	const items = [
		{ id: 36620, title: 'THE WOLVERINE EP 18.5 - PARASCENE' },
		{ id: 36238, title: 'PRISON CAMP' },
		{ id: 35554, title: 'THE WOLVERINE EP 1- PARASCENE' },
		{ id: 35517, title: 'Location and vehicle check' },
		{ id: 35555, title: 'THE WOLVERINE EP 2 - PARASCENE' }
	];
	const program = buildTagProgram({
		title: 'Wolverine',
		creation_id: 35554,
		playlist: { sections: [{ title: '', ids: [35554, 35555, 0, 35554, 36620] }] },
		links: [{ label: ' YouTube ', href: 'https://www.youtube.com/watch?v=abc' }]
	}, items);
	assert.equal(program.title, 'Wolverine');
	assert.equal(program.startId, 35554);
	assert.deepEqual(program.sections[0].items.map((item) => item.id), [35554, 35555, 36620]);
	assert.deepEqual(program.other.map((item) => item.id), [36238, 35517]);
	assert.deepEqual(program.links, [{ label: 'YouTube', href: 'https://www.youtube.com/watch?v=abc' }]);
});

test('the main creation leads when the playlist left it out', () => {
	const items = [
		{ id: 2, title: 'Later' },
		{ id: 1, title: 'Opening' }
	];
	const program = buildTagProgram({
		title: 'Story',
		creation_id: 1,
		playlist: { sections: [{ title: 'Rest', ids: [2] }] }
	}, items);
	assert.equal(program.sections[0].title, '');
	assert.deepEqual(program.sections[0].items.map((item) => item.id), [1]);
	assert.equal(program.sections[1].title, 'Rest');
	assert.deepEqual(program.sections[1].items.map((item) => item.id), [2]);
	assert.equal(program.startId, 1);
	assert.deepEqual(program.other, []);
});

test('an empty playlist leaves the tag page unchanged', () => {
	assert.equal(buildTagProgram({ title: 'Wolverine', playlist: { sections: [] } }, [{ id: 1 }]), null);
	assert.equal(buildTagProgram(null, [{ id: 1 }]), null);
});

test('a youtube player reports the end of a video, and a pause is not the end', () => {
	assert.equal(youtubePlaybackEnded({ event: 'onStateChange', info: 0 }), true);
	assert.equal(youtubePlaybackEnded({ event: 'onStateChange', info: { playerState: 0 } }), true);
	assert.equal(youtubePlaybackEnded({ event: 'onStateChange', info: 2 }), false);
	assert.equal(youtubePlaybackEnded({ event: 'onReady' }), false);
	assert.equal(youtubePlayerState({ event: 'infoDelivery', info: { playerState: 0 } }), 0);
	assert.equal(youtubePlayerState({ event: 'infoDelivery', info: { playerState: 1 } }), 1);
});
