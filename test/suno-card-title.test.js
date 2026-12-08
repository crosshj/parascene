import assert from 'node:assert/strict';
import test from 'node:test';
import {
	buildSunoCardEmbedSrc,
	sunoCardDisplayTitle,
	sunoCardTitleQuery,
} from '../client/shared/audioCoverWaveform.js';

const SONG_ID = 'c728a7a3-d514-47aa-80d5-f76f0fb41d74';

test('suno card titles use the song name and skip the id stand-in', () => {
	assert.equal(sunoCardTitleQuery('suno c728a7a3'), '');
	assert.equal(sunoCardTitleQuery('suno A7YSyKz1'), '');
	assert.equal(sunoCardTitleQuery('Suno song'), '');
	assert.equal(sunoCardTitleQuery('suno ΚΙΝΘΤΙΧ - The master Design'), 'ΚΙΝΘΤΙΧ - The master Design');
	assert.equal(sunoCardTitleQuery('suno - Run Di Floor'), 'Run Di Floor');
	assert.equal(sunoCardTitleQuery('Night Drive'), 'Night Drive');
	assert.equal(
		sunoCardDisplayTitle({ title: 'SHAKE DI GROUND', creator: 'PaperMan' }),
		'PaperMan - SHAKE DI GROUND'
	);
	assert.equal(
		sunoCardDisplayTitle({ title: 'Run Di Floor | Suno', creator: '' }),
		'Run Di Floor'
	);
	assert.equal(
		sunoCardDisplayTitle({ title: '', creator: '', passed: 'suno c728a7a3' }),
		'Untitled song'
	);
	assert.equal(sunoCardDisplayTitle({ creator: 'PaperMan' }), 'PaperMan');

	const missing = buildSunoCardEmbedSrc(SONG_ID, 'suno c728a7a3');
	assert.match(missing, new RegExp(`/suno-card\\.html\\?id=${SONG_ID}$`));
	assert.doesNotMatch(missing, /[?&]t=/);

	const named = buildSunoCardEmbedSrc(SONG_ID, 'suno PaperMan - SHAKE DI GROUND');
	assert.match(named, /t=PaperMan%20-%20SHAKE%20DI%20GROUND/);
	assert.doesNotMatch(named, /t=suno/i);
});
