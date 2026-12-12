import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { JSDOM } from 'jsdom';
import { createHomeProvider, homeSkeletonItems } from '../client/providers/home/index.js';
import { loadHomeSection } from '../client/providers/home/api.js';

function storage() {
	const data = new Map();
	return {
		get length() { return data.size; },
		key: (index) => [...data.keys()][index],
		getItem: (key) => data.get(key) || null,
		setItem: (key, value) => data.set(key, value),
		removeItem: (key) => data.delete(key)
	};
}

function seed(store, sections) {
	store.setItem('prsn-home-v21:7', JSON.stringify({ version: 1, updatedAt: 1, data: { sections } }));
}

function deferred() {
	let resolve;
	let reject;
	const promise = new Promise((res, rej) => {
		resolve = res;
		reject = rej;
	});
	return { promise, resolve, reject };
}

function section(delivery, id) {
	return delivery.sections.find((row) => row.id === id);
}

function creation(id, title = 'Creation') {
	return { id, created_image_id: id, title, image_url: `https://cdn.example/${id}.png`, media_type: 'image' };
}

function snapshot(rows) {
	return ['images', 'videos', 'songs', 'challenges', 'commented', 'pinned', 'stories', 'newbies', 'articles'].map((id) => ({
		id,
		items: rows[id] || []
	}));
}

test('an empty cache delivers every skeleton, then one snapshot when the cache exists', async () => {
	const store = storage();
	const gates = new Map();
	const home = createHomeProvider({
		viewerId: 7,
		storage: () => store,
		loadSection(id) {
			const gate = deferred();
			gates.set(id, gate);
			return gate.promise;
		}
	});
	const seen = [];
	home.observe((delivery) => {
		seen.push(delivery.sections.map((row) => ({
			id: row.id,
			status: row.status,
			skeleton: row.items.length > 0 && row.items.every((item) => item.skeleton),
			count: row.items.length,
			first: row.items[0]?.id || row.items[0]?.challengeId || null
		})));
	});

	assert.equal(seen.length, 1);
	assert.equal(seen[0].length, 9);
	assert.equal(seen[0].find((row) => row.id === 'pinned').count, 0);
	assert.equal(seen[0].find((row) => row.id === 'pinned').skeleton, false);
	assert.equal(seen[0].find((row) => row.id === 'stories').count, 0);
	assert.equal(seen[0].find((row) => row.id === 'stories').skeleton, false);
	assert.ok(seen[0].filter((row) => row.id !== 'pinned' && row.id !== 'stories').every((row) => row.skeleton && row.count === homeSkeletonItems().length && row.status === 'loading'));
	assert.ok(homeSkeletonItems().every((item) => item.width === item.height));

	await Promise.resolve();
	gates.get('challenges').resolve({ items: [{ challengeId: 'weekly', title: 'Weekly', image: 'https://cdn.example/weekly.png', width: 400, height: 300 }] });
	for (let i = 0; i < 8; i += 1) await Promise.resolve();
	assert.equal(seen.length, 1);

	gates.get('images').resolve({ items: [creation(2, 'Fresh')] });
	for (const id of ['videos', 'songs', 'commented', 'pinned', 'stories', 'newbies', 'articles']) gates.get(id).resolve({ items: [] });
	for (let i = 0; i < 10; i += 1) await Promise.resolve();
	assert.equal(seen.length, 2);
	assert.equal(seen[1].find((row) => row.id === 'images').first, 2);
	assert.equal(seen[1].find((row) => row.id === 'challenges').first, 'weekly');
	assert.ok(seen[1].every((row) => !row.skeleton && row.status === 'ready'));
	const stored = JSON.parse(store.getItem('prsn-home-v21:7')).data.sections;
	assert.equal(stored.find((row) => row.id === 'images').items[0].id, 2);
	assert.equal(stored.find((row) => row.id === 'challenges').items[0].image, 'https://cdn.example/weekly.png');
	home.noteEngagement(2, { like_count: 4, viewer_liked: true, comment_count: 1 });
	await Promise.resolve();
	const liked = JSON.parse(store.getItem('prsn-home-v21:7')).data.sections.find((row) => row.id === 'images').items[0];
	assert.equal(liked.like_count, 4);
	assert.equal(liked.viewer_liked, true);
	assert.equal(liked.comment_count, 1);
	home.destroy();
});

test('a cached home paints the stored sections, and a background pull shows up on the next visit', async () => {
	const store = storage();
	seed(store, snapshot({
		images: [{ id: 1, created_image_id: 1, title: 'Cached', image: 'https://cdn.example/1.png', width: 300, height: 400 }],
		challenges: [{ challengeId: 'weekly', title: 'Weekly', image: 'https://cdn.example/weekly.png', width: 400, height: 300 }]
	}));
	const gates = new Map();
	const home = createHomeProvider({
		viewerId: 7,
		storage: () => store,
		loadSection(id) {
			const gate = deferred();
			gates.set(id, gate);
			return gate.promise;
		}
	});
	const seen = [];
	const stop = home.observe((delivery) => {
		seen.push(section(delivery, 'images').items[0].id);
	});
	assert.deepEqual(seen, [1]);
	await Promise.resolve();
	assert.equal(gates.size, 0);
	const pulled = home.pull(['images'], { paint: false });
	gates.get('images').resolve({ items: [creation(9, 'Fresh')] });
	await pulled;
	assert.deepEqual(seen, [1]);
	assert.equal(JSON.parse(store.getItem('prsn-home-v21:7')).data.sections.find((row) => row.id === 'images').items[0].id, 9);
	stop();
	const returned = [];
	home.observe((delivery) => returned.push(section(delivery, 'images').items[0].id));
	assert.deepEqual(returned, [9]);
	assert.equal(gates.size, 1);
	home.destroy();
});

test('clearing the home cache drops the snapshot, and the next visit starts from skeletons', async () => {
	const store = storage();
	const home = createHomeProvider({
		viewerId: 7,
		storage: () => store,
		loadSection: async (id) => ({ items: id === 'newbies' ? [creation(8)] : [] })
	});
	let latest = null;
	home.observe((delivery) => { latest = delivery; });
	for (let i = 0; i < 8; i += 1) await Promise.resolve();
	assert.equal(section(latest, 'newbies').status, 'ready');
	assert.ok(store.getItem('prsn-home-v21:7'));
	home.clearCache();
	assert.equal(store.getItem('prsn-home-v21:7'), null);
	const next = createHomeProvider({
		viewerId: 7,
		storage: () => store,
		loadSection: () => new Promise(() => {})
	});
	let first = null;
	next.observe((delivery) => { if (!first) first = section(delivery, 'newbies').items; });
	assert.equal(first.length, homeSkeletonItems().length);
	assert.ok(first.every((item) => item.skeleton));
	home.destroy();
	next.destroy();
});

test('home sections are normalized rows, not the source payloads', async () => {
	const posts = [
		{ slug: 'kept', title: 'Kept', description: 'A short note', published_at: '2026-01-21T12:00:00.000Z', image_url: 'https://cdn.example/post.png' },
		{ slug: 'bare', title: 'Bare', image_url: '' }
	];
	const fetchJson = async (path) => {
		if (path.startsWith('/api/home/latest')) {
			const type = new URL(path, 'http://local').searchParams.get('type');
			const items = {
				image: [creation(3, 'Shown'), { ...creation(4), media_type: 'video' }],
				video: [
					{ ...creation(11, 'Clip'), media_type: 'video', video_thumbnail_url: 'https://cdn.example/11-poster.jpg', thumbnail_url: 'https://cdn.example/11-square.jpg' },
					{
						...creation(15, 'YouTube'),
						media_type: 'video',
						meta: { media_type: 'video', import: { provider: 'youtube' } },
						url: '/api/creations/media/cover.png?creation_id=15',
						thumbnail_url: '/api/creations/media/cover.png?creation_id=15&variant=thumbnail',
						fit_thumbnail_url: '/api/creations/media/cover.png?creation_id=15&variant=fit',
						width: 1280,
						height: 720
					},
					{
						id: 16,
						created_image_id: 16,
						title: 'Clip file',
						media_type: 'video',
						url: '/api/creations/media/clip.mp4?creation_id=16',
						image_url: '/api/creations/media/clip.mp4?creation_id=16',
						file_path: 'clip.mp4',
						thumbnail_url: '/api/creations/media/still.jpg?creation_id=16&variant=thumbnail',
						video_thumbnail_url: '/api/creations/media/clip.mp4?creation_id=16&variant=video_thumbnail'
					},
					creation(13, 'Still')
				],
				audio: [{ ...creation(12, 'Song'), media_type: 'audio' }, creation(14, 'Poster')]
			}[type] || [];
			return { ok: true, status: 200, data: { items, has_more: type === 'image', next: type === 'image' ? { before: '2026-11-02T00:00:00.000Z', before_id: 3 } : null } };
		}
		if (path.startsWith('/api/comments/latest')) {
			return { ok: true, status: 200, data: { comments: [
				{ created_image_id: 5, creation: { ...creation(5, 'Commented'), width: 800, height: 450 } },
				{ created_image_id: 9, creation: { ...creation(9, 'Welcome @ada'), meta: { new_user: true } } },
				{ created_image_id: 6, creation: { ...creation(6), media_type: 'audio', audio_url: 'https://cdn.example/a.mp3' } }
			] } };
		}
		if (path.startsWith('/api/home/pinned')) {
			return { ok: true, status: 200, data: { items: [creation(21, 'First pin'), creation(22, 'Second pin'), creation(23, 'Third pin')] } };
		}
		if (path.startsWith('/api/home/newbies')) {
			return { ok: true, status: 200, data: { items: [creation(7, 'Welcome @ada'), creation(8, 'Profile portrait')] } };
		}
		if (path.startsWith('/api/blog/published')) return { ok: true, status: 200, data: { posts } };
		if (path.startsWith('/api/home/stories')) {
			return { ok: true, status: 200, data: { items: [
				{ id: 1, title: 'Wolverine', href: '/t/wolverine-story', image_url: null },
				{ id: 2, title: 'Poster', href: 'https://example.com/game', image_url: '/api/creations/media/poster.png?creation_id=4', type: 'game' },
				{ id: 3, title: 'Skip', href: 'javascript:alert(1)' },
				{ id: 4, title: '', href: '/untitled' }
			] } };
		}
		return { ok: false, status: 500, data: {} };
	};
	const images = await loadHomeSection('images', { fetchJson });
	assert.deepEqual(images.items.map((item) => item.id), [3]);
	assert.equal(images.hasMore, true);
	assert.equal(images.moreBeforeId, 3);
	const videos = await loadHomeSection('videos', { fetchJson });
	assert.deepEqual(videos.items.map((item) => item.id), [11, 15, 16]);
	assert.equal(videos.items[0].image, 'https://cdn.example/11-poster.jpg');
	assert.equal(videos.items[1].image, '/api/creations/media/cover.png?creation_id=15');
	assert.equal(videos.items[2].image, '/api/creations/media/clip.mp4?creation_id=16&variant=video_thumbnail');
	const songs = await loadHomeSection('songs', { fetchJson });
	assert.deepEqual(songs.items.map((item) => item.id), [12]);
	assert.equal(songs.items[0].media_type, 'audio');
	const pinned = await loadHomeSection('pinned', { fetchJson });
	assert.deepEqual(pinned.items.map((item) => item.id), [21, 22, 23]);
	assert.equal(pinned.hasMore, false);
	const commented = await loadHomeSection('commented', { fetchJson });
	assert.deepEqual(commented.items.map((item) => item.id), [5]);
	assert.equal(commented.items[0].width, 800);
	assert.equal(commented.items[0].height, 450);
	const newbies = await loadHomeSection('newbies', { fetchJson });
	assert.deepEqual(newbies.items.map((item) => item.id), [7, 8]);
	const stories = await loadHomeSection('stories', { fetchJson });
	assert.deepEqual(stories.items.map((item) => item.title), ['Wolverine', 'Poster']);
	assert.equal(stories.items[0].href, 'https://www.parascene.com/t/wolverine-story');
	assert.equal(stories.items[0].image_url, '');
	assert.equal(stories.items[0].tag, 'wolverine-story');
	assert.equal(stories.items[0].channel_id, null);
	assert.equal(stories.items[0].creation_id, null);
	assert.deepEqual(stories.items[0].owner_ids, []);
	assert.equal(stories.items[0].type, 'story');
	assert.equal(stories.items[0].kind, 'story');
	assert.deepEqual(stories.items[0].playlist, { sections: [] });
	assert.deepEqual(stories.items[0].links, []);
	assert.deepEqual(stories.items[0].meta, {});
	assert.equal(stories.items[0].nsfw, false);
	assert.equal(stories.items[1].type, 'game');
	assert.equal(stories.items[1].kind, 'game');
	assert.equal(stories.items[1].nsfw, true);
	assert.equal(stories.items[1].href, 'https://example.com/game');
	const articles = await loadHomeSection('articles', { fetchJson });
	assert.deepEqual(articles.items.map((post) => post.slug), ['kept']);
	assert.equal(articles.items[0].description, 'A short note');
	assert.equal(articles.items[0].published_at, '2026-01-21T12:00:00.000Z');

	await assert.rejects(
		() => loadHomeSection('newbies', { fetchJson: async () => ({ ok: false, status: 401, data: {} }) }),
		(error) => error.status === 401
	);
});

test('the comments row skips pinned creations and still fills twelve tiles', async () => {
	let page = 0;
	const fetchJson = async (path) => {
		if (path.startsWith('/api/home/pinned')) return { ok: true, status: 200, data: { items: [creation(5, 'Pinned')] } };
		if (!path.startsWith('/api/comments/latest')) return { ok: false, status: 500, data: {} };
		page += 1;
		if (page === 1) {
			return { ok: true, status: 200, data: {
				comments: [
					{ created_image_id: 5, creation: creation(5, 'Pinned comment') },
					...Array.from({ length: 11 }, (_, index) => ({ created_image_id: 100 + index, creation: creation(100 + index, 'Kept') }))
				],
				has_more: true,
				next_cursor: { before: '2026-11-01T00:00:00.000Z', before_id: 1 }
			} };
		}
		return { ok: true, status: 200, data: { comments: [{ created_image_id: 200, creation: creation(200, 'Backfill') }], has_more: false } };
	};
	const commented = await loadHomeSection('commented', { fetchJson });
	assert.equal(commented.items.length, 12);
	assert.equal(commented.items.some((item) => item.id === 5), false);
	assert.equal(commented.items.at(-1).id, 200);
	assert.equal(page, 2);
});

test('the home view renders delivered rows and leaves source assembly to the provider', { skip: !vm.SourceTextModule }, async () => {
	const source = fs.readFileSync(path.resolve('client/views/Home/HomeView.js'), 'utf8');
	assert.equal(source.includes('fetchJson'), false);
	assert.equal(source.includes('loadChallengeCards'), false);
	assert.equal(source.includes('providers.home'), true);

	const dom = new JSDOM('<div class="app-outlet__frame"><div id="outlet"></div></div>', { url: 'http://localhost/', pretendToBeVisual: true });
	const window = dom.window;
	window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
	const names = ['document', 'Document', 'HTMLElement', 'HTMLButtonElement', 'HTMLDivElement', 'HTMLAnchorElement', 'HTMLImageElement', 'Element', 'SVGElement', 'Node', 'Event', 'CustomEvent', 'MutationObserver', 'location'];
	const sessionData = new Map();
	const impressions = [];
	const randomSource = { next: Math.random };
	const math = Object.create(Math);
	math.random = () => randomSource.next();
	const context = vm.createContext({
		...Object.fromEntries(names.map((name) => [name, window[name]])),
		Math: math,
		window,
		Date,
		Intl,
		console,
		URL,
		URLSearchParams,
		matchMedia: window.matchMedia,
		setTimeout,
		clearTimeout,
		queueMicrotask,
		sessionStorage: {
			getItem: (key) => sessionData.get(key) ?? null,
			setItem: (key, value) => sessionData.set(key, String(value)),
			removeItem: (key) => sessionData.delete(key)
		},
		fetch: async (url, opts) => {
			impressions.push({ url: String(url), body: opts?.body });
			return { ok: true };
		}
	});
	const modules = new Map();
	function moduleFor(file) {
		file = path.resolve(file);
		if (modules.has(file)) return modules.get(file);
		let code = fs.readFileSync(file, 'utf8');
		if (file.endsWith('.css')) code = 'export default {}';
		if (file.endsWith('.html')) code = `export default ${JSON.stringify(code)}`;
		const mod = new vm.SourceTextModule(code, { identifier: file, context });
		modules.set(file, mod);
		return mod;
	}
	async function load(file) {
		const mod = moduleFor(path.resolve('client', file));
		if (mod.status === 'unlinked') {
			await mod.link((specifier, parent) => moduleFor(path.resolve(path.dirname(parent.identifier), specifier)));
		}
		if (mod.status !== 'evaluated') await mod.evaluate();
		return mod.namespace;
	}
	const { HomeView } = await load('views/Home/HomeView.js');
	let listener = null;
	let redirects = 0;
	const retried = [];
	const home = {
		observe(next) {
			listener = next;
			next(delivery());
			return () => { listener = null; };
		},
		pull(ids) {
			retried.push(...ids);
			return Promise.resolve({ ok: ids, failed: [] });
		}
	};
	function delivery(extra = {}) {
		return {
			unauthorized: false,
			sections: [
				{ id: 'images', title: 'Images', href: '/feed/images', kind: 'creation', empty: 'No images yet.', status: 'stale', errorStatus: 0, hasMore: true, moreBefore: '2026-11-02T00:00:00.000Z', moreBeforeId: 9, items: [creation(9, 'Cached')] },
				{ id: 'videos', title: 'Videos', href: '/feed/video', kind: 'creation', empty: 'No videos yet.', status: 'ready', errorStatus: 0, hasMore: true, moreBefore: '2026-11-02T00:00:00.000Z', moreBeforeId: 10, items: [{ ...creation(10, 'Clip'), media_type: 'video' }] },
				{ id: 'songs', title: 'Songs', href: '/feed/songs', kind: 'creation', empty: 'No songs yet.', status: 'ready', errorStatus: 0, hasMore: true, moreBefore: '2026-11-02T00:00:00.000Z', moreBeforeId: 11, items: [creation(11, 'Song')] },
				{ id: 'challenges', title: 'Challenges', href: '/challenges', kind: 'challenge', empty: 'No challenges yet.', status: 'loading', errorStatus: 0, items: [
					{ skeleton: true, width: 168, height: 268 },
					{ skeleton: true, width: 240, height: 268 }
				] },
				{ id: 'commented', title: 'Comments', href: '/comments', kind: 'creation', empty: 'No comments yet.', status: 'ready', errorStatus: 0, items: [{ ...creation(15, 'Noted'), media_type: 'video', width: 9, height: 16, like_count: 3, comment_count: 300, viewer_liked: true, liked_by: ['@ada'], commented_by: ['@cy', 2] }] },
				{ id: 'pinned', title: 'Pinned', href: '', kind: 'creation', empty: 'Nothing pinned.', status: 'ready', errorStatus: 0, items: [creation(31, 'Kept'), creation(32, 'Also kept')] },
				{ id: 'stories', title: 'Stories & Games', href: '', kind: 'link', empty: 'No stories yet.', status: 'ready', errorStatus: 0, items: [{ id: 1, title: 'Wolverine', href: '/t/wolverine-story', image_url: '' }] },
				{ id: 'newbies', title: 'Newbies', href: '/explore#not-following', kind: 'creation', empty: 'No new people yet.', status: 'error', errorStatus: 500, items: [] },
				{ id: 'articles', title: 'Articles', href: '/blog', kind: 'article', empty: 'No articles yet.', status: 'ready', errorStatus: 0, items: [{ slug: 'note', title: 'Note', description: 'A short note', published_at: '2026-01-21T12:00:00.000Z', image_url: 'https://cdn.example/note.png' }] },
				...[]
			],
			...extra
		};
	}
	const outlet = window.document.getElementById('outlet');
	const navigated = [];
	const handle = HomeView.mount({
		outlet,
		actions: { navigate(href) { navigated.push(String(href)); } },
		services: {
			session: { redirectToLogin() { redirects += 1; } },
			providers: { document: { setTitle() {} }, home }
		}
	});
	const images = outlet.querySelector('[data-home-section="images"]');
	assert.ok(images.querySelector('a[href="/creations/9"]'));
	images.querySelector('a[href="/creations/9"]').click();
	images.querySelector('button[data-like-button]').click();
	images.querySelector('.home-tile--more').click();
	await new Promise((resolve) => setTimeout(resolve, 0));
	const posted = impressions.filter((row) => row.url === '/api/feed/impressions').map((row) => JSON.parse(row.body));
	assert.equal(posted.length, 1);
	assert.equal(posted[0].items[0].creation_id, 9);
	assert.equal(posted[0].items[0].trigger, 'click');
	assert.equal(posted[0].items[0].surface, 'home');
	assert.equal(images.querySelector('.home-tile--more .home-tile__more-label').textContent, '+ More');
	assert.ok(images.querySelector('.home-tile--more .home-tile__more-mark rect'));
	function continued(base, id) {
		const params = new URLSearchParams({ before: '2026-11-02T00:00:00.000Z', before_id: String(id) });
		return `${base}/more?${params}`;
	}
	const feedHref = { images: '/feed/images', videos: '/feed/video', songs: '/feed/songs' };
	const moreId = { images: 9, videos: 10, songs: 11 };
	for (const id of ['images', 'videos', 'songs']) {
		const section = outlet.querySelector(`[data-home-section="${id}"]`);
		assert.equal(section.querySelector('.home-section__link').getAttribute('href'), feedHref[id]);
		assert.equal(section.querySelector('.home-tile--more').getAttribute('href'), continued(feedHref[id], moreId[id]));
	}
	assert.deepEqual(navigated, ['/creations/9', continued('/feed/images', 9)]);
	outlet.querySelector('[data-home-section="songs"] .home-section__link').click();
	outlet.querySelector('[data-home-section="videos"] .home-tile--more').click();
	outlet.querySelector('[data-home-section="commented"] .home-tile__open').click();
	assert.deepEqual(navigated.slice(2), ['/feed/songs', continued('/feed/video', 10), '/creations/15']);
	assert.equal(outlet.querySelectorAll('[data-home-section="challenges"] .home-tile--skeleton').length, 2);
	assert.equal(outlet.querySelector('[data-home-section="challenges"] .home-row--challenge .home-tile--skeleton').hasAttribute('style'), false);
	assert.equal(outlet.querySelector('[data-home-section="challenges"]').getAttribute('aria-busy'), 'true');
	const comments = outlet.querySelector('[data-home-section="commented"] .home-tile--media');
	assert.equal(comments.getAttribute('style'), 'width:158px;height:280px');
	assert.equal(comments.querySelector('[data-home-comment-count]').textContent, '300');
	assert.equal(comments.querySelector('[data-like-count]').textContent, '3');
	assert.equal(comments.querySelector('button[data-like-button]').getAttribute('aria-pressed'), 'true');
	assert.equal(comments.querySelector('button[data-like-button]').closest('a'), null);
	assert.equal(comments.querySelector('button[data-like-button]').getAttribute('data-tooltip'), '@ada');
	assert.equal(comments.querySelector('.home-tile__stat--comment').getAttribute('data-tooltip'), '@cy, and 2 others');
	assert.equal(images.querySelector('[data-home-comment-count]'), null);
	assert.ok(images.querySelector('button[data-like-button]'));
	const miss = outlet.querySelector('[data-home-section="newbies"] .home-miss');
	assert.equal(miss.querySelector('.home-miss__note span').textContent, "Couldn't load");
	assert.equal(miss.querySelector('.home-miss__retry').textContent, 'Retry');
	miss.querySelector('.home-miss__retry').click();
	assert.deepEqual(retried, ['newbies']);
	assert.equal(miss.querySelectorAll('.home-tile--skeleton').length, 12);
	assert.equal(outlet.querySelector('[data-home-section="newbies"] .home-empty'), null);
	const article = outlet.querySelector('[data-home-section="articles"] a[href="/blog/n/note"]');
	assert.ok(article);
	assert.equal(article.classList.contains('home-tile--article'), true);
	assert.equal(article.closest('.home-row').classList.contains('home-row--article'), true);
	assert.equal(article.querySelector('.home-article__title').textContent, 'Note');
	assert.equal(article.querySelector('.home-article__summary').textContent, 'A short note');
	assert.match(article.querySelector('.home-article__date').textContent, /2026/);
	assert.equal(article.querySelector('.home-article__img').getAttribute('src'), 'https://cdn.example/note.png');
	assert.equal(article.hasAttribute('style'), false);

	listener({
		unauthorized: false,
		sections: delivery().sections.map((row) => {
			if (row.id === 'challenges') return { ...row, status: 'ready', items: [{ challengeId: 'weekly', title: 'Weekly', image: 'https://cdn.example/weekly.png', phase: 'voting', phaseLabel: 'voting', status: 'Voting open', timeLeft: '1 day left to vote', stats: [{ key: 'creators', label: 'Creators entered', value: '4' }, { key: 'entries', label: 'Entries so far', value: '6' }, { key: 'votes', label: 'Total votes', value: '5' }] }] };
			if (row.id === 'newbies') return { ...row, status: 'ready', errorStatus: 0, items: [{ ...creation(8, 'Profile portrait'), user_name: 'ada' }] };
			return row;
		})
	});
	assert.equal(outlet.querySelector('[data-home-section="images"]'), images);
	const challenge = outlet.querySelector('[data-home-section="challenges"] a[href="/challenges/details/weekly"]');
	assert.ok(challenge);
	assert.equal(challenge.classList.contains('home-tile--challenge'), true);
	assert.equal(challenge.querySelector('.home-challenge__status').textContent, 'Voting open');
	assert.equal(challenge.querySelector('.home-challenge__time span').textContent, '1 day left to vote');
	assert.equal(challenge.querySelectorAll('.home-challenge__stat').length, 3);
	assert.equal(challenge.hasAttribute('style'), false);
	const newbie = outlet.querySelector('[data-home-section="newbies"] a[href="/creations/8"]');
	assert.equal(newbie.querySelector('.home-tile__name').textContent, '@ada');
	assert.equal(newbie.getAttribute('aria-label'), '@ada, Profile portrait');
	const pinned = outlet.querySelector('[data-home-section="pinned"]');
	assert.equal(pinned.querySelector('.home-section__label').textContent, 'Pinned');
	assert.equal(pinned.querySelector('.home-section__link'), null);
	assert.equal(pinned.querySelector('.home-section__chevron'), null);
	assert.equal(pinned.querySelector('.home-tile--more'), null);
	assert.equal(pinned.querySelectorAll('.home-tile--media').length, 2);
	const order = [...outlet.querySelectorAll('[data-home-section]')].map((section) => section.getAttribute('data-home-section'));
	assert.ok(order.indexOf('pinned') === order.indexOf('stories') - 1);
	assert.ok(order.indexOf('stories') === order.indexOf('newbies') - 1);
	const story = outlet.querySelector('[data-home-section="stories"] a[href="https://www.parascene.com/t/wolverine-story"]');
	assert.equal(story.classList.contains('home-tile--story'), true);
	assert.equal(story.querySelector('.home-story__title').textContent, 'Wolverine');
	assert.equal(story.getAttribute('aria-label'), 'Wolverine, Story');
	assert.equal(story.getAttribute('target'), '_blank');
	assert.equal(story.getAttribute('rel'), 'noopener noreferrer');
	assert.ok(story.querySelector('.home-story__kind svg'));
	assert.equal(story.querySelector('img'), null);
	assert.ok(story.querySelector('.home-story__img--empty'));
	assert.equal(outlet.querySelector('[data-home-section="stories"] .home-section__link'), null);
	assert.equal(outlet.querySelector('[data-home-section="stories"] .home-tile--more'), null);
	const navigatedBeforeStory = navigated.length;
	story.click();
	assert.equal(navigated.length, navigatedBeforeStory);
	assert.equal(outlet.querySelector('[data-home-section="newbies"] .home-section__link').getAttribute('href'), '/explore#not-following');
	assert.equal(outlet.querySelector('[data-home-section="newbies"] .home-tile--more').getAttribute('href'), '/explore#not-following');
	assert.equal(images.querySelector('.home-tile__name'), null);

	const storyItems = [
		{ id: 1, title: 'Wolverine', href: '/t/wolverine-story', image_url: '' },
		{ id: 2, title: 'The Last Dragonkin', href: 'https://games.parascene.com/dragonkin/', image_url: '' },
		{ id: 3, title: 'UV Runner', href: 'https://games.parascene.com/runner/', image_url: '' }
	];
	const storyTitles = () => [...outlet.querySelectorAll('[data-home-section="stories"] .home-story__title')].map((node) => node.textContent);
	const random = randomSource.next;
	try {
		randomSource.next = () => 0;
		listener({
			unauthorized: false,
			sections: delivery().sections.map((row) => row.id === 'stories' ? { ...row, items: storyItems } : row)
		});
		assert.deepEqual(storyTitles(), ['The Last Dragonkin', 'UV Runner', 'Wolverine']);
		randomSource.next = () => 0.99;
		listener({
			unauthorized: false,
			sections: delivery().sections.map((row) => row.id === 'stories' ? { ...row, items: [...storyItems].reverse() } : row)
		});
		assert.deepEqual(storyTitles(), ['The Last Dragonkin', 'UV Runner', 'Wolverine']);
	} finally {
		randomSource.next = random;
	}

	listener({ unauthorized: true, sections: delivery().sections });
	assert.equal(redirects, 1);
	assert.equal(outlet.querySelector('[data-home-section="images"]'), images);

	listener({
		unauthorized: false,
		sections: delivery().sections.map((row) => row.id === 'images' ? { ...row, status: 'ready', items: [] } : row)
	});
	const emptyImages = outlet.querySelector('[data-home-section="images"] .home-miss');
	assert.equal(emptyImages.querySelector('.home-miss__note').textContent, 'No images yet.');
	assert.equal(emptyImages.querySelector('.home-miss__retry'), null);
	assert.equal(emptyImages.querySelectorAll('.home-tile--skeleton').length, 12);
	assert.equal(outlet.querySelector('[data-home-section="images"] .home-empty'), null);
	listener({
		unauthorized: false,
		sections: delivery().sections.map((row) => row.id === 'stories' ? { ...row, items: [] } : row)
	});
	assert.equal(outlet.querySelector('[data-home-section="stories"]'), null);
	handle.destroy();

	window.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} });
	const mobileNav = [];
	const mobileHandle = HomeView.mount({
		outlet,
		actions: { navigate(href) { mobileNav.push(String(href)); } },
		services: {
			session: { redirectToLogin() {} },
			providers: { document: { setTitle() {} }, home }
		}
	});
	outlet.querySelector('[data-home-section="commented"] .home-tile__open').click();
	outlet.querySelector('[data-home-section="videos"] .home-tile__open').click();
	outlet.querySelector('[data-home-section="videos"] .home-section__link').click();
	outlet.querySelector('[data-home-section="images"] .home-tile--more').click();
	outlet.querySelector('[data-home-section="songs"] .home-tile--more').click();
	assert.deepEqual(mobileNav, ['/creations/15', '/feed/doom/10', '/feed/doom/10', continued('/feed/images', 9), continued('/feed/songs', 11)]);
	mobileHandle.destroy();
	window.close();
});

test('a saved empty challenges row is filled in storage and shown on the open home', async () => {
	const store = storage();
	seed(store, snapshot({
		images: [{ id: 1, created_image_id: 1, title: 'Cached', image: 'https://cdn.example/1.png', width: 300, height: 400 }]
	}));
	let challengeLoads = 0;
	const image = { id: 1, created_image_id: 1, title: 'Cached', image: 'https://cdn.example/1.png', width: 300, height: 400 };
	const home = createHomeProvider({
		viewerId: 7,
		storage: () => store,
		loadSection(id) {
			if (id === 'images') return { items: [image] };
			if (id !== 'challenges') return { items: [] };
			challengeLoads += 1;
			return { items: [{ challengeId: 'weekly', title: 'Weekly', image: 'https://cdn.example/weekly.png', width: 400, height: 300 }] };
		}
	});
	const seen = [];
	home.observe((delivery) => {
		seen.push(section(delivery, 'challenges').items[0]?.challengeId || null);
	});
	assert.equal(seen[0], null);
	await home.syncChallenges();
	for (let i = 0; i < 10; i += 1) await Promise.resolve();
	assert.equal(seen.at(-1), 'weekly');
	const stored = JSON.parse(store.getItem('prsn-home-v21:7')).data.sections;
	assert.equal(stored.find((row) => row.id === 'challenges').items[0].challengeId, 'weekly');
	assert.equal(stored.find((row) => row.id === 'images').items[0].id, 1);
	const loads = challengeLoads;
	await home.syncChallenges();
	assert.equal(challengeLoads, loads);
	home.destroy();
});
