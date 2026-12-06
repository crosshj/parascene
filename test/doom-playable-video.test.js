import test from 'node:test';
import assert from 'node:assert/strict';
import {
	isDoomPlayableVideoCreation,
	isFeedRowVideoCreation
} from '../shared/chatFeedMobilePartition.js';

const youtube = (kind) => ({
	media_type: 'video',
	meta: { import: { provider: 'youtube', kind, video_id: 'dQw4w9WgXcQ' } }
});

test('YouTube watch imports play in doom and stay out of the spotlight', () => {
	const item = youtube('watch');
	assert.equal(isDoomPlayableVideoCreation(item), true);
	assert.equal(isFeedRowVideoCreation(item), false);
});

test('YouTube Shorts play in doom and stay spotlight clips', () => {
	const item = youtube('shorts');
	assert.equal(isDoomPlayableVideoCreation(item), true);
	assert.equal(isFeedRowVideoCreation(item), true);
});

test('a native video file plays in doom and stays a spotlight clip', () => {
	const item = {
		media_type: 'video',
		meta: { media_type: 'video', video: { file_path: '/api/videos/created/video/1.mp4' } }
	};
	assert.equal(isDoomPlayableVideoCreation(item), true);
	assert.equal(isFeedRowVideoCreation(item), true);
});

test('a video with no file and no YouTube import plays in neither', () => {
	const item = { media_type: 'video', meta: { media_type: 'video' } };
	assert.equal(isDoomPlayableVideoCreation(item), false);
	assert.equal(isFeedRowVideoCreation(item), false);
});
