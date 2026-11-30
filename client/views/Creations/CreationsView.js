import { createBulkActions } from '../../components/BulkActions/BulkActions.js';
import { creationBulkItem, creationBulkActions } from './bulkActions.js';
import { bindRefs, mountTemplate } from '../../utils/dom.js';
import { createCreationMediaLoader, creationCardMarkup } from '../../shared/creationGrid.js';
import { attachFeedCardCreationDragSource } from '../../shared/creationComposerDrag.js';
import { createScrollContext } from '../../core/scrollContext.js';
import { maybeSaveVideoFirstFramePoster } from '../../shared/saveVideoFirstFramePoster.js';
import template from './CreationsView.html';
import './CreationsView.css';
import '../../components/CreationGrid/CreationGrid.css';

const PAGE_SIZE = 50;
const LOOKAHEAD_SKELETONS = 16;
const IN_FLIGHT_POLL_MS = 3000;
const IN_FLIGHT_STATUSES = new Set(['creating', 'pending', 'queued', 'processing', 'running']);

function makeGridSkeleton() {
	const tile = document.createElement('div');
	tile.className = 'skeleton-grid-tile';
	tile.setAttribute('aria-hidden', 'true');
	return tile;
}

function creationId(item) {
 if (String(item?.id).startsWith("pending-")) return String(item.id);
	const id = Number(item?.created_image_id ?? item?.id);
	return Number.isFinite(id) && id > 0 ? String(id) : '';
}

function creationToken(item) {
	if (typeof item?.creation_token === 'string' && item.creation_token.trim()) return item.creation_token.trim();
	let meta = item?.meta;
	if (typeof meta === 'string') { try { meta = JSON.parse(meta); } catch { meta = null; } }
	return typeof meta?.creation_token === 'string' ? meta.creation_token.trim() : '';
}

function collapseRows(items) {
	const seen = new Map();
	const drop = new Set();
	items.forEach((item, index) => {
		const key = creationToken(item) || creationId(item);
		if (!key) return;
		const prior = seen.get(key);
		if (prior == null) {
			seen.set(key, index);
			return;
		}
		if (items[prior].__optimistic && !item.__optimistic) {
			drop.add(prior);
			seen.set(key, index);
		} else drop.add(index);
	});
	if (!drop.size) return;
	let write = 0;
	for (let read = 0; read < items.length; read += 1) {
		if (drop.has(read)) continue;
		items[write] = items[read];
		write += 1;
	}
	items.length = write;
}

function makeCreationCard(item, markup = creationCardMarkup(item)) {
	const fragment = document.createRange().createContextualFragment(markup);
	const card = fragment.firstElementChild;
	if (card) {
		card.__creationRecord = item;
		card.__creationMarkup = markup;
	}
	return card;
}

function updateCreationCard(card, item, markup) {
	if (card.__creationMarkup !== markup) {
		const nextCard = makeCreationCard(item, markup);
		if (!nextCard) return false;
		const currentMedia = card.querySelector('.feed-card-image');
		const nextMedia = nextCard.querySelector('.feed-card-image');
		const mediaUrlChanged = currentMedia?.dataset.bgUrl !== nextMedia?.dataset.bgUrl;
		const currentImage = currentMedia?.querySelector('.feed-card-img');
		const imageRequestMissing = Boolean(currentMedia?.dataset.bgUrl && !currentMedia?.dataset.bgLoadedUrl && !currentImage?.getAttribute('src'));
		for (const attr of [...card.attributes]) {
			if (!nextCard.hasAttribute(attr.name)) card.removeAttribute(attr.name);
		}
		for (const attr of [...nextCard.attributes]) card.setAttribute(attr.name, attr.value);
		if (mediaUrlChanged || imageRequestMissing) card.replaceChildren(...nextCard.childNodes);
		else {
			const nextImage = nextMedia?.querySelector('.feed-card-img');
			const nextClass = nextMedia?.className || '';
			if (currentMedia) {
				// The retained media keeps its request and carousel state. Replacing
				// all classes hides loaded images without triggering another load.
				const mediaClasses = ['loading', 'loaded', 'error', 'feed-card-image--group-host', 'feed-card-image--group-carousel']
					.filter((name) => currentMedia.classList.contains(name));
				currentMedia.className = nextClass;
				currentMedia.classList.add(...mediaClasses);
			}
			if (currentImage && nextImage) {
				currentImage.className = nextImage.className;
				currentImage.alt = nextImage.alt;
			}
			const currentStatus = currentMedia?.querySelector('.creation-grid__status');
			const nextStatus = nextMedia?.querySelector('.creation-grid__status');
			if ((currentStatus?.outerHTML || '') !== (nextStatus?.outerHTML || '')) {
				currentStatus?.remove();
				if (nextStatus && currentMedia) currentMedia.append(nextStatus.cloneNode(true));
			}
			for (const selector of ['.creation-grid__nsfw-badge', '.route-media-challenge-blur-overlay', '.creation-challenge-entered-badge', '.creation-published-badge', '.creation-challenge-locked-badge', '.creation-group-badge', '.creation-music-badge', '.creation-video-badge']) {
				currentMedia?.querySelectorAll(selector).forEach((node) => node.remove());
				nextMedia?.querySelectorAll(selector).forEach((node) => currentMedia?.append(node.cloneNode(true)));
			}
		}
		card.__creationMarkup = markup;
		card.__creationRecord = item;
		return mediaUrlChanged || imageRequestMissing;
	}
	card.__creationRecord = item;
	return false;
}

export function renderCreationsView({ outlet, creationsProvider, creationsApi, creationsQuery, pendingCreations, onUnauthorized, setHeaderMenu, onOpenCreation, setTitle = () => {} }) {
	const root = mountTemplate(outlet, template);
	const refs = bindRefs(root);
	let offset = 0;
	let hasMore = false;
	let loading = false;
	let lastQueryData = null;
	let unsubscribe;
	let pollTimer = 0;
	let pollInProgress = false;
 let destroyed = false;
 const removedIds = new Set();
	const scrollRegion = root.closest('.app-outlet__scroll');
	const scroll = createScrollContext(root);
	const mediaLoader = createCreationMediaLoader(refs.grid, {
		thumbnails: creationsProvider?.thumbnails,
		preloadRoot: scroll.intersectionRoot,
		preloadMargin: '2000px 0px',
	});
	for (let i = 0; i < 25; i += 1) refs.grid.append(makeGridSkeleton());
	const onGridClick = (event) => {
		const card = event.target.closest?.('.creation-grid__card[data-creation-id]');
		const id = Number(card?.dataset?.creationId);
		if (card && Number.isFinite(id) && id > 0) onOpenCreation?.(id, card.__creationRecord || null);
	};
	refs.grid.addEventListener('click', onGridClick);
	document.addEventListener('visibilitychange', onVisibilityChange);
	document.addEventListener('creation-detail:mutation', onCreationDetailMutation);
	document.addEventListener('nsfw-preference-changed', onNsfwPreference);
	refs.grid.addEventListener('keydown', (event) => {
		if (event.key !== 'Enter' && event.key !== ' ') return;
		const card = event.target.closest?.('.creation-grid__card[data-creation-id]');
		if (!card) return;
		event.preventDefault();
		const id = Number(card.dataset.creationId);
		if (Number.isFinite(id) && id > 0) onOpenCreation?.(id, card.__creationRecord || null);
	});

	setTitle('Creations · parascene');
	setHeaderMenu?.({
		label: 'Creations',
		items: [{ label: 'Bulk actions', action: 'bulk' }, { label: 'Refresh', action: 'refresh' }],
		onSelect: ({ action }) => { if (action === 'bulk') bulk.enter(); if (action === 'refresh') void refresh(true); }
	});

 const bulk = createBulkActions({ root, grid: refs.grid, cardSelector: '.creation-grid__card[data-image-id]',
  getItem: creationBulkItem, actions: creationBulkActions({ api: creationsApi, refresh: () => refresh(true) }),
  remove: (item, options) => creationsApi.remove(item.id, options),
  onRemoved: item => {
   document.dispatchEvent(new CustomEvent('creation-detail:mutation', { detail: { reason: 'deleted', creationId: item.id } }));
  },
  onUnauthorized,
 });
 function removeCreation(id) {
  const key = String(id);
  removedIds.add(key);
  const card = [...refs.grid.querySelectorAll('.creation-grid__card')].find(card => card.dataset.creationId === key);
  if (card) { card.remove(); offset = Math.max(0, offset - 1); }
  if (creationsQuery?.data) {
   const current = creationsQuery.data;
   lastQueryData = { ...current, creations: current.creations.filter(row => creationId(row) !== key) };
   creationsQuery.setData(lastQueryData);
  }
  render({ creations: [], has_more: hasMore }, true);
 }

	function showState(message, error = false) {
		refs.status.hidden = false;
		refs.status.classList.toggle('is-error', error);
		refs.status.textContent = message;
	}

	function removeGridSkeletons() {
		refs.grid.querySelectorAll('.skeleton-grid-tile').forEach((element) => element.remove());
	}

	function syncGridSkeletons(count) {
		const skeletons = [...refs.grid.querySelectorAll('.skeleton-grid-tile')];
		for (const tile of skeletons.slice(count)) tile.remove();
		for (let i = skeletons.length; i < count; i += 1) refs.grid.append(makeGridSkeleton());
	}

	function render(data, append = false) {
		if (destroyed) return;
		const items = (Array.isArray(data?.creations) ? data.creations : []).filter(item => !removedIds.has(creationId(item)));
		const currentCards = [...refs.grid.querySelectorAll('.creation-grid__card')];
		const currentById = new Map(currentCards.map((card) => [card.dataset.creationId, card]).filter(([id]) => id));
		const currentByToken = new Map();
		const currentByPlaceholder = new Map();
		for (const card of currentCards) {
			const token = card.dataset.creationToken || creationToken(card.__creationRecord);
			if (token && !currentByToken.has(token)) currentByToken.set(token, card);
			const placeholderId = card.dataset.placeholderId;
			if (placeholderId && !currentByPlaceholder.has(placeholderId)) currentByPlaceholder.set(placeholderId, card);
		}
		const desiredItems = append
			? currentCards.map((card) => card.__creationRecord).filter(Boolean)
			: [];
		const desiredIndexById = new Map(desiredItems.map((item, index) => [creationId(item), index]).filter(([id]) => id));
		for (const item of items) {
			const id = creationId(item);
			const existingIndex = id ? desiredIndexById.get(id) : undefined;
			if (existingIndex !== undefined) desiredItems[existingIndex] = item;
			else {
				if (id) desiredIndexById.set(id, desiredItems.length);
				desiredItems.push(item);
			}
		}

		const optimistic = pendingCreations?.reconcile(desiredItems) || [];
		desiredItems.unshift(...optimistic);
		collapseRows(desiredItems);
		const desiredCards = [];
		const cardsToHydrate = [];
		const retainedCards = new Set();
		const usedCards = new Set();
		for (const item of desiredItems) {
			const id = creationId(item);
			const placeholderId = item?.placeholder_id ? String(item.placeholder_id) : '';
			const token = creationToken(item);
			const markup = creationCardMarkup(item);
			const card = [id && currentById.get(id), placeholderId && currentById.get(placeholderId), placeholderId && currentByPlaceholder.get(placeholderId), token && currentByToken.get(token)]
				.find((candidate) => candidate && !usedCards.has(candidate)) || null;
			if (card) usedCards.add(card);
			if (card) {
				if (updateCreationCard(card, item, markup)) cardsToHydrate.push(card);
				attachFeedCardCreationDragSource(card);
				retainedCards.add(card);
				desiredCards.push(card);
			} else {
				const nextCard = makeCreationCard(item, markup);
				if (nextCard) {
					attachFeedCardCreationDragSource(nextCard);
					desiredCards.push(nextCard);
					cardsToHydrate.push(nextCard);
				}
			}
		}
		for (const card of currentCards) {
			if (retainedCards.has(card)) continue;
			const status = String(card.__creationRecord?.status || card.dataset.creationStatus || '').toLowerCase();
			const inFlight = Boolean(card.__creationRecord?.__optimistic) || IN_FLIGHT_STATUSES.has(status);
			const stored = pendingCreations?.read?.() || [];
			const owned = stored.some((item) => {
				const itemId = String(item?.id || '');
				const storedPlaceholder = String(item?.placeholder_id || '');
				const storedToken = typeof item?.creation_token === 'string' ? item.creation_token : '';
				return itemId === card.dataset.creationId || storedPlaceholder === card.dataset.creationId || (card.dataset.creationToken && storedToken === card.dataset.creationToken);
			});
			if (!inFlight || (!append && !owned)) continue;
			retainedCards.add(card);
			const neighbor = currentCards.slice(currentCards.indexOf(card) + 1).find((candidate) => desiredCards.includes(candidate));
			const index = neighbor ? desiredCards.indexOf(neighbor) : -1;
			if (index >= 0) desiredCards.splice(index, 0, card);
			else desiredCards.push(card);
		}
		for (const card of currentCards) if (!retainedCards.has(card)) card.remove();
		let position = refs.grid.firstElementChild;
		for (const card of desiredCards) {
			if (position !== card) refs.grid.insertBefore(card, position || refs.sentinel);
			position = card.nextElementSibling;
		}

		const hasCards = desiredCards.length > 0;
		refs.grid.hidden = !hasCards;
		if (!hasCards) showState('No creations yet. Start creating to see your work here.');
		else refs.status.hidden = true;
		if (!append) hasMore = data?.has_more === true && items.length > 0;
		syncGridSkeletons(hasMore ? LOOKAHEAD_SKELETONS : 0);
		// Observe at the loaded-card edge without letting the sentinel occupy a
		// grid cell. The look-ahead tiles then fill any partial row naturally.
		refs.sentinel.hidden = !hasMore;
		const lastCard = desiredCards[desiredCards.length - 1];
		refs.sentinel.style.top = lastCard
			? `${lastCard.offsetTop + lastCard.offsetHeight}px`
			: '0px';
		if (refs.sentinel.parentElement !== refs.grid || refs.grid.lastElementChild !== refs.sentinel) {
			refs.grid.append(refs.sentinel);
		}
		// The list is newest first; scrolling older pages must not displace these.
		creationsProvider?.thumbnails?.retain(desiredCards.slice(0, 30)
			.map(card => card.querySelector('.feed-card-image')?.dataset.bgUrl || ''));
		if (cardsToHydrate.length) mediaLoader.observe(cardsToHydrate);
		bulk.sync();
		syncInFlightPolling();
	}

	function inFlightIds() {
		return [...refs.grid.querySelectorAll('.creation-grid__card[data-creation-id][data-creation-status]')]
			.filter((card) => IN_FLIGHT_STATUSES.has(String(card.dataset.creationStatus || '').toLowerCase()))
			.map((card) => card.dataset.creationId).filter(id => Number.isInteger(Number(id)) && Number(id) > 0);
	}

	function scheduleInFlightPoll(delay = IN_FLIGHT_POLL_MS) {
		if (pollTimer || pollInProgress || !root.isConnected || document.visibilityState === 'hidden' || !inFlightIds().length) return;
		pollTimer = window.setTimeout(() => {
			pollTimer = 0;
			void pollInFlightCreations();
		}, delay);
	}

	function syncInFlightPolling() {
		if (!inFlightIds().length || document.visibilityState === 'hidden') {
			window.clearTimeout(pollTimer);
			pollTimer = 0;
			return;
		}
		scheduleInFlightPoll(0);
	}

	async function pollInFlightCreations() {
		if (pollInProgress || !root.isConnected || document.visibilityState === 'hidden') return;
		const ids = inFlightIds();
		if (!ids.length) return;
		pollInProgress = true;
		try {
			const batches = [];
			for (let index = 0; index < ids.length; index += 100) batches.push(ids.slice(index, index + 100));
			const results = await Promise.all(batches.map((batch) => creationsApi.list({ ids: batch })));
			const creations = results.flatMap((result) => result.creations || []);
			if (root.isConnected && creations.length) {
				mergeServerRows(creations);
				const previouslyInFlight = new Set(ids);
				const completed = creations.filter((item) => previouslyInFlight.has(creationId(item)) && !IN_FLIGHT_STATUSES.has(String(item?.status || '').toLowerCase()));
				render({ creations, has_more: false }, true);
				for (const item of completed) {
					scheduleCompletedRefresh(creationId(item));
					void maybeSaveVideoFirstFramePoster(item);
				}
			}
		} catch (error) {
			if (error?.status === 401) onUnauthorized?.();
		} finally {
			pollInProgress = false;
			scheduleInFlightPoll();
		}
	}

	function scheduleCompletedRefresh(id, attempt = 1) {
		if (!id || attempt > 3 || !root.isConnected) return;
		window.setTimeout(async () => {
			if (!root.isConnected) return;
			try {
				const data = await creationsApi.list({ ids: [id] });
				const item = data.creations?.[0];
				if (!item) return;
				mergeServerRows([item]);
				const oldCard = refs.grid.querySelector(`.creation-grid__card[data-creation-id="${id}"]`);
				const oldUrl = oldCard?.querySelector('.feed-card-image')?.dataset.bgUrl;
				const nextCard = makeCreationCard(item);
				const newUrl = nextCard?.querySelector('.feed-card-image')?.dataset.bgUrl;
				render({ creations: [item], has_more: false }, true);
				void maybeSaveVideoFirstFramePoster(item);
				if (newUrl && oldUrl === newUrl && attempt < 3) scheduleCompletedRefresh(id, attempt + 1);
			} catch (error) {
				if (error?.status === 401) onUnauthorized?.();
			}
		}, attempt * 1000);
	}

	function onVisibilityChange() {
		if (document.visibilityState === 'hidden') {
			window.clearTimeout(pollTimer);
			pollTimer = 0;
		} else syncInFlightPolling();
	}

	async function onCreationDetailMutation(event) {
		const id = Number(event.detail?.creationId);
		if (!Number.isInteger(id) || id <= 0 || !root.isConnected) return;
		if (event.detail?.reason === 'deleted') { removeCreation(id); return; }
  if (event.detail?.reason === 'ungrouped') { removedIds.add(String(id)); removeCreation(id); return; }
		if (event.detail?.reason === 'create-completed' && event.detail?.creation) {
			const item = event.detail.creation;
			mergeServerRows([item]);
			render({ creations: [item], has_more: false }, true);
			return;
		}
		const card = refs.grid.querySelector(`.creation-grid__card[data-creation-id="${id}"]`);
		if (!card && event.detail?.reason !== 'create-completed') return;
		const queuedLocally = event.detail?.reason === 'status-changed'
			&& ['pending', 'queued'].includes(String(event.detail?.status || '').toLowerCase());
		if (event.detail?.reason === 'status-changed' && event.detail?.status && card.__creationRecord) {
			const next = { ...card.__creationRecord, status: event.detail.status };
			mergeServerRows([next]);
			render({ creations: [next], has_more: false }, true);
		}
		if (queuedLocally) return;
		try {
			const data = await creationsApi.list({ ids: [String(id)] });
			if (root.isConnected && data.creations?.length) {
				mergeServerRows(data.creations);
				render({ creations: data.creations, has_more: false }, true);
			}
		} catch (error) {
			if (error?.status === 401) onUnauthorized?.();
		}
	}

	function mergeServerRows(rows) {
		creationsProvider?.mergeRows?.(rows.filter(row => !removedIds.has(creationId(row))), { beforePublish: next => { lastQueryData = next; } });
	}

	function onQueryState(snapshot) {
		if (snapshot.error?.status === 401) return onUnauthorized?.();
		if (snapshot.data && !loading && snapshot.data !== lastQueryData) {
			lastQueryData = snapshot.data;
			const items = Array.isArray(snapshot.data.creations) ? snapshot.data.creations : [];
			offset = items.length;
			render(snapshot.data);
		}
		if (snapshot.status === 'error' && !snapshot.data) {
			removeGridSkeletons();
			refs.grid.replaceChildren();
			root.append(refs.sentinel);
			refs.grid.hidden = true;
			showState(snapshot.error?.message || 'Unable to load your creations.', true);
		}
	}

	function onNsfwPreference(event) {
		if (destroyed) return;
		if (event.detail?.membershipChanged === false) {
			const items = [...refs.grid.querySelectorAll('.creation-grid__card')].map((card) => card.__creationRecord).filter(Boolean);
			if (items.length) render({ creations: items, has_more: hasMore });
			return;
		}
		void refresh(true);
	}

	async function refresh() {
		if (loading || destroyed) return;
		loading = true;
		try {
			const data = creationsQuery
				? await creationsQuery.refresh({ force: true })
				: await creationsApi.list({ limit: PAGE_SIZE, offset: 0 }).then(result => ({
					...result,
					creations: result.creations.filter(row => !removedIds.has(creationId(row)))
				}));
			if (destroyed || !data) return;
			lastQueryData = data;
			offset = Array.isArray(data.creations) ? data.creations.length : 0;
			render(data);
		} catch (error) {
			if (error?.status === 401) onUnauthorized?.();
			else {
				removeGridSkeletons();
				refs.grid.hidden = true;
				showState(error?.message || 'Unable to load your creations.', true);
			}
		} finally { loading = false; }
	}

	async function loadMore() {
		if (loading || !hasMore) return;
		loading = true;
		try {
			const data = await creationsApi.list({ limit: PAGE_SIZE, offset });
			const items = Array.isArray(data.creations) ? data.creations : [];
			offset += items.length;
			render(data, true);
		} catch (error) {
			removeGridSkeletons();
			if (error?.status === 401) onUnauthorized?.();
		} finally { loading = false; }
	}

	// Fetch the next page before its cards enter the thumbnail preload range.
	let sentinelObserver;
	function bindScrollOwner() {
		sentinelObserver?.disconnect();
		sentinelObserver = new IntersectionObserver(([entry]) => { if (entry?.isIntersecting) void loadMore(); }, { root: scroll.intersectionRoot, rootMargin: '2400px 0px' });
		sentinelObserver.observe(refs.sentinel);
		mediaLoader.setRoot(scroll.intersectionRoot);
		updateScrollTopVisibility();
	}
	const updateScrollTopVisibility = () => {
		const scrollTop = scroll.top;
		refs.scrollTop.hidden = scrollTop < 720;
	};
	const onScrollTopClick = () => scroll.to(0);
	refs.scrollTop.addEventListener('click', onScrollTopClick);
	scrollRegion?.addEventListener('scroll', updateScrollTopVisibility, { passive: true });
	window.addEventListener('scroll', updateScrollTopVisibility, { passive: true });
	document.addEventListener('app-mobile-scroll-owner-changed', bindScrollOwner);
	updateScrollTopVisibility();
	bindScrollOwner();
	unsubscribe = creationsQuery?.subscribe(onQueryState);
	if (creationsQuery) {
		const cachedInFlight = creationsQuery.data?.creations?.some(item => IN_FLIGHT_STATUSES.has(String(item.status || '').toLowerCase()));
		void (cachedInFlight ? creationsQuery.refresh() : creationsQuery.loadIfNeeded()).catch(() => undefined);
	}
	else void refresh(true);

	return () => { destroyed = true; bulk.destroy(); unsubscribe?.(); mediaLoader?.disconnect(); sentinelObserver.disconnect(); window.clearTimeout(pollTimer); pollTimer = 0; document.removeEventListener('visibilitychange', onVisibilityChange); document.removeEventListener('creation-detail:mutation', onCreationDetailMutation); document.removeEventListener('nsfw-preference-changed', onNsfwPreference); document.removeEventListener('app-mobile-scroll-owner-changed', bindScrollOwner); refs.grid.removeEventListener('click', onGridClick); refs.scrollTop.removeEventListener('click', onScrollTopClick); scrollRegion?.removeEventListener('scroll', updateScrollTopVisibility); window.removeEventListener('scroll', updateScrollTopVisibility); setHeaderMenu?.(); };
}
