/**
 * Feed-card HTML helpers. Spotlight partition helpers live in
 * `chatFeedMobilePartition.js` and are re-exported here.
 */
import * as blogCampaignPathMod from './blogCampaignPath.js';
import { iconMarkup } from '../components/Icon/Icon.js';
import * as datetimeMod from './datetime.js';
import * as likesMod from './likes.js';
import * as avatarMod from './avatar.js';
import * as profileLinksMod from './profileLinks.js';
import * as helpUrlMod from './helpUrl.js';
import * as challengeSubmitMetaMod from '../shared.js';
import * as creationBadgesMod from './creationBadges.js';
import {
	isFeedRowVideoCreation,
	isChatFeedChallengePlaceholder,
	partitionChatFeedMobileAlternating,
	partitionFeedVideosForChatSpotlight
} from '../shared.js';
import { addHiddenFeedItem, getHiddenFeedItems } from './feedHiddenItems.js';
import {
	applyVideoFirstFramePoster,
	feedItemNeedsVideoFramePoster,
	feedItemPlayableVideoUrl,
	serverVideoFramePosterUrl
} from './videoFirstFramePoster.js';
import { rememberFeedDoomVideo } from './doomFeedVideoCache.js';
import { itemIsNsfw, nsfwMediaUrl, nsfwShouldBlur } from './nsfwPolicy.js';
import { primeMediaElementForAudioLeveling } from './mediaAudioLeveling.js';
import {
	hydrateChallengeHistoryThumbnails,
	renderChallengeHistoryThumbWrapHtml
} from './challengeHistoryThumb.js';
import { challengesDetailsHref } from './challenges/model/detailsRoute.js';
export {
	addHiddenFeedItem,
	getHiddenFeedItems,
	isFeedRowVideoCreation,
	isChatFeedChallengePlaceholder,
	partitionChatFeedMobileAlternating,
	partitionFeedVideosForChatSpotlight
};
import {
	audioClipMusicIcon,
	clock3Icon,
	eyeHiddenIcon,
	pictureIcon,
	personOutlined,
	sparkleIcon,
	trophyIcon,
	viewGridIcon
} from '../icons/svg-strings.js';
import { attachFeedCardCreationDragSource } from './creationComposerDrag.js';
import { attachFeedImpressionBeacon, recordFeedImpressionOnClick } from './feedImpressionBeacon.js';
import { openFeedWhyModal } from './feedWhyModal.js';
import { mountSequentialVideoPlayer } from './sequentialVideoPlayer.js';
import {
	groupCreationBadgeHtml,
	groupActionSupported,
	resolveGroupCoverDisplayUrl,
	appendThumbnailVariant
} from './creationGroupMedia.js';
import { creationTitleDisplay } from './creationCard.js';
import {
	creationGpuWaitMarkup,
	creationLinePlace,
} from './creationGpuWait.js';
import {
	creationNeedsAudioWaveformCover,
	mountAudioCoverWaveform,
	removeAudioCoverWaveform,
} from './audioCoverWaveform.js';
import { applyWhoTooltipAttr } from './whoLabels.js';
import { setupWhoTooltips } from './reactionTooltipTap.js';

const { buildBlogPostPublicPath, BLOG_CAMPAIGN_INTERNAL } = blogCampaignPathMod;
const { formatDateTime, formatRelativeTime } = datetimeMod;
const { initLikeButton } = likesMod;
const { getAvatarColor } = avatarMod;
const { buildProfilePath } = profileLinksMod;
const { getHelpHref } = helpUrlMod;
const { isHelpHref } = helpUrlMod;
const { creationMetaHasChallengeSubmission, creationMetaHasChallengeAnnotation } = challengeSubmitMetaMod;
const { challengeEnteredBadgeHtml, challengeLockedBadgeHtml, publishedBadgeHtml, musicBadgeHtml, videoImportBadgeHtml } = creationBadgesMod;

const html = String.raw;

function feedCardNsfwClass(item) {
	if (!itemIsNsfw(item)) return '';
	return nsfwShouldBlur(item) ? ' nsfw' : ' nsfw nsfw-revealed';
}

/** @type {WeakMap<HTMLElement, ReturnType<typeof mountSequentialVideoPlayer>>} */
const feedGroupVideoPlayers = new WeakMap();

/**
 * @param {object} item - feed row (may carry meta object or JSON string)
 * @returns {object|null}
 */
function parseFeedItemMeta(item) {
	const m = item?.meta;
	if (m && typeof m === 'object') return m;
	if (typeof m === 'string') {
		try {
			const o = JSON.parse(m);
			return o && typeof o === 'object' ? o : null;
		} catch {
			return null;
		}
	}
	return null;
}

function appendCreationIdToMediaUrl(url, creationId) {
	if (!url) return '';
	const id = Number(creationId);
	if (!Number.isFinite(id) || id <= 0) return String(url);
	const s = String(url);
	if (!s.includes('/api/images/created/') && !s.includes('/api/videos/created/')) return s;
	try {
		const parsed = new URL(s, 'http://localhost');
		parsed.searchParams.set('creation_id', String(id));
		return `${parsed.pathname}${parsed.search}${parsed.hash}`;
	} catch {
		const sep = s.includes('?') ? '&' : '?';
		return `${s}${sep}creation_id=${encodeURIComponent(String(id))}`;
	}
}

export function feedItemToUser(item) {
	return {
		user_id: item?.user_id,
		user_name: item?.author_user_name ?? item?.user_name,
		display_name: item?.author_display_name ?? item?.display_name,
		avatar_url: item?.author_avatar_url ?? item?.avatar_url
	};
}

/**
 * @param {boolean} [preferThumbnail] — When true, prefer CDN `thumbnail_url` (Explore / Creations browse grids). When false, full `image_url` first (home feed, chat #feed).
 */
/**
 * Creation rows still being generated (no stable preview URL yet).
 * @param {object|null|undefined} item
 */
export function isFeedCreationImageProcessing(item) {
	const raw = item?.status ?? item?.creation_status;
	if (raw == null || raw === '') return false;
	const st = String(raw).trim().toLowerCase();
	return (
		st === 'creating' ||
		st === 'pending' ||
		st === 'queued' ||
		st === 'processing' ||
		st === 'running'
	);
}

function feedCardAudioBadgeHtml(mediaType, item) {
	if (mediaType !== 'audio' || isFeedCreationImageProcessing(item)) return '';
	return musicBadgeHtml();
}

/**
 * Clears Creations-style in-progress tile chrome (class + label node).
 * @param {HTMLElement|null} imageContainer - `.feed-card-image`
 */
export function teardownFeedCardCreationProcessingUi(imageContainer) {
	if (!imageContainer) return;
	imageContainer.classList.remove('feed-card-image--creation-processing');
	imageContainer.removeAttribute('aria-hidden');
	imageContainer.querySelector('.feed-card-creation-processing-label')?.remove();
	imageContainer.querySelector('[data-creation-gpu-wait]')?.remove();
	const videoEl = imageContainer.querySelector('.feed-card-video');
	if (videoEl instanceof HTMLVideoElement) {
		videoEl.classList.remove('is-feed-media-concealed');
	}
	imageContainer.querySelector('.feed-card-img')?.classList?.remove?.('is-feed-media-concealed');
}

/**
 * Same GPU-wait overlay as My Creations tiles (icon + QUEUED / Generating…).
 * @param {HTMLElement|null} imageContainer - `.feed-card-image`
 * @param {HTMLImageElement|null} imageEl
 */
export function applyFeedCardCreationProcessingState(imageContainer, imageEl) {
	if (!imageContainer) return;
	teardownFeedCardCreationProcessingUi(imageContainer);
	removeAudioCoverWaveform(imageContainer);
	imageContainer.querySelectorAll('.creation-music-badge:not(.creation-video-import-badge)').forEach((el) => el.remove());
	imageContainer.classList.remove('loaded', 'error', 'loading');
	imageContainer.classList.add('feed-card-image--creation-processing');
	imageContainer.removeAttribute('data-feed-img-state');
	imageContainer.removeAttribute('role');
	imageContainer.removeAttribute('aria-label');
	imageContainer.setAttribute('aria-hidden', 'true');
	if (imageEl instanceof HTMLImageElement) {
		imageEl.removeAttribute('src');
		imageEl.removeAttribute('data-feed-image-url');
		imageEl.classList.add('is-feed-media-concealed');
	}
	const videoEl = imageContainer.querySelector('.feed-card-video');
	if (videoEl instanceof HTMLVideoElement) {
		videoEl.removeAttribute('poster');
		videoEl.removeAttribute('src');
		delete videoEl.dataset.feedVideoSrc;
		videoEl.classList.add('is-feed-media-concealed');
	}
	const card = imageContainer.closest('[data-creation-status]');
	const st = (card?.getAttribute('data-creation-status') || '').toLowerCase();
	const place = Number(card?.getAttribute('data-line-place'));
	const token = card?.getAttribute('data-creation-token') || '';
	const id = card?.getAttribute('data-creation-id') || card?.getAttribute('data-image-id') || '';
	const key = token ? `token:${token}` : (id ? `id:${id}` : '');
	imageContainer.insertAdjacentHTML(
		'beforeend',
		creationGpuWaitMarkup(st, Number.isFinite(place) && place > 0 ? place : null, { key }),
	);
}

export function feedItemCardImageUrl(item, preferThumbnail = false) {
	if (!item) return '';
	const creationId = Number(item?.created_image_id ?? item?.id);
	const useThumbnail = preferThumbnail && !isFeedRowVideoCreation(item);
	const groupCover = resolveGroupCoverDisplayUrl(item, useThumbnail);
	const meta = parseFeedItemMeta(item) || {};
	const blur = nsfwShouldBlur(item) || creationMetaHasChallengeSubmission(meta) && !(item.published === true || item.published === 1) && item.challenge_ended !== true && String(item.media_type || meta.media_type || '').toLowerCase() !== 'audio';
	if (groupCover) return blur ? appendMediaVariant(groupCover, 'blur') : groupCover;
	if (useThumbnail) {
		return appendMediaVariant(appendCreationIdToMediaUrl(item.thumbnail_url || item.image_url || '', creationId), blur ? 'blur' : '');
	}
	return appendMediaVariant(appendCreationIdToMediaUrl(item.image_url || item.thumbnail_url || '', creationId), blur ? 'blur' : '');
}

export function feedItemCardOriginalImageUrl(item) {
	if (!item) return '';
	const creationId = Number(item?.created_image_id ?? item?.id);
	const groupCover = resolveGroupCoverDisplayUrl(item, false);
	if (groupCover) return groupCover;
	const raw = item?.image_url || item?.url || item?.file_path || item?.filename;
	if (typeof raw !== 'string' || !raw.trim()) return '';
	return appendCreationIdToMediaUrl(raw.trim(), creationId);
}

function appendMediaVariant(url, variant) {
	if (!url || !variant) return url;
	url = url.replace('/api/images/created/', '/api/creations/media/').replace('/api/videos/created/', '/api/creations/media/');
	if (!url.includes('/api/creations/media/')) return url;
	const parsed = new URL(url, 'http://localhost');
	parsed.searchParams.set('variant', variant);
	if (variant === 'blur') parsed.searchParams.set('source_variant', 'thumbnail');
	return `${parsed.pathname}${parsed.search}${parsed.hash}`;
}

/**
 * Distinct URLs to try for a feed image (full resolution vs thumbnail variant).
 * Browsers only fire img error once per final URL; trying the alternate often fixes CDN/transform edge cases.
 */
export function feedItemCardImageUrlCandidates(item, preferThumbnail = false) {
	if (!item) return [];
	const creationId = Number(item?.created_image_id ?? item?.id);
	const fullRaw = typeof item.image_url === 'string' ? item.image_url.trim() : '';
	const thumbRaw = typeof item.thumbnail_url === 'string' ? item.thumbnail_url.trim() : '';
	const full = appendCreationIdToMediaUrl(fullRaw, creationId);
	const thumb = appendCreationIdToMediaUrl(thumbRaw, creationId);
	const useThumbnail = preferThumbnail && !isFeedRowVideoCreation(item);
	const meta = parseFeedItemMeta(item) || {};
	const blur = nsfwShouldBlur(item) || creationMetaHasChallengeSubmission(meta) && !(item.published === true || item.published === 1) && item.challenge_ended !== true && String(item.media_type || meta.media_type || '').toLowerCase() !== 'audio';
	const ordered = useThumbnail ? [thumb, full] : [full, thumb];
	const urls = blur ? ordered.map((url) => appendMediaVariant(url, 'blur')) : ordered;
	const out = [];
	const seen = new Set();
	for (const u of urls) {
		if (!u || seen.has(u)) continue;
		seen.add(u);
		out.push(u);
	}
	return out;
}

function orderGroupSourcesCoverFirst(groupSourcesRaw, coverSourceId) {
	const list = Array.isArray(groupSourcesRaw)
		? groupSourcesRaw.filter((item) => item && typeof item === 'object')
		: [];
	const coverId = Number(coverSourceId);
	if (!Number.isFinite(coverId) || coverId <= 0) return list;
	const coverIndex = list.findIndex((item) => Number(item.id) === coverId);
	if (coverIndex <= 0) return list;
	const ordered = [...list];
	const [coverSource] = ordered.splice(coverIndex, 1);
	ordered.unshift(coverSource);
	return ordered;
}

function buildFeedGroupVideoSlide(source, creationId) {
	const meta = source?.meta && typeof source.meta === 'object' ? source.meta : null;
	const sourceMediaType = typeof meta?.media_type === 'string' ? meta.media_type : 'image';
	const videoPath = meta?.video?.file_path;
	if (sourceMediaType !== 'video' || typeof videoPath !== 'string' || !videoPath.trim()) return null;
	const url = appendCreationIdToMediaUrl(videoPath.trim(), creationId);
	const width = Number(source?.width);
	const height = Number(source?.height);
	return {
		url,
		width: Number.isFinite(width) && width > 0 ? width : 0,
		height: Number.isFinite(height) && height > 0 ? height : 0,
	};
}

/**
 * Ordered playable slides for grouped video feed rows.
 * @param {object} item
 * @returns {{ url: string, width: number, height: number }[]}
 */
export function getFeedItemGroupVideoSlides(item) {
	const parsedMeta = parseFeedItemMeta(item);
	const groupPayload =
		parsedMeta?.group && typeof parsedMeta.group === 'object' ? parsedMeta.group : null;
	if (groupPayload?.kind !== 'group_creations') return [];
	if (!groupActionSupported(groupPayload, 'carousel')) return [];
	const mediaTypeRaw =
		typeof item?.media_type === 'string'
			? item.media_type.trim().toLowerCase()
			: typeof parsedMeta?.media_type === 'string'
				? parsedMeta.media_type.trim().toLowerCase()
				: 'image';
	if (mediaTypeRaw !== 'video') return [];
	const creationId = Number(item?.created_image_id ?? item?.id);
	const sourcesRaw = Array.isArray(groupPayload.source_creations) ? groupPayload.source_creations : [];
	const ordered = orderGroupSourcesCoverFirst(sourcesRaw, groupPayload.cover_source_id);
	return ordered
		.map((source) => buildFeedGroupVideoSlide(source, creationId))
		.filter((slide) => slide && slide.url);
}

/**
 * @param {HTMLElement} imageContainer
 * @returns {ReturnType<typeof mountSequentialVideoPlayer> | null}
 */
export function getFeedGroupVideoPlayer(imageContainer) {
	if (!(imageContainer instanceof HTMLElement)) return null;
	return feedGroupVideoPlayers.get(imageContainer) || null;
}

/**
 * Mount back-to-back group video playback on a feed card image container.
 * @param {HTMLElement} imageContainer
 * @param {object} item
 * @param {{ posterUrl?: string }} [options]
 * @returns {ReturnType<typeof mountSequentialVideoPlayer> | null}
 */
export function setupFeedCardGroupVideoPlaylist(imageContainer, item, options = {}) {
	if (!(imageContainer instanceof HTMLElement) || typeof mountSequentialVideoPlayer !== 'function') {
		return null;
	}
	const slides = getFeedItemGroupVideoSlides(item);
	if (slides.length <= 1) return null;

	const existing = feedGroupVideoPlayers.get(imageContainer);
	if (existing && typeof existing.teardown === 'function') {
		existing.teardown();
		feedGroupVideoPlayers.delete(imageContainer);
	}

	const posterUrl =
		typeof options.posterUrl === 'string' && options.posterUrl.trim()
			? options.posterUrl.trim()
			: (!nsfwShouldBlur(item) && serverVideoFramePosterUrl(item))
				|| feedItemCardImageUrl(item, false)
				|| slides[0]?.url
				|| '';

	const imgEl = imageContainer.querySelector('.feed-card-img');
	if (imgEl instanceof HTMLImageElement) {
		imgEl.classList.add('is-feed-media-concealed');
		imgEl.removeAttribute('src');
		imgEl.removeAttribute('data-feed-image-url');
	}
	const singleVideoEl = imageContainer.querySelector('.feed-card-video:not(.feed-card-group-video)');
	if (singleVideoEl instanceof HTMLVideoElement) {
		try {
			singleVideoEl.pause();
		} catch {
			// ignore
		}
		singleVideoEl.remove();
	}

	let stack = imageContainer.querySelector('[data-feed-group-video-stack]');
	if (!(stack instanceof HTMLElement)) {
		stack = document.createElement('div');
		stack.className = 'feed-card-group-video-stack';
		stack.setAttribute('data-feed-group-video-stack', '1');
		imageContainer.appendChild(stack);
	}

	const player = mountSequentialVideoPlayer(stack, slides, {
		startIndex: 0,
		loopPlaylist: true,
		autoAdvanceOnEnded: true,
		muted: true,
		interactive: false,
		videoClass: 'feed-card-video feed-card-group-video',
		slotClass: 'feed-card-group-video-slot sequential-video-player-slot',
		posterUrl,
	});
	if (!player) return null;

	feedGroupVideoPlayers.set(imageContainer, player);
	imageContainer.classList.add('feed-card-image--group-video-playlist');
	imageContainer.classList.remove('loading', 'error');
	imageContainer.classList.add('loaded');
	imageContainer.removeAttribute('data-feed-img-state');
	imageContainer.removeAttribute('role');
	imageContainer.removeAttribute('aria-label');
	imageContainer.dataset.feedGroupVideoPlaylist = '1';
	return player;
}

export function getFeedItemGroupCarouselSources(item, preferThumbnail = false) {
	const creationId = Number(item?.created_image_id ?? item?.id);
	const parsedMeta = parseFeedItemMeta(item);
	const groupPayload =
		parsedMeta?.group && typeof parsedMeta.group === 'object' ? parsedMeta.group : null;
	if (groupPayload?.kind !== 'group_creations') return [];
	if (!groupActionSupported(groupPayload, 'carousel')) return [];
	const sourcesRaw = Array.isArray(groupPayload?.source_creations) ? groupPayload.source_creations : [];
	const seen = new Set();
	const out = [];
	for (const source of sourcesRaw) {
		const sourceId = Number(source?.id);
		if (!Number.isFinite(sourceId) || sourceId <= 0) continue;
		const filePath = typeof source?.file_path === 'string' ? source.file_path.trim() : '';
		const url = appendCreationIdToMediaUrl(filePath, creationId);
		if (!url || seen.has(sourceId)) continue;
		seen.add(sourceId);
		const sourceTitle = typeof source?.title === 'string' ? source.title.trim() : '';
		out.push({
			id: sourceId,
			url: nsfwMediaUrl(url, item),
			displayUrl: nsfwMediaUrl(preferThumbnail ? appendThumbnailVariant(url) : url, item),
			title: sourceTitle || item?.title || 'Grouped creation image'
		});
	}
	return out;
}

export function setupFeedCardGroupCarousel(imageContainer, item, options = {}) {
	if (!(imageContainer instanceof HTMLElement)) return false;
	if (imageContainer.classList.contains('nsfw') && !document.body.classList.contains('view-nsfw') && !imageContainer.classList.contains('nsfw-revealed')) return false;
	if (imageContainer.querySelector('[data-feed-card-group-carousel]')) return true;
	const preferThumbnail = options.preferThumbnail === true;
	const sources = getFeedItemGroupCarouselSources(item, preferThumbnail);
	if (sources.length <= 1) return false;

	const stack = document.createElement('div');
	stack.className = 'feed-card-group-stack';
	stack.setAttribute('data-feed-card-group-carousel', '');

	for (let i = 0; i < sources.length; i += 1) {
		const source = sources[i];
		const img = document.createElement('img');
		img.className = `feed-card-group-img${i === 0 ? ' is-active' : ''}`;
		img.src = source.displayUrl || source.url;
		img.alt = source.title;
		img.loading = i === 0 ? 'eager' : 'lazy';
		img.decoding = 'async';
		img.dataset.groupSlideIndex = String(i);
		stack.appendChild(img);
	}

	const makeNavButton = (direction) => {
		const btn = document.createElement('button');
		btn.type = 'button';
		btn.className = `feed-card-group-nav feed-card-group-nav--${direction}`;
		btn.setAttribute('aria-label', direction === 'prev' ? 'Previous grouped image' : 'Next grouped image');
		btn.innerHTML = direction === 'prev'
			? '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M14.5 6.5L9 12l5.5 5.5" /></svg>'
			: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M9.5 6.5L15 12l-5.5 5.5" /></svg>';
		return btn;
	};
	const prevBtn = makeNavButton('prev');
	const nextBtn = makeNavButton('next');
	const groupImages = Array.from(stack.querySelectorAll('.feed-card-group-img'));
	const setActiveIndex = (index) => {
		if (groupImages.length === 0) return;
		const next = ((index % groupImages.length) + groupImages.length) % groupImages.length;
		for (let i = 0; i < groupImages.length; i += 1) {
			groupImages[i].classList.toggle('is-active', i === next);
		}
		const card = imageContainer.closest('.feed-card');
		if (card instanceof HTMLElement) {
			card.dataset.selectedGroupSourceId = String(sources[next].id);
			card.dataset.selectedGroupSourceUrl = sources[next].url;
		}
	};
	const getActiveIndex = () => {
		const idx = groupImages.findIndex((img) => img.classList.contains('is-active'));
		return idx >= 0 ? idx : 0;
	};
	prevBtn.addEventListener('click', (e) => {
		e.preventDefault();
		e.stopPropagation();
		setActiveIndex(getActiveIndex() - 1);
	});
	nextBtn.addEventListener('click', (e) => {
		e.preventDefault();
		e.stopPropagation();
		setActiveIndex(getActiveIndex() + 1);
	});

	imageContainer.classList.add('feed-card-image--group-carousel');
	imageContainer.classList.remove('loading', 'error');
	imageContainer.classList.add('loaded');
	imageContainer.removeAttribute('data-feed-img-state');
	imageContainer.removeAttribute('role');
	imageContainer.removeAttribute('aria-label');
	imageContainer.appendChild(stack);
	imageContainer.appendChild(prevBtn);
	imageContainer.appendChild(nextBtn);

	const cardEl = imageContainer.closest('.feed-card');
	if (cardEl instanceof HTMLElement) {
		cardEl.dataset.selectedGroupSourceId = String(sources[0].id);
		cardEl.dataset.selectedGroupSourceUrl = sources[0].url;
		try {
			cardEl.dataset.feedGroupCarouselUrls = JSON.stringify(sources.map((s) => s.url));
		} catch {
			delete cardEl.dataset.feedGroupCarouselUrls;
		}
	}
	return true;
}

/**
 * Show the same unavailable treatment as a failed <img> (chat browse + main feed).
 * @param {HTMLElement|null} imageContainer - .feed-card-image
 * @param {HTMLImageElement|null} imageEl
 * @param {{ state?: string, label?: string }} [attrs]
 */
export function markFeedCardImageUnavailable(imageContainer, imageEl, attrs = {}) {
	if (!imageContainer) return;
	teardownFeedCardCreationProcessingUi(imageContainer);
	const state = typeof attrs.state === 'string' && attrs.state.trim() ? attrs.state.trim() : 'unavailable';
	const moderated = attrs.moderated === true;
	const label =
		typeof attrs.label === 'string' && attrs.label.trim()
			? attrs.label.trim()
			: moderated
				? 'Content moderated'
			: state === 'missing'
				? 'No preview available'
				: 'Image could not be loaded';
	imageContainer.classList.remove('loading', 'loaded');
	imageContainer.classList.add('error');
	imageContainer.classList.toggle('feed-card-image-error-moderated', moderated);
	imageContainer.setAttribute('data-feed-img-state', state);
	imageContainer.setAttribute('role', 'img');
	imageContainer.setAttribute('aria-label', label);
	const existingModIcon = imageContainer.querySelector('.route-media-error-moderated-icon');
	if (existingModIcon) existingModIcon.remove();
	if (moderated) {
		const moderatedIconEl = document.createElement('span');
		moderatedIconEl.className = 'route-media-error-moderated-icon';
		moderatedIconEl.setAttribute('role', 'img');
		moderatedIconEl.setAttribute('aria-label', 'Content moderated');
		moderatedIconEl.innerHTML = eyeHiddenIcon();
		imageContainer.appendChild(moderatedIconEl);
	}
	if (imageEl instanceof HTMLImageElement) {
		imageEl.classList.add('is-feed-media-concealed');
		imageEl.removeAttribute('src');
		imageEl.removeAttribute('data-feed-image-url');
	}
}

/**
 * @param {HTMLElement|null} imageContainer - .feed-card-image
 * @param {HTMLImageElement|null} imageEl
 * @param {object} item
 */
function applyFeedAudioWaveformCover(imageContainer, imageEl, item) {
	if (!imageContainer || isFeedCreationImageProcessing(item) || !creationNeedsAudioWaveformCover(item)) return false;
	mountAudioCoverWaveform(imageContainer);
	imageContainer.classList.remove('loading', 'error');
	imageContainer.classList.add('loaded');
	imageContainer.removeAttribute('data-feed-img-state');
	imageContainer.removeAttribute('aria-label');
	imageContainer.removeAttribute('role');
	if (imageEl instanceof HTMLImageElement) {
		imageEl.classList.add('is-feed-media-concealed');
		imageEl.removeAttribute('src');
		imageEl.removeAttribute('data-feed-image-url');
	}
	return true;
}

/**
 * @param {HTMLImageElement|null} imageEl
 * @param {HTMLElement|null} imageContainer - .feed-card-image
 * @param {object} item - feed row
 * @param {number} itemIndex
 * @param {boolean} preferThumbnail
 */
export function attachFeedCardImage(imageEl, imageContainer, item, itemIndex, preferThumbnail = false) {
	if (!imageEl || !imageContainer) return;
	if (isFeedCreationImageProcessing(item)) {
		applyFeedCardCreationProcessingState(imageContainer, imageEl);
		return;
	}
	if (applyFeedAudioWaveformCover(imageContainer, imageEl, item)) return;
	if (!creationNeedsAudioWaveformCover(item) && String(item?.media_type || '').trim().toLowerCase() === 'audio') {
		removeAudioCoverWaveform(imageContainer);
		imageContainer.classList.add('feed-card-audio-real-cover');
	}
	const urls = feedItemCardImageUrlCandidates(item, preferThumbnail);
	const moderated = item?.is_moderated_error === true;
	const useVideoFramePoster = feedItemNeedsVideoFramePoster(item);
	if (urls.length === 0 && !useVideoFramePoster) {
		markFeedCardImageUnavailable(imageContainer, imageEl, {
			state: moderated ? 'moderated' : 'missing',
			moderated
		});
		return;
	}

	const isHighPriority = typeof itemIndex === 'number' && itemIndex >= 0 && itemIndex < 2;
	imageEl.loading = isHighPriority ? 'eager' : 'lazy';
	if ('fetchPriority' in imageEl) {
		imageEl.fetchPriority = isHighPriority ? 'high' : 'auto';
	}

	const tryLoad = (idx) => {
		const url = urls[idx];
		if (!url) {
			markFeedCardImageUnavailable(imageContainer, imageEl, {
				state: moderated ? 'moderated' : 'unavailable',
				moderated
			});
			return;
		}

		const finishOk = () => {
			imageContainer.classList.remove('loading');
			teardownFeedCardCreationProcessingUi(imageContainer);
			imageContainer.classList.add('loaded');
			imageContainer.classList.remove('error');
			imageContainer.classList.remove('feed-card-image-error-moderated');
			imageContainer.removeAttribute('data-feed-img-state');
			imageContainer.removeAttribute('aria-label');
			imageContainer.removeAttribute('role');
			const existingModIcon = imageContainer.querySelector('.route-media-error-moderated-icon');
			if (existingModIcon) existingModIcon.remove();
			if (imageEl instanceof HTMLImageElement) {
				imageEl.classList.remove('is-feed-media-concealed');
			}
		};

		const failOrChain = () => {
			if (idx < urls.length - 1) {
				imageEl.removeAttribute('src');
				queueMicrotask(() => tryLoad(idx + 1));
			} else {
				markFeedCardImageUnavailable(imageContainer, imageEl, {
					state: moderated ? 'moderated' : 'unavailable',
					moderated
				});
			}
		};

		imageEl.dataset.feedImageUrl = url;
		imageEl.onload = () => {
			finishOk();
		};
		imageEl.onerror = () => {
			failOrChain();
		};

		teardownFeedCardCreationProcessingUi(imageContainer);
		imageContainer.classList.add('loading');
		imageContainer.classList.remove('loaded', 'error');
		imageContainer.classList.remove('feed-card-image-error-moderated');
		imageContainer.removeAttribute('data-feed-img-state');
		const existingModIcon = imageContainer.querySelector('.route-media-error-moderated-icon');
		if (existingModIcon) existingModIcon.remove();

		imageEl.src = url;

		if (imageEl.complete && imageEl.naturalHeight !== 0) {
			finishOk();
		}
	};

	if (useVideoFramePoster && !nsfwShouldBlur(item)) {
		const videoUrl = feedItemPlayableVideoUrl(item);
		teardownFeedCardCreationProcessingUi(imageContainer);
		imageContainer.classList.add('loading');
		imageContainer.classList.remove('loaded', 'error');
		imageContainer.classList.remove('feed-card-image-error-moderated');
		imageContainer.removeAttribute('data-feed-img-state');
		applyVideoFirstFramePoster(imageEl, {
			videoUrl,
			creationId: Number(item?.created_image_id ?? item?.id),
			onPainted: () => {
				imageContainer.classList.remove('loading');
				teardownFeedCardCreationProcessingUi(imageContainer);
				imageContainer.classList.add('loaded');
				imageContainer.classList.remove('error');
				imageContainer.classList.remove('feed-card-image-error-moderated');
				imageContainer.removeAttribute('data-feed-img-state');
				imageContainer.removeAttribute('aria-label');
				imageContainer.removeAttribute('role');
				const existingModIcon = imageContainer.querySelector('.route-media-error-moderated-icon');
				if (existingModIcon) existingModIcon.remove();
				if (imageEl instanceof HTMLImageElement) {
					imageEl.classList.remove('is-feed-media-concealed');
				}
			},
			onFail: () => {
				if (urls.length > 0) tryLoad(0);
				else {
					markFeedCardImageUnavailable(imageContainer, imageEl, {
						state: moderated ? 'moderated' : 'unavailable',
						moderated
					});
				}
			}
		});
		return;
	}

	tryLoad(0);
}

function escapeHtmlFeedCardText(s) {
	return String(s ?? "")
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;");
}

/**
 * @param {string} href
 * @param {MouseEvent} e
 * @param {null | ((href: string, ev: MouseEvent) => void)} performShellNavigation
 */
function navigateEngagementFeedCardHref(href, e, performShellNavigation) {
	e.preventDefault();
	if (isHelpHref(href)) {
		window.open(href, "_blank", "noopener,noreferrer");
		return;
	}
	if (typeof performShellNavigation === "function") {
		performShellNavigation(href, e);
		return;
	}
	window.location.href = href;
}

/**
 * Virtual engagement row from GET /api/feed (`type: "engagement"`).
 * @param {object} item
 * @param {null | ((href: string, ev: MouseEvent) => void)} [performShellNavigation]
 */
function buildEngagementFeedCard(item, performShellNavigation = null) {
	const card = document.createElement("div");
	card.className = "feed-card feed-card-engagement";
	const rawId = typeof item.id === "string" ? item.id.trim() : "";
	if (rawId) {
		card.dataset.feedEngagementId = rawId;
	}

	const variant =
		typeof item.variant === "string" && item.variant.trim()
			? item.variant.trim()
			: "contest_stats";
	const payload =
		item.payload && typeof item.payload === "object" && !Array.isArray(item.payload)
			? item.payload
			: {};

	if (variant === "challenge_board") {
		const kicker =
			typeof payload.kicker === "string" && payload.kicker.trim()
				? escapeHtmlFeedCardText(payload.kicker.trim())
				: "Challenges";
		const tracks = Array.isArray(payload.tracks) ? payload.tracks : [];
		const ctaLabel = escapeHtmlFeedCardText(payload.ctaLabel || "Open challenges");
		const rawCtaRoute = String(payload.ctaRoute || "/challenges").trim();
		const ctaRoute = rawCtaRoute.startsWith("/help") ? getHelpHref(rawCtaRoute) : rawCtaRoute;
		const rawChallengeTitleRoute = String(payload.challengeTitleRoute || "/challenges").trim();
		const challengeTitleHref = rawChallengeTitleRoute.startsWith("/help")
			? getHelpHref(rawChallengeTitleRoute)
			: rawChallengeTitleRoute;

		const socialProofHtmlFromLine = (socialProofLine, opts = {}) => {
			if (!socialProofLine) return "";
			const musicEntries = Boolean(opts.musicEntries);
			const parts = socialProofLine
				.split("•")
				.map((s) => String(s || "").trim())
				.filter(Boolean)
				.slice(0, 3)
				.map((part, idx) => {
					const icon =
						idx === 0
							? musicEntries
								? audioClipMusicIcon("feed-card-engagement-proof-icon")
								: pictureIcon("feed-card-engagement-proof-icon")
							: idx === 1
								? personOutlined("feed-card-engagement-proof-icon")
								: trophyIcon("feed-card-engagement-proof-icon");
					const m = part.match(/^(\d[\d,]*)\s+(.+)$/);
					if (m) {
						return `<span class="feed-card-engagement-proof-item">${icon}<strong>${escapeHtmlFeedCardText(m[1])}</strong> ${escapeHtmlFeedCardText(m[2])}</span>`;
					}
					return `<span class="feed-card-engagement-proof-item">${icon}${escapeHtmlFeedCardText(part)}</span>`;
				});
			if (!parts.length) return "";
			const proofSep = '<span class="feed-card-engagement-proof-sep" aria-hidden="true"></span>';
			return parts.join(proofSep);
		};

		const tracksHtml = tracks
			.map((track, idx) => {
				const title = escapeHtmlFeedCardText(track?.title || "Community challenge");
				const subtitle = track?.subtitle
					? escapeHtmlFeedCardText(String(track.subtitle))
					: "";
				const statusChip = track?.statusChip
					? escapeHtmlFeedCardText(String(track.statusChip))
					: "";
				const hook = track?.hook ? escapeHtmlFeedCardText(String(track.hook)) : "";
				const heroImageUrl =
					typeof track?.heroImageUrl === "string" && track.heroImageUrl.trim()
						? escapeHtmlFeedCardText(track.heroImageUrl.trim())
						: "";
				const heroImageRef =
					typeof track?.heroImageRef === "string" ? track.heroImageRef.trim() : "";
				const challengeId =
					typeof track?.challengeId === "string" ? track.challengeId.trim() : "";
				const trackKey = String(track?.track || "").trim().toLowerCase();
				const musicEntries = trackKey === "suno";
				const trackHref = challengeId
					? challengesDetailsHref(challengeId)
					: challengeTitleHref;
				const socialProofHtml = socialProofHtmlFromLine(
					track?.socialProofLine ? String(track.socialProofLine) : "",
					{ musicEntries }
				);
				const thumbBlock = heroImageUrl
					? html`<div class="feed-card-engagement-thumb-wrap is-loading" data-engagement-board-thumb-wrap>
							<span class="feed-card-engagement-thumb-placeholder" aria-hidden="true"></span>
							<img class="feed-card-engagement-thumb" src="${heroImageUrl}" alt="" loading="lazy" decoding="async" data-engagement-board-thumb>
						</div>`
					: challengeId || heroImageRef
						? renderChallengeHistoryThumbWrapHtml(
								heroImageRef,
								challengeId,
								escapeHtmlFeedCardText
							).replace(
								'class="challenge-pane-history-card-thumb-wrap"',
								'class="challenge-pane-history-card-thumb-wrap feed-card-challenge-board-thumb"'
							)
						: "";
				const hasThumb = Boolean(thumbBlock);
				const titleRow = html`<div class="feed-card-challenge-board-title-row">
						<div class="feed-card-engagement-title">${title}</div>
						${statusChip
							? html`<div class="feed-card-engagement-status-chip">${clock3Icon("feed-card-engagement-status-chip-icon")}${statusChip}</div>`
							: ""}
					</div>`;
				const titleCopy = html`<div class="feed-card-engagement-title-copy">
						${titleRow}
						${subtitle ? html`<div class="feed-card-engagement-subtitle">${subtitle}</div>` : ""}
					</div>`;
				const statsBlock = socialProofHtml
					? html`<div class="feed-card-engagement-social-proof">${socialProofHtml}</div>`
					: "";
				const hookBlock = hook ? html`<div class="feed-card-engagement-hook">${hook}</div>` : "";
				const main = html`<div class="feed-card-engagement-main">
						${titleCopy}
						${statsBlock}
						${hasThumb ? "" : hookBlock}
					</div>`;
				const helpTargetAttr = isHelpHref(trackHref) ? ' target="_blank" rel="noopener noreferrer"' : "";
				return html`<a class="feed-card-challenge-board-track${idx === 0 ? " is-primary" : ""}" href="${trackHref}"${helpTargetAttr} data-challenge-board-track data-challenge-board-track-link data-challenge-id="${escapeHtmlFeedCardText(challengeId)}">
					<div class="feed-card-engagement-content-row${hasThumb ? " feed-card-engagement-content-row-challenge-grid" : ""}">
						${hasThumb ? html`${thumbBlock}${main}${hookBlock}` : html`${main}`}
					</div>
				</a>`;
			})
			.join("");

		card.innerHTML = html`
			<div class="feed-card-engagement-inner feed-card-engagement-inner-challenge feed-card-engagement-inner-challenge-board">
				<div class="feed-card-engagement-kicker">${kicker}</div>
				${tracksHtml}
				<div class="feed-card-engagement-actions">
					<a class="route-empty-button feed-card-engagement-cta" href="${ctaRoute}"${isHelpHref(ctaRoute) ? ' target="_blank" rel="noopener noreferrer"' : ""} data-engagement-board-cta>${trophyIcon("feed-card-engagement-cta-icon")}${ctaLabel}</a>
				</div>
			</div>
		`;

		const ctaEl = card.querySelector("[data-engagement-board-cta]");
		if (ctaEl instanceof HTMLAnchorElement) {
			ctaEl.addEventListener("click", (e) => {
				const href = ctaEl.getAttribute("href") || "/challenges";
				navigateEngagementFeedCardHref(href, e, performShellNavigation);
			});
		}
		card.querySelectorAll("[data-challenge-board-track-link]").forEach((el) => {
			if (!(el instanceof HTMLAnchorElement)) return;
			el.addEventListener("click", (e) => {
				const href = el.getAttribute("href") || "/challenges";
				navigateEngagementFeedCardHref(href, e, performShellNavigation);
			});
		});
		card.addEventListener("click", (e) => {
			const raw = e.target;
			const el = raw instanceof Element ? raw : raw?.parentElement;
			if (!el || !(el instanceof Element)) return;
			if (el.closest(".feed-card-engagement-actions")) return;
			if (el.closest("a[href]")) return;
			if (el.closest("button")) return;
			navigateEngagementFeedCardHref(challengeTitleHref || "/challenges", e, performShellNavigation);
		});

		card.querySelectorAll("[data-engagement-board-thumb-wrap]").forEach((wrap) => {
			if (!(wrap instanceof HTMLElement)) return;
			const img = wrap.querySelector("[data-engagement-board-thumb]");
			if (!(img instanceof HTMLImageElement)) return;
			const markLoaded = () => {
				wrap.classList.remove("is-loading", "is-error");
				wrap.classList.add("is-loaded");
			};
			const markError = () => {
				wrap.classList.remove("is-loading", "is-loaded");
				wrap.classList.add("is-error");
			};
			img.addEventListener("load", markLoaded, { once: true });
			img.addEventListener("error", markError, { once: true });
			if (img.complete && img.naturalWidth > 0) markLoaded();
		});
		void hydrateChallengeHistoryThumbnails(card);

		return card;
	}

	if (variant === "challenge_stats_inactive") {
		const kicker =
			typeof payload.kicker === "string" && payload.kicker.trim()
				? escapeHtmlFeedCardText(payload.kicker.trim())
				: "Challenge";
		const title = escapeHtmlFeedCardText(payload.title || "Community challenge");
		const subtitle = payload.subtitle ? escapeHtmlFeedCardText(String(payload.subtitle)) : "";
		const statusChip = payload.statusChip ? escapeHtmlFeedCardText(String(payload.statusChip)) : "";
		const inactiveTone =
			typeof payload.inactiveTone === "string" && payload.inactiveTone.trim()
				? payload.inactiveTone.trim().toLowerCase()
				: "ended";
		const hook = payload.hook ? escapeHtmlFeedCardText(String(payload.hook)) : "";
		const heroImageRefRaw =
			typeof payload.heroImageRef === "string" ? payload.heroImageRef.trim() : "";
		const previousChallengeIdRaw =
			typeof payload.previousChallengeId === "string" ? payload.previousChallengeId.trim() : "";
		const nextChallengeTitle =
			typeof payload.nextChallengeTitle === "string" && payload.nextChallengeTitle.trim()
				? escapeHtmlFeedCardText(payload.nextChallengeTitle.trim())
				: "";
		const nextChallengeSubtitle =
			typeof payload.nextChallengeSubtitle === "string" && payload.nextChallengeSubtitle.trim()
				? escapeHtmlFeedCardText(payload.nextChallengeSubtitle.trim())
				: "";
		const nextChallengeHeroRefRaw =
			typeof payload.nextChallengeHeroRef === "string" ? payload.nextChallengeHeroRef.trim() : "";
		const nextChallengeIdRaw =
			typeof payload.nextChallengeId === "string" ? payload.nextChallengeId.trim() : "";
		const ctaLabel = escapeHtmlFeedCardText(payload.ctaLabel || "View challenges");
		const rawCtaRoute = String(payload.ctaRoute || "/challenges").trim();
		const ctaRoute = rawCtaRoute.startsWith("/help") ? getHelpHref(rawCtaRoute) : rawCtaRoute;
		const rawChallengeTitleRoute = String(payload.challengeTitleRoute || "/challenges").trim();
		const challengeTitleHref = rawChallengeTitleRoute.startsWith("/help")
			? getHelpHref(rawChallengeTitleRoute)
			: rawChallengeTitleRoute;

		const mainThumbBlock = previousChallengeIdRaw
			? renderChallengeHistoryThumbWrapHtml(
					heroImageRefRaw,
					previousChallengeIdRaw,
					escapeHtmlFeedCardText
				)
			: "";
		const nextThumbBlock = nextChallengeIdRaw
			? renderChallengeHistoryThumbWrapHtml(
					nextChallengeHeroRefRaw,
					nextChallengeIdRaw,
					escapeHtmlFeedCardText
				)
			: "";
		const nextChallengeBlock = nextChallengeTitle
			? html`<div class="feed-card-engagement-next-hero">
					<div class="feed-card-engagement-next-label">Next</div>
					<div class="feed-card-engagement-next-body">
						${nextThumbBlock}
						<div class="feed-card-engagement-next-copy">
							<div class="feed-card-engagement-next-title">${nextChallengeTitle}</div>
							${nextChallengeSubtitle ? html`<div class="feed-card-engagement-next-subtitle">${nextChallengeSubtitle}</div>` : ""}
						</div>
					</div>
				</div>`
			: html`<div class="feed-card-engagement-next-hero">
					<div class="feed-card-engagement-next-label">Next</div>
					<div class="feed-card-engagement-next-body feed-card-engagement-next-body--no-media">
						<div class="feed-card-engagement-next-copy">
							<div class="feed-card-engagement-next-title">Upcoming challenge</div>
							<div class="feed-card-engagement-next-subtitle">Check Challenges for schedule details</div>
						</div>
					</div>
				</div>`;
		const currentSummaryBlock = title
			? html`<div class="feed-card-engagement-next-hero feed-card-engagement-prev-hero">
					<div class="feed-card-engagement-next-label">Previous</div>
					<div class="feed-card-engagement-next-body">
						${mainThumbBlock}
						<div class="feed-card-engagement-next-copy">
							<div class="feed-card-engagement-next-title">${title}</div>
							${subtitle ? html`<div class="feed-card-engagement-next-subtitle">${subtitle}</div>` : ""}
						</div>
					</div>
				</div>`
			: "";

		card.innerHTML = html`
			<div class="feed-card-engagement-inner feed-card-engagement-inner-challenge feed-card-engagement-inner-challenge-inactive feed-card-engagement-inner-challenge-inactive--${escapeHtmlFeedCardText(inactiveTone)}">
				<div class="feed-card-engagement-head">
					<div class="feed-card-engagement-kicker">${kicker}</div>
					${statusChip
						? html`<div class="feed-card-engagement-status-chip">${clock3Icon('feed-card-engagement-status-chip-icon')}${statusChip}</div>`
						: ""}
				</div>
				${hook ? html`<div class="feed-card-engagement-hook feed-card-engagement-inactive-note">${hook}</div>` : ""}
				${nextChallengeBlock}
				<div class="feed-card-engagement-main feed-card-engagement-main--inactive-secondary">
					${currentSummaryBlock}
				</div>
				<div class="feed-card-engagement-actions">
					<a class="route-empty-button feed-card-engagement-cta" href="${ctaRoute}" data-engagement-inactive-cta>${ctaLabel}</a>
				</div>
			</div>
		`;

		const ctaEl = card.querySelector("[data-engagement-inactive-cta]");
		if (ctaEl instanceof HTMLAnchorElement) {
			ctaEl.addEventListener("click", (e) => {
				const href = ctaEl.getAttribute("href") || "/challenges";
				navigateEngagementFeedCardHref(href, e, performShellNavigation);
			});
		}
		const titleLinkEl = card.querySelector("[data-challenge-title-link]");
		if (titleLinkEl instanceof HTMLAnchorElement) {
			titleLinkEl.addEventListener("click", (e) => {
				const href = titleLinkEl.getAttribute("href") || "/challenges";
				navigateEngagementFeedCardHref(href, e, performShellNavigation);
			});
		}
		card.addEventListener("click", (e) => {
			const raw = e.target;
			const el = raw instanceof Element ? raw : raw?.parentElement;
			if (!el || !(el instanceof Element)) return;
			if (el.closest(".feed-card-engagement-actions")) return;
			if (el.closest("a[href]")) return;
			if (el.closest("button")) return;
			navigateEngagementFeedCardHref(challengeTitleHref || "/challenges", e, performShellNavigation);
		});

		return card;
	}

	if (variant === "contest_stats" || variant === "challenge_stats") {
		const title = escapeHtmlFeedCardText(payload.title || "Community");
		const subtitle = payload.subtitle ? escapeHtmlFeedCardText(String(payload.subtitle)) : "";
		const kicker =
			typeof payload.kicker === "string" && payload.kicker.trim()
				? escapeHtmlFeedCardText(payload.kicker.trim())
				: "Contest";
		const stats = Array.isArray(payload.stats) ? payload.stats : [];
		const ctaLabel = escapeHtmlFeedCardText(payload.ctaLabel || "Learn more");
		const rawCta = String(payload.ctaRoute || "/explore").trim();
		const ctaRoute = rawCta.startsWith("/help") ? getHelpHref(rawCta) : rawCta;
		const ctaAction =
			typeof payload.ctaAction === "string" && payload.ctaAction.trim()
				? payload.ctaAction.trim()
				: "";
		const isExternal =
			ctaRoute.startsWith("http://") || ctaRoute.startsWith("https://");
		const targetAttr = isExternal ? ' target="_blank" rel="noopener noreferrer"' : "";
		const detailsLabel = escapeHtmlFeedCardText(payload.detailsLabel || "Details");
		const rawDetails = String(payload.detailsRoute || "").trim();
		const detailsRoute = rawDetails.startsWith("/help") ? getHelpHref(rawDetails) : rawDetails;
		const detailsIsExternal =
			detailsRoute.startsWith("http://") || detailsRoute.startsWith("https://");
		const detailsTargetAttr = detailsIsExternal
			? ' target="_blank" rel="noopener noreferrer"'
			: "";
		const statusChip = payload.statusChip ? escapeHtmlFeedCardText(String(payload.statusChip)) : "";
		const socialProofLine = payload.socialProofLine
			? escapeHtmlFeedCardText(String(payload.socialProofLine))
			: "";
		const hook = payload.hook ? escapeHtmlFeedCardText(String(payload.hook)) : "";
		const heroImageUrl =
			typeof payload.heroImageUrl === "string" && payload.heroImageUrl.trim()
				? escapeHtmlFeedCardText(payload.heroImageUrl.trim())
				: "";

		const statsNodes = stats.slice(0, 8).map((row) => {
			const label = escapeHtmlFeedCardText(row?.label ?? "");
			const value = escapeHtmlFeedCardText(row?.value ?? "—");
			return html`<div class="feed-card-engagement-stat"><span class="feed-card-engagement-stat-value">${value}</span><span class="feed-card-engagement-stat-label">${label}</span></div>`;
		});

		const statsHtml = statsNodes.length ? statsNodes.join("") : "";

		const socialProofHtml = (() => {
			if (!socialProofLine) return "";
			const musicEntries =
				String(payload.track || "").trim().toLowerCase() === "suno";
			const parts = socialProofLine
				.split("•")
				.map((s) => String(s || "").trim())
				.filter(Boolean)
				.slice(0, 3)
				.map((part, idx) => {
					const icon =
						idx === 0
							? musicEntries
								? audioClipMusicIcon('feed-card-engagement-proof-icon')
								: pictureIcon('feed-card-engagement-proof-icon')
							: idx === 1
								? personOutlined('feed-card-engagement-proof-icon')
								: trophyIcon('feed-card-engagement-proof-icon');
					const m = part.match(/^(\d[\d,]*)\s+(.+)$/);
					if (m) {
						return `<span class="feed-card-engagement-proof-item">${icon}<strong>${escapeHtmlFeedCardText(m[1])}</strong> ${escapeHtmlFeedCardText(m[2])}</span>`;
					}
					return `<span class="feed-card-engagement-proof-item">${icon}${escapeHtmlFeedCardText(part)}</span>`;
				});
			if (!parts.length) return "";
			const proofSep = '<span class="feed-card-engagement-proof-sep" aria-hidden="true"></span>';
			return parts.join(proofSep);
		})();

		if (variant === "challenge_stats") {
			const voteLabelRaw =
				typeof payload.challengeVoteLabel === "string" && payload.challengeVoteLabel.trim()
					? payload.challengeVoteLabel.trim()
					: "Vote";
			const voteLabel = escapeHtmlFeedCardText(voteLabelRaw);
			const voteLeadingIcon =
				voteLabelRaw !== "Vote" ? viewGridIcon("feed-card-engagement-cta-icon") : "";
			const rawVoteRoute = String(payload.challengeVoteRoute || "/challenges").trim();
			const voteRoute = rawVoteRoute.startsWith("/help") ? getHelpHref(rawVoteRoute) : rawVoteRoute;
			/* Primary always first (filled); secondary is text link to the right. Vote primary when
			 * label is Vote; otherwise Create is primary and view side is always "View Entries". */
			const voteIsPrimary = voteLabelRaw === "Vote";
			const voteAction =
				typeof payload.challengeVoteAction === "string" ? payload.challengeVoteAction.trim() : "";
			const enterLabel = escapeHtmlFeedCardText(payload.challengeEnterLabel || "Create");
			const rawEnterRoute = String(payload.challengeEnterRoute || "/creations").trim();
			const enterRoute = rawEnterRoute.startsWith("/help") ? getHelpHref(rawEnterRoute) : rawEnterRoute;
			const rawChallengeTitleRoute = String(payload.challengeTitleRoute || "/challenges").trim();
			const challengeTitleHref = rawChallengeTitleRoute.startsWith("/help")
				? getHelpHref(rawChallengeTitleRoute)
				: rawChallengeTitleRoute;
			const voteActionAttr = escapeHtmlFeedCardText(voteAction);
			const primaryClass = "route-empty-button feed-card-engagement-cta";
			const secondaryClass =
				"route-empty-button feed-card-engagement-cta feed-card-engagement-cta--text";
			const viewEntriesLabel = escapeHtmlFeedCardText("View Entries");
			const titleLink = html`<a class="feed-card-engagement-title feed-card-engagement-title-link" href="${challengeTitleHref}"${isHelpHref(challengeTitleHref) ? ' target="_blank" rel="noopener noreferrer"' : ""} data-challenge-title-link>${title}</a>`;
			const voteTargetAttr = isHelpHref(voteRoute) ? ' target="_blank" rel="noopener noreferrer"' : "";
			const enterTargetAttr = isHelpHref(enterRoute) ? ' target="_blank" rel="noopener noreferrer"' : "";

			const thumbBlock = heroImageUrl
				? html`<div class="feed-card-engagement-thumb-wrap is-loading" data-engagement-thumb-wrap>
						<span class="feed-card-engagement-thumb-placeholder" aria-hidden="true"></span>
						<img class="feed-card-engagement-thumb" src="${heroImageUrl}" alt="" loading="lazy" decoding="async" data-engagement-thumb>
					</div>`
				: "";
			const statsOrSocialBlock =
				socialProofLine
					? html`<div class="feed-card-engagement-social-proof">${socialProofHtml}</div>`
					: statsHtml
						? html`<div class="feed-card-engagement-stats">${statsHtml}</div>`
						: "";
			const hookBlock = hook ? html`<div class="feed-card-engagement-hook">${hook}</div>` : "";
			const enterLeadingIcon = sparkleIcon("feed-card-engagement-cta-icon");
			const actionsBlock = voteIsPrimary
				? html`<div class="feed-card-engagement-actions feed-card-engagement-actions-dual">
						<a class="${primaryClass}" href="${voteRoute}"${voteTargetAttr} data-engagement-vote-cta data-engagement-vote-action="${voteActionAttr}">${voteLeadingIcon}${voteLabel}</a>
						<a class="${secondaryClass}" href="${enterRoute}"${enterTargetAttr} data-engagement-enter-cta>${enterLabel}</a>
					</div>`
				: html`<div class="feed-card-engagement-actions feed-card-engagement-actions-dual">
						<a class="${primaryClass}" href="${enterRoute}"${enterTargetAttr} data-engagement-enter-cta>${enterLeadingIcon}${enterLabel}</a>
						<a class="${secondaryClass}" href="${voteRoute}"${voteTargetAttr} data-engagement-vote-cta data-engagement-vote-action="${voteActionAttr}">${viewEntriesLabel}</a>
					</div>`;
			const mainStackNoThumb = html`<div class="feed-card-engagement-main">
					<div class="feed-card-engagement-title-copy">
						${titleLink}
						${subtitle ? html`<div class="feed-card-engagement-subtitle">${subtitle}</div>` : ""}
					</div>
					${statsOrSocialBlock}
					${hookBlock}
					${actionsBlock}
				</div>`;
			const mainStackThumbGrid = html`<div class="feed-card-engagement-main">
					<div class="feed-card-engagement-title-copy">
						<div class="feed-card-engagement-title">${title}</div>
						${subtitle ? html`<div class="feed-card-engagement-subtitle">${subtitle}</div>` : ""}
					</div>
					${statsOrSocialBlock}
				</div>`;
			card.innerHTML = html`
				<div class="feed-card-engagement-inner feed-card-engagement-inner-challenge">
					<div class="feed-card-engagement-head">
						<div class="feed-card-engagement-kicker">${kicker}</div>
						${statusChip
							? html`<div class="feed-card-engagement-status-chip">${clock3Icon('feed-card-engagement-status-chip-icon')}${statusChip}</div>`
							: ""}
					</div>
					<div class="feed-card-engagement-content-row${heroImageUrl ? " feed-card-engagement-content-row-challenge-grid" : ""}">
						${heroImageUrl ? html`${thumbBlock}${mainStackThumbGrid}${hookBlock}${actionsBlock}` : html`${mainStackNoThumb}`}
					</div>
				</div>
			`;
		} else {
			card.innerHTML = html`
				<div class="feed-card-engagement-inner">
					<div class="feed-card-engagement-kicker">${kicker}</div>
					<div class="feed-card-engagement-title">${title}</div>
					${subtitle ? html`<div class="feed-card-engagement-subtitle">${subtitle}</div>` : ""}
					${statsHtml ? html`<div class="feed-card-engagement-stats">${statsHtml}</div>` : ""}
					<a class="route-empty-button feed-card-engagement-cta" href="${ctaRoute}"${targetAttr} data-engagement-cta>${ctaLabel}</a>
				</div>
			`;
		}

		if (variant === "challenge_stats") {
			const voteEl = card.querySelector("[data-engagement-vote-cta]");
			const enterEl = card.querySelector("[data-engagement-enter-cta]");
			if (voteEl instanceof HTMLAnchorElement) {
				voteEl.addEventListener("click", (e) => {
					const action = voteEl.getAttribute("data-engagement-vote-action") || "";
					if (action === "challenge_vote_modal") {
						e.preventDefault();
						const reqEvent = new CustomEvent("ps:challenge-vote-modal-request", {
							bubbles: true,
							cancelable: true,
							detail: { source: "feed_challenge_card" }
						});
						window.dispatchEvent(reqEvent);
						if (reqEvent.defaultPrevented) {
							return;
						}
					}
					const href = voteEl.getAttribute("href") || "/challenges";
					navigateEngagementFeedCardHref(href, e, performShellNavigation);
				});
			}
			if (enterEl instanceof HTMLAnchorElement) {
				enterEl.addEventListener("click", (e) => {
					const href = enterEl.getAttribute("href") || "/create";
					navigateEngagementFeedCardHref(href, e, performShellNavigation);
				});
			}
			const titleLinkEl = card.querySelector("[data-challenge-title-link]");
			if (titleLinkEl instanceof HTMLAnchorElement) {
				titleLinkEl.addEventListener("click", (e) => {
					const href = titleLinkEl.getAttribute("href") || "/challenges";
					navigateEngagementFeedCardHref(href, e, performShellNavigation);
				});
			}
			const challengeCardListHref =
				titleLinkEl instanceof HTMLAnchorElement
					? String(titleLinkEl.getAttribute("href") || "/challenges").trim() || "/challenges"
					: "/challenges";
			card.addEventListener("click", (e) => {
				const raw = e.target;
				const el = raw instanceof Element ? raw : raw?.parentElement;
				if (!el || !(el instanceof Element)) return;
				if (el.closest(".feed-card-engagement-actions")) return;
				if (el.closest("a[href]")) return;
				if (el.closest("button")) return;
				navigateEngagementFeedCardHref(challengeCardListHref, e, performShellNavigation);
			});
		} else {
			const ctaEl = card.querySelector("[data-engagement-cta]");
			if (ctaEl) {
				ctaEl.addEventListener("click", (e) => {
					if (ctaAction === "challenge_vote_modal") {
						e.preventDefault();
						const reqEvent = new CustomEvent("ps:challenge-vote-modal-request", {
							bubbles: true,
							cancelable: true,
							detail: { source: "feed_challenge_card" }
						});
						window.dispatchEvent(reqEvent);
						if (reqEvent.defaultPrevented) {
							return;
						}
					}
					if (isExternal && ctaEl.getAttribute("target") === "_blank") {
						e.preventDefault();
						window.open(ctaRoute, "_blank", "noopener,noreferrer");
						return;
					}
					navigateEngagementFeedCardHref(ctaRoute, e, performShellNavigation);
				});
			}
			const detailsEl = card.querySelector("[data-engagement-details]");
			if (detailsEl && detailsRoute) {
				detailsEl.addEventListener("click", (e) => {
					e.preventDefault();
					if (detailsIsExternal && detailsEl.getAttribute("target") === "_blank") {
						window.open(detailsRoute, "_blank", "noopener,noreferrer");
					} else {
						window.location.href = detailsRoute;
					}
				});
			}
		}
		const thumbWrap = card.querySelector("[data-engagement-thumb-wrap]");
		const thumbImg = card.querySelector("[data-engagement-thumb]");
		if (thumbWrap instanceof HTMLElement && thumbImg instanceof HTMLImageElement) {
			const markLoaded = () => {
				thumbWrap.classList.remove("is-loading", "is-error");
				thumbWrap.classList.add("is-loaded");
			};
			const markError = () => {
				thumbWrap.classList.remove("is-loading", "is-loaded");
				thumbWrap.classList.add("is-error");
			};
			thumbImg.addEventListener("load", markLoaded, { once: true });
			thumbImg.addEventListener("error", markError, { once: true });
			if (thumbImg.complete && thumbImg.naturalWidth > 0) {
				markLoaded();
			}
		}

		return card;
	}

	card.innerHTML = html`
		<div class="feed-card-engagement-inner">
			<div class="feed-card-engagement-title">${escapeHtmlFeedCardText(payload.title || "Update")}</div>
		</div>
	`;
	return card;
}

function buildFeedTipCard(item) {
	const card = document.createElement("div");
	card.className = "feed-card feed-card-tip";
	const title = item.title || "Tip";
	const message = item.message || "";
	const cta = item.cta || "Explore";
	const rawCta = (item.ctaRoute || "/explore").trim();
	const ctaRoute = rawCta.startsWith("/help") ? getHelpHref(rawCta) : rawCta;
	const isExternal = ctaRoute.startsWith("http://") || ctaRoute.startsWith("https://");
	const openInNewTab = isExternal && (isHelpHref(ctaRoute) || item.ctaTarget === "_blank" || item.ctaRoute?.startsWith("http"));
	const targetAttr = openInNewTab ? ' target="_blank" rel="noopener noreferrer"' : "";
	card.innerHTML = html`
		<div class="feed-card-tip-inner">
			<div class="feed-card-tip-title">${title}</div>
			<div class="feed-card-tip-message">${message}</div>
			<a class="route-empty-button feed-card-tip-cta" href="${ctaRoute}"${targetAttr} data-tip-cta>${cta}</a>
		</div>
	`;
	const ctaEl = card.querySelector("[data-tip-cta]");
	if (ctaEl) {
		ctaEl.addEventListener("click", (e) => {
			e.preventDefault();
			if (isExternal && ctaEl.getAttribute("target") === "_blank") {
				window.open(ctaRoute, "_blank", "noopener,noreferrer");
			} else {
				window.location.href = ctaRoute;
			}
		});
	}

	const tipInner = card.querySelector(".feed-card-tip-inner");
	if (tipInner && typeof IntersectionObserver !== "undefined") {
		const observer = new IntersectionObserver(
			(entries) => {
				const entry = entries[0];
				if (entry?.isIntersecting) {
					card.classList.add("feed-card-tip-in-view");
					observer.disconnect();
				}
			},
			{ threshold: 0.25, rootMargin: "0px 0px -40px 0px" }
		);
		observer.observe(tipInner);
	}

	return card;
}

function buildFeedBlogPostCard(item) {
	const card = document.createElement("div");
	card.className = "feed-card feed-card-blog";
	const slug = typeof item.slug === "string" ? item.slug.trim() : "";
	const href = slug ? buildBlogPostPublicPath(slug, BLOG_CAMPAIGN_INTERNAL) : "/blog";
	const rawTitle = item.title || "Blog post";
	const safeTitle = String(rawTitle)
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;");
	const plainSummary = String(item.summary || "")
		.replace(/<[^>]*>/g, " ")
		.replace(/\s+/g, " ")
		.trim();
	const truncated =
		plainSummary.length > 220 ? `${plainSummary.slice(0, 217).trim()}…` : plainSummary;
	const safeSummary = truncated
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;");
	const authorUserName = typeof item.author_user_name === "string" ? item.author_user_name.trim() : "";
	const emailPrefix =
		typeof item.author === "string" && item.author.includes("@")
			? item.author.split("@")[0]
			: "";
	const handleForLabel = authorUserName ? `@${authorUserName}` : emailPrefix ? `@${emailPrefix}` : "";
	const initialSource = authorUserName || emailPrefix || "user";
	const avatarUrl = avatarMod.normalizeAvatarUrl(item.author_avatar_url);
	const avatarInitial = initialSource.replace(/^@/, "").trim().charAt(0).toUpperCase() || "?";
	const authorUserId = item.user_id != null ? Number(item.user_id) : null;
	const colorSeed = authorUserName || emailPrefix || String(authorUserId || "") || "blog";
	const avatarColor = getAvatarColor(colorSeed);
	const relativeTime = formatRelativeTime(item.created_at) || "recently";
	const profileHref = buildProfilePath({ userName: authorUserName, userId: authorUserId });
	const isFounder = item.author_plan === "founder";
	const avatarFace = avatarMod.avatarPendingFaceHtml(avatarUrl, avatarInitial, { imgClass: 'feed-card-avatar-img' });
	const avatarBlock = isFounder
		? html`
          <div class="avatar-with-founder-flair avatar-with-founder-flair--sm">
            <div class="founder-flair-avatar-ring">
              <div class="founder-flair-avatar-inner" style="background: ${avatarColor};" aria-hidden="true">
                ${avatarFace}
              </div>
            </div>
          </div>
        `
		: html`
          <div class="feed-card-avatar feed-card-blog-avatar-chip" style="--feed-card-avatar-bg: ${avatarColor};" aria-hidden="true">
	            ${avatarFace}
          </div>
        `;
	const safeHandleForHtml = handleForLabel
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;");
	const handleLinkInner =
		isFounder && handleForLabel
			? html`<span class="founder-name">${safeHandleForHtml}</span>`
			: safeHandleForHtml;
	const metaLine =
		handleForLabel && profileHref
			? html`<a class="feed-card-blog-meta-link" href="${profileHref}" data-profile-link>${handleLinkInner}</a><span class="feed-card-blog-meta-sep" aria-hidden="true"> · </span><span>${relativeTime}</span>`
			: handleForLabel
				? html`<span>${handleLinkInner}</span><span class="feed-card-blog-meta-sep" aria-hidden="true"> · </span><span>${relativeTime}</span>`
				: html`<span>${relativeTime}</span>`;
	card.innerHTML = html`
		<div class="feed-card-blog-inner">
			<div class="feed-card-blog-kicker">Blog</div>
			<a href="${href}" class="feed-card-blog-card-title">${safeTitle}</a>
			${safeSummary ? html`<div class="feed-card-blog-message">${safeSummary}</div>` : ""}
			<div class="feed-card-blog-meta-row">
				${profileHref ? html`<a class="feed-card-blog-avatar-slot user-link user-avatar-link" href="${profileHref}" data-profile-link aria-label="View profile">${avatarBlock}</a>` : html`<span class="feed-card-blog-avatar-slot">${avatarBlock}</span>`}
				<div class="feed-card-blog-meta-text" title="${formatDateTime(item.created_at)}">${metaLine}</div>
			</div>
			<a class="route-empty-button feed-card-blog-cta" href="${href}">Read post</a>
		</div>
	`;
	const blogInner = card.querySelector(".feed-card-blog-inner");
	if (blogInner && typeof IntersectionObserver !== "undefined") {
		const observer = new IntersectionObserver(
			(entries) => {
				const entry = entries[0];
				if (entry?.isIntersecting) {
					card.classList.add("feed-card-blog-in-view");
					observer.disconnect();
				}
			},
			{ threshold: 0.25, rootMargin: "0px 0px -40px 0px" }
		);
		observer.observe(blogInner);
	}
	return card;
}

/**
 * @param {HTMLElement} imageWrap - `.feed-card-image`
 */
function appendCreationsBulkOverlayToFeedCardImage(imageWrap) {
	if (!(imageWrap instanceof HTMLElement) || imageWrap.querySelector('[data-creations-bulk-overlay]')) return;
	const overlay = document.createElement('div');
	overlay.className = 'creations-card-bulk-overlay';
	overlay.setAttribute('data-creations-bulk-overlay', '');
	overlay.setAttribute('aria-hidden', 'true');
	const cb = document.createElement('input');
	cb.type = 'checkbox';
	cb.className = 'creations-card-bulk-checkbox';
	cb.setAttribute('data-creations-bulk-checkbox', '');
	cb.setAttribute('aria-label', 'Select creation');
	overlay.appendChild(cb);
	imageWrap.appendChild(overlay);
}

/**
 * @param {HTMLElement} card
 * @param {object} item
 * @param {boolean} preferThumbnail
 */
function stampChatCreationsBulkDatasetOnFeedCard(card, item, preferThumbnail) {
	const rawId = item?.created_image_id ?? item?.id;
	const idNum = rawId != null ? Number(rawId) : NaN;
	if (!(card instanceof HTMLElement) || !Number.isFinite(idNum) || idNum <= 0) return;
	card.dataset.imageId = String(idNum);
	const isPublished = item.published === true || item.published === 1;
	card.dataset.published = isPublished ? '1' : '0';
	const statusRaw = item?.status;
	const status = typeof statusRaw === 'string' ? statusRaw.trim().toLowerCase() : '';
	card.dataset.creationStatus = status;
	const mediaTypeRaw = item?.media_type;
	const mediaType = typeof mediaTypeRaw === 'string' ? mediaTypeRaw.trim().toLowerCase() : 'image';
	card.dataset.mediaType = mediaType || 'image';
	const parsedMeta = parseFeedItemMeta(item);
	const isGroupCreation = parsedMeta?.group?.kind === 'group_creations';
	card.dataset.groupCreation = isGroupCreation ? '1' : '0';
	const groupSourceCount = Array.isArray(parsedMeta?.group?.source_creations)
		? parsedMeta.group.source_creations.length
		: 0;
	if (isGroupCreation && groupSourceCount > 0) card.dataset.groupSourceCount = String(groupSourceCount);
	const imageUrlRaw = feedItemCardImageUrl(item, preferThumbnail);
	card.dataset.imageUrl = typeof imageUrlRaw === 'string' ? imageUrlRaw.trim() : '';
	const fullImageUrlRaw = feedItemCardOriginalImageUrl(item);
	card.dataset.imageUrlFull = typeof fullImageUrlRaw === 'string' ? fullImageUrlRaw.trim() : '';
	const seedCommentCount = Number(item?.comment_count);
	if (
		item?.comment_count != null &&
		item?.comment_count !== '' &&
		Number.isFinite(seedCommentCount) &&
		seedCommentCount >= 0
	) {
		card.dataset.commentCount = String(seedCommentCount);
	}
}

function buildFeedCreationCard(
	item,
	itemIndex,
	setupFeedVideo,
	hideFeedCardMetadata = false,
	preferThumbnail = false,
	creationsBulkChrome = false,
	resolveCreationCardHref = null,
	performCreationNavigation = null,
	enableComposerDragSource = false,
	performShellNavigation = null,
	hidePublishedBadge = false
) {
	const card = document.createElement("div");
	card.__creationRecord = item;
	card.dataset.published = item.published === true || item.published === 1 ? "1" : "0";
	if (hidePublishedBadge) card.dataset.hidePublishedBadge = "1";
	const mediaType = typeof item.media_type === "string" ? item.media_type : "image";
	const isVideo = mediaType === "video" && typeof item.video_url === "string" && item.video_url;

	const parsedMeta = parseFeedItemMeta(item);
	card.dataset.mediaType = typeof mediaType === "string" && mediaType.trim() ? mediaType.trim().toLowerCase() : "image";
	const seedUserId = Number(item?.user_id);
	if (Number.isFinite(seedUserId) && seedUserId > 0) card.dataset.userId = String(seedUserId);
	const seedCommentCount = Number(item?.comment_count);
	if (
		item?.comment_count != null &&
		item?.comment_count !== '' &&
		Number.isFinite(seedCommentCount) &&
		seedCommentCount >= 0
	) {
		card.dataset.commentCount = String(seedCommentCount);
	}
	if (item?.editorial_pin === true) card.dataset.editorialPin = "1";
	if (item?.editorial_pin_show_metadata === false) card.dataset.editorialPinShowMetadata = "0";
	const importProvider =
		parsedMeta?.import && typeof parsedMeta.import.provider === "string"
			? parsedMeta.import.provider.trim().toLowerCase()
			: "";
	if (importProvider) card.dataset.importProvider = importProvider;
	const coverSource =
		parsedMeta && typeof parsedMeta.cover_source === 'string' ? parsedMeta.cover_source.trim().toLowerCase() : '';
	if (coverSource) card.dataset.coverSource = coverSource;
	const isGroupCreationCard = parsedMeta?.group?.kind === 'group_creations' || parsedMeta?.group?.kind === 'group_v2';
	card.dataset.groupCreation = isGroupCreationCard ? '1' : '0';
	const groupSourceCount = Array.isArray(parsedMeta?.group?.source_creations)
		? parsedMeta.group.source_creations.length
		: 0;
	if (isGroupCreationCard && groupSourceCount > 0) card.dataset.groupSourceCount = String(groupSourceCount);
	const isChallengeEntry = creationMetaHasChallengeSubmission(parsedMeta);
	// Any challenge annotation (entry, active feed pin, organizer hero/results/vote media) locks the creation.
	const isChallengeLocked =
		typeof creationMetaHasChallengeAnnotation === 'function'
			? creationMetaHasChallengeAnnotation(parsedMeta)
			: isChallengeEntry;
	card.dataset.inChallenge = isChallengeLocked ? '1' : '0';
	// The challenge "entry pending" blur/badge only applies to unpublished entries whose challenge
	// is still active. Published items (e.g. anything in the main feed) never show it; NSFW blur is separate.
	// Audio/Suno covers are not spoilery submission art — keep them visible with the music badge.
	const isPublishedEntry = item.published === true || item.published === 1;
	const challengeEnded = item.challenge_ended === true;
	const challengeThumbnailBlur =
		isChallengeEntry &&
		!isPublishedEntry &&
		!challengeEnded &&
		!item.nsfw &&
		mediaType !== 'audio';
	const challengeBlurClass = challengeThumbnailBlur ? ' feed-card-image--challenge-pending' : '';
	const challengeBlurOverlay = challengeThumbnailBlur
		? html`<span class="route-media-challenge-blur-overlay" aria-hidden="true"></span>${challengeEnteredBadgeHtml()}`
		: '';

	if (item.created_image_id) {
		card.setAttribute('data-creation-id', String(item.created_image_id));
		const stRaw = item?.status;
		const st =
			stRaw == null || stRaw === ''
				? ''
				: typeof stRaw === 'string'
					? stRaw.trim().toLowerCase()
					: String(stRaw).trim().toLowerCase();
		if (st === 'creating' || st === 'pending' || st === 'queued' || st === 'processing' || st === 'running') {
			card.setAttribute('data-creation-status', st);
			const place = creationLinePlace(parsedMeta);
			if (place) card.setAttribute('data-line-place', String(place));
			else card.removeAttribute('data-line-place');
		} else {
			card.removeAttribute('data-creation-status');
			card.removeAttribute('data-line-place');
		}
	} else if (isFeedCreationImageProcessing(item) && item.id != null && item.id !== '') {
		card.setAttribute('data-creation-id', String(item.id));
		const stRaw = item?.status;
		const st =
			typeof stRaw === 'string' ? stRaw.trim().toLowerCase() : 'creating';
		card.setAttribute('data-creation-status', st || 'creating');
		const place = creationLinePlace(parsedMeta);
		if (place) card.setAttribute('data-line-place', String(place));
		else card.removeAttribute('data-line-place');
	}

	if (hideFeedCardMetadata) {
		card.className =
			item.editorial_pin === true && item.editorial_pin_extra_spacing !== false
				? "feed-card feed-card--image-only feed-card--editorial-pin"
				: "feed-card feed-card--image-only";
		const isPublished = item.published === true || item.published === 1;
		const publishedOverlay = isPublished && !hidePublishedBadge ? publishedBadgeHtml() : '';
		const isGroupCreation = parsedMeta?.group?.kind === 'group_creations';
		const groupOverlay = isGroupCreation ? groupCreationBadgeHtml(item) : '';
		const musicOverlay = feedCardAudioBadgeHtml(mediaType, item);
		const videoImportOverlay =
			mediaType === 'video' &&
			!isVideo &&
			String(parsedMeta?.import?.provider || '').toLowerCase() === 'youtube'
				? videoImportBadgeHtml()
				: '';
		const mediaTypeOverlay = musicOverlay || videoImportOverlay;
		const challengeLockedOverlay =
			isChallengeLocked && !challengeThumbnailBlur ? challengeLockedBadgeHtml() : '';
		const bulkOverlayBlock =
			creationsBulkChrome
				? html`
			<div class="creations-card-bulk-overlay" data-creations-bulk-overlay aria-hidden="true">
				<input type="checkbox" class="creations-card-bulk-checkbox" data-creations-bulk-checkbox aria-label="Select creation" />
			</div>`
				: '';
		card.innerHTML = html`
      <div class="feed-card-image${feedCardNsfwClass(item)}${isVideo ? ' feed-card-image-video' : ''}${challengeBlurClass}">
        <img class="feed-card-img" alt="${item.title || 'Creation'}" loading="lazy" decoding="async">
        ${publishedOverlay}
        ${groupOverlay}
        ${mediaTypeOverlay}
        ${challengeLockedOverlay}
        ${isVideo ? html`<video class="feed-card-video" playsinline muted></video>` : ''}
        ${challengeBlurOverlay}
        ${bulkOverlayBlock}
      </div>
    `;
		if (creationsBulkChrome || enableComposerDragSource) {
			stampChatCreationsBulkDatasetOnFeedCard(card, item, preferThumbnail);
		}
		finishFeedCreationCardMediaAndClick(
			card,
			item,
			itemIndex,
			setupFeedVideo,
			isVideo,
			preferThumbnail,
			creationsBulkChrome,
			resolveCreationCardHref,
			performCreationNavigation,
			enableComposerDragSource
		);
		{ const disposeBeacon = attachFeedImpressionBeacon(card, item); const previousDispose = card.__disposeFeedCard; card.__disposeFeedCard = () => { previousDispose?.(); disposeBeacon?.(); }; }
		return card;
	}

	if (item.editorial_pin === true && item.editorial_pin_extra_spacing !== false) {
		card.className = "feed-card feed-card--editorial-pin";
	} else {
		card.className = "feed-card";
	}

	const author = item.author || "Anonymous";
	const authorUserName = typeof item.author_user_name === "string" ? item.author_user_name.trim() : "";
	const authorDisplayName = typeof item.author_display_name === "string" ? item.author_display_name.trim() : "";
	const emailPrefix = typeof item.author === "string" && item.author.includes("@")
		? item.author.split("@")[0]
		: author;
	const handle = (authorUserName || emailPrefix || author)
		.toLowerCase()
		.slice(0, 48) || "user";
	const displayName = authorDisplayName || authorUserName || emailPrefix || author;
	const avatarUrl = avatarMod.normalizeAvatarUrl(item.author_avatar_url);
	const avatarInitial = displayName.trim().charAt(0).toUpperCase() || "?";
	const authorUserId = item.user_id != null ? Number(item.user_id) : null;
	const colorSeed = authorUserName || emailPrefix || String(authorUserId || '') || displayName;
	const avatarColor = getAvatarColor(colorSeed);
	const relativeTime = formatRelativeTime(item.created_at) || "recently";
	const { text: title, untitled: missingTitle } = creationTitleDisplay(item);
	const titleUntitled = missingTitle || title.trim().toLowerCase() === 'untitled';
	const profileHref = buildProfilePath({ userName: authorUserName, userId: authorUserId });
	const isFounder = item.author_plan === "founder";
	const avatarFace = avatarMod.avatarPendingFaceHtml(avatarUrl, avatarInitial, { imgClass: 'feed-card-avatar-img' });
	const avatarBlock = isFounder
		? html`
          <div class="avatar-with-founder-flair avatar-with-founder-flair--md">
            <div class="founder-flair-avatar-ring">
              <div class="founder-flair-avatar-inner" style="background: ${avatarColor};" aria-hidden="true">
                ${avatarFace}
              </div>
            </div>
          </div>
        `
		: html`
          <div class="feed-card-avatar" style="--feed-card-avatar-bg: ${avatarColor};" aria-hidden="true">
	            ${avatarFace}
          </div>
        `;

	card.innerHTML = html`
      <div class="feed-card-image${feedCardNsfwClass(item)}${isVideo ? ' feed-card-image-video' : ''}${challengeBlurClass}">
        <img class="feed-card-img" alt="${item.title || 'Feed image'}" loading="lazy" decoding="async">
        ${isVideo ? html`<video class="feed-card-video" playsinline muted></video>` : ''}
        ${feedCardAudioBadgeHtml(mediaType, item)}
        ${
					mediaType === 'video' &&
					!isVideo &&
					String(parsedMeta?.import?.provider || '').toLowerCase() === 'youtube'
						? videoImportBadgeHtml()
						: ''
				}
        ${challengeBlurOverlay}
      </div>
      <div class="feed-card-footer-grid">
        ${profileHref ? html`
          <a class="user-link user-avatar-link" href="${profileHref}" data-profile-link aria-label="View ${author} profile">
            ${avatarBlock}
          </a>
        ` : html`
          <div>
            ${avatarBlock}
          </div>
        `}
        <div class="feed-card-content">
          <div class="feed-card-title${titleUntitled ? ' feed-card-title--untitled' : ''}">${title}</div>
          <div class="feed-card-metadata" title="${formatDateTime(item.created_at)}">
            ${profileHref
			? html`<a class="user-link" href="${profileHref}" data-profile-link>${isFounder ? html`<span class="founder-name">@${handle}</span>` : html`@${handle}`}</a>`
			: html`${isFounder ? html`<span class="founder-name">@${handle}</span>` : html`@${handle}`}`} • ${relativeTime}
          </div>
        </div>
      </div>
      <div class="feed-card-actions">
        <div class="feed-card-actions-left">
          ${item.created_image_id ? html`
            <button class="feed-card-action" type="button" data-details-button aria-label="Details">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="10"></circle>
                <path d="M12 8v8"></path>
                <path d="M12 6h.01"></path>
              </svg>
              <span>Details</span>
            </button>
          ` : ``}
          ${profileHref ? html`
            <button class="feed-card-action" type="button" data-creator-button aria-label="Creator">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
                <circle cx="12" cy="7" r="4"></circle>
              </svg>
              <span>Creator</span>
            </button>
          ` : ``}
        </div>
        <div class="feed-card-actions-right">
          <button class="feed-card-action" type="button" aria-label="Comment" data-comment-button>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
              <path d="M21 15a4 4 0 0 1-4 4H8l-5 5V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4z"></path>
            </svg>
            <span class="feed-card-action-count" data-comment-count>${item.comment_count ?? 0}</span>
          </button>
          <button class="feed-card-action" type="button" aria-label="Like" data-like-button>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
              <path d="M20.8 4.6a5 5 0 0 0-7.1 0L12 6.3l-1.7-1.7a5 5 0 1 0-7.1 7.1l1.7 1.7L12 21l7.1-7.6 1.7-1.7a5 5 0 0 0 0-7.1z"></path>
            </svg>
            <span class="feed-card-action-count" data-like-count>${item.like_count ?? 0}</span>
          </button>
          <button class="feed-card-action feed-card-action-more" type="button" aria-label="More" data-more-button data-item-id="${item.created_image_id || item.id}">
            <svg viewBox="0 0 24 24" fill="currentColor">
              <circle cx="12" cy="5" r="1.6"></circle>
              <circle cx="12" cy="12" r="1.6"></circle>
              <circle cx="12" cy="19" r="1.6"></circle>
            </svg>
          </button>
          <div class="feed-card-menu" data-feed-menu hidden>
            ${item.feed_why ? `<button class="feed-card-menu-item" type="button" data-feed-why>Why am I seeing this?</button>` : ''}
            <button class="feed-card-menu-item" type="button" data-hide-item>Hide from my feed</button>
          </div>
        </div>
      </div>
    `;

	const likeButton = card.querySelector('button[data-like-button]');
	if (likeButton) {
		initLikeButton(likeButton, item);
	}

	const commentButton = card.querySelector('button[data-comment-button]');
	if (commentButton && item.created_image_id) {
		applyWhoTooltipAttr(commentButton, item.commented_by);
		if (commentButton.hasAttribute('data-tooltip')) {
			commentButton.setAttribute('data-who-longpress', '1');
		}
		commentButton.addEventListener('click', (e) => {
			e.preventDefault();
			e.stopPropagation();
			const href = `/creations/${item.created_image_id}#comments`;
			if (typeof performCreationNavigation === 'function') {
				performCreationNavigation(href, e);
			} else {
				window.location.href = href;
			}
		});
	}

	const tooltipLifetime = new window.AbortController();
	setupWhoTooltips(card, { signal: tooltipLifetime.signal });
	card.__disposeFeedCard = () => { tooltipLifetime.abort(); card.querySelectorAll('.feed-card-image').forEach(image => getFeedGroupVideoPlayer(image)?.teardown()); };

	const detailsButton = card.querySelector('button[data-details-button]');
	if (detailsButton && item.created_image_id) {
		detailsButton.addEventListener('click', (e) => {
			e.preventDefault();
			e.stopPropagation();
			const selectedId = Number(card.dataset.selectedGroupSourceId);
			const href = `/creations/${item.created_image_id}${Number.isFinite(selectedId) && selectedId > 0 ? `?source_id=${encodeURIComponent(selectedId)}` : ''}`;
			if (typeof performCreationNavigation === 'function') {
				performCreationNavigation(href, e);
			} else {
				window.location.href = href;
			}
		});
	}

	const creatorButton = card.querySelector('button[data-creator-button]');
	if (creatorButton && profileHref) {
		creatorButton.addEventListener('click', (e) => {
			e.preventDefault();
			e.stopPropagation();
			if (typeof performShellNavigation === 'function') performShellNavigation(profileHref, e);
			else window.location.href = profileHref;
		});
	}

	// Setup more menu button
	const moreButton = card.querySelector('button[data-more-button]');
	const menu = card.querySelector('[data-feed-menu]');
	const hideButton = card.querySelector('button[data-hide-item]');
	const whyButton = card.querySelector('button[data-feed-why]');
	const itemId = item.created_image_id || item.id;

	if (whyButton && item.feed_why) {
		whyButton.addEventListener('click', (e) => {
			e.preventDefault();
			e.stopPropagation();
			menu.hidden = true;
			openFeedWhyModal(item.feed_why, { signal: tooltipLifetime.signal });
		});
	}

	if (moreButton && menu && hideButton && itemId) {
		let menuTimer;
		const previousDispose = card.__disposeFeedCard;
		card.__disposeFeedCard = () => { previousDispose?.(); clearTimeout(menuTimer); document.removeEventListener('click', closeMenu); };
		// Close any open menus when clicking outside
		const closeMenu = (e) => {
			if (!menu.contains(e.target) && !moreButton.contains(e.target)) {
				menu.hidden = true;
				document.removeEventListener('click', closeMenu);
			}
		};

		moreButton.addEventListener('click', (e) => {
			e.preventDefault();
			e.stopPropagation();

			// Close other open menus first
			document.querySelectorAll('[data-feed-menu]').forEach(m => {
				if (m !== menu) m.hidden = true;
			});

			// Toggle this menu
			const isVisible = !menu.hidden;
			menu.hidden = isVisible;

			if (!isVisible) {
				menuTimer = setTimeout(() => {
					if (card.isConnected) document.addEventListener('click', closeMenu);
				}, 0);
			} else {
				document.removeEventListener('click', closeMenu);
			}
		});

		hideButton.addEventListener('click', (e) => {
			e.preventDefault();
			e.stopPropagation();

			// Add to hidden items
			addHiddenFeedItem(String(itemId));

			// Hide the card
			card.hidden = true;

			// Close menu
			menu.hidden = true;
			document.removeEventListener('click', closeMenu);
		});
	}

	if (creationsBulkChrome || enableComposerDragSource) {
		if (creationsBulkChrome) {
			const imageWrap = card.querySelector('.feed-card-image');
			appendCreationsBulkOverlayToFeedCardImage(imageWrap);
		}
		stampChatCreationsBulkDatasetOnFeedCard(card, item, preferThumbnail);
	}

	finishFeedCreationCardMediaAndClick(
		card,
		item,
		itemIndex,
		setupFeedVideo,
		isVideo,
		preferThumbnail,
		creationsBulkChrome,
		resolveCreationCardHref,
		performCreationNavigation,
		enableComposerDragSource
	);
	{ const disposeBeacon = attachFeedImpressionBeacon(card, item); const previousDispose = card.__disposeFeedCard; card.__disposeFeedCard = () => { previousDispose?.(); disposeBeacon?.(); }; }
	return card;
}

/**
 * @param {HTMLElement} card
 * @param {boolean} creationsBulkChrome
 * @param {EventTarget | null} target
 * @returns {boolean}
 */
function shouldIgnoreFeedCardCreationNavTarget(card, creationsBulkChrome, target) {
	if (!(target instanceof Node)) return true;
	if (creationsBulkChrome && /** @type {Element} */ (target).closest?.('[data-creations-bulk-overlay]')) {
		return true;
	}
	if (/** @type {Element} */ (target).closest?.('[data-profile-link]')) return true;
	if (/** @type {Element} */ (target).closest?.('.feed-card-group-nav')) return true;
	if (/** @type {Element} */ (target).closest?.('.feed-card-menu') || /** @type {Element} */ (target).closest?.('[data-feed-menu]')) {
		return true;
	}
	const actionsRow = card.querySelector('.feed-card-actions');
	if (actionsRow && actionsRow.contains(target)) return true;
	return false;
}

function isMobileFeedCardTapFallbackEnabled() {
	try {
		if (window.matchMedia('(max-width: 768px)').matches) return true;
		return window.matchMedia('(pointer: coarse)').matches;
	} catch {
		return false;
	}
}

/**
 * iOS/Android sometimes omit `click` after a quick tap on feed tiles; pointerup fallback dedupes with click.
 * @param {HTMLElement} card
 * @param {boolean} creationsBulkChrome
 * @param {(ev: Event) => void} navigate
 */
function bindMobileFeedCardCreationTapFallback(card, creationsBulkChrome, navigate) {
	if (!isMobileFeedCardTapFallbackEnabled()) return;
	let clickHandled = false;
	const markClickHandled = () => {
		clickHandled = true;
		window.setTimeout(() => {
			clickHandled = false;
		}, 450);
	};
	card.addEventListener('click', markClickHandled, true);
	card.addEventListener(
		'pointerup',
		(e) => {
			if (e.pointerType === 'mouse') return;
			if (clickHandled) return;
			if (card.hasAttribute('data-creations-bulk-long-press')) return;
			if (shouldIgnoreFeedCardCreationNavTarget(card, creationsBulkChrome, e.target)) return;
			window.requestAnimationFrame(() => {
				if (clickHandled) return;
				navigate(e);
			});
		},
		{ passive: true }
	);
}

/**
 * @param {boolean} isVideo
 * @param {boolean} preferThumbnail
 * @param {boolean} creationsBulkChrome
 * @param {null | ((item: object) => string | undefined)} resolveCreationCardHref
 * @param {null | ((href: string, ev: MouseEvent) => void)} performCreationNavigation
 */
function finishFeedCreationCardMediaAndClick(
	card,
	item,
	itemIndex,
	setupFeedVideo,
	isVideo,
	preferThumbnail = false,
	creationsBulkChrome = false,
	resolveCreationCardHref = null,
	performCreationNavigation = null,
	enableComposerDragSource = false
) {
	const imageEl = card.querySelector('.feed-card-img');
	const imageContainer = card.querySelector('.feed-card-image');
	const displayUrl = feedItemCardImageUrl(item, preferThumbnail);
	const videoUrl = typeof item.video_url === 'string' ? item.video_url.trim() : '';
	const processing = isFeedCreationImageProcessing(item);
	const moderated = item?.is_moderated_error === true;

	if (imageEl && imageContainer) {
		if (processing) {
			applyFeedCardCreationProcessingState(imageContainer, imageEl);
		} else if (applyFeedAudioWaveformCover(imageContainer, imageEl, item)) {
			// Waveform cover — skip image load for placeholder / missing audio art.
		} else {
			const canShowVideo = isVideo && Boolean(videoUrl);
			const hasGroupCarousel = !isVideo && setupFeedCardGroupCarousel(imageContainer, item, { preferThumbnail });
			if (!displayUrl && !canShowVideo && !hasGroupCarousel) {
				markFeedCardImageUnavailable(imageContainer, imageEl, {
					state: moderated ? 'moderated' : 'missing',
					moderated
				});
			} else if (displayUrl && !hasGroupCarousel) {
				attachFeedCardImage(imageEl, imageContainer, item, itemIndex, preferThumbnail);
				if (!isVideo && !hasGroupCarousel) {
					setupFeedCardGroupCarousel(imageContainer, item, { preferThumbnail });
				}
			} else if (hasGroupCarousel) {
				teardownFeedCardCreationProcessingUi(imageContainer);
				imageEl?.removeAttribute?.('src');
				imageEl?.removeAttribute?.('data-feed-image-url');
				imageEl?.classList?.remove?.('is-feed-media-concealed');
				imageContainer.classList.remove('loading', 'error', 'feed-card-image-error-moderated');
				imageContainer.removeAttribute('data-feed-img-state');
				imageContainer.removeAttribute('role');
				imageContainer.removeAttribute('aria-label');
				const modIcon = imageContainer.querySelector('.route-media-error-moderated-icon');
				if (modIcon) modIcon.remove();
				imageContainer.classList.add('loaded');
			}
		}
	}

	// Auto-play looping preview for video feed items when in view.
	if (isVideo && !processing) {
		const groupVideoSlides = getFeedItemGroupVideoSlides(item);
		if (groupVideoSlides.length > 1 && imageContainer && !nsfwShouldBlur(item)) {
			const player = setupFeedCardGroupVideoPlaylist(imageContainer, item);
			if (player && typeof setupFeedVideo === 'function') {
				setupFeedVideo(imageContainer);
			}
		} else {
			const videoEl = card.querySelector('.feed-card-video');
			if (videoEl) {
				primeMediaElementForAudioLeveling(videoEl);
				videoEl.removeAttribute('poster');
				videoEl.muted = true;
				videoEl.playsInline = true;
				videoEl.loop = true;
				videoEl.setAttribute('playsinline', '');
				videoEl.setAttribute('muted', '');
				videoEl.setAttribute('loop', '');
				if (nsfwShouldBlur(item)) {
					videoEl.removeAttribute('src');
					delete videoEl.dataset.feedVideoSrc;
				} else {
					rememberFeedDoomVideo(item);
					videoEl.dataset.feedVideoSrc = item.video_url;
					if (typeof setupFeedVideo === 'function') setupFeedVideo(videoEl);
				}
			}
		}
	} else if (isVideo && processing) {
		const videoEl = card.querySelector('.feed-card-video');
		if (videoEl instanceof HTMLVideoElement) {
			videoEl.removeAttribute('poster');
			videoEl.removeAttribute('src');
			delete videoEl.dataset.feedVideoSrc;
		}
	}

	if (item.created_image_id) {
		// Make the entire card clickable except the actions row (including when preview URL is missing)
		card.classList.add('feed-card--nav');

		const navigateFeedCardToCreation = (e) => {
			if (creationsBulkChrome && card.closest('.is-bulk-mode')) return;
			if (creationsBulkChrome && e.target?.closest?.('[data-creations-bulk-overlay]')) {
				return;
			}
			// Allow profile links to navigate without triggering card click
			const profileLink = e.target?.closest?.('[data-profile-link]');
			if (profileLink) return;

			// Don't navigate if clicking on actions row or its children
			const actionsRow = card.querySelector('.feed-card-actions');
			if (actionsRow && actionsRow.contains(e.target)) {
				return;
			}
			let href = `/creations/${item.created_image_id}`;
			if (typeof resolveCreationCardHref === 'function') {
				try {
					const alt = resolveCreationCardHref(item);
					if (typeof alt === 'string' && alt.trim()) href = alt.trim();
				} catch {
					// keep default href
				}
			}
			const selectedId = Number(card.dataset.selectedGroupSourceId);
			if (Number.isFinite(selectedId) && selectedId > 0 && /^\/creations\/\d+(?:[?#]|$)/.test(href)) {
				const target = new URL(href, window.location.origin);
				target.searchParams.set('source_id', String(selectedId));
				href = `${target.pathname}${target.search}${target.hash}`;
			}
			if (typeof performCreationNavigation === 'function') {
				recordFeedImpressionOnClick(item);
				performCreationNavigation(href, e);
			} else {
				recordFeedImpressionOnClick(item);
				window.location.href = href;
			}
		};

		// Add click handler to the card
		card.addEventListener('click', navigateFeedCardToCreation);
		bindMobileFeedCardCreationTapFallback(card, creationsBulkChrome, navigateFeedCardToCreation);

		// Prevent actions row from triggering card click
		const actionsRow = card.querySelector('.feed-card-actions');
		if (actionsRow) {
			actionsRow.addEventListener('click', (e) => {
				e.stopPropagation();
			});
		}
	}

	if (enableComposerDragSource) {
		attachFeedCardCreationDragSource(card);
	}
}

/**
 * @param {object} item
 * @param {number} itemIndex
 * @param {{
 *   setupFeedVideo?: (videoEl: HTMLVideoElement) => void,
 *   hideFeedCardMetadata?: boolean,
 *   preferThumbnail?: boolean,
 *   creationsBulkChrome?: boolean,
 *   resolveCreationCardHref?: (item: object) => string | undefined,
 *   performCreationNavigation?: (href: string, ev: MouseEvent) => void,
 *   performShellNavigation?: (href: string, ev: MouseEvent) => void,
 *   enableComposerDragSource?: boolean,
 * }} [options]
 */
export function createFeedItemCard(item, itemIndex, options = {}) {
	const setupFeedVideo = options.setupFeedVideo;
	const hideFeedCardMetadata =
		options.hideFeedCardMetadata === true || item.editorial_pin_show_metadata === false;
	const preferThumbnail = options.preferThumbnail === true;
	const creationsBulkChrome = options.creationsBulkChrome === true;
	const resolveCreationCardHref =
		typeof options.resolveCreationCardHref === 'function' ? options.resolveCreationCardHref : null;
	const performCreationNavigation =
		typeof options.performCreationNavigation === 'function' ? options.performCreationNavigation : null;
	const performShellNavigation =
		typeof options.performShellNavigation === 'function' ? options.performShellNavigation : null;
	const enableComposerDragSource = options.enableComposerDragSource === true;
	if (item.type === "tip") {
		return buildFeedTipCard(item);
	}
	if (item.type === "blog_post") {
		return buildFeedBlogPostCard(item);
	}
	if (item.type === "engagement") {
		return buildEngagementFeedCard(item, performShellNavigation);
	}
	const card = buildFeedCreationCard(
		item,
		itemIndex,
		setupFeedVideo,
		hideFeedCardMetadata,
		preferThumbnail,
		creationsBulkChrome,
		resolveCreationCardHref,
		performCreationNavigation,
		enableComposerDragSource,
		performShellNavigation,
		options.hidePublishedBadge === true
	);
	if (options.inlineActions === true) {
		card.querySelector('.feed-card-actions-left')?.remove();
		const actions = card.querySelector('.feed-card-actions');
		const footer = card.querySelector('.feed-card-footer-grid');
		if (actions && footer) {
			footer.classList.add('feed-card-footer-grid--inline-actions');
			footer.append(actions);
		}
	}
	if (options.nsfwIcon === true) {
		const media = card.querySelector('.feed-card-image.nsfw');
		if (media) {
			if (nsfwShouldBlur(item) && !media.classList.contains('nsfw-revealed')) {
				const badge = document.createElement('span');
				badge.className = 'feed-card-nsfw-badge';
				badge.setAttribute('role', 'img');
				badge.setAttribute('aria-label', 'NSFW');
				badge.innerHTML = iconMarkup('eyeHidden');
				media.append(badge);
			}
			if (parseFeedItemMeta(item)?.group?.kind === 'group_creations') {
				media.classList.add('feed-card-image--nsfw-group');
				if (!media.querySelector('.creation-group-badge')) {
					media.insertAdjacentHTML('beforeend', groupCreationBadgeHtml(item));
				}
			}
		}
	}
	return card;
}

/**
 * Chat spotlight strip is visually loud; stored titles are often ALL CAPS while list cards
 * look calmer. Same API field as `.feed-card-title` — this only adjusts overlay display when
 * the string is overwhelmingly uppercase (leaves mixed-case titles untouched).
 * @param {string} raw
 * @returns {string}
 */
export function softenShoutingFeedTitleForSpotlight(raw) {
	if (typeof raw !== "string") return "";
	const s = raw.trim();
	if (!s) return "";
	let letterCount = 0;
	let upperLetterCount = 0;
	for (let i = 0; i < s.length; i++) {
		const c = s[i];
		const lower = c.toLowerCase();
		const upper = c.toUpperCase();
		if (lower !== upper) {
			letterCount++;
			if (c === upper) upperLetterCount++;
		}
	}
	if (letterCount < 4 || upperLetterCount / letterCount < 0.75) return s;

	return s.replace(/[A-Za-z\u00C0-\u024F]+/g, (word) => {
		if (word.length <= 2 && word === word.toUpperCase()) return word;
		if (/^[IVXLCDM]+$/i.test(word)) return word;
		return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
	});
}

/**
 * Single spotlight tile: poster/thumbnail only — no `<video>` (chat #feed mobile 2×2 strip).
 * @param {object} item
 * @param {number} itemIndex
 * @param {{ resolveSpotlightHref?: (item: object) => string | undefined, performSpotlightNavigation?: (href: string, ev: MouseEvent) => void }} [options]
 * @returns {HTMLDivElement}
 */
export function createFeedSpotlightVideoTile(item, itemIndex, options = {}) {
	const wrap = document.createElement("div");
	wrap.className = "chat-feed-mobile-spotlight-cell";

	const creationId = item?.created_image_id ?? item?.id;
	let href = creationId != null ? `/creations/${creationId}` : "#";
	if (typeof options.resolveSpotlightHref === "function") {
		try {
			const alt = options.resolveSpotlightHref(item);
			if (typeof alt === "string" && alt.trim()) href = alt.trim();
		} catch {
			// keep default href
		}
	}
	const titleRaw = typeof item.title === "string" ? item.title.trim() : "";
	const titleDisplay = softenShoutingFeedTitleForSpotlight(titleRaw);
	const showTitle = Boolean(titleDisplay) && titleDisplay.toLowerCase() !== "untitled";

	const mediaType = typeof item.media_type === "string" ? item.media_type : "image";
	const videoUrl = typeof item.video_url === "string" ? item.video_url.trim() : "";
	const isVideo = mediaType === "video" && Boolean(videoUrl);

	const inner = document.createElement("div");
	inner.className = "chat-feed-mobile-spotlight-cell-inner";

	const hit = document.createElement("a");
	hit.className = "chat-feed-mobile-spotlight-cell-hit";
	hit.href = href;
	hit.setAttribute("aria-label", showTitle ? `Open creation: ${titleDisplay}` : "Open creation");
	if (typeof options.performSpotlightNavigation === "function") {
		hit.addEventListener("click", (ev) => {
			ev.preventDefault();
			const h = hit.getAttribute("href");
			if (!h || h === "#") return;
			rememberFeedDoomVideo(item);
			options.performSpotlightNavigation(h, ev, item);
		});
	}

	const imageContainer = document.createElement("div");
	imageContainer.className = `feed-card-image chat-feed-mobile-spotlight-cell-media${feedCardNsfwClass(item)}`;

	const img = document.createElement("img");
	img.className = "feed-card-img";
	img.alt = "";
	img.decoding = "async";

	imageContainer.appendChild(img);
	if (itemIsNsfw(item) && nsfwShouldBlur(item)) {
		const badge = document.createElement('span');
		badge.className = 'feed-card-nsfw-badge';
		badge.setAttribute('role', 'img');
		badge.setAttribute('aria-label', 'NSFW');
		badge.innerHTML = iconMarkup('eyeHidden');
		imageContainer.append(badge);
	}
	if (showTitle) {
		const overlay = document.createElement("div");
		overlay.className = "chat-feed-mobile-spotlight-overlay";
		overlay.setAttribute("aria-hidden", "true");
		const stack = document.createElement("div");
		stack.className = "chat-feed-mobile-spotlight-overlay-stack";
		const titleEl = document.createElement("p");
		titleEl.className = "image-overlay-text chat-feed-mobile-spotlight-overlay-title";
		titleEl.textContent = titleDisplay;
		stack.appendChild(titleEl);
		overlay.appendChild(stack);
		imageContainer.appendChild(overlay);
	}
	hit.appendChild(imageContainer);

	const moreBtn = document.createElement("button");
	moreBtn.type = "button";
	moreBtn.className = "chat-feed-mobile-spotlight-more";
	moreBtn.setAttribute("aria-label", "More options");
	moreBtn.innerHTML =
		'<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="1.6"></circle><circle cx="12" cy="12" r="1.6"></circle><circle cx="12" cy="19" r="1.6"></circle></svg>';
	moreBtn.addEventListener("click", (e) => {
		e.preventDefault();
		e.stopPropagation();
	});

	inner.appendChild(hit);
	inner.appendChild(moreBtn);
	wrap.appendChild(inner);

	const displayUrl = feedItemCardImageUrl(item, false);
	const processing = isFeedCreationImageProcessing(item);
	const moderated = item?.is_moderated_error === true;

	if (isFeedRowVideoCreation(item)) rememberFeedDoomVideo(item);
	if (!isFeedRowVideoCreation(item)) {
		markFeedCardImageUnavailable(imageContainer, img, {
			state: moderated ? "moderated" : "missing",
			moderated
		});
		return wrap;
	}

	if (img && imageContainer) {
		if (processing) {
			applyFeedCardCreationProcessingState(imageContainer, img);
		} else {
			const hasGroupCarousel = !isVideo && setupFeedCardGroupCarousel(imageContainer, item);
			if (hasGroupCarousel) {
				teardownFeedCardCreationProcessingUi(imageContainer);
				img?.removeAttribute?.("src");
				img?.removeAttribute?.("data-feed-image-url");
				img?.classList?.remove?.("is-feed-media-concealed");
				imageContainer.classList.remove("loading", "error", "feed-card-image-error-moderated");
				imageContainer.removeAttribute("data-feed-img-state");
				imageContainer.removeAttribute("aria-label");
				imageContainer.removeAttribute("role");
				const modIcon = imageContainer.querySelector(".route-media-error-moderated-icon");
				if (modIcon) modIcon.remove();
				imageContainer.classList.add("loaded");
			} else if (!displayUrl) {
				markFeedCardImageUnavailable(imageContainer, img, {
					state: moderated ? "moderated" : "missing",
					moderated
				});
			} else {
				attachFeedCardImage(img, imageContainer, item, itemIndex, false);
				if (!isVideo) {
					setupFeedCardGroupCarousel(imageContainer, item);
				}
			}
		}
	}

	return wrap;
}
