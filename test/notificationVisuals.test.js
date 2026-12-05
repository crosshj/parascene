import assert from 'node:assert/strict';
import test from 'node:test';
import { applyNotificationVisuals, notificationThumbnailUrl, safeAssetUrl } from '../server/services/account/notificationVisuals.js';

test('notification visuals keep safe avatars and creation thumbnails', () => {
	assert.equal(safeAssetUrl('javascript:alert(1)'), '');
	assert.equal(notificationThumbnailUrl({
		file_path: '/api/images/created/harbor.png',
	}), '/api/images/created/harbor.png?variant=thumbnail');
	assert.equal(notificationThumbnailUrl({
		meta: { cover_url: 'https://cdn.example/cover.jpg' },
		file_path: '/api/images/created/song.mp3',
	}), 'https://cdn.example/cover.jpg');

	const [item] = applyNotificationVisuals([
		{ id: 4, title: 'New comment', actor_user_id: 7, creation_id: 9 },
	], {
		profiles: [{ user_id: 7, display_name: 'Ada', avatar_url: '/avatars/ada.png' }],
		images: [{ id: 9, file_path: '/api/images/created/harbor.png' }],
	});
	assert.equal(item.actor_user_id, undefined);
	assert.deepEqual(item.actor, { name: 'Ada', avatar_url: '/avatars/ada.png' });
	assert.equal(item.thumbnail_url, '/api/images/created/harbor.png?creation_id=9&variant=thumbnail');

	const [named, untitled, owned] = applyNotificationVisuals([
		{ id: 1, type: 'creation_activity', title: 'Activity on a creation', creation_id: 9 },
		{ id: 2, type: 'creation_activity', title: 'Activity on a creation', creation_id: 10 },
		{ id: 3, type: 'creation_activity', title: 'Activity on a creation', creation_id: 11 },
	], {
		viewerId: 4,
		images: [
			{ id: 9, title: 'Harbor', user_id: 8, file_path: '/api/images/created/harbor.png' },
			{ id: 10, title: '', user_id: 8 },
			{ id: 11, title: '  ', user_id: 4 },
		],
	});
	assert.equal(named.title, 'Activity on "Harbor"');
	assert.equal(untitled.title, 'Activity on a creation');
	assert.equal(owned.title, 'Activity on your creation');
});
