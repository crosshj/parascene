import { fetchExplorePage } from '../../providers/explore/api.js';
import { mergeExploreSearchKeywordSemantic } from '../../providers/explore/model.js';
import { creationCardMarkup, createCreationMediaLoader } from '../../shared/creationGrid.js';
import { includeInCollection } from '../../shared/nsfwPolicy.js';
import { createFeedItemCard } from '../../shared/feedCardBuild.js';
import { attachFeedCardCreationDragSource } from '../../shared/creationComposerDrag.js';
import '../../components/CreationGrid/CreationGrid.css';
import '../../elements/tabs.js';
import './ExploreView.css';
import { bindSearchComposer } from '../../components/SearchComposer/SearchComposer.js';
import { gridSkeletonMarkup } from '../../components/CreationGrid/skeleton.js';
import { createScrollContext } from '../../core/scrollContext.js';
import { iconMarkup } from '../../components/Icon/Icon.js';
import { projectCreationEngagement, subscribeCreationEngagement } from '../../shared/creationEngagement.js';

const TABS = [
	{ id: 'last-week', label: 'Last Week' },
	{ id: 'last-month', label: 'Last Month' },
	{ id: 'all-time', label: 'All Time' },
	{ id: 'not-following', label: 'Not Following' }
];
const EMPTY = {
	'last-week': 'No creations from the last week.',
	'last-month': 'No creations from the last month.',
	'all-time': 'No creations yet.',
	'not-following': 'Nothing to explore yet. Published creations from the community will appear here.'
};

export const ExploreView = Object.freeze({
	mount({ outlet, actions, services, search = '', hash = '', searchComposer, setHeaderMenu }) {
		const root = document.createElement('section');
		root.className = 'explore-view creation-browse chat-feed-channel-route--browse-view';
		root.innerHTML = `<app-tabs active="last-week">${TABS.map((tab) => `<tab data-id="${tab.id}" label="${tab.label}"${tab.id === 'last-week' ? ' default' : ''}><div class="explore-view__status" data-status="${tab.id}" role="status" hidden></div><div class="route-cards content-cards-image-grid creation-browse-grid" data-grid="${tab.id}" aria-label="${tab.label}"></div></tab>`).join('')}</app-tabs><div class="explore-view__search" hidden><div class="explore-view__status" data-status="search" role="status" hidden></div><div class="route-cards content-cards-image-grid creation-browse-grid" data-grid="search" aria-label="Search results"></div></div><button class="explore-view__more" type="button" hidden>Load more</button>`;
		outlet.replaceChildren(root);
		services.providers.document.setTitle('Explore · Parascene');
		const tabs = root.querySelector('app-tabs');
		const searchPanel = root.querySelector('.explore-view__search');
		const more = root.querySelector('.explore-view__more');
		const media = createCreationMediaLoader(root);
		const scroll = createScrollContext(root);
		const states = Object.fromEntries(['last-week', 'last-month', 'all-time', 'not-following', 'search'].map((id) => [id, { rows: [], offset: 0, hasMore: false, busy: false, ready: false, error: '', epoch: 0, request: null }]));
		let q = new URLSearchParams(search).get('q')?.trim() || '';
		let active = 'last-week';
		let currentHash = hash || '';
		let large = false;
		let destroyed = false;
		try { large = localStorage.getItem('parascene:explore-large') === '1'; } catch {}
		const hostId = () => (q ? 'search' : active);
		const grid = (id) => root.querySelector(`[data-grid="${id}"]`);
		const statusEl = (id) => root.querySelector(`[data-status="${id}"]`);
		function setMode() {
			root.classList.toggle('is-search', Boolean(q));
			root.classList.toggle('explore-view--large', large);
			searchPanel.hidden = !q;
		}
		function disposeCards(node) { node.querySelectorAll('.feed-card').forEach((card) => card.__disposeFeedCard?.()); }
		function show(id, message, error = false) {
			const status = statusEl(id);
			status.textContent = message;
			status.hidden = !message;
			status.classList.toggle('is-error', error);
		}
		function likeBadge(item) {
			const count = Math.max(0, Number(item?.like_count) || 0);
			if (!count) return '';
			const liked = item?.viewer_liked === true;
			return `<span class="explore-view__like${liked ? ' is-liked' : ''}" aria-label="${count} ${count === 1 ? 'like' : 'likes'}">${iconMarkup('heart')}<span data-like-count>${count}</span></span>`;
		}
		function paintLikeBadge(card, item) {
			const media = card.querySelector('.feed-card-image');
			if (!media) return;
			media.querySelector('.explore-view__like')?.remove();
			const badge = likeBadge(item);
			if (badge) media.insertAdjacentHTML('beforeend', badge);
		}
		function paint(id) {
			const host = grid(id);
			const state = states[id];
			disposeCards(host);
			host.querySelectorAll('video,audio').forEach((player) => { player.pause(); player.removeAttribute('src'); player.load(); });
			host.replaceChildren();
			host.classList.toggle('content-cards-image-grid', !large);
			root.classList.toggle('explore-view--large', large);
			for (const [index, item] of state.rows.filter(includeInCollection).entries()) {
				const card = large
					? createFeedItemCard(item, index, { preferThumbnail: true, hideFeedCardMetadata: false, hidePublishedBadge: true, enableComposerDragSource: true, performCreationNavigation: (href) => actions.navigate(href, { seed: item }), performShellNavigation: (href) => actions.navigate(href) })
					: document.createRange().createContextualFragment(creationCardMarkup(item, { hidePublishedBadge: true })).firstElementChild;
				if (!card) continue;
				card.__creationRecord = item;
				if (!large) {
					const live = projectCreationEngagement(item, { incoming: true });
					if (live) {
						item.like_count = live.like_count;
						item.viewer_liked = live.viewer_liked;
					}
					attachFeedCardCreationDragSource(card);
					paintLikeBadge(card, item);
				}
				host.append(card);
			}
			media.observe();
		}
		function skeleton(id) {
			const host = grid(id);
			disposeCards(host);
			host.replaceChildren();
			host.innerHTML = gridSkeletonMarkup();
		}
		function updateMore() {
			const state = states[hostId()];
			more.hidden = !state.hasMore && !state.error;
			more.textContent = state.error ? 'Retry' : 'Load more';
			more.disabled = state.busy;
		}
		async function load(id, reset = false) {
			const state = states[id];
			if (!state || destroyed || (state.busy && !reset)) return;
			state.request?.abort();
			state.request = new AbortController();
			const token = ++state.epoch;
			state.busy = true;
			const signal = state.request.signal;
			const current = () => !destroyed && state.epoch === token;
			searchBinding.setQuery(q);
			if (id === hostId()) root.setAttribute('aria-busy', 'true');
			if (reset || !state.ready) {
				state.offset = 0;
				state.rows = [];
				state.error = '';
				state.hasMore = false;
				skeleton(id);
				show(id, '');
			}
			updateMore();
			try {
				if (id === 'search') {
					let keyword = [];
					let semantic = [];
					let settled = 0;
					let success = 0;
					let first = '';
					const errors = [];
					const handle = async (kind) => {
						try {
							const page = await fetchExplorePage({ q, semantic: kind === 'semantic', limit: 100, signal });
							if (!current()) return;
							success += 1;
							if (page.items?.length && !first) first = kind;
							if (kind === 'semantic') semantic = page.items || [];
							else keyword = page.items || [];
						} catch (error) {
							if (!current() || error.name === 'AbortError') return;
							if (error.status === 401) services.session.redirectToLogin();
							errors.push(error);
						} finally {
							if (!current()) return;
							settled += 1;
							state.rows = mergeExploreSearchKeywordSemantic(keyword, semantic, first === 'semantic');
							state.hasMore = false;
							if (state.rows.length || settled === 2) {
								state.ready = true;
								paint(id);
								const failed = settled === 2 && !success;
								show(id, state.rows.length ? (errors.length ? 'Some search results could not be loaded. Refresh to retry.' : '') : settled === 2 ? success ? 'No creations found.' : 'Unable to search. Refresh to retry.' : '', failed);
							}
						}
					};
					await Promise.all([handle('keyword'), handle('semantic')]);
				} else {
					const page = await fetchExplorePage({ tab: id, offset: state.offset, limit: 50, signal });
					if (!current()) return;
					const ids = new Set(state.rows.map((row) => String(row.id)));
					state.rows.push(...(page.items || []).filter((row) => !ids.has(String(row.id))));
					state.offset += page.items?.length || 0;
					state.hasMore = page.hasMore === true;
					state.ready = true;
					paint(id);
					show(id, state.rows.length ? '' : EMPTY[id]);
				}
				if (current() && reset && id === hostId()) scroll.to(0);
			} catch (error) {
				if (current() && error.name !== 'AbortError') {
					if (error.status === 401) return services.session.redirectToLogin();
					state.error = error.message || 'Unable to load Explore.';
					grid(id).querySelectorAll('.skeleton-grid-tile').forEach((tile) => tile.remove());
					show(id, state.error, true);
				}
			} finally {
				if (current()) {
					state.busy = false;
					if (id === hostId()) root.removeAttribute('aria-busy');
					updateMore();
				}
			}
		}
		function applyTab(nextHash) {
			const id = String(nextHash || '').replace(/^#/, '').toLowerCase();
			active = Object.hasOwn(states, id) && id !== 'search' ? id : 'last-week';
			if (tabs.getAttribute('active') !== active) tabs.setActiveTab(active, { focus: false });
			else if (!states[active].ready && !states[active].busy) void load(active);
			updateMore();
		}
		async function onCreationMutation(event) {
			if (!['published', 'unpublished', 'edited'].includes(event.detail?.reason) || destroyed) return;
			const scrollTop = scroll.top;
			await load(hostId(), true);
			if (!destroyed) requestAnimationFrame(() => scroll.set(scrollTop));
		}
		document.addEventListener('creation-detail:mutation', onCreationMutation);
		const unsubscribeEngagement = subscribeCreationEngagement(({ id, like_count, viewer_liked }) => {
			if (destroyed || large) return;
			const card = root.querySelector(`.creation-grid__card[data-creation-id="${id}"]`);
			if (!card) return;
			const record = card.__creationRecord;
			if (record) {
				record.like_count = like_count;
				record.viewer_liked = viewer_liked;
			}
			paintLikeBadge(card, record || { id, like_count, viewer_liked });
		});
		function onNsfwPreference(event) {
			if (destroyed) return;
			if (event.detail?.membershipChanged === false) paint(hostId());
			else void load(hostId(), true);
		}
		document.addEventListener('nsfw-preference-changed', onNsfwPreference);
		function submit(value) {
			const trimmed = value.trim();
			if (trimmed) {
				const params = new URLSearchParams();
				params.set('q', trimmed);
				void actions.navigate(`/explore?${params}`);
				return;
			}
			void actions.navigate(`/explore#${active}`);
		}
		const searchBinding = bindSearchComposer({ form: searchComposer, onSearch: submit });
		tabs.addEventListener('tab-change', (event) => {
			const id = event.detail?.id;
			if (!Object.hasOwn(states, id) || id === 'search' || q) return;
			active = id;
			updateMore();
			if (!states[id].ready && !states[id].busy) void load(id);
			if (currentHash !== `#${id}`) {
				currentHash = `#${id}`;
				void actions.navigate(`/explore#${id}`);
			}
		});
		root.addEventListener('click', (event) => {
			if (large || event.target.closest('a,button')) return;
			const card = event.target.closest('.creation-grid__card[data-creation-id]');
			if (card) void actions.navigate(`/creations/${card.dataset.creationId}`, { seed: card.__creationRecord });
		});
		root.addEventListener('keydown', (event) => {
			if (large || !['Enter', ' '].includes(event.key)) return;
			const card = event.target.closest('.creation-grid__card[data-creation-id]');
			if (card && event.target === card) {
				event.preventDefault();
				void actions.navigate(`/creations/${card.dataset.creationId}`, { seed: card.__creationRecord });
			}
		});
		more.addEventListener('click', () => void load(hostId(), !states[hostId()].rows.length));
		let observer;
		function bindScrollOwner() {
			observer?.disconnect();
			observer = new IntersectionObserver((entries) => {
				const state = states[hostId()];
				if (entries.some((entry) => entry.isIntersecting) && state.hasMore && !state.busy && !state.error) void load(hostId());
			}, { root: scroll.intersectionRoot, rootMargin: '1000px' });
			observer.observe(more);
			media.setRoot(scroll.intersectionRoot);
		}
		document.addEventListener('app-mobile-scroll-owner-changed', bindScrollOwner);
		function menu() {
			setHeaderMenu?.({
				label: 'Explore',
				items: [{ label: 'Refresh', action: 'refresh' }, { label: large ? 'Grid view' : 'Large cards', action: 'toggle' }],
				onSelect: ({ action }) => {
					if (action === 'toggle') {
						large = !large;
						try { localStorage.setItem('parascene:explore-large', large ? '1' : '0'); } catch {}
						for (const id of Object.keys(states)) if (states[id].ready) paint(id);
						menu();
						return;
					}
					void load(hostId(), true);
				}
			});
		}
		bindScrollOwner();
		menu();
		setMode();
		if (q) void load('search', true);
		else applyTab(hash);
		return {
			update({ search = '', hash = '' }) {
				const next = new URLSearchParams(search).get('q')?.trim() || '';
				if (next !== q) {
					q = next;
					setMode();
					if (q) void load('search', true);
					else {
						if (hash) currentHash = hash;
						applyTab(hash || currentHash);
					}
					return;
				}
				if (!q && hash !== currentHash) {
					currentHash = hash;
					applyTab(hash);
				}
			},
			destroy() {
				document.removeEventListener('app-mobile-scroll-owner-changed', bindScrollOwner);
				document.removeEventListener('creation-detail:mutation', onCreationMutation);
				unsubscribeEngagement();
				document.removeEventListener('nsfw-preference-changed', onNsfwPreference);
				searchBinding.destroy();
				destroyed = true;
				for (const state of Object.values(states)) { state.epoch += 1; state.request?.abort(); }
				observer?.disconnect();
				media.disconnect();
				root.querySelectorAll('.feed-card').forEach((card) => card.__disposeFeedCard?.());
				root.querySelectorAll('audio,video').forEach((player) => { player.pause(); player.removeAttribute('src'); player.load(); });
				root.remove();
			}
		};
	}
});
