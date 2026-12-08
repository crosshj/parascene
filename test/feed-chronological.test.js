import test from 'node:test';
import assert from 'node:assert/strict';
import {
	chronologicalFeedStart,
	chronologicalFeedType,
	chronologicalMoreHref,
	createChronologicalFeedFetchPage
} from '../client/providers/feed/chronological.js';

test('more opens the type feed after the home row', async () => {
	const href = chronologicalMoreHref('/feed/images', { before: '2026-11-02T00:00:00.000Z', before_id: 9 });
	assert.equal(chronologicalFeedType(href), 'image');
	assert.deepEqual(chronologicalFeedStart(href), { before: '2026-11-02T00:00:00.000Z', before_id: 9 });
	assert.equal(chronologicalFeedStart('/feed/images'), null);
	assert.equal(chronologicalMoreHref('/comments', { before: '2026-11-02T00:00:00.000Z', before_id: 5 }), '/comments');

	const calls = [];
	const fetchPage = createChronologicalFeedFetchPage({
		type: 'image',
		startCursor: chronologicalFeedStart(href),
		fetchJson: async (path) => {
			calls.push(path);
			return { data: { items: [{ id: 4, created_image_id: 4 }], has_more: false, next: null } };
		}
	});
	const page = await fetchPage({ initial: true });
	assert.equal(page.pageItems[0].id, 4);
	assert.equal(page.hasMore, false);
	const url = new URL(calls[0], 'http://localhost');
	assert.equal(url.searchParams.get('type'), 'image');
	assert.equal(url.searchParams.get('before'), '2026-11-02T00:00:00.000Z');
	assert.equal(url.searchParams.get('before_id'), '9');
});
