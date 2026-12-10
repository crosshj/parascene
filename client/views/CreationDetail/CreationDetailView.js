import template from './CreationDetailView.html';
import { iconMarkup } from '../../components/Icon/Icon.js';
import { isNewUserCreation, isWelcomeLockVisible } from '../../../shared/newUserCreation.js';
import { signedInViewerId } from '../../shared/creationBadges.js';
import { challengeEntryBannerModel, listEnteredChallenges } from '../../../shared/challengeSubmitMeta.js';
import { pendingOriginStep } from '../../shared/originGate.js';
import { isGroupHeroBlurred, watchGroupNavigation } from './groupNavigation.js';
import { applyInitialDetailHeroLayout, releaseDetailHeroLayout } from './heroLayout.js';
import { creationLikeSpinnerHtml, setCreationLikeLoading } from '../../shared/creationLoadingChrome.js';
import './CreationDetailView.css';
import * as hostedAudioPlayerMod from '../../shared/hostedAudioPlayer.js';
import { sunoCardTitleQuery } from '../../shared/audioCoverWaveform.js';
import * as creationGpuWaitMod from '../../shared/creationGpuWait.js';
import { applyGpuBid, confirmGpuOccupancyIfNeeded } from '../../shared/gpuOccupancy.js';
import { announceCreationChange, registerCreationDetailRefreshHandler } from '../../shared/creationDetailRuntime.js';
import * as datetimeBundledMod from '../../shared/datetime.js';
import * as apiBundledMod from '../../shared/api.js';
import * as iconsBundledMod from '../../icons/svg-strings.js';
import * as nsfwBundledMod from '../../shared/nsfwView.js';
import { itemIsNsfw, nsfwMediaUrl, nsfwShouldBlur, readNsfwPolicy } from '../../shared/nsfwPolicy.js';
import { creationCardMarkup, createCreationMediaLoader } from '../../shared/creationGrid.js';
import * as triggeredSuggestBundledMod from '../../shared/triggeredSuggest.js';
import * as likesBundledMod from '../../shared/likes.js';
import * as aspectRatioBundledMod from '../../shared/aspectRatio.js';
import * as avatarBundledMod from '../../shared/avatar.js';
import * as commentsBundledMod from '../../shared/comments.js';
import { creationDetailDependencies } from './dependencies.js';
import * as creationCommentsThreadBundledMod from '../../shared/creationCommentsThread.js';
import * as queueFromFrameBundledMod from '../../shared/queueFromFrameModal.js';
import * as shareAudioBundledMod from '../../shared/shareAudioModal.js';
import * as adjustImageBundledMod from '../../shared/adjustImageModal.js';
import * as creationDetailSeedBundledMod from '../../shared/creationDetailSeed.js';
import * as mutateQueueSyncBundledMod from '../../shared/mutateQueueSync.js';
import { advancedCreatePaneEnabled, openAdvancedCreatePane, presentCreateQueue } from '../../components/AdvancedCreate/open.js';
import { setCreateEditorMode } from '../../shared/createPageRuntime.js';
import { loadAdvancedConfig } from '../../components/AdvancedCreate/config.js';
import { formFromCreation } from '../../components/AdvancedCreate/fromCreation.js';
import * as sequentialVideoPlayerBundledMod from '../../shared/sequentialVideoPlayer.js';
import * as postedCreationAccessBundledMod from '../../shared/postedCreationAccess.js';
import * as challengeSubmitContextBundledMod from '../../shared/challengeSubmitContext.js';
import * as saveVideoFirstFramePosterBundledMod from '../../shared/saveVideoFirstFramePoster.js';
import { detailHeroStillUrl, isDisplayableImageUrl } from '../../shared/videoFirstFramePoster.js';
import { lorasUsedFromArgs } from '../../shared.js';
import * as challengeSubmitPickerBundledMod from '../../shared/challengeSubmitPicker.js';

let formatDateTime;
let formatRelativeTime;
let enableLikeButtons;
let getCreationLikeCount;
let initLikeButton;
let fetchJsonWithStatusDeduped;
let invalidateAppCaches;
let getAvatarColor;
let fetchCreatedImageActivity;
let postCreatedImageComment;
let toggleCommentReaction;
let deleteCreatedImageComment;
let updateCreatedImageComment;
let processUserText;
let hydrateUserTextLinks;
let hydrateRichUserTextEmbeds;
let attachAutoGrowTextarea;
let attachMentionSuggest;
let isTriggeredSuggestPopupOpen;
let addPageUsers;
let clearPageUsers;
let textsSameWithinTolerance;
let buildProfilePath;
let getNsfwObscure;
let NSFW_VIEW_BODY_CLASS;
let addToMutateQueue;
let loadMutateQueue;
let removeFromMutateQueueByImageUrl;
let openQueueFromFrameModal;
let showToast;
let creditIcon;
let eyeHiddenIcon;
let shareIcon;
let sparkleIcon;
let recycleIcon;
let audioClipMusicIcon;
let pictureIcon;
let sendIcon;
let plusIcon;
let REACTION_ORDER;
let REACTION_ICONS;
let smileIcon;
let replyTurnIcon;
let plainTextReplyPreview;
let renderEmptyState;
let renderEmptyLoading;
let renderEmptyError;
let skeletonLine;
let skeletonCircle;
let skeletonPill;
let renderCommentAvatarHtml;
let uploadImageFile;
let createReplyIndicatorElement;
let applyHeroAspectLayoutToElement;
let getLandscapeOutpaintEligibility;
let canSetVideoPosterFromFirstFrame;
let videoHeroDimensionsFromCreation;
let openShareAudioModal;
let openAdjustImageModal;
let creationMetaHasActiveChallengeFeedPin;
let creationMetaHasChallengeOrganizerRef;
let creationMetaHasChallengeResultsOrganizerRef;
let creationMetaHasChallengeAnnotation;
let challengeOrganizerRefRoleLabel;
let listChallengeOrganizerRefsFromMeta;
let creationNeedsAudioWaveformCover;
let creationMediaType;
let audioCoverWaveformHtml;
let mountAudioCoverWaveform;
let removeAudioCoverWaveform;

/** Set true locally when debugging creation-detail page load timing in the console. */
const CREATION_DETAIL_LOG_PAGE_LOAD_TIMING = false;

/** Viewer followed these user ids this session (optimistic; survives loadCreation re-renders). */
const sessionFollowedUserIds = new Set();

function markCreatorFollowedInSession(userId) {
	const id = Number(userId);
	if (Number.isFinite(id) && id > 0) sessionFollowedUserIds.add(id);
}

function sessionViewerFollowsCreator(creatorId, apiViewerFollows) {
	const id = Number(creatorId);
	if (Number.isFinite(id) && id > 0 && sessionFollowedUserIds.has(id)) return true;
	return Boolean(apiViewerFollows);
}

function invalidateCreatorProfileCache(userId) {
	const id = Number(userId);
	if (!Number.isFinite(id) || id <= 0) return;
	if (typeof invalidateAppCaches === 'function') {
		invalidateAppCaches({ urls: [`/api/users/${id}/profile`] });
	}
}

const {
	creationGpuWaitMarkup,
	creationLinePlace,
	creationCanRecheckAfterTimeout,
	creationCanCheckProviderStatus,
	isCreationFinishTimedOut,
	isCreationTimedOutDisplay,
	isCreationGpuInFlight,
} = creationGpuWaitMod;

const hostedAudioPlayerModP = Promise.resolve(hostedAudioPlayerMod);

function isCreationDetailEmbed() {
	return window.__ps_creation_detail_embed === true;
}

let activeCreationDetailId = null;
let activeCreationDetailSeed = null;
let activeCreationDetailNavigate = null;
let activeCreateProvider = null;
const creationDetailDocumentListeners = [];
let creationDetailMoreMenuAbort = null;

function clearCreationDetailMoreMenuPosition(menu) {
	if (!(menu instanceof HTMLElement)) return;
	menu.style.position = '';
	menu.style.top = '';
	menu.style.right = '';
	menu.style.bottom = '';
	menu.style.left = '';
}

function releaseCreationDetailMoreMenu() {
	creationDetailMoreMenuAbort?.abort();
	creationDetailMoreMenuAbort = null;
	const menu = document.querySelector('[data-creation-more-menu]');
	if (!(menu instanceof HTMLElement)) return;
	menu.setAttribute('aria-hidden', 'true');
	clearCreationDetailMoreMenuPosition(menu);
}

function addCreationDetailDocumentListener(type, listener, options) {
	creationDetailDocumentListeners.push([type, listener, options]);
}

addCreationDetailDocumentListener('nsfw-preference-changed', () => {
	detailNsfwRevealed = false;
	applyCreationDetailNsfwMedia?.();
});
addCreationDetailDocumentListener('nsfw-detail-reveal', () => {
	detailNsfwRevealed = true;
	revealCreationDetailGroupThumbs();
	applyCreationDetailNsfwMedia?.();
});

async function refreshAfterMutation(_reason, options = {}) {
	apiBundledMod.invalidateAppCaches({
		tags: ['creations', 'feed', 'explore'],
		urls: ['/api/create/images'],
	});
	document.dispatchEvent(new CustomEvent('creation-detail:mutation', {
		detail: { reason: _reason, ...options },
	}));
	if (options.skipContentRefresh !== true) {
		await loadCreation();
	}
}

function navigateCreationDetail(href) {
	const raw = String(href || '').trim();
	if (!raw || raw.startsWith('#')) return;
	if (activeCreationDetailNavigate) {
		activeCreationDetailNavigate(raw);
		return;
	}
	window.location.assign(raw);
}

function shellOut(href) {
	navigateCreationDetail(href);
}

function creationDetailHostModalIsOpen(host) {
	if (!(host instanceof HTMLElement)) return false;
	if (host.shadowRoot?.querySelector('.open')) return true;
	const dialog = host.querySelector('dialog');
	if (dialog instanceof HTMLDialogElement && dialog.open) return true;
	const overlay = host.querySelector(
		'.modal-overlay, .publish-modal-overlay, [data-overlay], [data-tip-creator-modal], [data-publish-modal]'
	);
	return overlay instanceof HTMLElement && overlay.classList.contains('open');
}

/**
 * @param {Element | null | undefined} el
 * @returns {boolean}
 */
function isCreationDetailEscapeLayerOpen(el) {
	if (!(el instanceof HTMLElement) || el.hidden) return false;
	if (el.classList.contains('open')) return true;
	return el.getAttribute('aria-hidden') === 'false';
}

/** True when Escape should close a page-local layer instead of dismissing the overlay. */
function creationDetailPageHasOpenEscapeTarget() {
	if (document.querySelector('.chat-inline-image-lightbox')) return true;
	if (document.querySelector('.chat-hashtag-nav-overlay')) return true;
	if (document.querySelector('.comment-attach-popover')) return true;

	if (isCreationDetailEscapeLayerOpen(document.querySelector('[data-lineage-modal]'))) return true;
	if (isCreationDetailEscapeLayerOpen(document.querySelector('[data-set-avatar-modal]'))) return true;
	if (isCreationDetailEscapeLayerOpen(document.querySelector('[data-adjust-image-modal]'))) return true;
	if (isCreationDetailEscapeLayerOpen(document.querySelector('[data-queue-from-frame-modal]'))) {
		return true;
	}
	if (isCreationDetailEscapeLayerOpen(document.querySelector('[data-challenge-submit-modal]'))) {
		return true;
	}
	if (isCreationDetailEscapeLayerOpen(document.querySelector('[data-organizer-assign-modal]'))) {
		return true;
	}
	if (isCreationDetailEscapeLayerOpen(document.querySelector('.comment-sticker-modal-overlay'))) {
		return true;
	}

	const moreMenu = document.querySelector('[data-creation-more-menu]');
	if (moreMenu instanceof HTMLElement && moreMenu.getAttribute('aria-hidden') === 'false') {
		return true;
	}

	for (const dialog of document.querySelectorAll('dialog')) {
		if (dialog instanceof HTMLDialogElement && dialog.open) return true;
	}

	if (document.querySelector('.comment-sticker-modal-overlay[aria-hidden="false"]')) return true;

	for (const tag of [
		'app-modal-profile',
		'app-modal-credits',
		'app-modal-notifications',
		'app-modal-publish',
		'app-modal-creation-details',
		'app-modal-share',
		'app-modal-tip-creator',
	]) {
		if (creationDetailHostModalIsOpen(document.querySelector(tag))) return true;
	}

	return false;
}

function getAssetVersionParam() {
	const meta = document.querySelector('meta[name="asset-version"]');
	return meta?.getAttribute('content')?.trim() || '';
}

function getImportQuery(version) {
	return version && typeof version === 'string' ? `?v=${encodeURIComponent(version)}` : '';
}

/** @type {object | null} */
let creationDetailInlineLightboxMod = null;
/** @type {Function | null} */
let safeMediaPlay = null;

async function hydrateCreationDetailAudioClips(root) {
	if (!root) return;
	const wraps = root.querySelectorAll('[data-creation-detail-audio-clip]');
	await Promise.all(
		[...wraps].map(async (wrap) => {
			const clipId = Number(wrap.getAttribute('data-clip-id'));
			if (!Number.isFinite(clipId) || clipId <= 0) return;
			const thumbEl = wrap.querySelector('[data-audio-clip-thumb]');
			const sourceLink = wrap.querySelector('[data-audio-clip-source-link]');
			const needThumb = !thumbEl?.querySelector('img');
			const needSource = sourceLink instanceof HTMLAnchorElement && sourceLink.hidden;
			if (!needThumb && !needSource) return;
			try {
				const res = await fetch(`/api/audio-clips/${encodeURIComponent(clipId)}`, {
					credentials: 'include'
				});
				if (!res.ok) return;
				const data = await res.json().catch(() => ({}));
				const clip = data?.clip;
				if (!clip) return;
				if (needThumb && thumbEl) {
					const thumbUrl = typeof clip.thumb_url === 'string' ? clip.thumb_url.trim() : '';
					if (thumbUrl) {
						const safeUrl = thumbUrl
							.replace(/&/g, '&amp;')
							.replace(/"/g, '&quot;')
							.replace(/</g, '&lt;');
						thumbEl.innerHTML = `<img class="audio-clip-field-chip-thumb-img" src="${safeUrl}" alt="" loading="lazy" decoding="async" />`;
					}
				}
				if (needSource && sourceLink instanceof HTMLAnchorElement) {
					const sourceId = Number(clip.source_created_image_id);
					if (Number.isFinite(sourceId) && sourceId > 0) {
						sourceLink.href = `/creations/${encodeURIComponent(sourceId)}`;
						sourceLink.hidden = false;
					}
				}
			} catch {
				// ignore hydration errors
			}
		})
	);
}

const datetimeMod = datetimeBundledMod;
const likesMod = likesBundledMod;
const apiMod = apiBundledMod;
const avatarMod = avatarBundledMod;
const commentsMod = commentsBundledMod;
const replyUiMod = creationDetailDependencies.replyIndicatorUi;
const userTextMod = creationDetailDependencies.userText;
const lightboxMod = creationDetailDependencies.chatInlineImageLightbox;
const safeMediaPlayMod = creationDetailDependencies.safeMediaPlay;
const autogrowMod = creationDetailDependencies.autogrow;
const suggestMod = triggeredSuggestBundledMod;
const textCompareMod = creationDetailDependencies.textCompare;
const profileLinksMod = creationDetailDependencies.profileLinks;
const nsfwMod = nsfwBundledMod;
const mutateQueueMod = creationDetailDependencies.mutateQueue;
const toastMod = creationDetailDependencies.toast;
const iconsMod = iconsBundledMod;
const replyPreviewMod = creationDetailDependencies.plainTextReplyPreview;
const emptyStateMod = creationDetailDependencies.emptyState;
const skeletonMod = creationDetailDependencies.skeleton;
const challengeMetaMod = creationDetailDependencies.challengeSubmitMeta;
const organizerRefMod = creationDetailDependencies.challengeOrganizerRefMeta;
const commentItemMod = creationDetailDependencies.commentItem;
const createSubmitMod = creationDetailDependencies.createSubmit;
const aspectRatioMod = aspectRatioBundledMod;
const audioCoverWaveformMod = creationDetailDependencies.audioCoverWaveform;

		formatDateTime = datetimeMod.formatDateTime;
		formatRelativeTime = datetimeMod.formatRelativeTime;

		enableLikeButtons = likesMod.enableLikeButtons;
		getCreationLikeCount = likesMod.getCreationLikeCount;
		initLikeButton = likesMod.initLikeButton;

		fetchJsonWithStatusDeduped = apiMod.fetchJsonWithStatusDeduped;
		invalidateAppCaches = apiMod.invalidateAppCaches;

		getAvatarColor = avatarMod.getAvatarColor;

		fetchCreatedImageActivity = commentsMod.fetchCreatedImageActivity;
		postCreatedImageComment = commentsMod.postCreatedImageComment;
		toggleCommentReaction = commentsMod.toggleCommentReaction;
		deleteCreatedImageComment = commentsMod.deleteCreatedImageComment;
		updateCreatedImageComment = commentsMod.updateCreatedImageComment;

		createReplyIndicatorElement = replyUiMod.createReplyIndicatorElement;

		processUserText = userTextMod.processUserText;
		hydrateUserTextLinks = userTextMod.hydrateUserTextLinks;
		hydrateRichUserTextEmbeds = userTextMod.hydrateRichUserTextEmbeds;

		creationDetailInlineLightboxMod = lightboxMod;

		safeMediaPlay = safeMediaPlayMod.safeMediaPlay;

		attachAutoGrowTextarea = autogrowMod.attachAutoGrowTextarea;

		attachMentionSuggest = suggestMod.attachMentionSuggest;
		isTriggeredSuggestPopupOpen = suggestMod.isTriggeredSuggestPopupOpen;
		addPageUsers = suggestMod.addPageUsers;
		clearPageUsers = suggestMod.clearPageUsers;

		textsSameWithinTolerance = textCompareMod.textsSameWithinTolerance;

		buildProfilePath = profileLinksMod.buildProfilePath;

		getNsfwObscure = nsfwMod.getNsfwObscure;
		NSFW_VIEW_BODY_CLASS = nsfwMod.NSFW_VIEW_BODY_CLASS;

		addToMutateQueue = mutateQueueMod.addToMutateQueue;
		loadMutateQueue = mutateQueueMod.loadMutateQueue;
		removeFromMutateQueueByImageUrl = mutateQueueMod.removeFromMutateQueueByImageUrl;

		showToast = toastMod.showToast;

		creditIcon = iconsMod.creditIcon;
		eyeHiddenIcon = iconsMod.eyeHiddenIcon;
		shareIcon = iconsMod.shareIcon;
		sparkleIcon = iconsMod.sparkleIcon;
		recycleIcon = iconsMod.recycleIcon;
		audioClipMusicIcon = iconsMod.audioClipMusicIcon;
		pictureIcon = iconsMod.pictureIcon;
		sendIcon = iconsMod.sendIcon;
		plusIcon = iconsMod.plusIcon;
		REACTION_ORDER = iconsMod.REACTION_ORDER;
		REACTION_ICONS = iconsMod.REACTION_ICONS;
		smileIcon = iconsMod.smileIcon;
		replyTurnIcon = iconsMod.replyTurnIcon;

		plainTextReplyPreview = replyPreviewMod.plainTextReplyPreview;

		renderEmptyState = emptyStateMod.renderEmptyState;
		renderEmptyLoading = emptyStateMod.renderEmptyLoading;
		renderEmptyError = emptyStateMod.renderEmptyError;

		skeletonLine = skeletonMod.skeletonLine;
		skeletonCircle = skeletonMod.skeletonCircle;
		skeletonPill = skeletonMod.skeletonPill;

		creationMetaHasActiveChallengeFeedPin = challengeMetaMod.creationMetaHasActiveChallengeFeedPin;
		creationMetaHasChallengeAnnotation = challengeMetaMod.creationMetaHasChallengeAnnotation;

		creationMetaHasChallengeOrganizerRef = organizerRefMod.creationMetaHasChallengeOrganizerRef;
		creationMetaHasChallengeResultsOrganizerRef = organizerRefMod.creationMetaHasChallengeResultsOrganizerRef;
		challengeOrganizerRefRoleLabel = organizerRefMod.challengeOrganizerRefRoleLabel;
		listChallengeOrganizerRefsFromMeta = organizerRefMod.listChallengeOrganizerRefsFromMeta;

		renderCommentAvatarHtml = commentItemMod.renderCommentAvatarHtml;

		uploadImageFile = createSubmitMod.uploadImageFile;

		applyHeroAspectLayoutToElement = aspectRatioMod.applyHeroAspectLayoutToElement;
		getLandscapeOutpaintEligibility = aspectRatioMod.getLandscapeOutpaintEligibility;
		canSetVideoPosterFromFirstFrame = aspectRatioMod.canSetVideoPosterFromFirstFrame;
		videoHeroDimensionsFromCreation = aspectRatioMod.videoHeroDimensionsFromCreation;

		creationNeedsAudioWaveformCover = audioCoverWaveformMod.creationNeedsAudioWaveformCover;
		creationMediaType = audioCoverWaveformMod.creationMediaType;
		audioCoverWaveformHtml = audioCoverWaveformMod.audioCoverWaveformHtml;
		mountAudioCoverWaveform = audioCoverWaveformMod.mountAudioCoverWaveform;
	removeAudioCoverWaveform = audioCoverWaveformMod.removeAudioCoverWaveform;
	openQueueFromFrameModal = queueFromFrameBundledMod.openQueueFromFrameModal;
	openShareAudioModal = shareAudioBundledMod.openShareAudioModal;
	openAdjustImageModal = adjustImageBundledMod.openAdjustImageModal;

const html = String.raw;

const CREATION_COMMENTS_LIST_SKELETON_HTML = `<div class="creation-comments-loading" role="status" aria-live="polite" aria-busy="true">
	<div class="creation-comments-skeleton-row">
		<div class="skeleton skeleton-circle"></div>
		<div class="creation-comments-skeleton-body">
			<div class="skeleton skeleton-line skeleton-line--short"></div>
			<div class="skeleton skeleton-line skeleton-line--medium"></div>
			<div class="skeleton skeleton-line skeleton-line--max72"></div>
		</div>
	</div>
	<div class="creation-comments-skeleton-row">
		<div class="skeleton skeleton-circle"></div>
		<div class="creation-comments-skeleton-body">
			<div class="skeleton skeleton-line skeleton-line--medium"></div>
			<div class="skeleton skeleton-line skeleton-line--short"></div>
			<div class="skeleton skeleton-line skeleton-line--max58"></div>
		</div>
	</div>
	<div class="creation-comments-skeleton-row">
		<div class="skeleton skeleton-circle"></div>
		<div class="creation-comments-skeleton-body">
			<div class="skeleton skeleton-line skeleton-line--short"></div>
			<div class="skeleton skeleton-line"></div>
			<div class="skeleton skeleton-line skeleton-line--medium"></div>
		</div>
	</div>
</div>`;

const CREATION_COMMENTS_TOOLBAR_HTML = `<div class="comments-toolbar">
	<h3 class="comments-heading"><span data-comment-count>Comments</span></h3>
	<div class="comments-sort">
		<label class="comments-sort-label" for="comments-sort-pending">Sort by</label>
		<select class="comments-sort-select" id="comments-sort-pending" data-comments-sort disabled>
			<option value="asc">Oldest</option>
			<option value="desc">Most recent</option>
		</select>
	</div>
</div>`;

/** Static skeleton for detail content and SSR first paint. */
const CREATION_DETAIL_CONTENT_SKELETON_HTML = `<div class="creation-detail-skeleton" role="status" aria-label="Loading creation" aria-busy="true">
	<div class="creation-detail-title-row">
		<div class="skeleton skeleton-line skeleton-line--title"></div>
	</div>
	<div class="creation-detail-action-strip">
		<div class="creation-detail-action-strip-scroll">
			<div class="creation-detail-action-strip-avatar"><span class="skeleton skeleton-circle skeleton-circle--40" aria-hidden="true"></span></div>
			<div class="creation-detail-action-strip-creator-info">
				<div class="skeleton skeleton-line skeleton-line--px96 skeleton-line--gap-sm"></div>
				<div class="skeleton skeleton-line skeleton-line--px72"></div>
			</div>
			<span class="skeleton skeleton-pill skeleton-pill--w72" aria-hidden="true"></span>
			<span class="skeleton skeleton-pill skeleton-pill--w64" aria-hidden="true"></span>
			<span class="skeleton skeleton-pill skeleton-pill--w88" aria-hidden="true"></span>
			<span class="skeleton skeleton-circle skeleton-circle--34" aria-hidden="true"></span>
		</div>
	</div>
	<div class="creation-detail-skeleton-description" aria-hidden="true">
		<span class="skeleton skeleton-line skeleton-line--block skeleton-line--gap-md"></span>
		<span class="skeleton skeleton-line skeleton-line--block skeleton-line--gap-lg skeleton-line--w95"></span>
	</div>
</div>`;

const CREATION_DETAIL_COMMENTS_SKELETON_HTML = `<div class="creation-detail-skeleton creation-detail-skeleton--pending" data-creation-detail-pending-skeleton aria-label="Loading comments" aria-busy="true">
	<div data-creation-comments-host>
	<div class="comment-input" data-comment-input-skeleton>
		<div class="comment-avatar"><span class="skeleton skeleton-circle" aria-hidden="true"></span></div>
		<div class="comment-input-body">
			<span class="skeleton skeleton-line skeleton-line--block skeleton-line--input"></span>
		</div>
	</div>
	<div class="creation-detail-comments-section" data-comments-section>
	${CREATION_COMMENTS_TOOLBAR_HTML}
	<div class="comment-list" data-comment-list>${CREATION_COMMENTS_LIST_SKELETON_HTML}</div>
	</div>
	</div>
</div>`;

function notifyCreationDetailEmbedReady() {
	// Creation detail is mounted natively by the layout; no iframe handshake is needed.
}

function creationDetailStripChildKey(el) {
	if (!(el instanceof Element)) return '';
	if (el.classList.contains('creation-detail-action-strip-avatar')) return 'avatar';
	if (el.classList.contains('creation-detail-action-strip-creator-info')) return 'creator';
	if (el.hasAttribute('data-follow-button')) return 'follow';
	if (el.hasAttribute('data-like-button')) return 'like';
	if (el.hasAttribute('data-publish-btn')) return 'publish';
	if (el.hasAttribute('data-mutate-btn')) return 'mutate';
	if (el.hasAttribute('data-share-btn')) return 'share';
	if (el.hasAttribute('data-edit-btn')) return 'edit';
	if (el.hasAttribute('data-unpublish-btn')) return 'unpublish';
	if (el.hasAttribute('data-retry-btn')) return 'retry';
	if (el.hasAttribute('data-check-again-btn')) return 'check-again';
	if (el.hasAttribute('data-more-info-btn')) return 'more-info';
	if (el.hasAttribute('data-tip-creator-button')) return 'tip';
	if (el.hasAttribute('data-delete-btn')) {
		return el.hasAttribute('data-permanent-delete') ? 'perm-delete' : 'delete';
	}
	if (el.hasAttribute('data-creation-more-btn')) return 'more';
	if (el.classList.contains('creation-detail-action-strip-scroll-spacer')) return 'spacer';
	return '';
}

function patchCreationDetailStripChild(sticky, next) {
	if (!(sticky instanceof HTMLElement) || !(next instanceof HTMLElement)) return sticky;
	if (sticky.tagName !== next.tagName) {
		sticky.replaceWith(next);
		return next;
	}
	const key = creationDetailStripChildKey(sticky);
	if (key === 'creator') {
		const name = next.querySelector('.creation-detail-action-strip-creator-name');
		const followers = next.querySelector('.creation-detail-action-strip-creator-followers');
		const stickyName = sticky.querySelector('.creation-detail-action-strip-creator-name');
		const stickyFollowers = sticky.querySelector('.creation-detail-action-strip-creator-followers');
		if (stickyName instanceof HTMLElement && name instanceof HTMLElement && stickyName.textContent !== name.textContent) {
			stickyName.textContent = name.textContent;
		}
		if (
			stickyFollowers instanceof HTMLElement &&
			followers instanceof HTMLElement &&
			stickyFollowers.textContent !== followers.textContent
		) {
			stickyFollowers.textContent = followers.textContent;
		}
		return sticky;
	}
	if (key === 'like') {
		setCreationLikeLoading(sticky, next.classList.contains('is-like-loading'));
		sticky.classList.toggle('is-liked', next.classList.contains('is-liked'));
		const pressed = next.getAttribute('aria-pressed');
		if (pressed != null) sticky.setAttribute('aria-pressed', pressed);
		const count = next.querySelector('[data-like-count]');
		const stickyCount = sticky.querySelector('[data-like-count]');
		if (count && stickyCount && stickyCount.textContent !== count.textContent) {
			stickyCount.textContent = count.textContent;
		}
		return sticky;
	}
	if (key === 'avatar') {
		if (sticky instanceof HTMLAnchorElement && next instanceof HTMLAnchorElement) {
			const href = next.getAttribute('href');
			if (href && sticky.getAttribute('href') !== href) sticky.setAttribute('href', href);
			const label = next.getAttribute('aria-label');
			if (label) sticky.setAttribute('aria-label', label);
		}
		const nextImg = next.querySelector('img');
		const stickyImg = sticky.querySelector('img');
		if (nextImg instanceof HTMLImageElement && stickyImg instanceof HTMLImageElement) {
			const source = nextImg.getAttribute('data-avatar-src');
			if (source && stickyImg.getAttribute('data-avatar-src') !== source) {
				stickyImg.removeAttribute('src');
				stickyImg.setAttribute('data-avatar-src', source);
			}
		} else if (nextImg instanceof HTMLImageElement && !stickyImg) {
			sticky.replaceChildren(...next.childNodes);
		}
		return sticky;
	}
	if (sticky instanceof HTMLButtonElement && next instanceof HTMLButtonElement) {
		sticky.disabled = next.disabled;
		for (const attr of ['data-image-export-eligible', 'data-permanent-delete', 'data-follow-user-id']) {
			if (next.hasAttribute(attr)) sticky.setAttribute(attr, next.getAttribute(attr) || '');
			else sticky.removeAttribute(attr);
		}
	}
	return sticky;
}

function revealCreationDetailGroupThumbs() {
	if (!detailNsfwAllowsClear()) return;
	for (const wrap of document.querySelectorAll('.creation-detail-group-thumb-wrap.nsfw')) {
		if (!(wrap instanceof HTMLElement)) continue;
		wrap.classList.add('nsfw-revealed');
		const img = wrap.querySelector('img');
		if (!(img instanceof HTMLImageElement)) continue;
		const clear = nsfwMediaUrl(img.getAttribute('src') || '', lastCreationMeta || { nsfw: true }, {
			revealed: true,
			sourceVariant: 'original',
		});
		if (clear && img.getAttribute('src') !== clear) img.src = clear;
	}
}

function patchCreationDetailActionStrip(stickyStrip, nextStrip) {
	if (!(stickyStrip instanceof HTMLElement) || !(nextStrip instanceof HTMLElement)) return;
	stickyStrip.className = nextStrip.className;
	const stickyScroll = stickyStrip.querySelector('.creation-detail-action-strip-scroll') || stickyStrip;
	const nextScroll = nextStrip.querySelector('.creation-detail-action-strip-scroll') || nextStrip;
	const nextKids = Array.from(nextScroll.children);
	const stickyByKey = new Map();
	for (const el of Array.from(stickyScroll.children)) {
		const k = creationDetailStripChildKey(el);
		if (k && !stickyByKey.has(k)) stickyByKey.set(k, el);
	}
	const ordered = [];
	for (const nextEl of nextKids) {
		const k = creationDetailStripChildKey(nextEl);
		const existing = k ? stickyByKey.get(k) : null;
		if (existing) {
			ordered.push(patchCreationDetailStripChild(existing, nextEl));
			stickyByKey.delete(k);
		} else {
			ordered.push(nextEl);
		}
	}
	for (const leftover of stickyByKey.values()) leftover.remove();
	stickyScroll.replaceChildren(...ordered);
}

function patchCreationDetailGroupSlot(stickySlot, nextSlot) {
	if (!(stickySlot instanceof HTMLElement) || !(nextSlot instanceof HTMLElement)) return;
	const stickyWrap = stickySlot.querySelector('.creation-detail-group-thumb-wrap');
	const nextWrap = nextSlot.querySelector('.creation-detail-group-thumb-wrap');
	if (stickyWrap instanceof HTMLElement && nextWrap instanceof HTMLElement) {
		if (stickyWrap.className !== nextWrap.className) stickyWrap.className = nextWrap.className;
		if (detailNsfwRevealed || nextWrap.classList.contains('nsfw-revealed')) {
			stickyWrap.classList.add('nsfw-revealed');
		}
	}
	const stickyBtn = stickySlot.querySelector('.creation-detail-group-item');
	const nextBtn = nextSlot.querySelector('.creation-detail-group-item');
	if (!(stickyBtn instanceof HTMLElement) || !(nextBtn instanceof HTMLElement) || stickyBtn.tagName !== nextBtn.tagName) {
		stickySlot.replaceWith(nextSlot);
		return;
	}
	if (stickyBtn.className !== nextBtn.className) stickyBtn.className = nextBtn.className;
	const thumbId = nextBtn.getAttribute('data-group-source-thumb');
	if (thumbId) stickyBtn.setAttribute('data-group-source-thumb', thumbId);
	const aria = nextBtn.getAttribute('aria-label');
	if (aria) stickyBtn.setAttribute('aria-label', aria);
	const nextStatus = nextBtn.getAttribute('data-group-source-status');
	if (nextStatus) stickyBtn.setAttribute('data-group-source-status', nextStatus);
	else stickyBtn.removeAttribute('data-group-source-status');
	const stickyImg = stickyBtn.querySelector('img');
	const nextImg = nextBtn.querySelector('img');
	if (nextImg instanceof HTMLImageElement && stickyImg instanceof HTMLImageElement) {
		const nextAlt = nextImg.getAttribute('alt') || '';
		if (nextAlt && stickyImg.getAttribute('alt') !== nextAlt) stickyImg.setAttribute('alt', nextAlt);
		const nextSrc = nextImg.getAttribute('src') || '';
		const src = detailNsfwRevealed
			? nsfwMediaUrl(nextSrc || stickyImg.getAttribute('src'), lastCreationMeta || { nsfw: true }, { revealed: true, sourceVariant: 'original' })
			: nextSrc;
		if (src && stickyImg.getAttribute('src') !== src) stickyImg.src = src;
	} else if (nextImg instanceof HTMLImageElement && !stickyImg) {
		stickyBtn.replaceChildren(nextImg);
	} else if (nextStatus && stickyImg) {
		// Live render says this member is still generating; the sticky image is
		// a stale seed fallback (e.g. borrowed cover thumb). Live data wins.
		stickyBtn.replaceChildren(...nextBtn.childNodes);
	} else if (!nextImg && !stickyImg && stickyBtn.innerHTML !== nextBtn.innerHTML) {
		// GPU-wait overlay ↔ skeleton, or the wait label / place changed.
		stickyBtn.replaceChildren(...nextBtn.childNodes);
	}
	const host = stickyWrap instanceof HTMLElement ? stickyWrap : stickySlot;
	const stickyMove = host.querySelector('[data-group-move-left]');
	const nextMove = nextSlot.querySelector('[data-group-move-left]');
	if (nextMove instanceof HTMLElement && !stickyMove) {
		host.appendChild(nextMove);
	} else if (!nextMove && stickyMove instanceof HTMLElement) {
		stickyMove.remove();
	} else if (nextMove instanceof HTMLElement && stickyMove instanceof HTMLElement) {
		const moveId = nextMove.getAttribute('data-group-move-left');
		if (moveId) stickyMove.setAttribute('data-group-move-left', moveId);
	}
}

function patchCreationDetailGroupSection(sticky, next) {
	if (!(sticky instanceof HTMLElement) || !(next instanceof HTMLElement)) return;
	const stickySub = sticky.querySelector('.creation-detail-group-subtitle');
	const nextSub = next.querySelector('.creation-detail-group-subtitle');
	if (stickySub instanceof HTMLElement && nextSub instanceof HTMLElement) {
		if (stickySub.textContent !== nextSub.textContent) stickySub.textContent = nextSub.textContent;
	}
	const stickyGrid = sticky.querySelector('.creation-detail-group-grid');
	const nextGrid = next.querySelector('.creation-detail-group-grid');
	if (stickyGrid instanceof HTMLElement && nextGrid instanceof HTMLElement) {
		const stickySlots = Array.from(stickyGrid.children);
		const nextSlots = Array.from(nextGrid.children);
		const limit = Math.max(stickySlots.length, nextSlots.length);
		for (let i = 0; i < limit; i += 1) {
			const stickySlot = stickySlots[i];
			const nextSlot = nextSlots[i];
			if (stickySlot instanceof HTMLElement && nextSlot instanceof HTMLElement) {
				patchCreationDetailGroupSlot(stickySlot, nextSlot);
			} else if (nextSlot instanceof HTMLElement && !stickySlot) {
				stickyGrid.appendChild(nextSlot);
			} else if (stickySlot instanceof HTMLElement && !nextSlot) {
				stickySlot.remove();
			}
		}
	}
	const stickyActions = sticky.querySelector('.creation-detail-group-actions');
	const nextActions = next.querySelector('.creation-detail-group-actions');
	if (nextActions instanceof HTMLElement && !stickyActions) {
		sticky.appendChild(nextActions);
	} else if (!nextActions && stickyActions instanceof HTMLElement) {
		stickyActions.remove();
	} else if (nextActions instanceof HTMLElement && stickyActions instanceof HTMLElement) {
		const stickyUngroup = stickyActions.querySelector('[data-ungroup-btn]');
		const nextUngroup = nextActions.querySelector('[data-ungroup-btn]');
		if (nextUngroup instanceof HTMLElement && !stickyUngroup) {
			stickyActions.appendChild(nextUngroup);
		} else if (!nextUngroup && stickyUngroup instanceof HTMLElement) {
			stickyUngroup.remove();
		}
	}
}

function commitCreationDetailContentHtml(detailContent, nextHtml) {
	if (!(detailContent instanceof HTMLElement)) return;
	const stickyRow = detailContent.querySelector('.creation-detail-title-row');
	const stickyTitle = stickyRow?.querySelector('.creation-detail-title');
	const stickyText = stickyTitle?.textContent?.trim() || '';
	const stickyByline = detailContent.querySelector('.creation-detail-title-byline');
	const stickyComments = detailContent.querySelector('[data-creation-comments-host]');
	const stickyGroup = detailContent.querySelector('[data-group-creation-section]');
	const stickyStrip = detailContent.querySelector('.creation-detail-action-strip');
	const stickyMore = detailContent.querySelector('.creation-detail-more-menu');
	const stripIsSkeleton = Boolean(stickyStrip?.closest('.creation-detail-skeleton'));
	const keepTitle = stickyRow instanceof HTMLElement && Boolean(stickyText);
	const keepByline = stickyByline instanceof HTMLElement;
	const keepComments = stickyComments instanceof HTMLElement;
	const keepGroup = stickyGroup instanceof HTMLElement;
	const keepStrip = stickyStrip instanceof HTMLElement && !stripIsSkeleton;
	const keepMore = stickyMore instanceof HTMLElement && !stickyMore.closest('.creation-detail-skeleton');
	if (!keepTitle && !keepByline && !keepComments && !keepStrip && !keepGroup) {
		detailContent.innerHTML = nextHtml;
		return;
	}
	const tmp = document.createElement('div');
	tmp.innerHTML = nextHtml;
	if (keepTitle) {
		const nextRow = tmp.querySelector('.creation-detail-title-row');
		if (nextRow instanceof HTMLElement) {
			const nextNsfw = nextRow.querySelector('.creation-detail-nsfw-tag');
			const stickyNsfw = stickyRow.querySelector('.creation-detail-nsfw-tag');
			if (nextNsfw && !stickyNsfw) stickyRow.prepend(nextNsfw);
			else if (!nextNsfw && stickyNsfw) stickyNsfw.remove();
			const nextTitle = nextRow.querySelector('.creation-detail-title');
			if (stickyTitle instanceof HTMLElement && nextTitle instanceof HTMLElement) {
				const nextText = nextTitle.textContent?.trim() || '';
				const nextUntitled = nextTitle.classList.contains('creation-detail-title-untitled');
				if (nextText && (nextText !== stickyText || nextUntitled !== stickyTitle.classList.contains('creation-detail-title-untitled'))) {
					stickyTitle.textContent = nextText;
					stickyTitle.classList.toggle('creation-detail-title-untitled', nextUntitled);
					stickyTitle.hidden = false;
				}
			} else if (nextTitle instanceof HTMLElement && !stickyTitle) {
				stickyRow.appendChild(nextTitle);
			}
			nextRow.replaceWith(stickyRow);
		}
	}
	if (keepByline) {
		const nextByline = tmp.querySelector('.creation-detail-title-byline');
		if (nextByline instanceof HTMLElement) {
			const nextText = nextByline.textContent?.trim() || '';
			if (nextText) stickyByline.textContent = nextText;
			nextByline.replaceWith(stickyByline);
		}
	}
	if (keepStrip) {
		const nextStrip = tmp.querySelector('.creation-detail-action-strip');
		if (nextStrip instanceof HTMLElement) {
			patchCreationDetailActionStrip(stickyStrip, nextStrip);
			nextStrip.replaceWith(stickyStrip);
		}
	}
	if (keepMore) {
		const nextMore = tmp.querySelector('.creation-detail-more-menu');
		if (nextMore instanceof HTMLElement) {
			if (stickyMore.innerHTML !== nextMore.innerHTML) stickyMore.innerHTML = nextMore.innerHTML;
			nextMore.replaceWith(stickyMore);
		}
	}
	if (keepComments) {
		const nextComments = tmp.querySelector('[data-creation-comments-host]');
		if (nextComments instanceof HTMLElement) nextComments.replaceWith(stickyComments);
	}
	if (keepGroup) {
		const nextGroup = tmp.querySelector('[data-group-creation-section]');
		if (nextGroup instanceof HTMLElement) {
			patchCreationDetailGroupSection(stickyGroup, nextGroup);
			nextGroup.replaceWith(stickyGroup);
		}
	}
	detailContent.replaceChildren(...tmp.childNodes);
}

function detailContentHasLiveChrome(detailContent) {
	if (!(detailContent instanceof HTMLElement)) return false;
	const chrome = detailContent.querySelector(
		'.creation-detail-action-strip, .creation-detail-title, .creation-detail-published'
	);
	if (!(chrome instanceof HTMLElement)) return false;
	return !chrome.closest('.creation-detail-skeleton');
}

function showCreationDetailContentSkeleton(detailContent = document.querySelector('[data-detail-content]')) {
	if (!(detailContent instanceof HTMLElement)) return;
	if (detailContentHasLiveChrome(detailContent)) {
		const hasCommentsChrome = Boolean(
			detailContent.querySelector('[data-creation-comments-host], [data-comment-input]')
		);
		const knownNoComments =
			detailContent.dataset.creationShowComments === '0' ||
			(detailContent.dataset.creationPublished === '0' &&
				detailContent.dataset.creationShowComments !== '1') ||
			Boolean(detailContent.querySelector('.creation-detail-title-byline'));
		if (
			!hasCommentsChrome &&
			!knownNoComments &&
			!detailContent.querySelector('[data-creation-detail-pending-skeleton]')
		) {
			detailContent.insertAdjacentHTML('beforeend', CREATION_DETAIL_COMMENTS_SKELETON_HTML);
		}
		notifyCreationDetailEmbedReady();
		return;
	}
	delete detailContent.dataset.creationShowComments;
	delete detailContent.dataset.creationPublished;
	detailContent.innerHTML = CREATION_DETAIL_CONTENT_SKELETON_HTML;
	notifyCreationDetailEmbedReady();
}

function prepareCreationDetailHeroForLoad(
	imageEl = document.querySelector('[data-image]'),
	imageWrapper = imageEl?.closest?.('.creation-detail-image-wrapper'),
	{ resetMedia = false } = {}
) {
	if (!(imageWrapper instanceof HTMLElement)) return;
	imageWrapper.classList.add('image-loading');
	// Mark the hero as "resolving" so a stale server-rendered <img> src that errors
	// before loadCreation() commits the real URL doesn't flash the failed icon (overlay/embed).
	imageWrapper.dataset.heroResolving = '1';
	if (resetMedia) {
		imageWrapper.classList.remove(
			'image-error',
			'image-error-moderated',
			'hero-video-revealed',
			'hero-video-pending',
			'hero-audio-pending',
			'hero-audio-playing',
			'hero-youtube-pending',
			'hero-youtube-playing',
			'group-carousel-active',
			'group-video-playlist-active'
		);
		clearCreationDetailSunoPlayer(imageWrapper);
		if (imageEl instanceof HTMLImageElement) {
			imageEl.classList.add('is-hero-concealed');
		}
	}
}

const TIP_MIN_VISIBLE_BALANCE = 10.0;
const GROUP_MOVE_LEFT_BTN_SVG = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"></polyline></svg>';

function getGroupActionTarget() {
	const sid = Number(lastGroupSelectedSourceId);
	if (!Number.isFinite(sid) || sid <= 0) return null;
	const source = lastGroupSourcesById.get(sid);
	const filePath = typeof source?.filePath === 'string' ? source.filePath.trim() : '';
	if (!filePath) return null;
	const imageUrl = normalizeImageUrlForQueue(filePath);
	if (!imageUrl) return null;
	return { sourceId: sid, imageUrl };
}

async function writeMutateSeedFromOpenDetail(extra = {}) {
	const creationId = getCreationId();
	if (!creationId || !lastCreationMeta) return;
	try {
		const seedMod = creationDetailSeedBundledMod;
		const fromMeta = seedMod.feedItemToCreationDetailSeed(lastCreationMeta);
		const prev = seedMod.readCreationDetailSeed(creationId);
		const next = fromMeta && prev ? seedMod.mergeCreationDetailSeeds(fromMeta, prev) : fromMeta || prev;
		if (!next) return;
		const sourceId = Number(extra.sourceId);
		const imageUrl = typeof extra.imageUrl === 'string' ? extra.imageUrl.trim() : '';
		if (Number.isFinite(sourceId) && sourceId > 0 && imageUrl) {
			next.mutate_source_id = sourceId;
			next.mutate_image_url = imageUrl;
		}
		seedMod.writeCreationDetailSeed(next);
	} catch {
		// ignore
	}
}

function heroVideoPlaybackDimensions(record) {
	if (typeof videoHeroDimensionsFromCreation === 'function') {
		return videoHeroDimensionsFromCreation(record);
	}
	const w = Number(record?.width);
	const h = Number(record?.height);
	return {
		width: Number.isFinite(w) && w > 0 ? w : 0,
		height: Number.isFinite(h) && h > 0 ? h : 0,
	};
}

/** Payload for applyHeroAspectLayoutToElement (width/height + meta). */
function heroAspectPayloadFromRecord(record) {
	if (!record || typeof record !== 'object') return record;
	const w = Number(record.width);
	const h = Number(record.height);
	return {
		width: Number.isFinite(w) && w > 0 ? w : record.width,
		height: Number.isFinite(h) && h > 0 ? h : record.height,
		meta: record.meta ?? null,
		media_type: record.media_type,
		video_url: record.video_url,
	};
}

function applyDetailHeroAspectLayout(record) {
	const imageWrapper = document.querySelector('[data-image]')?.closest?.('.creation-detail-image-wrapper');
	if (!(imageWrapper instanceof HTMLElement)) return;
	applyInitialDetailHeroLayout(imageWrapper, record);
}

/** Lock hero by YouTube link type: Shorts → 9:16, watch → 16:9 (not cover dims). */
function applyYoutubeImportHeroAspect(creation, meta) {
	const imageWrapper = document.querySelector('[data-image]')?.closest?.('.creation-detail-image-wrapper');
	if (!(imageWrapper instanceof HTMLElement)) return;
	if (typeof applyHeroAspectLayoutToElement !== 'function') return;

	const importMeta =
		meta?.import && typeof meta.import === 'object' && !Array.isArray(meta.import)
			? meta.import
			: null;
	const kind =
		typeof importMeta?.kind === 'string' ? importMeta.kind.trim().toLowerCase() : '';
	const sourceUrl =
		typeof importMeta?.url === 'string'
			? importMeta.url
			: typeof importMeta?.embed_url === 'string'
				? importMeta.embed_url
				: '';
	const isShorts =
		kind === 'shorts' || /(?:youtube\.com|youtu\.be)\/shorts\//i.test(sourceUrl);

	applyHeroAspectLayoutToElement(imageWrapper, {
		width: isShorts ? 9 : 16,
		height: isShorts ? 16 : 9,
		meta: creation?.meta ?? meta ?? null,
		media_type: 'video',
	});
}

/** Missing object/key means show (v1 groups). */
function groupActionSupported(group, key) {
	if (!group || typeof group !== 'object') return true;
	const supported = group.supported;
	if (!supported || typeof supported !== 'object' || Array.isArray(supported)) {
		if (key === 'ungroup' && group.ungroup_supported === false) return false;
		return true;
	}
	if (!Object.prototype.hasOwnProperty.call(supported, key)) return true;
	return supported[key] !== false;
}

/** Normalize image URL for queue match (origin + path). Same idea as creation-edit toParasceneImageUrl. */
function normalizeImageUrlForQueue(raw) {
	const base = typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '';
	if (typeof raw !== 'string') return '';
	const value = raw.trim();
	if (!value) return '';
	try {
		const parsed = new URL(value, base);
		if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
		return `${base}${parsed.pathname}${parsed.search}${parsed.hash}`;
	} catch {
		return '';
	}
}

/** SVG + label for each creation-detail action. inKebabMenu: true = only in more menu (no pill); false = only as pill. */
function getCreationDetailActionDefs() {
	return [
		{
			key: 'publish',
			dataAttr: 'data-publish-btn',
			btnClass: 'btn-primary',
			inKebabMenu: false,
			inner: html`<svg width="16" height="16" viewBox="0 0 16 16" fill="none">
	<path d="M1.5 8L14.5 1.5L10.5 14.5L8 9L1.5 8Z" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"
		stroke-linejoin="round" fill="none" />
</svg>
Publish`,
			show: (c) => c?.showPublish,
			disabled: (c) => !c?.showPublish
		},
		{
			key: 'mutate',
			dataAttr: 'data-mutate-btn',
			btnClass: 'btn-outlined',
			inKebabMenu: false,
			inner: html`<span class="creation-detail-action-strip-pill-icon">${sparkleIcon('')}</span>
Mutate`,
			show: (c) => c?.showMutate,
			disabled: (c) => !c?.showMutate
		},
		{
			key: 'share',
			dataAttr: 'data-share-btn',
			btnClass: 'btn-outlined',
			inKebabMenu: false,
			inner: html`<span class="creation-detail-action-strip-pill-icon">${shareIcon('')}</span>
Share`,
			show: (c) => c?.showShare,
			disabled: (c) => !c?.showShare,
			extraAttrs: (c) => (c?.imageExportEligible ? ' data-image-export-eligible="1"' : '')
		},
		{
			key: 'edit',
			dataAttr: 'data-edit-btn',
			btnClass: 'btn-outlined',
			inKebabMenu: false,
			inner: html`<svg width="16" height="16" viewBox="0 0 16 16" fill="none">
	<path d="M11.5 2.5L13.5 4.5L5.5 12.5H3.5V10.5L11.5 2.5Z" stroke="currentColor" stroke-width="1.5"
		stroke-linecap="round" stroke-linejoin="round" fill="none" />
</svg>
Edit`,
			show: (c) => c?.showEdit,
			disabled: (c) => !c?.showEdit
		},
		{
			key: 'unpublish',
			dataAttr: 'data-unpublish-btn',
			btnClass: 'btn-outlined',
			inKebabMenu: true,
			inner: html`<svg width="16" height="16" viewBox="0 0 16 16" fill="none">
	<path d="M1.5 8L14.5 1.5L10.5 14.5L8 9L1.5 8Z" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"
		stroke-linejoin="round" fill="none" />
</svg>
Un-publish`,
			show: (c) => c?.showUnpublish,
			disabled: (c) => !c?.showUnpublish
		},
		{
			key: 'retry',
			dataAttr: 'data-retry-btn',
			btnClass: 'btn-outlined',
			inKebabMenu: false,
			inner: html`<svg width="16" height="16" viewBox="0 0 24 24" fill="none">
	<path d="M3 12a9 9 0 1 0 3-6.708" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"
		stroke-linejoin="round" />
	<polyline points="3 4 3 10 9 10" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"
		stroke-linejoin="round" />
</svg>
Retry`,
			show: (c) => c?.showRetry,
			disabled: (c) => !c?.showRetry
		},
		{
			key: 'check-again',
			dataAttr: 'data-check-again-btn',
			btnClass: 'btn-outlined',
			inKebabMenu: false,
			inner: html`<svg width="16" height="16" viewBox="0 0 24 24" fill="none">
	<path d="M3 12a9 9 0 1 0 3-6.708" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"
		stroke-linejoin="round" />
	<polyline points="3 4 3 10 9 10" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"
		stroke-linejoin="round" />
</svg>
Check again`,
			show: (c) => c?.showCheckAgain,
			disabled: (c) => !c?.showCheckAgain
		},
		{
			key: 'more-info',
			dataAttr: 'data-more-info-btn',
			btnClass: 'btn-outlined',
			inKebabMenu: false,
			inner: html`<span class="creation-detail-action-strip-pill-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
		stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
		<circle cx="12" cy="12" r="10"></circle>
		<path d="M12 8v8"></path>
		<path d="M12 6h.01"></path>
	</svg></span>
More Info`,
			show: (c) => c?.showMoreInfoPill,
			disabled: () => false
		},
		{
			key: 'delete',
			dataAttr: 'data-delete-btn',
			btnClass: 'btn-outlined btn-danger-outlined',
			inKebabMenu: true,
			inner: html`<svg width="16" height="16" viewBox="0 0 16 16" fill="none">
	<path
		d="M2 4H14M12.5 4V13.5C12.5 14.3284 11.8284 15 11 15H5C4.17157 15 3.5 14.3284 3.5 13.5V4M5.5 4V2.5C5.5 1.67157 6.17157 1 7 1H9C9.82843 1 10.5 1.67157 10.5 2.5V4M6.5 7.5V11.5M9.5 7.5V11.5"
		stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
</svg>`,
			show: (c) => c?.showDelete,
			disabled: (c) => c?.deleteDisabled !== false,
			extraAttrs: (c) => c?.deletePermanent ? ' data-permanent-delete="1"' : '',
			label: (c) => (c?.deleteLabel ?? ' Delete')
		},
		{
			key: 'permanent-delete',
			dataAttr: 'data-delete-btn',
			btnClass: 'btn-outlined btn-danger-outlined',
			inKebabMenu: false,
			inner: html`<svg width="16" height="16" viewBox="0 0 16 16" fill="none">
	<path
		d="M2 4H14M12.5 4V13.5C12.5 14.3284 11.8284 15 11 15H5C4.17157 15 3.5 14.3284 3.5 13.5V4M5.5 4V2.5C5.5 1.67157 6.17157 1 7 1H9C9.82843 1 10.5 1.67157 10.5 2.5V4M6.5 7.5V11.5M9.5 7.5V11.5"
		stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
</svg>`,
			show: (c) => c?.deletePermanent,
			disabled: () => false,
			extraAttrs: () => ' data-permanent-delete="1"',
			label: () => ' Permanently delete'
		}
	];
}

/**
 * Strip segment defs: each has show(stripData) and render(stripData, escapeFn). Rendered in order; only segments with show() true are included.
 */
const STRIP_SEGMENT_DEFS = [
	{
		key: 'avatar',
		show: () => true,
		render: (d, escapeFn) => d.creatorProfileHref
			? html`<a class="creation-detail-action-strip-avatar" href="${d.creatorProfileHref}"
	aria-label="View ${escapeFn(d.creatorName)} profile">${d.authorAvatar}</a>`
			: html`<div class="creation-detail-action-strip-avatar" aria-hidden="true">${d.authorAvatar}</div>`
	},
	{
		key: 'creatorInfo',
		show: () => true,
		render: (d, escapeFn) => html`
					<div class="creation-detail-action-strip-creator-info">
						${d.creatorProfileHref
							? html`<a class="creation-detail-action-strip-creator-name${d.creatorPlan ? ' founder-name' : ''}" href="${d.creatorProfileHref}" aria-label="View ${escapeFn(d.creatorName)} profile">${escapeFn(d.creatorName)}</a>`
							: html`<div class="creation-detail-action-strip-creator-name${d.creatorPlan ? ' founder-name' : ''}">${escapeFn(d.creatorName)}</div>`}
						<div class="creation-detail-action-strip-creator-followers">${d.creatorFollowerCount} Followers</div>
					</div>`
	},
	{
		key: 'like',
		show: (d) => !d.hideActions && d.hasEngagementActions && !d.shareMountedPrivate,
		render: (d) => html`
					<button type="button" class="creation-detail-action-strip-pill${d.likeMetadataLoading ? ' is-like-loading' : ''}${d.creationWithLikes?.viewer_liked ? ' is-liked' : ''}"
						aria-label="Like" aria-busy="${Boolean(d.likeMetadataLoading)}"${d.likeMetadataLoading ? ' disabled' : ''} aria-pressed="${d.creationWithLikes?.viewer_liked ? 'true' : 'false'}" data-like-button>
						${creationLikeSpinnerHtml}
						<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"
							stroke-linejoin="round" aria-hidden="true">
							<path
								d="M20.8 4.6a5 5 0 0 0-7.1 0L12 6.3l-1.7-1.7a5 5 0 1 0-7.1 7.1l1.7 1.7L12 21l7.1-7.6 1.7-1.7a5 5 0 0 0 0-7.1z">
							</path>
						</svg>
						<span class="creation-detail-action-strip-pill-count" data-like-count>${d.likeCount}</span>
					</button>`
	},
	{
		key: 'tip',
		show: (d) => !d.hideActions && !d.isOwner,
		render: () => html`
					<button type="button" class="creation-detail-action-strip-pill" data-tip-creator-button aria-label="Tip">
						<span class="creation-detail-action-strip-pill-icon">${creditIcon('')}</span>
						<span>Tip</span>
					</button>`
	},
	{
		key: 'follow',
		show: (d) => !d.hideActions && !d.isAdmin && d.canShowFollowButton && !d.viewerFollowsCreator,
		render: (d, escapeFn) => html`
					<button type="button" class="creation-detail-action-strip-follow" data-follow-button
						data-follow-user-id="${escapeFn(d.creatorId)}">Follow</button>`
	},
	{
		key: 'pills',
		show: (d) => !d.hideActions,
		render: (d) => renderCreationDetailActionStripPills(d.actionsContext)
	},
	{
		key: 'more',
		show: (d) => !d.hideActions && (!d.isFailed || (d.isFailed && d.actionsContext?.showDelete)),
		render: () => html`
					<button type="button" class="creation-detail-more-btn" aria-label="More options" data-creation-more-btn>
						<span class="creation-detail-more-dots" aria-hidden="true"></span>
					</button>`
	}
];

/**
 * Renders the creation-detail-action-strip from segment defs. Builds items that should be shown from stripData, then injects into the strip template.
 * @param {object} stripData - Data for avatar, creator, follow, like, pills, tip, more (creatorName, authorAvatar, actionsContext, etc.)
 * @param {(s: string) => string} escapeFn - escapeHtml for safe attribute/text output
 * @returns {string}
 */
function renderCreationDetailActionStrip(stripData, escapeFn) {
	const segments = STRIP_SEGMENT_DEFS.filter((def) => def.show(stripData)).map((def) => def.render(stripData, escapeFn));
	return html`
<div class="creation-detail-action-strip has-overflow-right">
	<div class="creation-detail-action-strip-scroll">
		${segments.join('')}
		<span class="creation-detail-action-strip-scroll-spacer" aria-hidden="true"></span>
	</div>
</div>`;
}

function canRecreateFromCreationMeta(meta) {
	if (!meta || typeof meta !== 'object') return false;
	const serverId = Number(meta.server_id);
	const methodKey = typeof meta.method === 'string' ? meta.method.trim() : '';
	return Number.isFinite(serverId) && serverId > 0 && methodKey.length > 0;
}

function userPromptFromRecreateMeta(meta) {
	if (!meta || typeof meta !== 'object') return '';
	const stored = typeof meta.user_prompt === 'string' ? meta.user_prompt.trim() : '';
	if (stored) return stored;
	const args = meta.args;
	const argsPrompt =
		args && typeof args === 'object' && !Array.isArray(args) && typeof args.prompt === 'string'
			? args.prompt.trim()
			: '';
	if (!argsPrompt) return '';
	if (argsPrompt.startsWith('{')) {
		try {
			const parsed = JSON.parse(argsPrompt);
			if (
				parsed &&
				typeof parsed === 'object' &&
				!Array.isArray(parsed) &&
				(parsed.cast != null || typeof parsed.prompt === 'string')
			) {
				return '';
			}
		} catch {
			// fall through
		}
	}
	return argsPrompt;
}

function lyricsTextFromArgs(args) {
	if (!args || typeof args !== 'object' || Array.isArray(args)) return '';
	if (typeof args.lyrics === 'string' && args.lyrics.trim()) return args.lyrics.trim();
	for (const [key, val] of Object.entries(args)) {
		if (!/lyrics/i.test(key) || typeof val !== 'string') continue;
		const trimmed = val.trim();
		if (trimmed) return trimmed;
	}
	return '';
}

function abcTextFromArgs(args) {
	if (!args || typeof args !== 'object' || Array.isArray(args)) return '';
	for (const [key, val] of Object.entries(args)) {
		if (!/^abc$/i.test(key) || typeof val !== 'string') continue;
		const trimmed = val.trim();
		if (trimmed) return trimmed;
	}
	return '';
}

function negativePromptFromArgs(args) {
	if (!args || typeof args !== 'object' || Array.isArray(args)) return '';
	return typeof args.negative_prompt === 'string' ? args.negative_prompt.trim() : '';
}

function creationDetailCopyLabelRowHtml(label, dataAttr) {
	const lower = String(label).toLowerCase();
	return html`<div class="creation-detail-prompt-label-row">
	<span class="creation-detail-prompt-label">${label}</span>
	<button type="button" class="creation-detail-copy-prompt" ${dataAttr} aria-label="Copy ${lower}"
		title="Copy ${lower}">
		<svg class="creation-detail-copy-prompt-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor"
			stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
			<rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
			<path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
		</svg>
	</button>
</div>`;
}

async function handleRecreateInAdvanced() {
	const creation = lastCreationMeta;
	if (!creation) return;

	let recreateMeta = creation.meta && typeof creation.meta === 'object' ? creation.meta : null;
	let outputMode = creationOutput(creation, recreateMeta);

	if (lastDetailIsGroupCreation) {
		const target = getGroupActionTarget();
		if (!target) {
			alert('Select a source image in the group first.');
			return;
		}
		const source = lastGroupSourcesById.get(target.sourceId);
		if (source?.meta && typeof source.meta === 'object') {
			recreateMeta = source.meta;
			outputMode = source.mediaType === 'video' ? 'video' : source.mediaType === 'audio' ? 'audio' : 'image';
		}
	}

	if (!recreateMeta) {
		alert('Cannot recreate this creation because settings are missing.');
		return;
	}

	const styleMeta =
		recreateMeta.style && typeof recreateMeta.style === 'object' ? recreateMeta.style : null;
	const styleKey = typeof styleMeta?.key === 'string' ? styleMeta.key.trim() : '';

	let synced;
 try { synced = activeCreateProvider.workflow.recreate({
		serverId: recreateMeta.server_id,
		methodKey: typeof recreateMeta.method === 'string' ? recreateMeta.method : '',
		args:
			recreateMeta.args && typeof recreateMeta.args === 'object' && !Array.isArray(recreateMeta.args)
				? recreateMeta.args
				: null,
		userPrompt: userPromptFromRecreateMeta(recreateMeta),
  inputRecipe: recreateMeta.input_recipe,
  recreateOf: lastDetailIsGroupCreation ? getGroupActionTarget()?.sourceId : getCreationId(),
  parentIds: recreateMeta.direct_parent_ids,
  mutateOfId: recreateMeta.mutate_of_id,
		outputMode,
		styleKey,
	}); } catch (error) { alert(error.message); return; }

	if (!synced) {
		alert('Cannot recreate this creation because server or method information is missing.');
		return;
	}

	if (!advancedCreatePaneEnabled()) {
		setCreateEditorMode('advanced');
		navigateCreationDetail('/create');
		return;
	}
	openAdvancedCreatePane({ output: synced.outputMode, handoff: synced.handoff, dismissOverlay: true });
}

function creationOutput(record, meta) {
	const type = record?.media_type || meta?.media_type;
	if (type === 'video') return 'video';
	if (type === 'audio') return 'audio';
	return 'image';
}

async function openDetailCreationInPane({ meta, output, image, sourceId, groupId, published }) {
	let mapped = null;
	try {
		const catalog = await loadAdvancedConfig();
		mapped = formFromCreation(catalog, {
			serverId: meta?.server_id,
			methodKey: typeof meta?.method === 'string' ? meta.method : '',
			args: meta?.args && typeof meta.args === 'object' && !Array.isArray(meta.args) ? meta.args : {},
			userPrompt: userPromptFromRecreateMeta(meta),
			styleKey: typeof meta?.style?.key === 'string' ? meta.style.key.trim() : '',
			output,
		}, { image, sourceId, groupId, published });
	} catch {
		mapped = null;
	}
	const handoff = mapped?.handoff || (image ? {
		image,
		extraImages: [],
		sources: {
			[image]: {
				sourceId: Number(sourceId) > 0 ? Number(sourceId) : null,
				groupId: Number(groupId) > 0 ? Number(groupId) : null,
				published: published === true,
			},
		},
	} : undefined);
	openAdvancedCreatePane({ output: mapped?.output || output || 'image', handoff, dismissOverlay: true });
}

/** More menu item defs: each has action (data-creation-more-action), show(menuData), icon (svg string), label (string or (menuData)=>string), danger?: boolean. */
function getCreationDetailMoreMenuItemDefs() {
	return [
	{
		action: 'recreate',
		show: (d) => d.actionsContext?.showRecreate,
		icon: html`${recycleIcon('')}`,
		label: 'Recreate'
	},
	{
		action: 'copy-link',
		show: (d) => d.actionsContext?.showCopyLink,
		icon: html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"
	stroke-linejoin="round" aria-hidden="true">
	<rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
	<path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
</svg>`,
		label: 'Copy link'
	},
	{
		action: 'download-video',
		show: (d) => d.actionsContext?.showDownloadVideo,
		icon: html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"
	stroke-linejoin="round" aria-hidden="true">
	<path d="M12 3v12"></path>
	<polyline points="7 11 12 16 17 11"></polyline>
	<path d="M5 21h14"></path>
</svg>`,
		label: 'Download'
	},
	{
		action: 'download-audio',
		show: (d) => d.actionsContext?.showDownloadAudio,
		icon: html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"
	stroke-linejoin="round" aria-hidden="true">
	<path d="M12 3v12"></path>
	<polyline points="7 11 12 16 17 11"></polyline>
	<path d="M5 21h14"></path>
</svg>`,
		label: 'Download'
	},
	{
		action: 'queue-for-later',
		show: (d) => d.actionsContext?.showQueueForLater,
		icon: html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"
	stroke-linejoin="round" aria-hidden="true">
	<rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
	<line x1="16" y1="2" x2="16" y2="6"></line>
	<line x1="8" y1="2" x2="8" y2="6"></line>
	<line x1="3" y1="10" x2="21" y2="10"></line>
</svg>`,
		label: (d) => (d.actionsContext?.queueForLaterLabel ?? 'Queue for later')
	},
	{
		action: 'set-video-poster',
		show: (d) => d.actionsContext?.showSetVideoPoster,
		icon: html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"
	stroke-linejoin="round" aria-hidden="true">
	<rect x="3" y="5" width="18" height="14" rx="2"></rect>
	<circle cx="8.5" cy="10.5" r="1.5" fill="currentColor" stroke="none"></circle>
	<path d="M21 15l-5-5L5 19"></path>
</svg>`,
		label: 'Use first frame as poster'
	},
	{
		action: 'queue-from-frame',
		show: (d) => d.actionsContext?.showQueueFromFrame,
		icon: html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"
	stroke-linejoin="round" aria-hidden="true">
	<rect x="2" y="4" width="20" height="16" rx="2"></rect>
	<path d="M10 9v6l5-3-5-3z"></path>
</svg>`,
		label: 'Queue from frame'
	},
	{
		action: 'share-audio',
		show: (d) => d.showShareAudio,
		icon: html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"
	stroke-linejoin="round" aria-hidden="true">
	<path d="M9 18V5l12-2v13"></path>
	<circle cx="6" cy="18" r="3"></circle>
	<circle cx="18" cy="16" r="3"></circle>
</svg>`,
		label: 'Share Audio'
	},
	{
		action: 'change-cover',
		show: (d) => d.actionsContext?.showChangeCover,
		icon: html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"
	stroke-linejoin="round" aria-hidden="true">
	<rect x="3" y="3" width="18" height="18" rx="2"></rect>
	<circle cx="8.5" cy="8.5" r="1.5" fill="currentColor" stroke="none"></circle>
	<path d="M21 15l-5-5L5 19"></path>
</svg>`,
		label: 'Change cover'
	},
	{
		action: 'set-avatar',
		show: (d) => d.actionsContext?.showSetAvatar,
		icon: html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"
	stroke-linejoin="round" aria-hidden="true">
	<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
	<circle cx="12" cy="7" r="4"></circle>
</svg>`,
		label: 'Set as profile picture'
	},
	{
		action: 'adjust-image',
		show: (d) => d.actionsContext?.showAdjustImage,
		icon: html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"
	stroke-linejoin="round" aria-hidden="true">
	<line x1="4" y1="21" x2="4" y2="14"></line>
	<line x1="4" y1="10" x2="4" y2="3"></line>
	<line x1="12" y1="21" x2="12" y2="12"></line>
	<line x1="12" y1="8" x2="12" y2="3"></line>
	<line x1="20" y1="21" x2="20" y2="16"></line>
	<line x1="20" y1="12" x2="20" y2="3"></line>
	<line x1="1" y1="14" x2="7" y2="14"></line>
	<line x1="9" y1="8" x2="15" y2="8"></line>
	<line x1="17" y1="16" x2="23" y2="16"></line>
</svg>`,
		label: 'Adjust Image'
	},
	{
		action: 'landscape',
		show: (d) => d.showLandscapeMenu,
		icon: html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"
	stroke-linejoin="round" aria-hidden="true">
	<rect x="2" y="6" width="20" height="12" rx="1.5" /></svg>`,
		label: 'Landscape'
	},
	{
		action: 'more-info',
		show: (d) => d.hasDetailsModalContent && !d.actionsContext?.showMoreInfoPill,
		icon: html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"
	stroke-linejoin="round" aria-hidden="true">
	<circle cx="12" cy="12" r="10"></circle>
	<path d="M12 8v8"></path>
	<path d="M12 6h.01"></path>
</svg>`,
		label: 'More Info'
	},
	{
		action: 'unpublish',
		show: (d) => d.actionsContext?.showUnpublish,
		icon: html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"
	stroke-linejoin="round" aria-hidden="true">
	<path d="M1.5 8L14.5 1.5L10.5 14.5L8 9L1.5 8Z"></path>
</svg>`,
		label: 'Un-publish'
	},
	{
		action: 'delete',
		show: (d) =>
			d.actionsContext?.showDelete &&
			!d.actionsContext?.deletePermanent &&
			!d.actionsContext?.deleteDisabled,
		icon: html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"
	stroke-linejoin="round" aria-hidden="true">
	<path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
	<line x1="10" y1="11" x2="10" y2="17"></line>
	<line x1="14" y1="11" x2="14" y2="17"></line>
</svg>`,
		label: (d) => (typeof d.actionsContext?.deleteLabel === 'string' ? d.actionsContext.deleteLabel.trim() : 'Delete'),
		danger: true
	}
	];
}

/**
 * Renders the creation-detail-more-menu from item defs. Renders for failed creations when owner can delete.
 * @param {object} menuData - isFailed, hasDetailsModalContent, isOwner, isAdmin, actionsContext
 * @param {(s: string) => string} escapeFn - escapeHtml for labels
 * @returns {string}
 */
function renderCreationDetailMoreMenu(menuData, escapeFn) {
	const items = getCreationDetailMoreMenuItemDefs().filter((def) => def.show(menuData)).map((def) => {
		const label = typeof def.label === 'function' ? def.label(menuData) : def.label;
		const itemClass = def.danger ? 'creation-detail-more-menu-item creation-detail-more-menu-item-danger' : 'creation-detail-more-menu-item';
		const labelHtml = def.action === 'queue-for-later'
			? html`<span data-queue-for-later-label>${escapeFn(label)}</span>`
			: html`<span>${escapeFn(label)}</span>`;
		return html`<button type="button" class="${itemClass}" role="menuitem" data-creation-more-action="${def.action}">
	${def.icon}
	${labelHtml}
</button>`;
	});
	return html`
<div class="creation-detail-more-menu" data-creation-more-menu aria-hidden="true" role="menu">
	${items.join('')}
</div>`;
}

/** Skeleton placeholder for creation-detail-info while content is loading. Mirrors the loaded layout for a smooth transition. */
function renderCreationDetailSkeleton() {
	return CREATION_DETAIL_CONTENT_SKELETON_HTML;
}

/** Placeholder ancestor strip while lineage API fetches run in the background. */
function renderLineageAncestorsPlaceholder(ancestorCount) {
	const count = Math.max(1, Math.min(Number(ancestorCount) || 1, 6));
	const thumbs = Array.from({ length: count }, (_, index) => {
		const arrow = index < count - 1
			? '<span class="creation-detail-history-arrow" aria-hidden="true">→</span>'
			: '';
		return `<span class="creation-detail-history-thumb-link creation-detail-history-thumb-placeholder skeleton" aria-hidden="true"></span>${arrow}`;
	}).join('');
	return html`
		<div class="creation-detail-history-wrap" data-lineage-deferred-mount aria-busy="true" aria-label="Loading ancestors">
			<div class="creation-detail-history-header">
				<div class="creation-detail-history-label">Ancestors</div>
			</div>
			<div class="creation-detail-history creation-detail-history--loading">
				${thumbs}
				<span class="creation-detail-history-current creation-detail-history-current--placeholder skeleton" aria-hidden="true"></span>
			</div>
		</div>`;
}

function parseLineageDescendantsPayload(raw) {
	if (raw == null) return [];
	if (Array.isArray(raw)) return raw;
	if (typeof raw === 'object') {
		if (Array.isArray(raw.descendants)) return raw.descendants;
		const merged = [...(Array.isArray(raw.direct) ? raw.direct : []), ...(Array.isArray(raw.descendants) ? raw.descendants : [])];
		if (merged.length === 0) return [];
		const byId = new Map();
		for (const item of merged) {
			const id = Number(item?.id);
			if (!Number.isFinite(id) || id <= 0) continue;
			if (!byId.has(id)) byId.set(id, item);
		}
		return [...byId.values()].sort((a, b) => {
			const ta = Date.parse(a.created_at || '') || 0;
			const tb = Date.parse(b.created_at || '') || 0;
			return ta - tb || Number(a.id) - Number(b.id);
		});
	}
	return [];
}

async function resolveLineageDescendants(creationId, creation) {
	if (Array.isArray(creation?.lineage_descendants)) {
		return creation.lineage_descendants;
	}
	try {
		const res = await fetch(`/api/create/images/${creationId}/children`, { credentials: 'include' });
		if (res.ok) return parseLineageDescendantsPayload(await res.json());
	} catch {
		// ignore
	}
	return [];
}

function renderLineageOffspringThumbLinks(items, ctx) {
	const { enableNsfw, showUnobscured, escapeHtml } = ctx;
	if (!Array.isArray(items) || items.length === 0) return '';
	return items.map((child) => {
		const cid = child.id;
		const childNsfw = !!child.nsfw;
		const thumbUrl = nsfwMediaUrl((child.thumbnail_url || child.url || '').trim(), child, { sourceVariant: 'original' });
		const unpublished = child.unpublished === true;
		const labelSuffix = unpublished ? ' (unpublished)' : '';
		if (!enableNsfw && childNsfw) {
			return `<span class="creation-detail-history-thumb-link creation-detail-history-nsfw-blank" data-child-id="${cid}" aria-label="${escapeHtml(`Creation #${cid}${labelSuffix} (hidden)`)}">#${cid}</span>`;
		}
		const nsfwClass = enableNsfw && childNsfw ? (showUnobscured ? ' nsfw nsfw-revealed' : ' nsfw') : '';
		const dataCreationId = enableNsfw && childNsfw ? ` data-creation-id="${cid}"` : '';
		return `
			<a
				class="creation-detail-history-thumb-link${nsfwClass}"
				href="/creations/${cid}"
				aria-label="${escapeHtml(`Go to creation #${cid}${labelSuffix}`)}"
				data-child-id="${cid}"${dataCreationId}
			>
				<span class="creation-detail-history-fallback" data-child-fallback>#${cid}</span>
				<img class="creation-detail-history-thumb" data-child-img alt="" loading="lazy" hidden data-bg-url="${escapeHtml(thumbUrl)}" />
			</a>
		`;
	}).join('');
}

function renderLineageOffspringSection(label, items, ctx, dataRootAttr) {
	const parts = renderLineageOffspringThumbLinks(items, ctx);
	if (!parts) return '';
	return html`
		<div class="creation-detail-history-wrap">
			<div class="creation-detail-history-label">${label}</div>
			<div class="creation-detail-history" ${dataRootAttr}>
				${parts}
			</div>
		</div>
	`;
}

function buildLineageSectionHtmlFromPrefetch(lineagePrefetch, ctx) {
	const {
		creationId,
		enableNsfw,
		showUnobscured,
		escapeHtml,
		currentIndicatorHtml,
		lineageVideoPlayBtnHtml,
	} = ctx;
	const historyIds = lineagePrefetch.historyIds;
	const historyChainIds = lineagePrefetch.historyChainIds;
	const nsfwById = lineagePrefetch.nsfwById;
	const descendantsList = lineagePrefetch.descendantsList;

	let ancestorsHtml = '';
	if (historyIds.length > 0 && historyChainIds.length >= 2) {
		const nonCurrentIds = lineagePrefetch.nonCurrentIds;
		const directParentSet = new Set(lineagePrefetch.directParentIds);
		const usePlusBetween = directParentSet.size >= 2;
		const slotById = new Map(lineagePrefetch.ancestorSlots.map((s) => [s.id, s]));

		const parts = nonCurrentIds.map((id, index) => {
			const slot = slotById.get(id) || { id, mode: 'inaccessible' };
			const isLastAncestor = index === nonCurrentIds.length - 1;
			const nextId = nonCurrentIds[index + 1];
			const bothDirect = usePlusBetween && !isLastAncestor && directParentSet.has(id) && directParentSet.has(nextId);
			const separator = bothDirect ? '+' : '→';
			const nsfw = nsfwById.get(String(id)) === true;
			if (!enableNsfw && nsfw) {
				return `<button type="button" class="creation-detail-history-thumb-link creation-detail-history-nsfw-blank creation-detail-history-lineage-btn" data-lineage-ancestor-open="${id}"
					aria-label="${escapeHtml(`Lineage #${id}: hidden (NSFW)`)}">#${id}</button><span class="creation-detail-history-arrow" aria-hidden="true">${separator}</span>`;
			}
			const nsfwClass = enableNsfw && nsfw ? (showUnobscured ? ' nsfw nsfw-revealed' : ' nsfw') : '';
			const dataCreationId = enableNsfw && nsfw ? ` data-creation-id="${id}"` : '';

			if (slot.mode === 'lineage-open') {
				const t = nsfwMediaUrl((slot.thumb || '').trim(), { nsfw }, { sourceVariant: 'original' });
				const inner = t
					? `<span class="creation-detail-history-fallback" data-history-fallback hidden>#${id}</span><img class="creation-detail-history-thumb" src="${escapeHtml(t)}" alt="" loading="lazy" />`
					: `<span class="creation-detail-history-fallback" data-history-fallback>#${id}</span><img class="creation-detail-history-thumb" data-history-img alt="" loading="lazy" hidden />`;
				const pubHint = slot.published ? 'Published — open for details or full page' : 'Open for details';
				return `
				<button
					type="button"
					class="creation-detail-history-thumb-link creation-detail-history-lineage-btn${nsfwClass}"
					data-lineage-ancestor-open="${id}"
					aria-label="${escapeHtml(`Lineage #${id}: ${pubHint}`)}"${dataCreationId}
				>${inner}</button>
				<span class="creation-detail-history-arrow" aria-hidden="true">${separator}</span>
			`;
			}
			return `
				<button type="button" class="creation-detail-history-thumb-link creation-detail-history-unavailable creation-detail-history-lineage-btn" data-lineage-ancestor-open="${id}"
					aria-label="${escapeHtml(`Lineage #${id}: not available in preview — open for details`)}" title="Not available in preview">#${id}</button>
				<span class="creation-detail-history-arrow" aria-hidden="true">${separator}</span>
			`;
		}).join('');

		ancestorsHtml = html`
			<div class="creation-detail-history-wrap">
				<div class="creation-detail-history-header">
					<div class="creation-detail-history-label">Ancestors</div>
				</div>
				<div class="creation-detail-history" data-creation-history>
					${parts}${currentIndicatorHtml}${lineageVideoPlayBtnHtml}
				</div>
			</div>
		`;
	}

	const descendantsHtml = renderLineageOffspringSection('Descendants', descendantsList, ctx, 'data-creation-descendants');

	return { sectionHtml: ancestorsHtml + (descendantsHtml || ''), historyIds, historyChainIds };
}

/** Renders visible actions as pills in the action strip. Only actions with inKebabMenu === false are shown (items in the more menu are not duplicated as pills). */
function renderCreationDetailActionStripPills(ctx) {
	if (!ctx) return '';
	const visible = getCreationDetailActionDefs().filter((def) => def.show(ctx) && !def.inKebabMenu);
	return visible.map((def) => {
		const disabled = def.disabled(ctx);
		const extraAttrs = def.extraAttrs ? def.extraAttrs(ctx) : '';
		const label = def.label ? def.label(ctx) : '';
		return `<button type="button" class="creation-detail-action-strip-pill" ${def.dataAttr}${disabled ? ' disabled' : ''}${extraAttrs}>${def.inner}${label}</button>`;
	}).join('\n\t\t\t\t');
}

async function copyTextToClipboard(text) {
	try {
		if (navigator.clipboard?.writeText) {
			await navigator.clipboard.writeText(text);
			return true;
		}
	} catch {
		// ignore
	}
	try {
		const ta = document.createElement('textarea');
		ta.value = text;
		ta.style.position = 'fixed';
		ta.style.left = '-9999px';
		document.body.appendChild(ta);
		ta.focus();
		ta.select();
		const ok = document.execCommand('copy');
		document.body.removeChild(ta);
		return ok;
	} catch {
		return false;
	}
}

function formatDuration(meta) {
	if (!meta) return '';
	const durationMs =
		typeof meta.duration_ms === 'number' && Number.isFinite(meta.duration_ms)
			? meta.duration_ms
			: null;
	let ms = durationMs;
	if (ms == null) {
		const started = meta.started_at ? Date.parse(meta.started_at) : NaN;
		const endedRaw = meta.completed_at || meta.failed_at || null;
		const ended = endedRaw ? Date.parse(endedRaw) : NaN;
		if (Number.isFinite(started) && Number.isFinite(ended) && ended >= started) {
			ms = ended - started;
		}
	}
	if (!Number.isFinite(ms) || ms <= 0) return '';
	const seconds = ms / 1000;
	if (seconds < 60) return `${seconds.toFixed(1)}s`;
	const minutes = Math.floor(seconds / 60);
	const rem = Math.round(seconds % 60);
	if (minutes >= 60) {
		const hours = Math.floor(minutes / 60);
		const remMin = minutes % 60;
		return `${hours}h ${remMin}m`;
	}
	return rem > 0 ? `${minutes}m ${rem}s` : `${minutes}m`;
}

function formatCreationPublishStatus(isPublished, publishedTimeAgo = '') {
	if (!isPublished) return 'Not Published';
	const timeAgo = typeof publishedTimeAgo === 'string' ? publishedTimeAgo.trim() : '';
	return timeAgo ? `Published ${timeAgo}` : 'Published';
}

function formatLoraStrength(value) {
	const number = Math.round(Number(value) * 10) / 10;
	return Number.isInteger(number) ? String(number) : number.toFixed(1);
}

function lorasUsedText(loras) {
	const items = Array.isArray(loras) ? loras : [];
	return items.map((lora) => `${lora.label} ${formatLoraStrength(lora.strength)}`).join(', ');
}

function buildDescriptionMetaItems({
	serverName = '',
	methodName = '',
	displayModel = '',
	loras = [],
	durationStr = '',
	escapeHtml = (v) => String(v ?? '')
} = {}) {
	const metaItems = [];
	if (serverName && serverName !== 'Parascene') {
		metaItems.push(
			html`<span class="creation-detail-description-meta-label">Server</span> <span class="creation-detail-description-meta-value">${escapeHtml(serverName)}</span>`
		);
	}
	if (methodName && methodName !== 'Replicate') {
		metaItems.push(
			html`<span class="creation-detail-description-meta-label">Method</span> <span class="creation-detail-description-meta-value">${escapeHtml(methodName)}</span>`
		);
	}
	if (displayModel) {
		metaItems.push(
			html`<span class="creation-detail-description-meta-label">Model</span> <span class="creation-detail-description-meta-value">${escapeHtml(displayModel)}</span>`
		);
	}
	const loraText = lorasUsedText(loras);
	if (loraText) {
		metaItems.push(
			html`<span class="creation-detail-description-meta-label">LoRAs</span> <span class="creation-detail-description-meta-value">${escapeHtml(loraText)}</span>`
		);
	}
	if (durationStr) {
		metaItems.push(
			html`<span class="creation-detail-description-meta-label">Duration</span> <span class="creation-detail-description-meta-value">${escapeHtml(durationStr)}</span>`
		);
	}
	return metaItems;
}

function buildDescriptionMetaLineHtml(options = {}) {
	const metaItems = buildDescriptionMetaItems(options);
	if (!metaItems.length) return '';
	return html`<div class="creation-detail-description-meta-line">${metaItems.join(' • ')}</div>`;
}

function setupCollapsibleDescription(rootEl) {
	const root = rootEl instanceof Element ? rootEl : document;
	const wrap = root.querySelector('[data-description-wrap]');
	const descriptionEl = root.querySelector('[data-description]');
	const toggleBtn = root.querySelector('[data-description-toggle]');

	if (!(wrap instanceof HTMLElement)) return;
	if (!(descriptionEl instanceof HTMLElement)) return;
	if (!(toggleBtn instanceof HTMLButtonElement)) return;

	if (!wrap.dataset.psDescInit) {
		// Default state: collapsed, but only keep it if it actually overflows.
		wrap.classList.add('is-collapsed');
		wrap.dataset.psDescInit = '1';
	}

	if (!descriptionEl.id) {
		descriptionEl.id = 'creation-detail-description';
	}
	toggleBtn.setAttribute('aria-controls', descriptionEl.id);
	function update() {
		// Measure overflow using the collapsed max-height enforced by CSS.
		// This avoids fragile computed line-height math across browsers.
		const wasCollapsed = wrap.classList.contains('is-collapsed');
		wrap.classList.add('is-measuring');
		wrap.classList.add('is-collapsed');
		const delta = descriptionEl.scrollHeight - descriptionEl.clientHeight;
		wrap.classList.remove('is-measuring');
		// Tolerate small sub-pixel rounding differences that can vary by browser/font.
		const overflows = delta > 4;
		if (!overflows) {
			wrap.classList.remove('is-collapsed');
			toggleBtn.hidden = true;
			return;
		}

		toggleBtn.hidden = false;
		// Restore expanded state if user already expanded it.
		if (!wasCollapsed) wrap.classList.remove('is-collapsed');
		const isCollapsed = wrap.classList.contains('is-collapsed');
		toggleBtn.setAttribute('aria-expanded', isCollapsed ? 'false' : 'true');
		toggleBtn.textContent = isCollapsed ? 'View Full' : 'Collapse';
	}

	update();

	// Run again once layout has fully settled (fonts/styles can affect measurements).
	requestAnimationFrame(() => requestAnimationFrame(update));

	// Keep accurate on responsive layout changes and async link title hydration.
	if (typeof window.ResizeObserver === 'function') {
		const ro = new ResizeObserver(() => update());
		ro.observe(descriptionEl);
	}
	window.addEventListener('resize', update, { passive: true });

	if (!toggleBtn.dataset.psDescToggleBound) {
		toggleBtn.dataset.psDescToggleBound = '1';
		toggleBtn.addEventListener('click', () => {
			const isCollapsed = wrap.classList.toggle('is-collapsed');
			toggleBtn.setAttribute('aria-expanded', isCollapsed ? 'false' : 'true');
			toggleBtn.textContent = isCollapsed ? 'View Full' : 'Collapse';
		});
	}
}

// Set up URL change detection BEFORE header component loads
// This ensures we capture navigation events

// Get creation ID from URL
function isCreationDetailPagePathname(pathname) {
	return /^\/creations\/\d+$/.test(String(pathname || ''));
}

function getCreationId() {
	if (Number.isFinite(activeCreationDetailId) && activeCreationDetailId > 0) return activeCreationDetailId;
	// Only use injected share context while we're actually on a share-mounted URL.
	// Otherwise it "sticks" across navigation and breaks header/mobile nav routing.
	if (isShareMountedView()) {
		if (window.__ps_share_context && Number.isFinite(Number(window.__ps_share_context.creationId))) {
			const id = Number(window.__ps_share_context.creationId);
			return id > 0 ? id : null;
		}
	}
	const pathname = window.location.pathname;
	const match = pathname.match(/^\/creations\/(\d+)$/);
	return match ? parseInt(match[1], 10) : null;
}

/** Full-page creation detail: browser back to feed/chat/etc. must load that document (not only change the URL). */
function navigateToCurrentUrlIfLeftCreationDetail() {
	if (isCreationDetailEmbed()) return;
	if (isCreationDetailPagePathname(window.location.pathname)) return;
	const path = `${window.location.pathname}${window.location.search}${window.location.hash}`;
	navigateCreationDetail(path);
}

function isShareMountedView() {
	return Boolean(
		window.__ps_share_context &&
		typeof window.__ps_share_context === 'object' &&
		typeof window.location?.pathname === 'string' &&
		window.location.pathname.startsWith('/s/')
	);
}

function getPrimaryLinkUrl(creationId) {
	// When this page is served at a share URL (/s/...), keep the share URL as the primary link.
	// Otherwise, use the canonical in-app creation URL.
	if (isShareMountedView()) {
		return window.location.href;
	}
	return new URL(`/creations/${creationId}`, window.location.origin).toString();
}

const RELATED_BATCH_SIZE = 40;
const RELATED_STORAGE_KEY_PREFIX = 'related_transition_';
const RELATED_EXCLUDE_IDS_CAP = 200;
const RECSYS_RANDOM_ONLY_SEEN_THRESHOLD = 120;

function recordTransitionFromQuery(currentCreationId) {
	const params = new URLSearchParams(window.location.search);
	const fromRaw = params.get('from');
	const fromId = fromRaw != null ? parseInt(fromRaw, 10) : NaN;
	if (!Number.isFinite(fromId) || fromId < 1 || fromId === currentCreationId) return;
	const key = `${RELATED_STORAGE_KEY_PREFIX}${fromId}_${currentCreationId}`;
	try {
		if (sessionStorage.getItem(key)) return;
	} catch {
		return;
	}
	fetch('/api/creations/transitions', {
		method: 'POST',
		credentials: 'include',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({
			from_created_image_id: fromId,
			to_created_image_id: currentCreationId
		})
	}).then((res) => {
		if (res.ok) {
			try {
				sessionStorage.setItem(key, '1');
			} catch {
				// ignore
			}
			const url = new URL(window.location.href);
			url.searchParams.delete('from');
			const newUrl = url.pathname + (url.search ? url.search : '') + (url.hash || '');
			activeCreationDetailNavigate?.(newUrl, { replace: true });
		}
	}).catch(() => { });
}

function initRelatedSection(root, currentCreationId, options = {}) {
	const container = root.querySelector('[data-related-container]');
	const grid = root.querySelector('[data-related-grid]');
	const sentinel = root.querySelector('[data-related-sentinel]');
	if (!container || !grid || !sentinel) return;

	let relatedIds = [];
	const relatedIdsSet = new Set();
	let hasMore = false;
	let isLoading = false;
	let randomMode = false;
	let relatedObserver = null;
	let active = true;
	let retryTimer = 0;
	let requestController = null;
	let firstBatchReported = false;
	const mediaLoader = createCreationMediaLoader(grid, { eagerCount: 6 });

	function notifyFirstRelatedBatch(meta) {
		if (firstBatchReported) return;
		firstBatchReported = true;
		if (typeof options.onFirstBatchReady === 'function') {
			options.onFirstBatchReady(meta);
		}
	}

	function relatedCardUrl(createdImageId) {
		return `/creations/${createdImageId}?from=${currentCreationId}`;
	}

	function isSentinelNearViewport() {
		if (!sentinel) return false;
		const rect = sentinel.getBoundingClientRect();
		return rect.top <= (window.innerHeight + 240);
	}

	function appendRelatedCards(items) {
		if (!items || items.length === 0) return;
		items.forEach((item) => {
			if (!item || typeof item !== 'object') return;
			const cid = item.created_image_id ?? item.id;
			if (!cid) return;
			const markup = creationCardMarkup(item, { hidePublishedBadge: true });
			const fragment = document.createRange().createContextualFragment(markup);
			const card = fragment.firstElementChild;
			if (!card) return;
			card.classList.add('creation-detail-related-card');
			card.__creationRecord = item;
			card.setAttribute('role', 'listitem');
			const href = relatedCardUrl(cid);
			card.setAttribute('data-related-creation', String(cid));
			card.style.cursor = 'pointer';
			card.addEventListener('click', () => {
				navigateCreationDetail(href);
			});
			grid.appendChild(card);
			mediaLoader.observe([card]);
		});
	}

	async function loadRelated(excludeIds = null) {
		if (!active || isLoading) return;
		isLoading = true;
		const controller = new AbortController();
		requestController = controller;
		const relatedFetchStart = performance.now();
		try {
			const params = new URLSearchParams();
			params.set('limit', String(RELATED_BATCH_SIZE));
			if (excludeIds && excludeIds.length > 0) params.set('exclude_ids', excludeIds.join(','));
			if (randomMode) params.set('force_random', '1');
			else if (relatedIds.length >= RECSYS_RANDOM_ONLY_SEEN_THRESHOLD) params.set('seen_count', String(relatedIds.length));
			const res = await fetch(`/api/creations/${currentCreationId}/related?${params}`, { credentials: 'include', signal: controller.signal });
			if (!active) return;
			if (!res.ok) {
				container.hidden = true;
				return;
			}
			const data = await res.json();
			if (!active) return;
			const rawItems = Array.isArray(data?.items) ? data.items : [];
			let items = [];
			hasMore = Boolean(data?.hasMore);
			if (randomMode) {
				// In random mode, allow previously seen IDs so the feed never stalls.
				items = rawItems.filter((it) => {
					const id = it?.created_image_id ?? it?.id;
					if (id == null) return false;
					relatedIds.push(id);
					return true;
				});
			} else {
				// Deterministic mode: dedupe strictly across what we've already rendered.
				items = rawItems.filter((it) => {
					const id = it?.created_image_id ?? it?.id;
					if (id == null || relatedIdsSet.has(id)) return false;
					relatedIdsSet.add(id);
					relatedIds.push(id);
					return true;
				});
			}
			if (items.length > 0) {
				container.hidden = false;
				const renderStart = performance.now();
				appendRelatedCards(items);
				notifyFirstRelatedBatch({
					count: items.length,
					fetchMs: Math.round(performance.now() - relatedFetchStart),
					renderMs: Math.round(performance.now() - renderStart)
				});
			} else if (!firstBatchReported && relatedIds.length === 0) {
				notifyFirstRelatedBatch({ count: 0, fetchMs: Math.round(performance.now() - relatedFetchStart), renderMs: 0 });
			}
			if (!hasMore) {
				randomMode = true;
				hasMore = true;
				if (sentinel) sentinel.hidden = false;
			}
		} catch (error) {
			if (error?.name !== 'AbortError' && active) container.hidden = true;
		} finally {
			isLoading = false;
			if (requestController === controller) requestController = null;
			// If the sentinel remains in view, continue auto-loading.
			// Use a small delay to avoid tight request loops when responses are sparse.
			if (active && hasMore && relatedIds.length > 0 && isSentinelNearViewport()) {
				retryTimer = window.setTimeout(() => {
					retryTimer = 0;
					loadMoreRelated();
				}, 180);
			}
		}
	}

	function loadMoreRelated() {
		if (!active || !hasMore || isLoading || relatedIds.length === 0) return;
		// Keep excludes tighter in random mode to reduce request lock-in.
		const excludeTail = randomMode
			? Math.min(40, RELATED_EXCLUDE_IDS_CAP)
			: RELATED_EXCLUDE_IDS_CAP;
		const excludeIds = [currentCreationId, ...relatedIds.slice(-excludeTail)];
		loadRelated(excludeIds);
	}

	function observeSentinel() {
		if (!active || !sentinel || !hasMore) return;
		relatedObserver = new IntersectionObserver((entries) => {
			entries.forEach((entry) => {
				if (entry.isIntersecting) loadMoreRelated();
			});
		}, { rootMargin: '200px', threshold: 0 });
		relatedObserver.observe(sentinel);
	}

	void loadRelated().then(() => {
		if (hasMore) observeSentinel();
	});
	return () => {
		if (!active) return;
		active = false;
		relatedObserver?.disconnect();
		relatedObserver = null;
		if (retryTimer) window.clearTimeout(retryTimer);
		retryTimer = 0;
		requestController?.abort();
		requestController = null;
		mediaLoader.disconnect();
	};
}

if (window.history && 'scrollRestoration' in window.history) {
	window.history.scrollRestoration = 'manual';
}

/** Per-load scroll engagement — avoid stealing position after the user has scrolled. */
const creationDetailScrollEngagement = {
	loadToken: 0,
	userScrolled: false,
	listenerBound: false,
};

function bindCreationDetailScrollEngagementListener() {
	if (creationDetailScrollEngagement.listenerBound) return;
	creationDetailScrollEngagement.listenerBound = true;
	const markScrolled = (event) => {
		const target = event.currentTarget;
		const y = target === window
			? (window.scrollY || document.documentElement.scrollTop || document.body.scrollTop || 0)
			: (target?.scrollTop || 0);
		if (y > 0) creationDetailScrollEngagement.userScrolled = true;
	};
	window.addEventListener('scroll', markScrolled, { passive: true });
	document.querySelector('.app-overlay__content')?.addEventListener('scroll', markScrolled, { passive: true });
}

/**
 * @param {number} loadToken
 * @param {{ resetUserScrolled?: boolean }} [options]
 */
function beginCreationDetailScrollEngagement(loadToken, options = {}) {
	bindCreationDetailScrollEngagementListener();
	creationDetailScrollEngagement.loadToken = loadToken;
	if (options.resetUserScrolled) {
		creationDetailScrollEngagement.userScrolled = false;
	}
}

function creationDetailUserHasScrolled() {
	return creationDetailScrollEngagement.userScrolled;
}

/**
 * @param {{ force?: boolean }} [options] — force: true for new-creation navigation only
 */
function resetCreationDetailScroll(options = {}) {
	const { force = false } = options;
	if (!force && creationDetailUserHasScrolled()) return;
	const overlayScroll = document.querySelector('.app-overlay__content');
	if (overlayScroll instanceof HTMLElement) {
		overlayScroll.scrollTo({ top: 0, behavior: 'auto' });
		return;
	}
	window.scrollTo({ top: 0, behavior: 'auto' });
	if (document.documentElement) document.documentElement.scrollTop = 0;
	if (document.body) document.body.scrollTop = 0;
}

/**
 * Per-load performance tracker for creation detail.
 * Logs time-to-ready per major UI region and the slowest step within each region.
 */
function createCreationDetailPerfTracker({ creationId, loadToken, isCurrentLoad }) {
	const pageStart = performance.now();
	const partLabels = {
		skeleton: 'Skeleton',
		creationApi: 'Creation API',
		likeMeta: 'Like metadata',
		viewerProfile: 'Viewer profile',
		lineage: 'Lineage (ancestors/descendants)',
		creatorProfile: 'Creator profile',
		detailPanel: 'Detail panel',
		contentAboveComments: 'Content above comments',
		hero: 'Hero media',
		groupHero: 'Group hero carousel',
		comments: 'Comments',
		related: 'Related creations'
	};
	/** @type {Record<string, { label: string, startedAt: number, steps: object[], readyAt: number|null, bottleneck: string|null, bottleneckMs: number, meta: object|null }>} */
	const parts = Object.create(null);
	const pendingReady = new Set();

	function ensurePart(name) {
		if (!parts[name]) {
			parts[name] = {
				label: partLabels[name] || name,
				startedAt: performance.now(),
				steps: [],
				readyAt: null,
				bottleneck: null,
				bottleneckMs: 0,
				meta: null
			};
		}
		return parts[name];
	}

	function expectReady(...names) {
		for (const name of names) pendingReady.add(name);
	}

	function recordStep(partName, stepName, ms, meta) {
		const part = ensurePart(partName);
		const rounded = Math.round(ms * 10) / 10;
		part.steps.push({ name: stepName, ms: rounded, meta: meta || null });
		if (ms > part.bottleneckMs) {
			part.bottleneckMs = ms;
			part.bottleneck = stepName;
		}
	}

	async function timeAsync(partName, stepName, fn) {
		const t0 = performance.now();
		try {
			return await fn();
		} finally {
			recordStep(partName, stepName, performance.now() - t0);
		}
	}

	function markReady(partName, extraMeta) {
		const part = ensurePart(partName);
		if (part.readyAt != null) return;
		part.readyAt = performance.now();
		if (extraMeta && typeof extraMeta === 'object') {
			part.meta = { ...(part.meta || {}), ...extraMeta };
		}
		pendingReady.delete(partName);
	}

	function skipPart(partName, reason) {
		pendingReady.delete(partName);
		const part = ensurePart(partName);
		part.readyAt = performance.now();
		part.meta = { skipped: reason || true };
	}

	async function waitAndLog(maxMs = 15000) {
		if (!CREATION_DETAIL_LOG_PAGE_LOAD_TIMING) return;
		const deadline = performance.now() + maxMs;
		while (pendingReady.size > 0 && performance.now() < deadline && isCurrentLoad()) {
			await new Promise((resolve) => setTimeout(resolve, 25));
		}
		logReport(pendingReady.size > 0 ? 'partial-timeout' : 'final');
	}

	function logReport(reason) {
		if (!CREATION_DETAIL_LOG_PAGE_LOAD_TIMING) return;
		if (!isCurrentLoad()) return;
		const now = performance.now();
		const rows = Object.values(parts).map((p) => {
			const readyAt = p.readyAt ?? now;
			return {
				part: p.label,
				timeToReadyMs: Math.round(readyAt - pageStart),
				partActiveMs: Math.round(readyAt - p.startedAt),
				bottleneck: p.bottleneck,
				bottleneckMs: Math.round(p.bottleneckMs),
				steps: p.steps,
				meta: p.meta
			};
		});
		rows.sort((a, b) => b.timeToReadyMs - a.timeToReadyMs);
		const totalMs = Math.round(now - pageStart);
		const aboveComments = rows.find((r) => r.part === partLabels.contentAboveComments);
		const summaryLines = rows.map((r) => {
			const slow = r.bottleneck ? `${r.bottleneck} (${r.bottleneckMs}ms)` : '—';
			return `  ${r.part}: ${r.timeToReadyMs}ms ready — slowest: ${slow}`;
		});
		const aboveCommentsLead = aboveComments
			? `★ ${aboveComments.part}: ${aboveComments.timeToReadyMs}ms — slowest gate: ${aboveComments.bottleneck || '—'}${aboveComments.bottleneckMs ? ` (${aboveComments.bottleneckMs}ms)` : ''}\n`
			: '';
		// eslint-disable-next-line no-console
		console.log(
			`[creation-detail perf] #${creationId} load#${loadToken} — ${totalMs}ms total (${reason})\n` +
			aboveCommentsLead +
			summaryLines.join('\n')
		);
		// eslint-disable-next-line no-console
		console.log('[creation-detail perf detail]', {
			creationId,
			loadToken,
			reason,
			totalMs,
			pending: [...pendingReady],
			parts: rows
		});
	}

	return {
		pageStart,
		expectReady,
		recordStep,
		timeAsync,
		markReady,
		skipPart,
		waitAndLog
	};
}

/** Survives across loadCreation() calls so refresh/edit can tear down the prior hero player. */
let creationDetailHeroVideoPlayer = null;
let creationDetailHeroVideoStackEl = null;
let creationDetailGroupHeroStackEl = null;
const CREATION_DETAIL_VIDEO_MUTE_PREFERENCE_KEY = 'chatDoomPreferMuted';

function getCreationDetailVideoMutedPreference() {
	try {
		return window.sessionStorage.getItem(CREATION_DETAIL_VIDEO_MUTE_PREFERENCE_KEY) === '1';
	} catch {
		return false;
	}
}

function setCreationDetailVideoMutedPreference(muted) {
	try {
		window.sessionStorage.setItem(CREATION_DETAIL_VIDEO_MUTE_PREFERENCE_KEY, muted ? '1' : '0');
	} catch {
		// Session storage may be unavailable; playback still uses the current choice.
	}
}

function clearCreationDetailSunoPlayer(imageWrapper) {
	const wrap =
		imageWrapper instanceof HTMLElement
			? imageWrapper
			: document.querySelector('[data-image]')?.closest?.('.creation-detail-image-wrapper');
	if (!(wrap instanceof HTMLElement)) return;
	wrap.querySelectorAll('[data-hosted-audio] audio').forEach((audio) => {
		audio.pause();
		audio.removeAttribute('src');
		audio.load();
	});
	wrap.classList.remove(
		'hero-audio-pending',
		'hero-audio-playing',
		'hero-youtube-pending',
		'hero-youtube-playing'
	);
	wrap
		.querySelectorAll(
			'[data-suno-play], [data-suno-embed], [data-youtube-play], [data-youtube-embed], [data-hosted-audio]'
		)
		.forEach((el) => el.remove());
}

function getCreationImportProvider(meta) {
	const importMeta =
		meta?.import && typeof meta.import === 'object' && !Array.isArray(meta.import)
			? meta.import
			: null;
	const provider =
		typeof importMeta?.provider === 'string' ? importMeta.provider.trim().toLowerCase() : '';
	return provider || '';
}

function isExternalImportCreation(mediaType, meta) {
	if (mediaType === 'audio') return true;
	return mediaType === 'video' && getCreationImportProvider(meta) === 'youtube';
}

function getCreationHostedAudioUrl(creation, meta) {
	if (getCreationImportProvider(meta) === 'suno') return '';
	const fromCreation =
		typeof creation?.audio_url === 'string' ? creation.audio_url.trim() : '';
	if (fromCreation) return fromCreation;
	const id = Number(creation?.id);
	const cdnId =
		meta?.audio && typeof meta.audio === 'object' && typeof meta.audio.cdn_id === 'string'
			? meta.audio.cdn_id.trim()
			: '';
	if (/^o_[a-f0-9]{24}$/.test(cdnId) && Number.isFinite(id) && id > 0) {
		return `/api/creations/${id}/audio`;
	}
	return '';
}

function hostedAudioDownloadFilename(creation, meta) {
	const fromMeta =
		meta?.audio && typeof meta.audio.filename === 'string' ? meta.audio.filename.trim() : '';
	if (fromMeta) {
		return fromMeta.replace(/[/\\]/g, '').slice(0, 200) || 'audio.mp3';
	}
	const title =
		typeof creation?.title === 'string' && creation.title.trim()
			? creation.title.trim()
			: 'audio';
	const stem = title.replace(/[/\\?%*:|"<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 80) || 'audio';
	const ct =
		meta?.audio && typeof meta.audio.content_type === 'string'
			? meta.audio.content_type.trim().toLowerCase()
			: '';
	let ext = 'mp3';
	if (ct.includes('wav')) ext = 'wav';
	else if (ct.includes('flac')) ext = 'flac';
	else if (ct.includes('ogg')) ext = 'ogg';
	else if (ct.includes('aac')) ext = 'aac';
	else if (ct.includes('mp4') || ct.includes('m4a')) ext = 'm4a';
	else if (ct.includes('webm')) ext = 'webm';
	else if (ct.includes('mpeg') || ct.includes('mp3')) ext = 'mp3';
	if (new RegExp(`\\.${ext}$`, 'i').test(stem)) return stem;
	return `${stem}.${ext}`;
}

/**
 * Cover + compact Suno-style play/timeline for CDN-hosted audio (no title, logo, or gradient).
 * @param {HTMLElement | null | undefined} imageWrapper
 * @param {object | null | undefined} creation
 * @param {object | null | undefined} meta
 */
function mountCreationDetailHostedAudio(imageWrapper, creation, meta) {
	if (!(imageWrapper instanceof HTMLElement)) return;
	clearCreationDetailSunoPlayer(imageWrapper);

	const src = getCreationHostedAudioUrl(creation, meta);
	if (!src) return;

	const title =
		typeof creation?.title === 'string' && creation.title.trim()
			? creation.title.trim()
			: 'Audio';
	const durationSec = Number(meta?.audio?.duration);

	imageWrapper.classList.add('hero-audio-playing');
	void hostedAudioPlayerModP.then(({ mountHostedAudioPlayer }) => {
		if (!imageWrapper.isConnected || !imageWrapper.classList.contains('hero-audio-playing')) {
			return;
		}
		mountHostedAudioPlayer(imageWrapper, {
			src,
			title,
			autoplay: true,
			...(Number.isFinite(durationSec) && durationSec > 0 ? { durationSec } : {}),
		});
	});
}

/**
 * Mount Suno as cover art + compact docked player (same as challenge vote, all sizes).
 * YouTube imports keep click-to-play separately.
 * @param {HTMLElement | null | undefined} imageWrapper
 * @param {object | null | undefined} meta
 */
function mountCreationDetailSunoPlayer(imageWrapper, meta, creation) {
	if (!(imageWrapper instanceof HTMLElement)) return;
	clearCreationDetailSunoPlayer(imageWrapper);

	const importMeta =
		meta?.import && typeof meta.import === 'object' && !Array.isArray(meta.import)
			? meta.import
			: null;
	const songId =
		typeof importMeta?.song_id === 'string' ? importMeta.song_id.trim() : '';
	const embedUrlRaw =
		typeof importMeta?.embed_url === 'string' ? importMeta.embed_url.trim() : '';
	const title = sunoCardTitleQuery(
		typeof importMeta?.title === 'string' ? importMeta.title : ''
	);

	let id = songId;
	if (!id && embedUrlRaw) {
		try {
			const parsed = new URL(embedUrlRaw);
			const host = parsed.hostname.toLowerCase();
			const match = parsed.pathname.match(/^\/embed\/([a-f0-9-]{36})\/?$/i);
			if (
				(host === 'suno.com' || host === 'www.suno.com') &&
				match?.[1]
			) {
				id = match[1];
			}
		} catch {
			id = '';
		}
	}
	if (!id || !/^[a-f0-9-]{36}$/i.test(id)) return;
	const coverUrl = typeof creation?.url === 'string' ? creation.url.trim() : '';
	const absoluteCoverUrl = coverUrl ? new URL(coverUrl, window.location.origin).toString() : '';
	const embedSrc = `/suno-card.html?id=${encodeURIComponent(id.toLowerCase())}${
		title ? `&t=${encodeURIComponent(title)}` : ''
	}${absoluteCoverUrl ? `&img=${encodeURIComponent(absoluteCoverUrl)}` : ''}`;

	imageWrapper.classList.add('hero-audio-playing');

	const embedWrap = document.createElement('div');
	embedWrap.className = 'creation-detail-suno-embed';
	embedWrap.setAttribute('data-suno-embed', '');
	const iframe = document.createElement('iframe');
	iframe.className = 'creation-detail-suno-embed-iframe';
	iframe.src = embedSrc;
	iframe.title = title || 'Suno song';
	iframe.setAttribute('allow', 'autoplay; encrypted-media; fullscreen');
	iframe.setAttribute('allowfullscreen', '');
	iframe.setAttribute('referrerpolicy', 'no-referrer-when-downgrade');
	embedWrap.appendChild(iframe);
	imageWrapper.appendChild(embedWrap);
}

function mountCreationDetailAudioPlayer(imageWrapper, creation, meta) {
	if (getCreationImportProvider(meta) === 'suno') {
		mountCreationDetailSunoPlayer(imageWrapper, meta, creation);
		return;
	}
	if (getCreationHostedAudioUrl(creation, meta)) {
		mountCreationDetailHostedAudio(imageWrapper, creation, meta);
		return;
	}
	clearCreationDetailSunoPlayer(imageWrapper);
}

/**
 * Cover + click-to-play YouTube iframe (no native video file).
 * @param {HTMLElement | null | undefined} imageWrapper
 * @param {object | null | undefined} meta
 */
function mountCreationDetailYoutubePlayer(imageWrapper, meta) {
	if (!(imageWrapper instanceof HTMLElement)) return;
	clearCreationDetailSunoPlayer(imageWrapper);

	const importMeta =
		meta?.import && typeof meta.import === 'object' && !Array.isArray(meta.import)
			? meta.import
			: null;
	const videoId =
		typeof importMeta?.video_id === 'string' ? importMeta.video_id.trim() : '';
	const embedUrlRaw =
		typeof importMeta?.embed_url === 'string' ? importMeta.embed_url.trim() : '';
	const title =
		typeof importMeta?.title === 'string' && importMeta.title.trim()
			? importMeta.title.trim()
			: videoId
				? `youtube ${videoId}`
				: 'YouTube video';

	let embedSrc = '';
	if (embedUrlRaw) {
		try {
			const parsed = new URL(embedUrlRaw);
			const host = parsed.hostname.toLowerCase();
			if (
				(host === 'www.youtube-nocookie.com' ||
					host === 'youtube-nocookie.com' ||
					host === 'www.youtube.com' ||
					host === 'youtube.com') &&
				parsed.pathname.startsWith('/embed/')
			) {
				embedSrc = parsed.toString();
			}
		} catch {
			embedSrc = '';
		}
	}
	if (!embedSrc && videoId && /^[a-zA-Z0-9_-]{6,}$/.test(videoId)) {
		embedSrc = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?rel=0`;
	}
	if (!embedSrc) return;

	if (imageWrapper.querySelector('[data-youtube-embed]')) return;
	const embedWrap = document.createElement('div');
	embedWrap.className = 'creation-detail-youtube-embed';
	embedWrap.setAttribute('data-youtube-embed', '');
	const iframe = document.createElement('iframe');
	iframe.className = 'creation-detail-youtube-embed-iframe';
	try {
		const playUrl = new URL(embedSrc);
		playUrl.searchParams.set('autoplay', '1');
		iframe.src = playUrl.toString();
	} catch {
		iframe.src = embedSrc;
	}
	iframe.title = title;
	iframe.setAttribute('allow', 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen');
	iframe.setAttribute('allowfullscreen', '');
	iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
	embedWrap.appendChild(iframe);
	imageWrapper.appendChild(embedWrap);
	imageWrapper.classList.remove('hero-audio-pending', 'hero-youtube-pending');
	imageWrapper.classList.add('hero-audio-playing', 'hero-youtube-playing');
}

function resetCreationDetailHeroVideoElement() {
	const videoEl = document.querySelector('[data-video]');
	const imageEl = document.querySelector('[data-image]');
	const imageWrapper = imageEl?.closest?.('.creation-detail-image-wrapper');
	const videoMutedBadgeEl = imageWrapper?.querySelector?.('[data-video-muted-badge]');
	if (videoEl instanceof HTMLVideoElement) {
		imageWrapper?.classList.remove(
			'hero-video-revealed',
			'hero-video-volume-controls',
			'hero-video-muted',
			'hero-video-paused',
			'hero-video-hover'
		);
		videoEl.style.removeProperty('opacity');
		try {
			videoEl.pause();
		} catch {
			// ignore
		}
		videoEl.controls = false;
		videoEl.removeAttribute('controls');
		videoEl.removeAttribute('poster');
		videoEl.removeAttribute('src');
		try {
			videoEl.load();
		} catch {
			// ignore
		}
	}
	if (videoMutedBadgeEl instanceof HTMLElement) videoMutedBadgeEl.hidden = true;
}

function pauseCreationDetailPlayingVideos() {
	if (creationDetailHeroVideoPlayer && typeof creationDetailHeroVideoPlayer.pause === 'function') {
		try {
			creationDetailHeroVideoPlayer.pause();
		} catch {
			// ignore
		}
	}
	document
		.querySelectorAll('.creation-detail-image-wrapper video, .creation-detail-hero video')
		.forEach((video) => {
			if (!(video instanceof HTMLVideoElement) || video.paused) return;
			try {
				video.pause();
			} catch {
				// ignore
			}
		});
}

function filenameFromVideoUrl(url, fallbackId) {
	const fallback = `parascene-${fallbackId}.mp4`;
	const raw = typeof url === 'string' ? url.trim() : '';
	if (!raw) return fallback;
	try {
		const path = new URL(raw, window.location.origin).pathname;
		const base = decodeURIComponent(path.split('/').pop() || '');
		if (base && /\.(mp4|webm|mov|m4v)$/i.test(base)) return base;
	} catch {
		// ignore
	}
	return fallback;
}

function videoMimeFromFilename(filename, blobType) {
	const type = typeof blobType === 'string' ? blobType.trim().toLowerCase() : '';
	if (type && type !== 'application/octet-stream' && type !== 'binary/octet-stream') return blobType;
	const name = String(filename || '').toLowerCase();
	if (name.endsWith('.webm')) return 'video/webm';
	if (name.endsWith('.mov')) return 'video/quicktime';
	if (name.endsWith('.m4v')) return 'video/x-m4v';
	return 'video/mp4';
}

function isMobileVideoDownloadShare() {
	const ua = navigator.userAgent || '';
	if (/Android|iPhone|iPod|Mobile/i.test(ua)) return true;
	if (/iPad/i.test(ua)) return true;
	return Number(navigator.maxTouchPoints) > 1 && /Mac/i.test(ua);
}

function canShareVideoFile(file) {
	if (!isMobileVideoDownloadShare()) return false;
	if (typeof navigator.share !== 'function') return false;
	if (typeof navigator.canShare !== 'function') return true;
	try {
		return navigator.canShare({ files: [file] });
	} catch {
		return false;
	}
}

function triggerAnchorDownload(objectUrl, filename) {
	const a = document.createElement('a');
	a.href = objectUrl;
	a.download = filename;
	a.rel = 'noopener';
	document.body.appendChild(a);
	a.click();
	a.remove();
}

function resolveOwnerDownloadableVideo() {
	if (lastDetailIsGroupCreation) {
		const source = lastGroupSourcesById.get(Number(lastGroupSelectedSourceId));
		if (!source) return null;
		if (source.mediaType !== 'video') return null;
		if (isExternalImportCreation('video', source.meta)) return null;
		const url = typeof source.videoUrl === 'string' ? source.videoUrl.trim() : '';
		if (!url) return null;
		return { url, id: Number(source.id) };
	}
	const creation = lastCreationMeta;
	if (!creation || typeof creation !== 'object') return null;
	const mediaType =
		typeof creation.media_type === 'string' ? creation.media_type.trim().toLowerCase() : '';
	if (mediaType !== 'video') return null;
	if (isExternalImportCreation(mediaType, creation.meta)) return null;
	const url = typeof creation.video_url === 'string' ? creation.video_url.trim() : '';
	if (!url) return null;
	const id = Number(creation.id);
	return { url, id: Number.isFinite(id) && id > 0 ? id : 0 };
}

async function downloadOwnerCreationVideo() {
	const target = resolveOwnerDownloadableVideo();
	if (!target?.url) {
		if (typeof showToast === 'function') {
			showToast(
				lastDetailIsGroupCreation
					? 'Select a video in the group to download.'
					: 'This video cannot be downloaded.'
			);
		}
		return;
	}
	const filename = filenameFromVideoUrl(target.url, target.id || 'video');
	if (typeof showToast === 'function') showToast('Downloading…');
	// The media endpoint authenticates the same-origin request, then redirects video
	// bytes to signed storage. Do not forward cookies to that cross-origin redirect:
	// credentialed CORS on the storage host can make fetch reject as a network error.
	const res = await fetch(target.url, { credentials: 'same-origin' });
	if (!res.ok) {
		throw new Error('Could not download video');
	}
	const blob = await res.blob();
	const file = new File([blob], filename, {
		type: videoMimeFromFilename(filename, blob.type || res.headers.get('Content-Type') || '')
	});
	if (canShareVideoFile(file)) {
		try {
			await navigator.share({ files: [file], title: filename });
			return;
		} catch (err) {
			if (err && typeof err === 'object' && err.name === 'AbortError') return;
		}
	}
	const objectUrl = URL.createObjectURL(blob);
	triggerAnchorDownload(objectUrl, filename);
	window.setTimeout(() => URL.revokeObjectURL(objectUrl), 4000);
}

async function downloadHostedCreationAudio() {
	const creation = lastCreationMeta;
	if (!creation || typeof creation !== 'object') {
		if (typeof showToast === 'function') showToast('This audio cannot be downloaded.');
		return;
	}
	const meta = creation.meta && typeof creation.meta === 'object' ? creation.meta : {};
	const src = getCreationHostedAudioUrl(creation, meta);
	if (!src) {
		if (typeof showToast === 'function') showToast('This audio cannot be downloaded.');
		return;
	}
	const filename = hostedAudioDownloadFilename(creation, meta);
	if (typeof showToast === 'function') showToast('Downloading…');
	const linkUrl = `${src}${src.includes('?') ? '&' : '?'}format=json`;
	const linkRes = await fetch(linkUrl, {
		credentials: 'include',
		headers: { Accept: 'application/json' }
	});
	if (!linkRes.ok) throw new Error('Could not download audio');
	const linkType = String(linkRes.headers.get('content-type') || '').toLowerCase();
	let blob;
	if (linkType.includes('json')) {
		const linkData = await linkRes.json().catch(() => null);
		const fileUrl = typeof linkData?.url === 'string' ? linkData.url.trim() : '';
		if (!fileUrl) throw new Error('Could not download audio');
		const res = await fetch(fileUrl, { credentials: 'omit' });
		if (!res.ok) throw new Error('Could not download audio');
		blob = await res.blob();
	} else {
		blob = await linkRes.blob();
	}
	const objectUrl = URL.createObjectURL(blob);
	triggerAnchorDownload(objectUrl, filename);
	window.setTimeout(() => URL.revokeObjectURL(objectUrl), 4000);
}

function pauseHeroVideoElement(video) {
	if (!(video instanceof HTMLVideoElement)) return;
	try {
		video.pause();
	} catch {
		// ignore
	}
	video.muted = true;
	video.removeAttribute('src');
	try {
		video.load();
	} catch {
		// ignore
	}
}

function stopCreationDetailHeroPlayback() {
	if (creationDetailHeroVideoPlayer && typeof creationDetailHeroVideoPlayer.teardown === 'function') {
		try {
			creationDetailHeroVideoPlayer.teardown();
		} catch {
			// ignore
		}
	}
	creationDetailHeroVideoPlayer = null;

	if (creationDetailHeroVideoStackEl?.parentNode) {
		creationDetailHeroVideoStackEl.parentNode.removeChild(creationDetailHeroVideoStackEl);
	}
	creationDetailHeroVideoStackEl = null;

	document.querySelectorAll('.creation-detail-group-hero-video-stack').forEach((stack) => {
		stack.querySelectorAll('video').forEach((video) => {
			pauseHeroVideoElement(video);
		});
		stack.remove();
	});

	document
		.querySelectorAll('.creation-detail-hero video, .creation-detail-image-wrapper video')
		.forEach((video) => {
			pauseHeroVideoElement(video);
		});

	if (creationDetailGroupHeroStackEl?.parentNode) {
		creationDetailGroupHeroStackEl.parentNode.removeChild(creationDetailGroupHeroStackEl);
	}
	creationDetailGroupHeroStackEl = null;

	document.querySelectorAll('.creation-detail-group-hero-stack').forEach((stack) => {
		stack.remove();
	});

	const imageEl = document.querySelector('[data-image]');
	const imageWrapper = imageEl?.closest?.('.creation-detail-image-wrapper');
	imageWrapper?.classList.remove(
		'group-video-playlist-active',
		'group-carousel-active',
		'hero-video-revealed',
		'hero-video-pending',
		'hero-video-volume-controls',
		'hero-video-muted',
		'hero-video-paused',
		'hero-video-hover'
	);
	if (imageEl instanceof HTMLImageElement) {
		imageEl.style.removeProperty('display');
	}
	resetCreationDetailHeroVideoElement();
}

function bindCreationDetailHeroPlaybackPagehide() {
	if (document.documentElement.dataset.prsnCreationDetailHeroStopBound === '1') return;
	document.documentElement.dataset.prsnCreationDetailHeroStopBound = '1';
	window.addEventListener('pagehide', () => {
		stopCreationDetailHeroPlayback();
	});
}

function bindCreationDetailEmbedStopPlaybackFromParent() {
	if (!isCreationDetailEmbed()) return;
	if (document.documentElement.dataset.prsnCreationDetailEmbedStopBound === '1') return;
	document.documentElement.dataset.prsnCreationDetailEmbedStopBound = '1';
	window.addEventListener('message', (event) => {
		if (event.origin !== window.location.origin) return;
		if (event.data?.type !== 'prsn-creation-detail-stop-playback') return;
		stopCreationDetailHeroPlayback();
	});
}

const ORGANIZER_ASSIGN_ROLES = [
	{ role: 'hero', label: 'Hero image' },
	{ role: 'results', label: 'Results highlight' },
	{ role: 'topic_vote', label: 'Theme vote' }
];

function organizerAssignEscape(value) {
	return String(value ?? '')
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&#39;');
}

function organizerAssignPhaseLabel(phase) {
	const p = String(phase || '').trim().toLowerCase();
	if (!p) return '';
	if (p === 'submit_and_vote') return 'submit + vote';
	return p.replace(/_/g, ' ');
}

/**
 * Fill the organizer-assign modal body (lazy — only called when the CTA is clicked).
 * @returns {Promise<'ok' | 'not_organizer' | 'empty' | 'error'>}
 */
async function fillOrganizerAssignModalContent(bodyEl, creationId, { isChallengeEntry = false } = {}) {
	if (!(bodyEl instanceof HTMLElement)) return 'error';
	bodyEl.innerHTML =
		'<p class="creation-detail-organizer-assign-hint">Loading challenges…</p>';

	let data = null;
	try {
		const res = await fetch(
			`/api/chat/challenges/organize/assignable?creation_id=${encodeURIComponent(String(creationId))}`,
			{ credentials: 'include' }
		);
		data = res.ok ? await res.json().catch(() => null) : null;
	} catch {
		bodyEl.innerHTML =
			'<p class="creation-detail-organizer-assign-blocked">Could not load challenge organizer tools.</p>';
		return 'error';
	}
	if (!data || data.ok !== true || data.is_organizer !== true) {
		bodyEl.innerHTML =
			'<p class="creation-detail-organizer-assign-blocked">Only challenge organizers can assign media.</p>';
		return 'not_organizer';
	}
	const challenges = Array.isArray(data.challenges) ? data.challenges : [];
	if (challenges.length === 0) {
		bodyEl.innerHTML =
			'<p class="creation-detail-organizer-assign-blocked">No challenges available to assign.</p>';
		return 'empty';
	}
	if (!bodyEl.isConnected) return 'error';

	const esc = organizerAssignEscape;
	const cid = Number(creationId);
	let selectedChallengeId = String(challenges[0].challenge_id);

	function selectedChallenge() {
		return (
			challenges.find((c) => String(c.challenge_id) === selectedChallengeId) || challenges[0]
		);
	}

	function renderRows() {
		const rowsHost = bodyEl.querySelector('[data-organizer-assign-rows]');
		if (!(rowsHost instanceof HTMLElement)) return;
		const ch = selectedChallenge();
		const slots = ch?.slots && typeof ch.slots === 'object' ? ch.slots : {};
		rowsHost.innerHTML = ORGANIZER_ASSIGN_ROLES.map(({ role, label }) => {
			const slot = slots[role] && typeof slots[role] === 'object' ? slots[role] : {};
			const assignedId = Number(slot.creation_id);
			const hasAssigned = Number.isFinite(assignedId) && assignedId > 0;
			const isThis = hasAssigned && assignedId === cid;
			const roleLocked = slot.locked === true;
			let currentHtml;
			if (isThis) {
				currentHtml = `<span class="creation-detail-organizer-assign-current creation-detail-organizer-assign-current-this">This creation</span>`;
			} else if (hasAssigned) {
				currentHtml = `<span class="creation-detail-organizer-assign-current">Currently <a href="/creations/${assignedId}" target="_blank" rel="noopener">#${assignedId}</a></span>`;
			} else if (slot.url) {
				currentHtml = `<span class="creation-detail-organizer-assign-current" title="${esc(slot.url)}">Currently an external link</span>`;
			} else {
				currentHtml = `<span class="creation-detail-organizer-assign-current creation-detail-organizer-assign-current-empty">Not set</span>`;
			}
			const btnLabel = roleLocked
				? 'Locked'
				: isThis
					? 'Remove'
					: hasAssigned || slot.url
						? 'Replace with this creation'
						: 'Use this creation';
			const btnAction = isThis ? 'remove' : 'assign';
			const disabledAttr =
				roleLocked || (isChallengeEntry && !isThis) ? ' disabled' : '';
			return `
			<div class="creation-detail-organizer-assign-row">
				<div class="creation-detail-organizer-assign-row-main">
					<span class="creation-detail-organizer-assign-role">${esc(label)}</span>
					${currentHtml}
				</div>
				<button type="button" class="btn-outlined creation-detail-organizer-assign-btn${isThis ? ' creation-detail-organizer-assign-btn-remove' : ''}"
					data-organizer-assign-action="${btnAction}" data-organizer-assign-role="${esc(role)}"${disabledAttr}>${esc(btnLabel)}</button>
			</div>`;
		}).join('');
	}

	function setStatus(message, isError) {
		const statusEl = bodyEl.querySelector('[data-organizer-assign-status]');
		if (!(statusEl instanceof HTMLElement)) return;
		statusEl.textContent = message || '';
		statusEl.hidden = !message;
		statusEl.classList.toggle('creation-detail-organizer-assign-status-error', Boolean(isError));
	}

	const optionsHtml = challenges
		.map((c) => {
			const phase = organizerAssignPhaseLabel(c.phase);
			const label = `${c.title}${phase ? ` — ${phase}` : ''}`;
			return `<option value="${esc(String(c.challenge_id))}">${esc(label)}</option>`;
		})
		.join('');

	bodyEl.innerHTML = `
		<p class="creation-detail-organizer-assign-hint">Attach this creation as hero, results, or theme-vote media. Assigning locks it (no publishing or entries) until removed.</p>
		${isChallengeEntry ? `<p class="creation-detail-organizer-assign-blocked">This creation is a challenge entry, so it can't double as organizer media.</p>` : ''}
		<label class="creation-detail-organizer-assign-select-label">
			<span>Challenge</span>
			<select class="creation-detail-organizer-assign-select" data-organizer-assign-challenge>${optionsHtml}</select>
		</label>
		<div class="creation-detail-organizer-assign-rows" data-organizer-assign-rows></div>
		<p class="creation-detail-organizer-assign-status" data-organizer-assign-status role="status" hidden></p>
	`;
	renderRows();

	const select = bodyEl.querySelector('[data-organizer-assign-challenge]');
	if (select instanceof HTMLSelectElement) {
		select.addEventListener('change', () => {
			selectedChallengeId = select.value;
			setStatus('');
			renderRows();
		});
	}

	bodyEl.onclick = async (e) => {
		const btn = e.target instanceof Element ? e.target.closest('[data-organizer-assign-action]') : null;
		if (!(btn instanceof HTMLButtonElement) || btn.disabled) return;
		const action = btn.getAttribute('data-organizer-assign-action');
		const role = btn.getAttribute('data-organizer-assign-role');
		const ch = selectedChallenge();
		if (!ch || !role) return;
		const roleLabel =
			ORGANIZER_ASSIGN_ROLES.find((r) => r.role === role)?.label?.toLowerCase() || 'media';
		const slot = ch.slots?.[role] || {};
		const replacingId = Number(slot.creation_id);
		if (
			action === 'assign' &&
			Number.isFinite(replacingId) &&
			replacingId > 0 &&
			replacingId !== cid &&
			!window.confirm(
				`"${ch.title}" already uses creation #${replacingId} as its ${roleLabel}. Replace it with this creation?`
			)
		) {
			return;
		}
		if (
			action === 'remove' &&
			!window.confirm(`Remove this creation as the ${roleLabel} for "${ch.title}"?`)
		) {
			return;
		}
		btn.disabled = true;
		setStatus('');
		try {
			const res = await fetch('/api/chat/challenges/organize/assign-creation', {
				method: 'POST',
				credentials: 'include',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					challenge_id: ch.challenge_id,
					role,
					created_image_id: cid,
					remove: action === 'remove'
				})
			});
			const out = await res.json().catch(() => ({}));
			if (!res.ok || out?.ok !== true) {
				setStatus(out?.message || out?.error || 'Could not update the challenge.', true);
				btn.disabled = false;
				return;
			}
			if (typeof showToast === 'function') {
				showToast(action === 'remove' ? `Removed as ${roleLabel}` : `Assigned as ${roleLabel}`);
			}
			refreshAfterMutation('challenge-organizer-assign', { creationId: cid });
		} catch (err) {
			setStatus(err?.message || 'Could not update the challenge.', true);
			btn.disabled = false;
		}
	};

	return 'ok';
}

const CREATION_DETAIL_IN_FLIGHT_POLL_MS = 15_000;
const CREATION_DETAIL_IN_FLIGHT_POLL_MAX = 80;
let creationDetailInFlightPollTimer = null;
let creationDetailInFlightPollCount = 0;
let creationDetailInFlightPollId = null;

function stopCreationDetailInFlightPoll() {
	if (creationDetailInFlightPollTimer) {
		clearTimeout(creationDetailInFlightPollTimer);
		creationDetailInFlightPollTimer = null;
	}
}

function scheduleCreationDetailInFlightPoll(creationId) {
	const id = String(creationId ?? '');
	if (!id) return;
	if (creationDetailInFlightPollId !== id) {
		creationDetailInFlightPollId = id;
		creationDetailInFlightPollCount = 0;
	}
	stopCreationDetailInFlightPoll();
	if (creationDetailInFlightPollCount >= CREATION_DETAIL_IN_FLIGHT_POLL_MAX) return;
	creationDetailInFlightPollTimer = window.setTimeout(() => {
		creationDetailInFlightPollTimer = null;
		creationDetailInFlightPollCount += 1;
		void loadCreation();
	}, CREATION_DETAIL_IN_FLIGHT_POLL_MS);
}

// Group members still generating (a project video lands in its group before
// the media exists). Poll each waiting slot and keep its overlay honest:
// place updates, QUEUED → Generating…, then the real thumb on completion.
const CREATION_DETAIL_GROUP_MEMBER_POLL_MS = 15_000;
const CREATION_DETAIL_GROUP_MEMBER_POLL_MAX = 80;
let creationDetailGroupMemberPollTimer = null;
let creationDetailGroupMemberPollKey = '';
let creationDetailGroupMemberPollCount = 0;
// One full refresh per member per page view when it finishes while selected
// (updates the hero); guards against reload loops if the group meta lags.
const creationDetailGroupMemberReloadedIds = new Set();
// Last live status/meta per waiting member (the group snapshot has neither
// the current status nor line_place); the hero mounts from this when the
// member is selected between polls.
const creationDetailGroupMemberLiveState = new Map();

function stopCreationDetailGroupMemberPoll() {
	if (creationDetailGroupMemberPollTimer) {
		clearTimeout(creationDetailGroupMemberPollTimer);
		creationDetailGroupMemberPollTimer = null;
	}
}

function creationDetailGroupWaitButtons() {
	return Array.from(
		document.querySelectorAll(
			'[data-detail-content] [data-group-source-status][data-group-source-thumb]'
		)
	).filter((el) => el instanceof HTMLElement);
}

function scheduleCreationDetailGroupMemberPoll(creationId) {
	const id = String(creationId ?? '');
	if (!id) return;
	if (creationDetailGroupMemberPollKey !== id) {
		creationDetailGroupMemberPollKey = id;
		creationDetailGroupMemberPollCount = 0;
		creationDetailGroupMemberReloadedIds.clear();
		creationDetailGroupMemberLiveState.clear();
	}
	stopCreationDetailGroupMemberPoll();
	if (!creationDetailGroupWaitButtons().length) return;
	if (creationDetailGroupMemberPollCount >= CREATION_DETAIL_GROUP_MEMBER_POLL_MAX) return;
	// First poll fires fast so the place-in-line chip appears right away
	// (the group snapshot doesn't carry it); later polls are relaxed.
	const delay =
		creationDetailGroupMemberPollCount === 0 ? 1000 : CREATION_DETAIL_GROUP_MEMBER_POLL_MS;
	creationDetailGroupMemberPollTimer = window.setTimeout(() => {
		creationDetailGroupMemberPollTimer = null;
		creationDetailGroupMemberPollCount += 1;
		void pollCreationDetailGroupMembersOnce(id);
	}, delay);
}

async function pollCreationDetailGroupMembersOnce(creationId) {
	const escapeAttr = (v) =>
		String(v ?? '')
			.replace(/&/g, '&amp;')
			.replace(/</g, '&lt;')
			.replace(/>/g, '&gt;')
			.replace(/"/g, '&quot;');
	for (const btn of creationDetailGroupWaitButtons()) {
		const sourceId = Number(btn.getAttribute('data-group-source-thumb'));
		if (!Number.isFinite(sourceId) || sourceId <= 0) continue;
		let payload = null;
		try {
			const res = await fetch(`/api/create/images/${sourceId}`, { credentials: 'include' });
			if (!res.ok) continue;
			payload = await res.json();
		} catch {
			continue;
		}
		const row =
			payload?.creation || payload?.image || payload?.data || payload || {};
		const status = String(row.status || '').trim().toLowerCase();
		const rowMeta = row.meta && typeof row.meta === 'object' ? row.meta : {};
		const timedOut = isCreationTimedOutDisplay(status, rowMeta);
		if (isCreationGpuInFlight(status) || timedOut) {
			const stored = lastGroupSourcesById.get(sourceId);
			if (stored) {
				stored.status = status;
				stored.meta = rowMeta;
			}
			creationDetailGroupMemberLiveState.set(sourceId, { status, meta: rowMeta });
			btn.setAttribute('data-group-source-status', status);
			const nextWaitHtml = creationGpuWaitMarkup(status, creationLinePlace(rowMeta), {
				meta: rowMeta,
				key: `id:${sourceId}`,
			});
			const wait = btn.querySelector('[data-creation-gpu-wait]');
			if (wait instanceof HTMLElement) wait.outerHTML = nextWaitHtml;
			if (btn.classList.contains('is-active')) {
				// This member is selected in the hero; keep that overlay live too.
				const heroWait = document
					.querySelector('.creation-detail-image-wrapper')
					?.querySelector('[data-creation-gpu-wait]');
				if (heroWait instanceof HTMLElement) heroWait.outerHTML = nextWaitHtml;
				const retryBtn = document.querySelector('[data-detail-content] [data-retry-btn]');
				if (timedOut && !retryBtn && !creationDetailGroupMemberReloadedIds.has(sourceId)) {
					creationDetailGroupMemberReloadedIds.add(sourceId);
					void loadCreation();
					return;
				}
			}
			continue;
		}
		// Terminal. Swap in the thumb when we have one; otherwise leave the
		// slot to the next full render (the group meta gets re-stamped when
		// the finished member is filed).
		const thumbRaw =
			(typeof row.thumbnail_url === 'string' && row.thumbnail_url.trim()) ||
			(typeof row.url === 'string' && row.url.trim()) ||
			(typeof row.file_path === 'string' && row.file_path.trim()) ||
			'';
		const thumb = nsfwMediaUrl(thumbRaw, lastCreationMeta, { revealed: detailNsfwAllowsClear(), sourceVariant: 'original' });
		creationDetailGroupMemberLiveState.delete(sourceId);
		btn.removeAttribute('data-group-source-status');
		if (status === 'completed' && thumb) {
			btn.classList.remove(
				'creation-detail-group-item-fallback',
				'creation-detail-group-thumb--waiting'
			);
			btn.innerHTML = `<img src="${escapeAttr(thumb)}" alt="" loading="eager" decoding="async">`;
			if (
				btn.classList.contains('is-active') &&
				!creationDetailGroupMemberReloadedIds.has(sourceId)
			) {
				// Finished while selected: refresh once so the hero picks up
				// the real media instead of the wait placeholder.
				creationDetailGroupMemberReloadedIds.add(sourceId);
				void loadCreation();
				return;
			}
		}
	}
	scheduleCreationDetailGroupMemberPoll(creationId);
}

async function loadCreation() {
	applyCreationDetailNsfwMedia = () => { void loadCreation(); };
	stopCreationDetailHeroPlayback();
	stopCreationDetailInFlightPoll();
	stopCreationDetailGroupMemberPoll();

	const detailContent = document.querySelector('[data-detail-content]');
	const imageEl = document.querySelector('[data-image]');
	const backgroundEl = document.querySelector('[data-background]');
	const imageWrapper = imageEl?.closest?.('.creation-detail-image-wrapper');
	const videoEl = document.querySelector('[data-video]');
	const videoMutedBadgeEl = imageWrapper?.querySelector?.('[data-video-muted-badge]') || null;
	const groupHeroPrevBtn = imageWrapper?.querySelector?.('[data-group-hero-prev]') || null;
	const groupHeroNextBtn = imageWrapper?.querySelector?.('[data-group-hero-next]') || null;
	const heroImagePreloadPromises = new Map();
	const heroImageWarmUrls = new Set();
	const groupHeroImageBySourceId = new Map();

	if (!detailContent || !imageEl || !backgroundEl) return;

	if (detailContent.dataset.creationSeedPainted !== '1') showCreationDetailContentSkeleton(detailContent);
	const seedHeroDecoded =
		imageEl instanceof HTMLImageElement && imageEl.complete && imageEl.naturalWidth > 0;
	if (!seedHeroDecoded) {
		prepareCreationDetailHeroForLoad(imageEl, imageWrapper);
	} else {
		imageWrapper?.classList.remove('image-loading');
		if (imageWrapper instanceof HTMLElement) delete imageWrapper.dataset.heroResolving;
	}

	if (creationDetailInlineLightboxMod && !detailContent.dataset.prsnInlineLightboxBound) {
		detailContent.dataset.prsnInlineLightboxBound = '1';
		creationDetailInlineLightboxMod.bindChatInlineImageLightboxClickDelegation(detailContent, {
			bubbleSelector: null,
			openHooks: {},
		});
	}

	const loadToken = ++loadCreationSequence;
	beginCreationDetailScrollEngagement(loadToken);
	const isCurrentLoad = () => loadToken === loadCreationSequence;
	/** @type {{ current: ReturnType<typeof createCreationDetailPerfTracker> | null }} */
	const perfRef = { current: null };

	function markHeroReady(meta) {
		perfRef.current?.markReady('hero', meta);
		releaseDetailHeroLayout(imageWrapper);
	}

	function applyLoadedImageState() {
		if (imageWrapper?.dataset.heroLayoutKnown !== '1' && imageEl.naturalWidth > 0) {
			applyInitialDetailHeroLayout(imageWrapper, { width: imageEl.naturalWidth, height: imageEl.naturalHeight });
		}
		const modIcon = imageWrapper?.querySelector('.creation-detail-error-icon-moderated');
		if (modIcon) modIcon.remove();
		if (!heroVideoAwaitingReveal()) {
			imageWrapper?.classList.remove('image-loading', 'image-error', 'image-error-moderated', 'hero-aspect-pending');
			clearHeroGpuWait();
		}
		if (imageWrapper) delete imageWrapper.dataset.heroResolving;
		const url = String(heroImageDisplayedUrl() || '').trim();
		if (url) {
			imageEl.dataset.currentUrl = url;
			setHeroBackgroundUrl(url);
		}
		imageEl.classList.remove('is-hero-concealed');
		markHeroReady({ state: 'image' });
	}

	function heroImageDisplayedUrl() {
		return (
			imageEl.dataset.currentUrl ||
			imageEl.currentSrc ||
			imageEl.getAttribute('src') ||
			''
		);
	}

	function heroVideoAwaitingReveal() {
		if (!videoEl || !imageWrapper) return false;
		if (imageWrapper.classList.contains('group-video-playlist-active')) return false;
		if (imageWrapper.classList.contains('hero-video-pending')) return true;
		return heroPlaybackVideoHasSource(videoEl) && !imageWrapper.classList.contains('hero-video-revealed');
	}

	function ensureHeroImageVisible() {
		if (!heroImageHasDecoded()) return;
		imageEl.classList.remove('is-hero-concealed');
		if (!heroVideoAwaitingReveal()) {
			imageWrapper?.classList.remove('image-loading', 'image-error', 'image-error-moderated', 'hero-aspect-pending');
		}
		if (imageWrapper) delete imageWrapper.dataset.heroResolving;
	}

	/** @returns {boolean} true if src was assigned (false = already on this url) */
	function assignHeroImageSrc(url) {
		const next = String(url || '').trim();
		if (!next) return false;
		const prev = String(heroImageDisplayedUrl() || '').trim();
		if (prev && urlsMatch(prev, next)) {
			imageEl.dataset.currentUrl = next;
			return false;
		}
		imageEl.dataset.currentUrl = next;
		if (!(imageEl.complete && imageEl.naturalWidth > 0 && urlsMatch(imageEl.currentSrc || imageEl.src, next))) {
			imageEl.classList.add('is-hero-concealed');
		}
		imageEl.src = next;
		return true;
	}

	function normalizeHeroMediaUrl(url) {
		const raw = String(url || '').trim();
		if (!raw) return '';
		try {
			const parsed = new URL(raw, window.location.origin);
			if (parsed.searchParams.has('creation_id')) {
				parsed.searchParams.delete('creation_id');
			}
			if (!parsed.searchParams.toString()) {
				parsed.search = '';
			}
			return parsed.href;
		} catch {
			return raw;
		}
	}

	function urlsMatch(a, b) {
		const left = String(a || '').trim();
		const right = String(b || '').trim();
		if (!left || !right) return false;
		if (left === right) return true;
		const normLeft = normalizeHeroMediaUrl(left);
		const normRight = normalizeHeroMediaUrl(right);
		if (normLeft && normRight && normLeft === normRight) return true;
		try {
			return new URL(left, window.location.origin).href === new URL(right, window.location.origin).href;
		} catch {
			return false;
		}
	}

	function setHeroBackgroundUrl(url) {
		if (!backgroundEl) return;
		const next = String(url || '').trim();
		const prev = String(backgroundEl.dataset.bgUrl || '').trim();
		if (!next) {
			if (prev || backgroundEl.style.backgroundImage) {
				delete backgroundEl.dataset.bgUrl;
				backgroundEl.style.backgroundImage = '';
			}
			return;
		}
		if (prev && urlsMatch(prev, next)) return;
		backgroundEl.dataset.bgUrl = next;
		backgroundEl.style.backgroundImage = `url("${next.replace(/"/g, '\\"')}")`;
	}

	function heroImageHasDecoded() {
		return Boolean(imageEl.getAttribute('src') && imageEl.complete && imageEl.naturalWidth > 0);
	}

	function hasLoadedHeroImage() {
		return heroImageHasDecoded() && !imageEl.classList.contains('is-hero-concealed');
	}

	function clearHeroImage() {
		setHeroBackgroundUrl('');
		imageEl.classList.add('is-hero-concealed');
		imageEl.removeAttribute('src');
		delete imageEl.dataset.currentUrl;
		delete imageEl.dataset.pendingUrl;
		if (typeof removeAudioCoverWaveform === 'function') {
			removeAudioCoverWaveform(imageWrapper);
		}
	}

	function heroPlaybackVideoHasSource(video) {
		if (!(video instanceof HTMLVideoElement)) return false;
		return Boolean(String(video.currentSrc || video.getAttribute('src') || video.src || '').trim());
	}

	function syncHeroVideoMutedBadge() {
		if (!videoMutedBadgeEl || !imageWrapper) return;
		const activeVideo = getActiveHeroPlaybackVideo();
		const hasPlayback =
			Boolean(activeVideo) &&
			heroPlaybackVideoHasSource(activeVideo) &&
			(imageWrapper.classList.contains('group-video-playlist-active') ||
				imageWrapper.classList.contains('hero-video-revealed'));
		const isMuted = hasPlayback && activeVideo.muted;

		imageWrapper.classList.toggle('hero-video-volume-controls', hasPlayback);
		imageWrapper.classList.toggle('hero-video-muted', isMuted);
		imageWrapper.classList.toggle('hero-video-paused', hasPlayback && activeVideo.paused);

		if (!hasPlayback) {
			videoMutedBadgeEl.hidden = true;
			return;
		}

		videoMutedBadgeEl.hidden = false;
		const muteOn = videoMutedBadgeEl.querySelector('[data-video-muted-icon-on]');
		const muteOff = videoMutedBadgeEl.querySelector('[data-video-muted-icon-off]');
		if (muteOn instanceof HTMLElement) muteOn.hidden = !isMuted;
		if (muteOff instanceof HTMLElement) muteOff.hidden = isMuted;
		videoMutedBadgeEl.setAttribute('aria-label', isMuted ? 'Unmute video' : 'Mute video');
		setCreationDetailVideoMutedPreference(isMuted);
	}

	function toggleHeroVideoMute() {
		const activeVideo = getActiveHeroPlaybackVideo();
		if (!activeVideo) return;
		const nextMuted = !activeVideo.muted;
		setCreationDetailVideoMutedPreference(nextMuted);
		if (creationDetailHeroVideoPlayer && typeof creationDetailHeroVideoPlayer.setMuted === 'function') {
			creationDetailHeroVideoPlayer.setMuted(nextMuted);
		}
		for (const video of getAllHeroPlaybackVideos()) {
			video.muted = nextMuted;
			if (nextMuted) video.setAttribute('muted', '');
			else video.removeAttribute('muted');
		}
		syncHeroVideoMutedBadge();
		if (!nextMuted && activeVideo.paused && typeof safeMediaPlay === 'function') {
			safeMediaPlay(activeVideo);
		}
	}

	function getActiveHeroPlaybackVideo() {
		if (imageWrapper?.classList.contains('group-video-playlist-active') && creationDetailHeroVideoStackEl) {
			const fromDom = creationDetailHeroVideoStackEl.querySelector('video.creation-detail-group-hero-video.is-active');
			if (fromDom instanceof HTMLVideoElement && heroPlaybackVideoHasSource(fromDom)) {
				return fromDom;
			}
			if (creationDetailHeroVideoPlayer && typeof creationDetailHeroVideoPlayer.getActiveVideo === 'function') {
				const fromPlayer = creationDetailHeroVideoPlayer.getActiveVideo();
				if (fromPlayer instanceof HTMLVideoElement && heroPlaybackVideoHasSource(fromPlayer)) {
					return fromPlayer;
				}
			}
			const fromAny = creationDetailHeroVideoStackEl.querySelector('video.creation-detail-group-hero-video');
			if (fromAny instanceof HTMLVideoElement && heroPlaybackVideoHasSource(fromAny)) {
				return fromAny;
			}
		}
		return null;
	}

	function getAllHeroPlaybackVideos() {
		if (imageWrapper?.classList.contains('group-video-playlist-active') && creationDetailHeroVideoPlayer) {
			if (typeof creationDetailHeroVideoPlayer.getVideos === 'function') {
				return creationDetailHeroVideoPlayer.getVideos().filter((video) => video instanceof HTMLVideoElement);
			}
			return Array.from(creationDetailHeroVideoStackEl?.querySelectorAll?.('video.creation-detail-group-hero-video') || [])
				.filter((video) => video instanceof HTMLVideoElement);
		}
		return [];
	}

	function bindHeroPlaybackVolumeListeners() {
		for (const activeVideo of getAllHeroPlaybackVideos()) {
			if (!(activeVideo instanceof HTMLVideoElement)) continue;
			if (activeVideo.dataset.heroVolumeSyncAttached === '1') continue;
			activeVideo.dataset.heroVolumeSyncAttached = '1';
			activeVideo.addEventListener('volumechange', () => {
				syncHeroVideoMutedBadge();
			});
		}
	}

	function resetHeroVideo() {
		if (!videoEl) return;
		imageWrapper?.classList.remove(
			'hero-video-revealed',
			'hero-video-volume-controls',
			'hero-video-muted',
			'hero-video-paused',
			'hero-video-hover'
		);
		videoEl.style.removeProperty('opacity');
		videoEl.pause?.();
		videoEl.controls = false;
		videoEl.removeAttribute('controls');
		videoEl.removeAttribute('poster');
		videoEl.removeAttribute('src');
		try {
			videoEl.load();
		} catch {
			// ignore
		}
		if (videoMutedBadgeEl) videoMutedBadgeEl.hidden = true;
	}

	function appendCreationIdToMediaUrl(url, delegatedCreationId) {
		const raw = String(url || '').trim();
		const id = Number(delegatedCreationId);
		if (!raw || !Number.isFinite(id) || id <= 0) return raw;
		if (!raw.includes('/api/images/created/') && !raw.includes('/api/videos/created/') && !raw.includes('/api/creations/media/')) return raw;
		try {
			const parsed = new URL(raw, 'http://localhost');
			parsed.searchParams.set('creation_id', String(id));
			return `${parsed.pathname}${parsed.search}${parsed.hash}`;
		} catch {
			const sep = raw.includes('?') ? '&' : '?';
			return `${raw}${sep}creation_id=${encodeURIComponent(String(id))}`;
		}
	}

	function preloadHeroImageUrl(url) {
		const key = String(url || '').trim();
		if (!key) return Promise.resolve();
		const cached = heroImagePreloadPromises.get(key);
		if (cached) return cached;
		const promise = new Promise((resolve) => {
			const im = new Image();
			im.onload = () => {
				heroImageWarmUrls.add(key);
				if (typeof im.decode === 'function') {
					im.decode()
						.then(() => resolve({ ok: true }))
						.catch(() => resolve({ ok: true }));
					return;
				}
				resolve({ ok: true });
			};
			im.onerror = () => resolve({ ok: false });
			im.decoding = 'async';
			if ('fetchPriority' in im) {
				im.fetchPriority = 'high';
			}
			im.src = key;
			if (im.complete && im.naturalWidth > 0) {
				heroImageWarmUrls.add(key);
				resolve({ ok: true });
			}
		});
		heroImagePreloadPromises.set(key, promise);
		return promise;
	}

	function waitForImgElementReady(img) {
		if (!(img instanceof HTMLImageElement)) return Promise.resolve(false);
		const finish = () => {
			if (typeof img.decode === 'function') {
				return img.decode().then(() => true).catch(() => true);
			}
			return Promise.resolve(true);
		};
		if (img.complete && img.naturalWidth > 0) {
			return finish();
		}
		return new Promise((resolve) => {
			const done = (ok) => {
				img.removeEventListener('load', onLoad);
				img.removeEventListener('error', onError);
				resolve(ok);
			};
			const onLoad = () => {
				finish().then(() => done(true));
			};
			const onError = () => done(false);
			img.addEventListener('load', onLoad);
			img.addEventListener('error', onError);
		});
	}

	function showHeroImage(nextUrl, options = {}) {
		imageWrapper?.removeAttribute('data-hero-timeout');
		const deferBackground = options.deferBackground === true;
		const url = nsfwMediaUrl(String(nextUrl || '').trim(), lastCreationMeta, { revealed: detailNsfwAllowsClear(), sourceVariant: 'original' });
		if (!url) return;
		const currentUrl = String(heroImageDisplayedUrl() || '').trim();
		if (urlsMatch(currentUrl, url)) {
			imageEl.dataset.currentUrl = url;
			if (heroImageHasDecoded()) {
				if (!heroVideoAwaitingReveal()) {
					applyLoadedImageState();
				}
				return;
			}
			imageWrapper?.classList.remove('image-error', 'image-error-moderated');
			imageWrapper?.classList.add('image-loading');
			if (!currentUrl) {
				assignHeroImageSrc(url);
			}
			return;
		}

		const keepCurrentImageVisible = hasLoadedHeroImage();
		resetHeroVideo();
		const modIcon = imageWrapper?.querySelector('.creation-detail-error-icon-moderated');
		if (modIcon) modIcon.remove();
		imageWrapper?.classList.remove('image-error', 'image-error-moderated');
		imageWrapper?.classList.toggle('image-loading', !keepCurrentImageVisible);
		if (!keepCurrentImageVisible) {
			imageEl.classList.add('is-hero-concealed');
		}
		imageEl.dataset.pendingUrl = url;
		if (heroImageWarmUrls.has(url)) {
			delete imageEl.dataset.pendingUrl;
			if (!assignHeroImageSrc(url)) {
				ensureHeroImageVisible();
				return;
			}
			if (imageEl.complete && imageEl.naturalWidth > 0) {
				applyLoadedImageState();
			} else {
				if (!deferBackground) setHeroBackgroundUrl(url);
				ensureHeroImageVisible();
			}
			return;
		}

		preloadHeroImageUrl(url).then((result) => {
			if (!isCurrentLoad() || imageEl.dataset.pendingUrl !== url) return;
			if (!result?.ok) {
				delete imageEl.dataset.pendingUrl;
				if (heroImageHasDecoded()) {
					applyLoadedImageState();
					return;
				}
				imageEl.classList.add('is-hero-concealed');
				if (imageWrapper?.classList.contains('hero-video-pending')) return;
				clearHeroImage();
				imageWrapper?.classList.remove('image-loading');
				imageWrapper?.classList.add('image-error');
				markHeroReady({ state: 'image-preload-error' });
				return;
			}
			delete imageEl.dataset.pendingUrl;
			if (!assignHeroImageSrc(url)) {
				ensureHeroImageVisible();
				return;
			}
			if (imageEl.complete && imageEl.naturalWidth > 0) {
				applyLoadedImageState();
			} else {
				if (!deferBackground) setHeroBackgroundUrl(url);
				ensureHeroImageVisible();
			}
		});
	}

	function teardownGroupHeroVideoPlayer() {
		if (creationDetailHeroVideoPlayer && typeof creationDetailHeroVideoPlayer.teardown === 'function') {
			creationDetailHeroVideoPlayer.teardown();
		}
		creationDetailHeroVideoPlayer = null;
		if (creationDetailHeroVideoStackEl && creationDetailHeroVideoStackEl.parentNode) {
			creationDetailHeroVideoStackEl.parentNode.removeChild(creationDetailHeroVideoStackEl);
		}
		creationDetailHeroVideoStackEl = null;
		imageWrapper?.classList.remove(
			'group-video-playlist-active',
			'hero-video-revealed',
			'hero-video-volume-controls',
			'hero-video-muted',
			'hero-video-paused',
			'hero-video-hover'
		);
		if (videoMutedBadgeEl) videoMutedBadgeEl.hidden = true;
	}

	function teardownGroupHeroCarousel() {
		teardownGroupHeroVideoPlayer();
		if (creationDetailGroupHeroStackEl && creationDetailGroupHeroStackEl.parentNode) {
			creationDetailGroupHeroStackEl.parentNode.removeChild(creationDetailGroupHeroStackEl);
		}
		creationDetailGroupHeroStackEl = null;
		groupHeroImageBySourceId.clear();
		imageWrapper?.classList.remove('group-carousel-active');
		imageEl.style.removeProperty('display');
	}

	function setGroupHeroCarouselActive(sourceId) {
		const sid = Number(sourceId);
		const activeImg = groupHeroImageBySourceId.get(sid);
		if (!activeImg) return false;
		for (const [id, img] of groupHeroImageBySourceId.entries()) {
			const isActive = Number(id) === sid;
			img.classList.toggle('is-active', isActive);
		}
		const activeUrl = String(activeImg.getAttribute('src') || '').trim();
		if (activeUrl) setHeroBackgroundUrl(activeUrl);
		imageWrapper?.classList.remove('image-loading', 'image-error', 'image-error-moderated', 'hero-aspect-pending');
		return true;
	}

	async function mountGroupHeroCarousel(sources, initialSourceId) {
		const usable = (Array.isArray(sources) ? sources : [])
			.filter((source) => source && typeof source === 'object')
			.map((source) => ({
				id: Number(source.id),
				url: typeof source.filePath === 'string' ? source.filePath.trim() : '',
				title: typeof source.title === 'string' ? source.title : 'Grouped creation image',
			}))
			.filter((source) => Number.isFinite(source.id) && source.id > 0 && source.url);
		if (!imageWrapper || usable.length === 0) return false;
		teardownGroupHeroCarousel();
		const stack = document.createElement('div');
		stack.className = 'creation-detail-group-hero-stack';
		const initialId = Number(initialSourceId);
		for (const source of usable) {
			const img = document.createElement('img');
			img.className = 'creation-detail-group-hero-image';
			img.alt = source.title;
			img.decoding = 'async';
			img.loading = 'eager';
			img.src = source.url;
			groupHeroImageBySourceId.set(source.id, img);
			stack.appendChild(img);
		}
		creationDetailGroupHeroStackEl = stack;
		imageWrapper.appendChild(stack);

		let activeId = initialId;
		if (!groupHeroImageBySourceId.has(activeId)) {
			activeId = usable[0]?.id;
		}
		const activeImg = groupHeroImageBySourceId.get(activeId);
		const activeReady = activeImg ? await waitForImgElementReady(activeImg) : false;
		if (!isCurrentLoad()) return false;
		if (!activeReady) {
			teardownGroupHeroCarousel();
			return false;
		}

		imageWrapper.classList.add('group-carousel-active');
		if (!setGroupHeroCarouselActive(activeId)) {
			const first = usable[0];
			setGroupHeroCarouselActive(first.id);
		}
		return true;
	}

	function preloadHeroVideoUrl(url) {
		const key = String(url || '').trim();
		if (!key) return Promise.resolve({ ok: false });
		return new Promise((resolve) => {
			const video = document.createElement('video');
			video.preload = 'auto';
			const done = (ok) => {
				video.removeEventListener('canplay', onReady);
				video.removeEventListener('loadeddata', onReady);
				video.removeEventListener('error', onError);
				resolve({ ok });
			};
			const onReady = () => done(true);
			const onError = () => done(false);
			video.addEventListener('canplay', onReady, { once: true });
			video.addEventListener('loadeddata', onReady, { once: true });
			video.addEventListener('error', onError, { once: true });
			video.src = key;
			try {
				video.load();
			} catch {
				done(false);
				return;
			}
			window.setTimeout(() => done(video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA), 8000);
		});
	}

	async function mountHeroVideoPlaybackEarly(sources, startSourceId, hooks = {}) {
		if (nsfwShouldBlur(lastCreationMeta, { revealed: detailNsfwAllowsClear() })) return false;
		const playable = (Array.isArray(sources) ? sources : [])
			.map((source) => ({
				id: Number(source?.id),
				videoUrl: typeof source?.videoUrl === 'string' ? source.videoUrl.trim() : '',
			}))
			.filter((source) => Number.isFinite(source.id) && source.id > 0 && source.videoUrl);
		if (!isCurrentLoad() || playable.length === 0) return false;

		const coverLoaded = await preloadHeroVideoUrl(playable[0].videoUrl);
		if (!isCurrentLoad() || !coverLoaded?.ok) return false;

		if (playable.length > 1) {
			await Promise.allSettled(
				playable.slice(1).map((source) => preloadHeroVideoUrl(source.videoUrl))
			);
		}
		if (!isCurrentLoad()) return false;

		return mountGroupHeroVideoPlaylist(sources, startSourceId, hooks);
	}

	async function mountGroupHeroVideoPlaylist(sources, initialSourceId, hooks = {}) {
		const playable = (Array.isArray(sources) ? sources : [])
			.map((source) => ({
				id: Number(source?.id),
				url: typeof source?.videoUrl === 'string' ? source.videoUrl.trim() : '',
				width: Number(source?.width),
				height: Number(source?.height),
			}))
			.filter((source) => Number.isFinite(source.id) && source.id > 0 && source.url);
		if (!imageWrapper || playable.length === 0) return false;

		teardownGroupHeroCarousel();
		const stack = document.createElement('div');
		stack.className = 'creation-detail-group-hero-video-stack';
		imageWrapper.appendChild(stack);
		creationDetailHeroVideoStackEl = stack;

		const slides = playable.map((source) => ({
			url: source.url,
			sourceId: source.id,
			width: Number.isFinite(source.width) && source.width > 0 ? source.width : 0,
			height: Number.isFinite(source.height) && source.height > 0 ? source.height : 0,
		}));
		let startIndex = slides.findIndex((slide) => Number(slide.sourceId) === Number(initialSourceId));
		if (startIndex < 0) startIndex = 0;

		const mod = sequentialVideoPlayerBundledMod;
		if (!isCurrentLoad() || typeof mod.mountSequentialVideoPlayer !== 'function') {
			teardownGroupHeroVideoPlayer();
			return false;
		}

		const preferredMuted = getCreationDetailVideoMutedPreference();
		creationDetailHeroVideoPlayer = mod.mountSequentialVideoPlayer(stack, slides, {
			startIndex,
			loopPlaylist: true,
			autoAdvanceOnEnded: true,
			muted: preferredMuted,
			videoClass: 'creation-detail-group-hero-video',
			slotClass: 'creation-detail-group-hero-video-slot',
			posterUrl: typeof hooks.posterUrl === 'string' ? hooks.posterUrl.trim() : '',
			onIndexChange: typeof hooks.onIndexChange === 'function' ? hooks.onIndexChange : null,
			onPlaybackStateChange: () => {
				bindHeroPlaybackVolumeListeners();
				syncHeroVideoMutedBadge();
			},
			onFirstReveal: () => {
				imageWrapper?.classList.remove('hero-video-pending');
				imageWrapper?.classList.add('hero-video-revealed');
				imageWrapper?.classList.remove('image-loading', 'image-error', 'image-error-moderated', 'hero-aspect-pending');
				if (typeof hooks.onFirstReveal === 'function') {
					hooks.onFirstReveal();
				}
				bindHeroPlaybackVolumeListeners();
				syncHeroVideoMutedBadge();
			},
		});
		if (!creationDetailHeroVideoPlayer) {
			teardownGroupHeroVideoPlayer();
			return false;
		}

		resetHeroVideo();
		imageWrapper.classList.add('group-video-playlist-active');
		imageWrapper.classList.remove('hero-video-revealed', 'image-error', 'image-error-moderated');
		bindHeroPlaybackVolumeListeners();
		syncHeroVideoMutedBadge();
		return true;
	}

	function clearHeroGpuWait() {
		if (!(imageWrapper instanceof HTMLElement)) return;
		imageWrapper.querySelectorAll('[data-creation-gpu-wait]').forEach((el) => el.remove());
	}

	function showHeroLoadingPlaceholder() {
		resetHeroVideo();
		clearHeroImage();
		imageWrapper?.classList.remove('image-error', 'image-error-moderated', 'hero-video-pending', 'hero-video-revealed');
		imageWrapper?.classList.add('image-loading');
		clearHeroGpuWait();
	}

	function mountHeroGpuWait(status, creationMeta, { timedOut = false, key = '' } = {}) {
		if (!(imageWrapper instanceof HTMLElement)) return;
		clearHeroGpuWait();
		if (!timedOut && !isCreationGpuInFlight(status)) return;
		imageWrapper.insertAdjacentHTML(
			'beforeend',
			creationGpuWaitMarkup(status, creationLinePlace(creationMeta), {
				timedOut,
				meta: creationMeta,
				key,
			}),
		);
	}

	teardownGroupHeroCarousel();

	// Skeleton already shown at top of loadCreation; refresh in case DOM was cleared elsewhere.
	if (detailContent.dataset.creationSeedPainted !== '1') showCreationDetailContentSkeleton(detailContent);

	// Attach image load/error handlers once, so broken-image icons never show
	if (!imageEl.dataset.fallbackAttached) {
		imageEl.dataset.fallbackAttached = '1';

		imageEl.addEventListener('load', applyLoadedImageState);

		imageEl.addEventListener('error', (event) => {
			// Clearing the hero src while mounting the timeout overlay fires this.
			// Leave the timed-out clock in place instead of the unavailable-image mark.
			if (
				imageWrapper?.dataset.heroTimeout === '1' ||
				imageWrapper?.classList.contains('hero-video-pending') ||
				imageWrapper?.dataset.heroResolving === '1'
			) {
				imageEl.classList.add('is-hero-concealed');
				return;
			}
			// eslint-disable-next-line no-console
			console.error('[creation-detail] image load error', {
				src: imageEl?.currentSrc || imageEl?.src || null,
				event
			});
			// Show error placeholder; do not clear moderated state — loadCreation() may have already set it for a failed creation
			imageWrapper?.classList.remove('image-loading');
			clearHeroGpuWait();
			imageWrapper?.classList.add('image-error');
			setHeroBackgroundUrl('');
			// Hide default browser broken-image UI
			imageEl.classList.add('is-hero-concealed');
			markHeroReady({ state: 'image-error' });
		});
	}

	// If server-rendered image has already loaded before handlers attach, apply loaded state now.
	if (imageEl.src && imageEl.complete && imageEl.naturalWidth > 0) {
		const srcUrl = String(imageEl.currentSrc || imageEl.getAttribute('src') || '').trim();
		if (srcUrl) {
			imageEl.dataset.currentUrl = srcUrl;
			setHeroBackgroundUrl(srcUrl);
		}
		ensureHeroImageVisible();
	}

	// Attach video load/error handlers once for video creations
	if (videoEl) {
		// Attach video load/error handlers once for video creations
		if (!videoEl.dataset.fallbackAttached) {
			videoEl.dataset.fallbackAttached = '1';

			videoEl.addEventListener('volumechange', () => {
				if (imageWrapper?.classList.contains('group-video-playlist-active')) return;
				syncHeroVideoMutedBadge();
			});

			videoEl.addEventListener('play', () => {
				if (imageWrapper?.classList.contains('group-video-playlist-active')) return;
				syncHeroVideoMutedBadge();
			});

			videoEl.addEventListener('pause', () => {
				if (imageWrapper?.classList.contains('group-video-playlist-active')) return;
				syncHeroVideoMutedBadge();
			});

			videoEl.addEventListener('error', (event) => {
				const mediaError = videoEl?.error || null;
				// eslint-disable-next-line no-console
				console.error('[creation-detail] video error', {
					src: videoEl?.currentSrc || videoEl?.src || null,
					code: mediaError && typeof mediaError.code === 'number' ? mediaError.code : null,
					message: mediaError && mediaError.message ? mediaError.message : null,
					event
				});
				imageWrapper?.classList.remove('image-loading');
				imageWrapper?.classList.add('image-error');
				setHeroBackgroundUrl('');
				videoEl.removeAttribute('src');
				try {
					videoEl.load();
				} catch {
					// ignore
				}
				if (videoMutedBadgeEl) videoMutedBadgeEl.hidden = true;
				markHeroReady({ state: 'video-error' });
			});
		}

		if (videoMutedBadgeEl && !videoMutedBadgeEl.dataset.heroMutedBadgeAttached) {
			videoMutedBadgeEl.dataset.heroMutedBadgeAttached = '1';
			videoMutedBadgeEl.addEventListener('click', (e) => {
				e.preventDefault();
				e.stopPropagation();
				toggleHeroVideoMute();
			});
		}
	}

	if (imageWrapper instanceof HTMLElement && !imageWrapper.dataset.heroVideoHoverAttached) {
		imageWrapper.dataset.heroVideoHoverAttached = '1';
		imageWrapper.addEventListener('mouseenter', () => {
			if (getActiveHeroPlaybackVideo()) {
				imageWrapper.classList.add('hero-video-hover');
			}
		});
		imageWrapper.addEventListener('mouseleave', () => {
			imageWrapper.classList.remove('hero-video-hover');
		});
	}

	const creationId = getCreationId();
	clearPageUsers();
	if (!creationId) {
		// eslint-disable-next-line no-console
		console.error('[creation-detail] missing creation id; showing image-error');
		imageWrapper?.classList.remove('image-loading', 'nsfw', 'image-error-moderated');
		imageWrapper?.classList.add('image-error');
		imageWrapper?.removeAttribute('data-creation-id');
		resetHeroVideo();
		clearHeroImage();
		detailContent.innerHTML = renderEmptyState({ title: 'Invalid creation ID' });
		return;
	}

	perfRef.current = createCreationDetailPerfTracker({ creationId, loadToken, isCurrentLoad });
	const perf = perfRef.current;
	perf.expectReady('skeleton', 'creationApi', 'contentAboveComments', 'hero');
	perf.markReady('skeleton');

	try {
		const headers = {};
		if (window.__ps_share_context && typeof window.__ps_share_context === 'object') {
			const shareVersion = typeof window.__ps_share_context.version === 'string' ? window.__ps_share_context.version : '';
			const shareToken = typeof window.__ps_share_context.token === 'string' ? window.__ps_share_context.token : '';
			if (shareVersion && shareToken) {
				headers['x-share-version'] = shareVersion;
				headers['x-share-token'] = shareToken;
			}
		}
		let postedProofQs = '';
		try {
			const proofMod = postedCreationAccessBundledMod;
			const fromShare =
				headers['x-share-version'] && headers['x-share-token']
					? { shareVersion: headers['x-share-version'], shareToken: headers['x-share-token'] }
					: null;
			const proof = proofMod.postedCreationProofFromSearch(window.location.search) || fromShare;
			if (proof) {
				if (proof.shareVersion && proof.shareToken && !headers['x-share-version']) {
					headers['x-share-version'] = proof.shareVersion;
					headers['x-share-token'] = proof.shareToken;
				}
				postedProofQs = proofMod.postedCreationProofQueryString(proof);
			}
		} catch {
			// ignore
		}

		const lineageFetchInit = { credentials: 'include', headers: { ...headers } };

		const apiQuery = new URLSearchParams(postedProofQs);
		if (!isShareMountedView()) {
			try {
				const ctxMod = challengeSubmitContextBundledMod;
				const ctx = ctxMod.readChallengeSubmitContext?.();
				if (ctx?.threadId) {
					apiQuery.set('challenge_submit_thread', String(ctx.threadId));
				}
			} catch {
				// ignore
			}
		}
		const challengeSubmitQs = apiQuery.toString() ? `?${apiQuery.toString()}` : '';

		const response = await perf.timeAsync('creationApi', 'fetch', () =>
			fetch(`/api/creations/${creationId}${challengeSubmitQs}`, {
				credentials: 'include',
				cache: 'reload',
				headers
			})
		);
		if (!response.ok) {
			if (response.status === 404) {
				// eslint-disable-next-line no-console
				console.error('[creation-detail] /api/creations/:id returned 404; showing image-error', { creationId });
				// Show image-error state (rectangle-with-slash icon), not loading animation
				imageWrapper?.classList.remove('image-loading', 'nsfw', 'image-error-moderated');
				imageWrapper?.classList.add('image-error');
				imageWrapper?.removeAttribute('data-creation-id');
				resetHeroVideo();
				clearHeroImage();
				detailContent.innerHTML = renderEmptyState({
					title: 'Creation not found',
					message: "The creation you're looking for doesn't exist or you don't have access to it.",
				});
				releaseDetailHeroLayout(imageWrapper);
				return;
			}
			throw new Error('Failed to load creation');
		}

		const creation = await perf.timeAsync('creationApi', 'parseJson', () => response.json());
		if (!isCurrentLoad()) return;
		applyInitialDetailHeroLayout(imageWrapper, creation);
		perf.markReady('creationApi', {
			status: creation.status || 'completed',
			mediaType: typeof creation.media_type === 'string' ? creation.media_type : (creation.meta?.media_type || 'image')
		});

		const metaEarly = creation.meta || null;
		const feedPinEarly =
			creation.feed_pin && typeof creation.feed_pin === 'object' ? creation.feed_pin : null;
		const isFeedPinPromo =
			feedPinEarly?.active === true ||
			(typeof creationMetaHasActiveChallengeFeedPin === 'function' &&
				creationMetaHasActiveChallengeFeedPin(metaEarly));
		// Results stay interactive after the pin window; all active pins use the same chrome.
		const isChallengeResultsCreation =
			(typeof creationMetaHasChallengeResultsOrganizerRef === 'function' &&
				creationMetaHasChallengeResultsOrganizerRef(metaEarly)) ||
			(Array.isArray(metaEarly?.challenge_organizer_refs) &&
				metaEarly.challenge_organizer_refs.some(
					(r) => r && typeof r === 'object' && String(r.role || '').trim().toLowerCase() === 'results'
				)) ||
			(Array.isArray(creation?.challenge_organizer?.refs) &&
				creation.challenge_organizer.refs.some(
					(r) => r && typeof r === 'object' && String(r.role || '').trim().toLowerCase() === 'results'
				));
		const isPinnedInteractiveDetail = isFeedPinPromo || isChallengeResultsCreation;

		perf.expectReady('viewerProfile', 'creatorProfile', 'lineage');

		// Lineage is noise on pinned promo/winners pages — keep those light.
		const descendantsPromise = isFeedPinPromo
			? Promise.resolve([])
			: resolveLineageDescendants(creationId, creation);

		const lineageOfQuerySuffix = `?lineage_of=${encodeURIComponent(String(creationId))}`;

		const status = String(creation.status || 'completed').trim().toLowerCase();
		const meta = metaEarly;

		const creatorIdEarly = Number(creation?.creator?.id ?? creation?.user_id ?? 0);

		const viewerProfilePromise = (() => {
			// Pins + results need the viewer for the comments composer.
			return perf.timeAsync('viewerProfile', 'fetch', async () => {
				try {
					return await fetchJsonWithStatusDeduped('/api/profile', { credentials: 'include' }, { windowMs: 2000 });
				} catch {
					return { ok: false };
				}
			});
		})();

		const creatorProfilePromise = (() => {
			if (isPinnedInteractiveDetail) {
				perf.skipPart('creatorProfile', isFeedPinPromo ? 'feed-pin' : 'challenge-results');
				return Promise.resolve({ ok: false });
			}
			if (!(Number.isFinite(creatorIdEarly) && creatorIdEarly > 0)) {
				return Promise.resolve({ ok: false });
			}
			return perf.timeAsync('creatorProfile', 'fetch', async () => {
				try {
					return await fetchJsonWithStatusDeduped(
						`/api/users/${creatorIdEarly}/profile`,
						{ credentials: 'include' },
						{ windowMs: 800 }
					);
				} catch {
					return { ok: false };
				}
			});
		})();
		const historyRawPrefetch = isFeedPinPromo ? [] : meta?.history;
		const historyIdsPrefetch = Array.isArray(historyRawPrefetch)
			? historyRawPrefetch.map((v) => Number(v)).filter((n) => Number.isFinite(n) && n > 0)
			: [];
		const historyChainIdsPrefetch = [];
		const seenHistoryPrefetch = new Set();
		for (const id of historyIdsPrefetch) {
			if (seenHistoryPrefetch.has(id)) continue;
			seenHistoryPrefetch.add(id);
			historyChainIdsPrefetch.push(id);
		}
		const creationIdNum = Number(creationId);
		if (!seenHistoryPrefetch.has(creationIdNum)) {
			historyChainIdsPrefetch.push(creationIdNum);
		}

		const lineagePrefetchPromise = (async () => {
			const nsfwById = new Map();
			let ancestorSlots = [];
			let nonCurrentIds = [];
			const directParentIds = Array.isArray(meta?.direct_parent_ids)
				? meta.direct_parent_ids.map((v) => Number(v)).filter((n) => Number.isFinite(n) && n > 0)
				: [];

			if (historyIdsPrefetch.length > 0 && historyChainIdsPrefetch.length >= 2) {
				nonCurrentIds = historyChainIdsPrefetch.filter((id) => id !== creationIdNum);
				try {
					await perf.timeAsync('lineage', 'nsfwFlags', async () => {
						const flagsRes = await fetch(`/api/creations/nsfw-flags?ids=${nonCurrentIds.join(',')}`, { credentials: 'include' });
						if (flagsRes.ok) {
							const flags = await flagsRes.json();
							if (flags && typeof flags === 'object') {
								for (const [k, v] of Object.entries(flags)) nsfwById.set(k, v === true);
							}
						}
					});
				} catch {
					// ignore
				}

				ancestorSlots = await perf.timeAsync('lineage', 'ancestorSlots', () =>
					Promise.all(nonCurrentIds.map(async (id) => {
						try {
							const res = await fetch(`/api/create/images/${id}${lineageOfQuerySuffix}`, lineageFetchInit);
							if (!res.ok) return { id, mode: 'inaccessible' };
							const c = await res.json().catch(() => null);
							if (!c) return { id, mode: 'inaccessible' };
							const pub = c.published === true || c.published === 1;
							const thumb =
								(c.thumbnail_url && String(c.thumbnail_url).trim()) ||
								(c.url && String(c.url).trim()) ||
								null;
							return { id, mode: 'lineage-open', thumb, published: pub };
						} catch {
							return { id, mode: 'inaccessible' };
						}
					}))
				);
			}

			const descendantsList = await perf.timeAsync('lineage', 'descendants', () => descendantsPromise);
			return {
				historyIds: historyIdsPrefetch,
				historyChainIds: historyChainIdsPrefetch,
				nsfwById,
				ancestorSlots,
				nonCurrentIds,
				directParentIds,
				descendantsList,
			};
		})();

		const challengeSubmissions = Array.isArray(meta?.challenge_submissions) ? meta.challenge_submissions : [];
		const hasChallengeSubmission = challengeSubmissions.length > 0;
		const challengeEntry = creation.challenge_entry && typeof creation.challenge_entry === 'object'
			? creation.challenge_entry
			: null;
		// All challenges this creation is entered in have ended (voting closed) -> publishing allowed,
		// withdrawal disabled. Defaults to "still active" when status is unknown.
		const challengeAllEnded = hasChallengeSubmission && challengeEntry?.all_ended === true;
		const challengeAnyActive = hasChallengeSubmission && !challengeAllEnded;
		const enteredChallenges = listEnteredChallenges(creation);
		const enteredChallengeLabel = enteredChallenges.map((entry) => entry.title).filter(Boolean).join(' · ');
		const feedPin = creation.feed_pin && typeof creation.feed_pin === 'object' ? creation.feed_pin : null;
		const hasActiveFeedPin =
			feedPin?.active === true ||
			(typeof creationMetaHasActiveChallengeFeedPin === 'function' &&
				creationMetaHasActiveChallengeFeedPin(meta));
		const organizerApi =
			creation.challenge_organizer && typeof creation.challenge_organizer === 'object'
				? creation.challenge_organizer
				: null;
		const organizerRefsFromMeta =
			typeof listChallengeOrganizerRefsFromMeta === 'function'
				? listChallengeOrganizerRefsFromMeta(meta)
				: Array.isArray(meta?.challenge_organizer_refs)
					? meta.challenge_organizer_refs.filter(
							(r) => r && typeof r === 'object' && String(r.challenge_id || '').trim()
						)
					: [];
		const hasOrganizerRef =
			organizerApi?.active === true ||
			organizerRefsFromMeta.length > 0 ||
			(Array.isArray(meta?.challenge_organizer_refs) &&
				meta.challenge_organizer_refs.length > 0) ||
			(typeof creationMetaHasChallengeOrganizerRef === 'function' &&
				creationMetaHasChallengeOrganizerRef(meta));
		const organizerRefLabels = Array.isArray(organizerApi?.refs)
			? organizerApi.refs.map((r) =>
					typeof r?.label === 'string' && r.label.trim()
						? r.label.trim()
						: typeof challengeOrganizerRefRoleLabel === 'function'
							? challengeOrganizerRefRoleLabel(r?.role)
							: 'Challenge media'
				)
			: organizerRefsFromMeta.map((r) =>
					typeof challengeOrganizerRefRoleLabel === 'function'
						? challengeOrganizerRefRoleLabel(r.role)
						: 'Challenge media'
				);
		const organizerRefLabel =
			organizerRefLabels.length > 0 ? [...new Set(organizerRefLabels)].join(' · ') : 'Challenge media';
		const challengeMediaLocked = hasActiveFeedPin || hasOrganizerRef;
		const hideIdentifyActionChrome = hasActiveFeedPin || isChallengeResultsCreation;
		const showCommentsWithoutPublish = hasActiveFeedPin || isChallengeResultsCreation;
		const feedPinUntilRaw = typeof feedPin?.until === 'string' ? feedPin.until.trim() : '';
		const feedPinKinds = Array.isArray(feedPin?.pins)
			? feedPin.pins.map((p) => (p && typeof p.kind === 'string' ? p.kind : 'other'))
			: [];
		if (!feedPinKinds.length && Array.isArray(meta?.challenge_feed_pins)) {
			for (const row of meta.challenge_feed_pins) {
				if (row && typeof row.kind === 'string') feedPinKinds.push(row.kind);
			}
		}
		const feedPinIsWinners = feedPinKinds.includes('winners');
		const feedPinIsOpen = feedPinKinds.includes('open');
		let feedPinUntilLabel = '';
		if (feedPinUntilRaw) {
			const untilMs = Date.parse(feedPinUntilRaw);
			if (Number.isFinite(untilMs)) {
				try {
					feedPinUntilLabel = new Date(untilMs).toLocaleString(undefined, {
						dateStyle: 'medium',
						timeStyle: 'short'
					});
				} catch {
					feedPinUntilLabel = feedPinUntilRaw;
				}
			}
		} else if (Array.isArray(meta?.challenge_feed_pins)) {
			for (const row of meta.challenge_feed_pins) {
				const u = typeof row?.until === 'string' ? row.until.trim() : '';
				if (!u) continue;
				const untilMs = Date.parse(u);
				if (!Number.isFinite(untilMs)) continue;
				try {
					feedPinUntilLabel = new Date(untilMs).toLocaleString(undefined, {
						dateStyle: 'medium',
						timeStyle: 'short'
					});
				} catch {
					feedPinUntilLabel = u;
				}
				break;
			}
		}
		const mediaType = typeof creation.media_type === 'string'
			? creation.media_type
			: (meta && typeof meta.media_type === 'string' ? meta.media_type : 'image');
		const isTimedOut = isCreationFinishTimedOut(status, meta);
		const timedOutDisplay = creation.is_moderated_error !== true && status !== 'completed' && isCreationTimedOutDisplay(status, meta);
		const isFailed = status === 'failed' || isTimedOut || timedOutDisplay;
		const shareMounted = isShareMountedView();

		// Load like metadata from backend (no localStorage fallback).
		// Pinned / results detail hides the action strip — skip the like round-trip.
		const knownLikeState = typeof activeCreationDetailSeed?.viewer_liked === 'boolean'
			? activeCreationDetailSeed : null;
		let likeMeta = {
			like_count: Number(knownLikeState?.like_count ?? creation.like_count ?? 0) || 0,
			viewer_liked: Boolean(knownLikeState?.viewer_liked),
			liked_by: Array.isArray(creation.liked_by) ? creation.liked_by : []
		};
		let creationWithLikes = null;
		let likeMetadataLoading = !knownLikeState && !shareMounted && !isPinnedInteractiveDetail;
		if (shareMounted || isPinnedInteractiveDetail) {
			perf.skipPart(
				'likeMeta',
				shareMounted ? 'share-mounted' : isFeedPinPromo ? 'feed-pin' : 'challenge-results'
			);
		} else {
			perf.markReady('likeMeta');
			void fetch(`/api/created-images/${creationId}/like`, { credentials: 'include' })
				.then((likeRes) => (likeRes.ok ? likeRes.json() : null))
				.catch(() => null)
				.then((meta) => {
					if (!isCurrentLoad()) return;
					likeMetadataLoading = false;
					if (meta) likeMeta = {
						like_count: Number(meta?.like_count ?? likeMeta.like_count),
						viewer_liked: Boolean(meta?.viewer_liked),
						liked_by: Array.isArray(meta?.liked_by) ? meta.liked_by : likeMeta.liked_by
					};
					if (creationWithLikes) {
						Object.assign(creationWithLikes, likeMeta);
							detailContent.querySelectorAll('button[data-like-button]').forEach((button) => {
							initLikeButton(button, creationWithLikes);
							setCreationLikeLoading(button, false);
						});
					}
				});
		}
		if (!isCurrentLoad()) return;

		creationWithLikes = { ...creation, ...likeMeta, created_image_id: creationId };
		lastCreationMeta = creation;
		try {
			const seedMod = creationDetailSeedBundledMod;
			const fromApi = seedMod.feedItemToCreationDetailSeed(creation);
			const prev = seedMod.readCreationDetailSeed(creationId);
			const next = fromApi && prev ? seedMod.mergeCreationDetailSeeds(fromApi, prev) : fromApi || prev;
			if (next) seedMod.writeCreationDetailSeed(next);
		} catch {
			// ignore
		}
		const likeCount = getCreationLikeCount(creationWithLikes);

		// Set the hero image depending on status
		imageWrapper?.classList.remove('image-error');
		imageWrapper?.removeAttribute('data-hero-timeout');
		const heroNsfw = !!(creation.nsfw ?? creation.meta?.nsfw);
		const heroClear = heroNsfw && detailNsfwAllowsClear();
		imageWrapper?.classList.toggle('nsfw', heroNsfw);
		imageWrapper?.classList.toggle('nsfw-revealed', heroClear);
		imageWrapper?.classList.toggle('nsfw-server-blur', heroNsfw && !heroClear);
		// Corner trophy on the hero (no full-hero blur — keep the image visible; banner/chip carry the copy).
		const creationIsPublished = creation.published === true || creation.published === 1;
		const showChallengeHeroLock =
			!creationIsPublished &&
			(hasChallengeSubmission || hasActiveFeedPin || hasOrganizerRef) &&
			!(creation.nsfw ?? creation.meta?.nsfw);
		imageWrapper?.classList.toggle('creation-detail-hero--challenge-locked', showChallengeHeroLock);
		if (imageWrapper) {
			let lockBadge = imageWrapper.querySelector('[data-creation-challenge-lock-badge]');
			const challengeLockLabel = hasOrganizerRef
				? organizerRefLabel
				: hasActiveFeedPin
					? 'Challenge pin'
					: enteredChallengeLabel
						? `Entered in ${enteredChallengeLabel}`
						: 'Challenge entry';
			if (showChallengeHeroLock) {
				if (!lockBadge) {
					lockBadge = document.createElement('div');
					lockBadge.className = 'creation-challenge-locked-badge creation-detail-hero-challenge-lock';
					lockBadge.setAttribute('data-creation-challenge-lock-badge', '');
					lockBadge.setAttribute('role', 'img');
					lockBadge.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 21h8"></path><path d="M12 17v4"></path><path d="M7 4h10v5a5 5 0 0 1-10 0V4z"></path><path d="M7 8H5a2 2 0 0 1-2-2V5h4"></path><path d="M17 8h2a2 2 0 0 0 2-2V5h-4"></path></svg>`;
					imageWrapper.appendChild(lockBadge);
				}
				lockBadge.title = challengeLockLabel;
				lockBadge.setAttribute('aria-label', challengeLockLabel);
			} else if (lockBadge) {
				lockBadge.remove();
			}
			const welcomeLocked = isWelcomeLockVisible(creation, signedInViewerId());
			let welcomeBadge = imageWrapper.querySelector('[data-welcome-lock-badge]');
			if (welcomeLocked) {
				if (!welcomeBadge) {
					welcomeBadge = document.createElement('div');
					welcomeBadge.className = 'creation-challenge-locked-badge creation-detail-hero-challenge-lock';
					welcomeBadge.setAttribute('data-welcome-lock-badge', '');
					welcomeBadge.setAttribute('role', 'img');
					welcomeBadge.setAttribute('aria-label', 'Welcome post');
					welcomeBadge.title = 'Welcome post';
					welcomeBadge.innerHTML = iconMarkup('lock');
					imageWrapper.appendChild(welcomeBadge);
				}
			} else if (welcomeBadge) {
				welcomeBadge.remove();
			}
			if (creation.nsfw ?? creation.meta?.nsfw) {
				imageWrapper.setAttribute('data-creation-id', String(creationId));
			} else {
				imageWrapper.removeAttribute('data-creation-id');
			}
		}

		// Tear down any prior click-to-play Suno embed before choosing the new hero branch.
		clearCreationDetailSunoPlayer(imageWrapper);

		if (status === 'completed' && mediaType === 'image' && creation.url && isDisplayableImageUrl(creation.url)) {
			const groupPayloadEarly =
				meta?.group && typeof meta.group === 'object' ? meta.group : null;
			const groupSourceCountEarly = Array.isArray(groupPayloadEarly?.source_creations)
				? groupPayloadEarly.source_creations.length
				: 0;
			const pendingGroupCarousel =
				groupPayloadEarly?.kind === 'group_creations' && groupSourceCountEarly > 1;
			showHeroImage(creation.url, { deferBackground: pendingGroupCarousel });
		} else if (status === 'completed' && mediaType === 'video' && creation.video_url) {
			const groupPayloadEarlyVideo =
				meta?.group && typeof meta.group === 'object' ? meta.group : null;
			const groupSourceCountEarlyVideo = Array.isArray(groupPayloadEarlyVideo?.source_creations)
				? groupPayloadEarlyVideo.source_creations.length
				: 0;
			const pendingGroupVideoPlaylist =
				groupPayloadEarlyVideo?.kind === 'group_creations' && groupSourceCountEarlyVideo > 1;
			const isGroupedVideoCreation =
				groupPayloadEarlyVideo?.kind === 'group_creations';

			applyDetailHeroAspectLayout(creation);

			const modIcon = imageWrapper?.querySelector('.creation-detail-error-icon-moderated');
			if (modIcon) modIcon.remove();
			imageWrapper?.classList.remove('image-error-moderated', 'hero-video-revealed', 'hero-video-pending');
			imageWrapper?.classList.add('image-loading', 'hero-video-pending');

			const revealHero = detailNsfwAllowsClear();
			const heroStillUrl = nsfwMediaUrl(detailHeroStillUrl(creation), creation, { revealed: revealHero, sourceVariant: 'original' });
			if (heroStillUrl && isDisplayableImageUrl(heroStillUrl)) {
				showHeroImage(heroStillUrl);
				setHeroBackgroundUrl(heroStillUrl);
			}

			if (!isGroupedVideoCreation) {
				const videoDims = heroVideoPlaybackDimensions(creation);
				void mountHeroVideoPlaybackEarly(
					[{
						id: Number(creation.id),
						videoUrl: creation.video_url,
						width: videoDims.width,
						height: videoDims.height,
					}],
					Number(creation.id),
					{
						posterUrl: heroStillUrl,
						onFirstReveal: () => markHeroReady({ state: 'video' }),
					}
				);
			} else if (pendingGroupVideoPlaylist) {
				resetHeroVideo();
			}
		} else if (status === 'completed' && mediaType === 'audio') {
			const modIcon = imageWrapper?.querySelector('.creation-detail-error-icon-moderated');
			if (modIcon) modIcon.remove();
			imageWrapper?.classList.remove(
				'image-error-moderated',
				'hero-video-revealed',
				'hero-video-pending',
				'hero-audio-playing'
			);
			applyDetailHeroAspectLayout(creation);
			const useWaveform =
				typeof creationNeedsAudioWaveformCover === 'function' &&
				creationNeedsAudioWaveformCover({ ...creation, meta });
			if (useWaveform && imageWrapper) {
				clearHeroImage();
				mountAudioCoverWaveform(imageWrapper);
			} else if (creation.url) {
				if (typeof removeAudioCoverWaveform === 'function') {
					removeAudioCoverWaveform(imageWrapper);
				}
				showHeroImage(creation.url);
			}
			mountCreationDetailAudioPlayer(imageWrapper, creation, meta);
			markHeroReady({ state: 'audio' });
		} else if (
			status === 'completed' &&
			mediaType === 'video' &&
			getCreationImportProvider(meta) === 'youtube' &&
			creation.url
		) {
			const modIcon = imageWrapper?.querySelector('.creation-detail-error-icon-moderated');
			if (modIcon) modIcon.remove();
			imageWrapper?.classList.remove(
				'image-error-moderated',
				'hero-video-revealed',
				'hero-video-pending',
				'hero-audio-playing',
				'hero-youtube-playing'
			);
			applyYoutubeImportHeroAspect(creation, meta);
			showHeroImage(creation.url);
			mountCreationDetailYoutubePlayer(imageWrapper, meta);
			markHeroReady({ state: 'youtube' });
		} else if (isCreationGpuInFlight(status) && !timedOutDisplay) {
			const modIcon = imageWrapper?.querySelector('.creation-detail-error-icon-moderated');
			if (modIcon) modIcon.remove();
			showHeroLoadingPlaceholder();
			mountHeroGpuWait(status, meta, { key: `id:${creationId}` });
			markHeroReady({ state: isCreationGpuInFlight(status) ? status : 'creating' });
			scheduleCreationDetailInFlightPoll(creationId);
		} else if (timedOutDisplay) {
			const modIcon = imageWrapper?.querySelector('.creation-detail-error-icon-moderated');
			if (modIcon) modIcon.remove();
			if (imageWrapper) imageWrapper.dataset.heroTimeout = '1';
			imageWrapper?.classList.remove('image-error', 'image-error-moderated');
			showHeroLoadingPlaceholder();
			mountHeroGpuWait(status, meta, { timedOut: true, key: `id:${creationId}` });
			imageWrapper?.classList.remove('image-error');
			markHeroReady({ state: 'timed_out' });
		} else if (isFailed) {
			resetHeroVideo();
			clearHeroImage();
			// eslint-disable-next-line no-console
			console.error('[creation-detail] creation status is failed/timed-out; showing image-error', {
				status,
				meta
			});
			// Failed or timed out: show error placeholder (use imageWrapper so we target the same hero element we cleared)
			if (imageWrapper) {
				const isModerated = creation.is_moderated_error === true;
				if (!isModerated) {
					const existingModIcon = imageWrapper.querySelector('.creation-detail-error-icon-moderated');
					if (existingModIcon) existingModIcon.remove();
					imageWrapper.classList.remove('image-error-moderated');
				}
				imageWrapper.classList.add('image-error');
				if (isModerated) {
					imageWrapper.classList.add('image-error-moderated');
					if (!imageWrapper.querySelector('.creation-detail-error-icon-moderated')) {
						const moderatedIconEl = document.createElement('span');
						moderatedIconEl.className = 'creation-detail-error-icon-moderated';
						moderatedIconEl.setAttribute('role', 'img');
						moderatedIconEl.setAttribute('aria-label', 'Content moderated');
						moderatedIconEl.innerHTML = eyeHiddenIcon();
						imageWrapper.appendChild(moderatedIconEl);
					}
				}
			} else {
				imageWrapper?.classList.add('image-error');
			}
			markHeroReady({ state: 'failed' });
		}

		// Format date (tooltip only; no visible "time ago" on this page)
		const date = new Date(creation.created_at);
		const createdAtTitle = formatDateTime(date);

		// Generate title from published title or use default
		const isPublished = creation.published === true || creation.published === 1;
		const shareMountedPrivate = shareMounted && !isPublished;
		const titleRaw =
			typeof creation.title === 'string' ? creation.title.trim() : '';
		const isUntitled = !titleRaw;
		const displayTitle = titleRaw || 'Untitled';
		const groupTitleForSourceLabels = titleRaw || 'Untitled';

		// Check if current user owns this creation
		let currentUserId = null;
		let currentUser = null;
		let currentUserProfile = null;
		const [profile, profileSummary, descendantsListResolved] = await Promise.all([
			perf.timeAsync('contentAboveComments', 'waitViewerProfile', () => viewerProfilePromise),
			perf.timeAsync('contentAboveComments', 'waitCreatorProfile', () => creatorProfilePromise),
			perf.timeAsync('lineage', 'descendants', () => descendantsPromise).catch(() => [])
		]);
		if (!isCurrentLoad()) return;
		if (profile.ok) {
			currentUser = profile.data ?? null;
			currentUserProfile = currentUser?.profile ?? null;
			currentUserId = currentUser?.id ?? null;
		}
		perf.markReady('viewerProfile');

		const isOwner =
			currentUserId != null &&
			creation.user_id != null &&
			Number(currentUserId) === Number(creation.user_id);
		const isAdmin = currentUser?.role === 'admin';
		const canEdit = isOwner || isAdmin;
		const enableNsfw = currentUser?.enableNsfw === true;
		const showUnobscured = !getNsfwObscure() || document.body.classList.contains(NSFW_VIEW_BODY_CLASS);
		// Let global NSFW click handler know whether click-to-reveal is allowed on this page
		document.body.dataset.enableNsfw = enableNsfw ? '1' : '0';

		function escapeHtml(value) {
			return String(value ?? '')
				.replace(/&/g, '&amp;')
				.replace(/</g, '&lt;')
				.replace(/>/g, '&gt;')
				.replace(/"/g, '&quot;')
				.replace(/'/g, '&#39;');
		}

		function isHydratedProviderPromptJson(argsPrompt) {
			if (typeof argsPrompt !== 'string' || !argsPrompt.trim().startsWith('{')) return false;
			try {
				const o = JSON.parse(argsPrompt);
				return Boolean(
					o &&
					typeof o === 'object' &&
					!Array.isArray(o) &&
					(o.cast != null || typeof o.prompt === 'string')
				);
			} catch {
				return false;
			}
		}

		/** Main UI: exact prompt as entered. Never the provider JSON (cast + expanded prompt); that stays in More Info. */
		function promptTextForMainUi(storedUserPrompt, argsPrompt) {
			const stored = typeof storedUserPrompt === 'string' ? storedUserPrompt.trim() : '';
			if (stored) return stored;
			if (typeof argsPrompt !== 'string') return '';
			const t = argsPrompt.trim();
			if (!t) return '';
			if (isHydratedProviderPromptJson(t)) return '';
			return t;
		}

		// Action buttons: visibility and disabled state (matches original DOM-update logic for all roles and creation states).
		// Publish/Edit/Unpublish/Retry/Delete: canEdit (owner or admin). Mutate: non-admin viewers only. Share: any viewer when not private share.
		// When admin is viewing a user-deleted creation, hide Publish and Edit (admin only gets e.g. Permanently delete).
		const userDeleted = Boolean(creation.user_deleted);
		const adminViewingUserDeleted = isAdmin && userDeleted;
		const showQueueForLater =
			!isAdmin &&
			status === 'completed' &&
			!isFailed &&
			mediaType === 'image' &&
			Boolean(creation.url);
		const showQueueFromFrame =
			!isAdmin &&
			status === 'completed' &&
			!isFailed &&
			mediaType === 'video' &&
			Boolean(creation.video_url);
		const showSetVideoPoster =
			canEdit &&
			!adminViewingUserDeleted &&
			status === 'completed' &&
			!isFailed &&
			mediaType === 'video' &&
			Boolean(creation.video_url) &&
			typeof canSetVideoPosterFromFirstFrame === 'function' &&
			canSetVideoPosterFromFirstFrame(creation);
		const showAdjustImage =
			!isAdmin &&
			status === 'completed' &&
			!isFailed &&
			mediaType === 'image' &&
			Boolean(creation.url);
		const isImportEmbedCreation = isExternalImportCreation(mediaType, meta);
		const retryBlockedImport = ['youtube', 'suno'].includes(getCreationImportProvider(meta));
		const canRetryCreation = canEdit && !adminViewingUserDeleted && !retryBlockedImport;
		const isGroupedCreation = meta?.group?.kind === 'group_creations';
		const isVideoCreation = mediaType === 'video' || Boolean(creation.video_url);
		const providerPollPayload = meta?.provider_last_payload && typeof meta.provider_last_payload === 'object'
			? meta.provider_last_payload
			: null;
		const hasProviderJobContext =
			Number(meta?.server_id) > 0 &&
			Boolean((typeof providerPollPayload?.job_id === 'string' && providerPollPayload.job_id.trim()) || (typeof meta?.provider_job_id === 'string' && meta.provider_job_id.trim())) &&
			Boolean((typeof meta?.provider_method === 'string' && meta.provider_method.trim()) || (typeof meta?.method === 'string' && meta.method.trim()));
		const showAdminVideoTools =
			isAdmin &&
			!adminViewingUserDeleted &&
			!isGroupedCreation &&
			isVideoCreation &&
			!isImportEmbedCreation &&
			(status === 'completed' || status === 'failed' || status === 'creating');
		const showAdminProviderRecovery = showAdminVideoTools && hasProviderJobContext;
		const showAdminProviderRepair = showAdminProviderRecovery && !creation.video_url;
		const normalizedImageUrlForQueue = showQueueForLater ? normalizeImageUrlForQueue(creation.url) : '';
		let isQueuedForLater = false;
		if (showQueueForLater && normalizedImageUrlForQueue) {
			try {
				const queueItems = loadMutateQueue();
				const creationIdNum = Number(creationId);
				isQueuedForLater = queueItems.some((item) => {
					const itemUrl = typeof item?.imageUrl === 'string' ? item.imageUrl : '';
					const itemSourceIdNum = Number(item?.sourceId);
					const matchesSourceId = Number.isFinite(itemSourceIdNum) && itemSourceIdNum > 0 && itemSourceIdNum === creationIdNum;
					const matchesUrl = itemUrl === normalizedImageUrlForQueue || normalizeImageUrlForQueue(itemUrl) === normalizedImageUrlForQueue;
					return matchesSourceId || matchesUrl;
				});
			} catch {
				// ignore storage errors
			}
		}
		const queueForLaterLabel = isQueuedForLater ? 'Remove from queue' : 'Queue for later';
		const hasDetailsForFailed = isFailed && (Object.keys(meta?.args || {}).length > 0 || (meta?.provider_error != null && typeof meta.provider_error === 'object'));
		const actionsContext = {
			showPublish:
				canEdit &&
				!isPublished &&
				status === 'completed' &&
				!isFailed &&
				!adminViewingUserDeleted &&
				(!hasChallengeSubmission || challengeAllEnded) &&
				!challengeMediaLocked,
			showEdit: canEdit && status === 'completed' && !isFailed && !adminViewingUserDeleted,
			showUnpublish: canEdit && isPublished && !isFailed && !adminViewingUserDeleted,
			// Mutate / image-export are image(video) flows — not for imported embeds.
			showMutate:
				!isAdmin &&
				!isImportEmbedCreation &&
				status === 'completed' &&
				!isFailed &&
				Boolean(creation.url),
			showShare:
				!isImportEmbedCreation &&
				!shareMountedPrivate &&
				status === 'completed' &&
				!isFailed,
			imageExportEligible:
				!isImportEmbedCreation &&
				status === 'completed' &&
				!isFailed &&
				(isOwner || isPublished || isAdmin),
			showRetry: canRetryCreation && isFailed,
			showCheckAgain:
				isOwner &&
				!adminViewingUserDeleted &&
				!isImportEmbedCreation &&
				(creationCanCheckProviderStatus(status, meta) ||
					(isCreationGpuInFlight(status) && Boolean(meta?.revived_from_timeout_at))),
			showMoreInfoPill: hasDetailsForFailed,
			showDelete: canEdit && !isAdmin,
			showQueueForLater,
			showQueueFromFrame,
			showSetVideoPoster,
			showAdjustImage,
			showChangeCover:
				isOwner &&
				!isAdmin &&
				status === 'completed' &&
				!isFailed &&
				mediaType === 'audio',
			showSetAvatar: isOwner && !isImportEmbedCreation && status === 'completed' && !isFailed,
			showCopyLink: mediaType === 'audio' || !isImportEmbedCreation,
			showDownloadVideo: false,
			showDownloadAudio: false,
			showRecreate: false,
			queueForLaterLabel,
			isFailed,
			deleteDisabled: challengeMediaLocked || hasChallengeSubmission
				? true
				: (userDeleted && isAdmin)
					? false
					: !(!isPublished && (status === 'failed' || (status === 'creating' && isTimedOut) || status === 'completed')),
			deletePermanent: false,
			deleteLabel: challengeMediaLocked || hasChallengeSubmission
				? ' Delete (in challenge)'
				: userDeleted && isAdmin
					? ' Permanently delete'
					: ' Delete'
		};
		const groupMeta = meta?.group && typeof meta.group === 'object' ? meta.group : null;
		const isGroupCreation = groupMeta?.kind === 'group_creations';
		const groupSourcesRaw = Array.isArray(groupMeta?.source_creations) ? groupMeta.source_creations : [];
		const groupCan = (key) => groupActionSupported(groupMeta, key);
		if (isGroupCreation) {
			actionsContext.showCheckAgain = false;
			actionsContext.showQueueFromFrame = false;
			actionsContext.showSetVideoPoster = false;
			// Adjust applies to the active member artifact, not to the group container.
			actionsContext.showAdjustImage = !isAdmin && groupSourcesRaw.some((source) => {
				const sourceMeta = source?.meta && typeof source.meta === 'object' ? source.meta : {};
				return source?.status === 'completed' && sourceMeta.media_type !== 'video' && sourceMeta.media_type !== 'audio';
			});
			actionsContext.showChangeCover = false;
		}
		if (canEdit && !adminViewingUserDeleted) {
			const posterTarget = saveVideoFirstFramePosterBundledMod.videoPosterTargetFromCreation(creation);
			void Promise.resolve(saveVideoFirstFramePosterBundledMod).then((mod) => {
				if (!isCurrentLoad()) return;
				if (typeof mod.maybeSaveVideoFirstFramePoster !== 'function') return;
				return mod.maybeSaveVideoFirstFramePoster(posterTarget);
			});
		}
		const groupSourcesMapped = groupSourcesRaw
			.map((source, index) => {
				const sourceObj = source && typeof source === 'object' ? source : null;
				if (!sourceObj) return null;
				const sourceId = Number(sourceObj.id);
				if (!Number.isFinite(sourceId) || sourceId <= 0) return null;
				const sourceFilePathRaw = typeof sourceObj.file_path === 'string' ? sourceObj.file_path.trim() : '';
				const sourceFilePath = nsfwMediaUrl(appendCreationIdToMediaUrl(sourceFilePathRaw, creationId), lastCreationMeta, { revealed: detailNsfwAllowsClear(), sourceVariant: 'original' });
				const sourceRawTitle = typeof sourceObj.title === 'string' ? sourceObj.title.trim() : '';
				const sourceDescription = typeof sourceObj.description === 'string' ? sourceObj.description.trim() : '';
				const sourceCreatedAt = typeof sourceObj.created_at === 'string' ? sourceObj.created_at : '';
				const sourceMeta = sourceObj.meta && typeof sourceObj.meta === 'object' ? sourceObj.meta : null;
				const sourceArgs = sourceMeta?.args && typeof sourceMeta.args === 'object' && !Array.isArray(sourceMeta.args)
					? sourceMeta.args
					: null;
				const sourceStoredPrompt = typeof sourceMeta?.user_prompt === 'string' ? sourceMeta.user_prompt.trim() : '';
				const sourceArgsPrompt = typeof sourceArgs?.prompt === 'string' ? sourceArgs.prompt.trim() : '';
				const sourcePrompt = promptTextForMainUi(sourceStoredPrompt, sourceArgsPrompt);
				const sourceNegativePrompt = negativePromptFromArgs(sourceArgs);
				const sourceLyrics = lyricsTextFromArgs(sourceArgs);
				const sourceAbc = abcTextFromArgs(sourceArgs);
				const sourceServerName = typeof sourceMeta?.server_name === 'string' && sourceMeta.server_name.trim()
					? sourceMeta.server_name.trim()
					: (sourceMeta?.server_id != null ? String(sourceMeta.server_id) : '');
				const sourceMethodName = typeof sourceMeta?.method_name === 'string' && sourceMeta.method_name.trim()
					? sourceMeta.method_name.trim()
					: (typeof sourceMeta?.method === 'string' ? sourceMeta.method : '');
				const sourceDuration = formatDuration(sourceMeta || {});
				const sourceModelRaw = typeof sourceArgs?.model === 'string'
					? sourceArgs.model.trim()
					: String(sourceArgs?.model ?? '').trim();
				const sourceModel = sourceModelRaw
					? (sourceModelRaw.includes(':') ? sourceModelRaw.split(':')[0] : sourceModelRaw)
					: '';
				const sourceMetaItems = [];
				if (sourceServerName && sourceServerName !== 'Parascene') sourceMetaItems.push(`Server ${sourceServerName}`);
				if (sourceMethodName && sourceMethodName !== 'Replicate') sourceMetaItems.push(`Method ${sourceMethodName}`);
				if (sourceModel) sourceMetaItems.push(`Model ${sourceModel}`);
				if (sourceDuration) sourceMetaItems.push(`Duration ${sourceDuration}`);
				const sourceMetaParts = {
					serverName: sourceServerName,
					methodName: sourceMethodName,
					displayModel: sourceModel,
					durationStr: sourceDuration,
					loras: lorasUsedFromArgs(sourceArgs)
				};
				const sourceGenerationInfo = sourceMetaItems.join(' • ');
				const sourceDims =
					typeof videoHeroDimensionsFromCreation === 'function'
						? videoHeroDimensionsFromCreation({
								width: sourceObj.width,
								height: sourceObj.height,
								meta: sourceMeta,
							})
						: {
								width: Number(sourceObj.width),
								height: Number(sourceObj.height),
							};
				const sourceMediaType =
					typeof creationMediaType === 'function'
						? creationMediaType({
								id: sourceId,
								media_type: sourceObj.media_type,
								url: sourceFilePathRaw,
								thumbnail_url: sourceFilePathRaw,
								meta: sourceMeta,
							})
						: typeof sourceMeta?.media_type === 'string'
							? sourceMeta.media_type.trim()
							: 'image';
				const sourceVideoUrlRaw = sourceMeta?.video?.file_path;
				const sourceVideoUrl = sourceMediaType === 'video' && typeof sourceVideoUrlRaw === 'string' && sourceVideoUrlRaw.trim() && !nsfwShouldBlur(lastCreationMeta, { revealed: detailNsfwAllowsClear() })
					? appendCreationIdToMediaUrl(sourceVideoUrlRaw.trim(), creationId)
					: '';
				const sourceAudioCdn =
					sourceMeta?.audio && typeof sourceMeta.audio === 'object' && typeof sourceMeta.audio.cdn_id === 'string'
						? sourceMeta.audio.cdn_id.trim()
						: '';
				const sourceAudioUrl =
					sourceMediaType === 'audio' && sourceAudioCdn
						? `/api/creations/${sourceId}/audio`
						: '';
				return {
					id: sourceId,
					title: sourceRawTitle ? `${sourceRawTitle} (${sourceId})` : `${groupTitleForSourceLabels} (${sourceId})`,
					rawTitle: sourceRawTitle,
					status: typeof sourceObj.status === 'string' ? sourceObj.status.trim().toLowerCase() : '',
					filePath: sourceFilePath,
					thumbnailUrl: nsfwMediaUrl(appendCreationIdToMediaUrl(sourceObj.thumbnail_url || sourceFilePathRaw, creationId), lastCreationMeta, { revealed: detailNsfwAllowsClear(), sourceVariant: 'original' }),
					videoUrl: sourceVideoUrl,
					audioUrl: sourceAudioUrl,
					mediaType: sourceMediaType,
					width:
						Number.isFinite(sourceDims.width) && sourceDims.width > 0 ? sourceDims.width : undefined,
					height:
						Number.isFinite(sourceDims.height) && sourceDims.height > 0 ? sourceDims.height : undefined,
					description: sourceDescription,
					createdAt: sourceCreatedAt,
					prompt: sourcePrompt,
					negativePrompt: sourceNegativePrompt,
					lyrics: sourceLyrics,
					abc: sourceAbc,
					generationInfo: sourceGenerationInfo,
					metaParts: sourceMetaParts,
					meta: sourceMeta
				};
			})
			.filter(Boolean);
		const coverSourceIdFromMeta = Number(groupMeta?.cover_source_id);
		const groupSources = [...groupSourcesMapped];
		if (Number.isFinite(coverSourceIdFromMeta) && coverSourceIdFromMeta > 0) {
			const coverIndex = groupSources.findIndex((source) => Number(source.id) === coverSourceIdFromMeta);
			if (coverIndex > 0) {
				const [coverSource] = groupSources.splice(coverIndex, 1);
				groupSources.unshift(coverSource);
			}
		}
		const isGroupVideo = isGroupCreation && mediaType === 'video';
		const hasGroupHeroNavigation = isGroupCreation && groupSources.length > 1 && !isGroupVideo;
		if (isGroupCreation) {
			lastDetailIsGroupCreation = true;
			lastGroupSourcesById = new Map(
				groupSources.map((source) => [Number(source.id), source]).filter(([id]) => Number.isFinite(id) && id > 0)
			);
			lastGroupSelectedSourceId = Number(groupSources[0]?.id) || null;
			const hasSourceMedia = groupSources.some((s) =>
				(typeof s.filePath === 'string' && s.filePath.trim()) ||
				(typeof s.videoUrl === 'string' && s.videoUrl.trim())
			);
			if (hasSourceMedia && status === 'completed' && !isFailed && !isAdmin) {
				actionsContext.showMutate = true;
				actionsContext.showQueueForLater = true;
			}
			actionsContext.showDelete = canEdit && !isAdmin;
			const memberNeedsRetry = (source) => {
				const memberStatus = String(source?.status || '').trim().toLowerCase();
				if (memberStatus === 'failed' || memberStatus === 'timed_out' || memberStatus === 'timeout') return true;
				return isCreationTimedOutDisplay(memberStatus, source?.meta);
			};
			if (canRetryCreation && (isFailed || timedOutDisplay || groupSources.some(memberNeedsRetry))) {
				actionsContext.showRetry = true;
			}
			if (timedOutDisplay && creationCanRecheckAfterTimeout(status, meta)) {
				actionsContext.showCheckAgain = isOwner && !adminViewingUserDeleted && !isImportEmbedCreation;
			}
		} else {
			lastDetailIsGroupCreation = false;
			lastGroupSourcesById = new Map();
			lastGroupSelectedSourceId = null;
		}
		if (timedOutDisplay && canRetryCreation) {
			actionsContext.showRetry = true;
		}
		// Check again belongs in the action strip only — never under the hero wait icon.
		imageWrapper?.querySelector?.('[data-hero-timeout-actions]')?.remove();

		actionsContext.showDownloadVideo =
			isOwner &&
			status === 'completed' &&
			!isFailed &&
			(isGroupCreation
				? groupSources.some(
					(source) =>
						source.mediaType === 'video' &&
						typeof source.videoUrl === 'string' &&
						source.videoUrl.trim() &&
						!isExternalImportCreation('video', source.meta)
				)
				: mediaType === 'video' && Boolean(creation.video_url) && !isImportEmbedCreation);

		actionsContext.showDownloadAudio =
			status === 'completed' &&
			!isFailed &&
			!isGroupCreation &&
			Boolean(getCreationHostedAudioUrl(creation, meta));

		actionsContext.showRecreate =
			!adminViewingUserDeleted &&
			(status === 'completed' || isFailed) &&
			(isGroupCreation
				? groupSources.some((source) => canRecreateFromCreationMeta(source.meta))
				: canRecreateFromCreationMeta(meta));

		if (isNewUserCreation(creation)) {
			actionsContext.showPublish = false;
			actionsContext.showUnpublish = false;
			actionsContext.showDelete = false;
		}
		if (pendingOriginStep()) actionsContext.showPublish = false;
		if (isGroupCreation) {
			if (!groupCan('publish')) {
				actionsContext.showPublish = false;
				actionsContext.showUnpublish = false;
			}
			if (!groupCan('delete')) actionsContext.showDelete = false;
			if (!groupCan('edit')) actionsContext.showEdit = false;
			if (!groupCan('share')) {
				actionsContext.showShare = false;
				actionsContext.showDownloadVideo = false;
				actionsContext.showDownloadAudio = false;
			}
			if (!groupCan('remix')) {
				actionsContext.showMutate = false;
				actionsContext.showQueueForLater = false;
				actionsContext.showQueueFromFrame = false;
				actionsContext.showRecreate = false;
				actionsContext.showSetAvatar = false;
			}
		}

		if (isGroupCreation && groupSources.length > 0) {
			applyDetailHeroAspectLayout(groupSources[0]);
		} else {
			applyDetailHeroAspectLayout(creation);
		}

		if (imageWrapper instanceof HTMLElement) {
			imageWrapper.onmouseenter = null;
			imageWrapper.onmouseleave = null;
		}
		if (groupHeroPrevBtn instanceof HTMLButtonElement) {
			groupHeroPrevBtn.hidden = true;
			groupHeroPrevBtn.disabled = true;
			groupHeroPrevBtn.onclick = null;
		}
		if (groupHeroNextBtn instanceof HTMLButtonElement) {
			groupHeroNextBtn.hidden = true;
			groupHeroNextBtn.disabled = true;
			groupHeroNextBtn.onclick = null;
		}
		const canReorderGroupSources = isOwner && !isPublished && groupCan('reorder');
		const showGroupSetCover = isOwner && groupCan('set_cover');
		const showGroupUngroup = isOwner && !isPublished && groupCan('ungroup');
		const groupMediaKinds = new Set(groupSources.map((source) => source.mediaType).filter(Boolean));
		const groupMediaCountLabel =
			groupMediaKinds.size > 1 ? 'item' : isGroupVideo ? 'video' : 'image';
		// When the group creation is NSFW, its thumbnails follow the hero:
		// clear when the setting is unobscured, or after this page's confirm.
		const groupIsNsfw = Boolean(creation.nsfw ?? creation.meta?.nsfw);
		const groupThumbNsfwClass = groupIsNsfw
			? (detailNsfwAllowsClear() ? ' nsfw nsfw-revealed' : ' nsfw')
			: '';
		const groupSectionHtml = isGroupCreation && groupSources.length > 0
			? html`
				<section class="creation-detail-group-section" data-group-creation-section>
					<div class="creation-detail-group-header">
						<h3 class="creation-detail-group-title">Grouped Creations</h3>
						<div class="creation-detail-group-subtitle">${groupSources.length} ${groupMediaCountLabel}${groupSources.length === 1 ? '' : 's'}</div>
					</div>
					<div class="creation-detail-group-grid">
						${groupSources.map((source, index) => {
					const audioNeedsWave =
						source.mediaType === 'audio' &&
						typeof creationNeedsAudioWaveformCover === 'function' &&
						creationNeedsAudioWaveformCover({
							id: source.id,
							url: source.filePath || '',
							file_path: source.filePath || '',
							media_type: 'audio',
							meta: source.meta,
						});
					const waveThumb =
						audioNeedsWave && typeof audioCoverWaveformHtml === 'function'
							? audioCoverWaveformHtml('creation-audio-wave creation-detail-group-wave')
							: '';
					const kindMark =
						source.mediaType === 'video'
							? html`<span class="creation-detail-group-kind creation-detail-group-kind--video" aria-hidden="true"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"></path></svg></span>`
							: source.mediaType === 'audio' && !waveThumb
								? html`<span class="creation-detail-group-kind creation-detail-group-kind--audio" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 18V5l12-2v13"></path><circle cx="6" cy="18" r="3"></circle><circle cx="18" cy="16" r="3"></circle></svg></span>`
								: '';
					// Member still generating (project videos land in the group
					// before the media exists): same overlay as My Creations tiles.
					const sourceTimedOut = isCreationTimedOutDisplay(source.status, source.meta);
					const sourceWaiting = !source.filePath && (isCreationGpuInFlight(source.status) || sourceTimedOut);
					const thumbHtml = waveThumb
						? html`<button type="button" class="creation-detail-group-item creation-detail-group-thumb creation-detail-group-thumb--audio creation-audio-cover${index === 0 ? ' is-active' : ''}"
									data-group-source-thumb="${source.id}" aria-label="View ${escapeHtml(source.title)}">
									${waveThumb}
								</button>`
						: source.filePath
						? html`<button type="button" class="creation-detail-group-item creation-detail-group-thumb${index === 0 ? ' is-active' : ''}"
									data-group-source-thumb="${source.id}" aria-label="View ${escapeHtml(source.title)}">
									<img src="${escapeHtml(source.thumbnailUrl || source.filePath)}" alt="${escapeHtml(source.title)}" loading="lazy" decoding="async" />
									${kindMark}
								</button>`
						: sourceWaiting
						? html`<button type="button" class="creation-detail-group-item creation-detail-group-item-fallback creation-detail-group-thumb creation-detail-group-thumb--waiting${index === 0 ? ' is-active' : ''}"
									data-group-source-thumb="${source.id}" data-group-source-status="${escapeHtml(source.status)}" aria-label="View source #${source.id}">${creationGpuWaitMarkup(source.status, creationLinePlace(source.meta), { meta: source.meta, key: `id:${source.id}` })}</button>`
						: html`<button type="button" class="creation-detail-group-item creation-detail-group-item-fallback creation-detail-group-thumb${index === 0 ? ' is-active' : ''}"
									data-group-source-thumb="${source.id}" aria-label="View source #${source.id}">#${source.id}${kindMark}</button>`;
					const moveLeftHtml = canReorderGroupSources && index > 0
						? html`<button type="button" class="creation-detail-group-move-left" data-group-move-left="${source.id}" aria-label="Move left">${GROUP_MOVE_LEFT_BTN_SVG}</button>`
						: '';
					return html`<div class="creation-detail-group-slot">
								<div class="creation-detail-group-thumb-wrap${groupThumbNsfwClass}">${thumbHtml}${moveLeftHtml}</div>
							</div>`;
				}).join('')}
					</div>
					${showGroupSetCover || showGroupUngroup ? html`
					<div class="creation-detail-group-actions">
						${showGroupSetCover
							? html`<button type="button" class="btn-secondary creation-detail-group-set-cover-btn" data-group-set-cover-btn disabled>Set as cover</button>`
							: ''}
						${showGroupUngroup
							? html`<button type="button" class="btn-secondary creation-detail-ungroup-btn" data-ungroup-btn>Ungroup Creations</button>`
							: ''}
					</div>
					` : ''}
				</section>
			`
			: '';

		// User-deleted notice (admin only; owner gets 404)
		let userDeletedNotice = '';
		if (isAdmin && creation.user_deleted) {
			userDeletedNotice = html`
				<div class="creation-detail-user-deleted-notice" role="status">
					<span class="creation-detail-user-deleted-notice-text">User deleted this creation. Visible to admin only.</span>
					<button type="button" class="btn-secondary creation-detail-user-deleted-restore-btn" data-admin-restore-user-deleted aria-busy="false"><span data-admin-restore-user-deleted-label>Restore for user</span><span class="creation-detail-user-deleted-restore-spinner" aria-hidden="true"></span></button>
					<p class="creation-detail-user-deleted-restore-error" data-admin-restore-user-deleted-error role="alert" aria-live="polite" hidden></p>
				</div>
			`;
		}
		const adminToolsHtml = isAdmin && (showAdminVideoTools || creation.user_deleted)
			? html`<section class="creation-detail-admin-tools" aria-label="Admin tools">
				<h3 class="creation-detail-admin-tools-title">Admin tools</h3>
				${userDeletedNotice}
				${showAdminVideoTools ? html`
				<div class="creation-detail-admin-video" data-admin-video-section>
					<p class="creation-detail-admin-video-label">${creation.video_url ? 'Replace video' : 'Add video'}</p>
					<form class="creation-detail-admin-video-form" data-admin-video-form>
						<input type="file" name="video" accept="video/*" class="creation-detail-admin-video-input" data-admin-video-input />
						<button type="submit" class="btn-primary creation-detail-admin-video-submit" data-admin-video-submit>${creation.video_url ? 'Replace' : 'Upload'}</button>
					</form>
					${showAdminProviderRecovery ? html`<div class="creation-detail-admin-video-repair" data-admin-provider-repair-wrap>
						<p class="creation-detail-admin-video-repair-label">Provider recovery</p>
						<p class="creation-detail-admin-video-repair-hint">Fetch the completed video directly from the provider, or probe the job to inspect its current response without saving changes.</p>
						<div class="creation-detail-admin-video-actions">
							<button type="button" class="btn-secondary creation-detail-admin-provider-probe" data-admin-provider-probe>Probe provider job</button>
							${showAdminProviderRepair ? html`<button type="button" class="btn-secondary creation-detail-admin-provider-repair" data-admin-provider-repair>Fetch video from provider</button>` : ''}
						</div>
						<p class="creation-detail-admin-provider-probe-status" data-admin-provider-probe-status role="status" aria-live="polite" hidden></p>
						${showAdminProviderRepair ? html`<p class="creation-detail-admin-provider-repair-status" data-admin-provider-repair-status role="status" aria-live="polite" hidden></p>` : ''}
					</div>` : ''}
					<p class="creation-detail-admin-video-error" data-admin-video-error role="alert" hidden></p>
				</div>` : ''}
			</section>`
			: '';

		const publishedDateRaw = creation.published_at || creation.created_at || null;
		const publishedDate = publishedDateRaw ? new Date(publishedDateRaw) : null;
		const hasPublishedDate = publishedDate instanceof Date && Number.isFinite(publishedDate.valueOf());
		const publishedTimeAgo = hasPublishedDate ? formatRelativeTime(publishedDate) : '';
		const publishedAtTitle = hasPublishedDate ? formatDateTime(publishedDate) : '';

		// Show description whenever it exists, regardless of publication status
		// History thumbnails (mutations lineage) — prefetched in parallel after creation API
		const lineageVideoPlayGlyphSvg =
			'<svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"></path></svg>';
		const currentIndicatorHtml = `
			<button type="button" class="creation-detail-history-current creation-detail-history-lineage-btn" data-lineage-ancestor-open="${creationId}"
				aria-label="Current creation — open in lineage">
				<span class="creation-detail-history-current-text">current</span>
			</button>
		`;
		const lineageVideoPlayBtnHtml = `
			<button type="button" class="creation-detail-history-play-lineage-btn" data-lineage-video-playlist-btn hidden
				aria-label="Play video lineage">
				<span class="creation-detail-history-play-lineage-icon">${lineageVideoPlayGlyphSvg}</span>
			</button>
		`;

		const hasAncestorLineage = historyIdsPrefetch.length > 0 && historyChainIdsPrefetch.length >= 2;
		const deferLineageSection = hasAncestorLineage;
		let historyIds = historyIdsPrefetch;
		const lineageOffspringCtx = { enableNsfw, showUnobscured, escapeHtml };
		let lineageSectionHtml = '';
		if (deferLineageSection) {
			lineageSectionHtml = renderLineageAncestorsPlaceholder(historyChainIdsPrefetch.length - 1);
		} else if (Array.isArray(descendantsListResolved) && descendantsListResolved.length > 0) {
			lineageSectionHtml = renderLineageOffspringSection(
				'Descendants',
				descendantsListResolved,
				lineageOffspringCtx,
				'data-creation-descendants'
			);
		}

		// Full chain for lineage modal prev/next (ancestors then current), same order as history strip + current.
		const lineageModalChainIdsOrdered =
			historyIdsPrefetch.length > 0 && historyChainIdsPrefetch.length >= 2 ? [...historyChainIdsPrefetch] : [];

		// Descendants without ancestors render synchronously; with ancestors they hydrate when prefetch completes.
		const args = meta?.args ?? null;
		const isPlainObject = args && typeof args === 'object' && !Array.isArray(args);
		const storedUserPrompt = typeof meta?.user_prompt === 'string' ? meta.user_prompt.trim() : '';
		const rawArgsPrompt =
			isPlainObject && Object.prototype.hasOwnProperty.call(args, 'prompt') && typeof args.prompt === 'string'
				? args.prompt.trim()
				: '';
		const promptText = promptTextForMainUi(storedUserPrompt, rawArgsPrompt);
		const hasPrompt = promptText.length > 0;
		const negativePromptText = negativePromptFromArgs(isPlainObject ? args : null);
		const hasNegativePrompt = negativePromptText.length > 0;
		const lyricsText = lyricsTextFromArgs(args);
		const hasLyrics = lyricsText.length > 0;
		const abcText = abcTextFromArgs(args);
		const hasAbc = abcText.length > 0;
		const legacyHydratedPromptOnly = !hasPrompt && isHydratedProviderPromptJson(rawArgsPrompt);
		const hasPromptSection = hasPrompt || legacyHydratedPromptOnly;
		const serverName = typeof meta?.server_name === 'string' && meta.server_name.trim()
			? meta.server_name.trim()
			: (meta?.server_id != null ? String(meta.server_id) : '');
		const methodName = typeof meta?.method_name === 'string' && meta.method_name.trim()
			? meta.method_name.trim()
			: (typeof meta?.method === 'string' ? meta.method : '');
		const durationStr = formatDuration(meta || {});

		// Display model from args (to the right of Method in meta bar). Strip after first colon if present.
		const rawModel = isPlainObject && Object.prototype.hasOwnProperty.call(args, 'model')
			? (typeof args.model === 'string' ? args.model.trim() : String(args.model ?? '').trim())
			: '';
		const displayModel = rawModel === ''
			? ''
			: (rawModel.includes(':') ? rawModel.split(':')[0] : rawModel);
		const lorasUsed = lorasUsedFromArgs(isPlainObject ? args : null);

		// Style from meta (stored when created via create.html with a style)
		const styleMeta = meta?.style && typeof meta.style === 'object' ? meta.style : null;
		const styleLabel = styleMeta && typeof styleMeta.label === 'string' ? styleMeta.label.trim() : '';
		const styleModifiers = styleMeta && typeof styleMeta.modifiers === 'string' ? styleMeta.modifiers.trim() : '';
		const hasStyle = styleLabel.length > 0;

		const audioClipMeta = meta?.audio_clip && typeof meta.audio_clip === 'object' ? meta.audio_clip : null;
		const audioClipId = audioClipMeta && Number(audioClipMeta.id) > 0 ? Number(audioClipMeta.id) : 0;
		const audioClipTitle = audioClipMeta && typeof audioClipMeta.title === 'string'
			? audioClipMeta.title.trim()
			: (audioClipId ? `Clip #${audioClipId}` : '');
		const hasAudioClip = audioClipId > 0 && audioClipTitle.length > 0;
		const audioClipDuration = audioClipMeta?.duration_sec != null ? Number(audioClipMeta.duration_sec) : null;
		const audioClipSource =
			audioClipMeta && typeof audioClipMeta.source_type === 'string'
				? audioClipMeta.source_type.trim().replace(/_/g, ' ')
				: '';

		const audioClipSourceId =
			audioClipMeta && Number(audioClipMeta.source_created_image_id) > 0
				? Number(audioClipMeta.source_created_image_id)
				: 0;
		const audioClipThumbUrl =
			audioClipMeta && typeof audioClipMeta.thumb_url === 'string' ? audioClipMeta.thumb_url.trim() : '';

		let audioClipHtml = '';
		if (hasAudioClip) {
			const clipHref = `/audio-clips/${encodeURIComponent(audioClipId)}`;
			const sourceHref = audioClipSourceId ? `/creations/${encodeURIComponent(audioClipSourceId)}` : '';
			const durationLabel = Number.isFinite(audioClipDuration) && audioClipDuration > 0
				? `${Math.floor(audioClipDuration / 60)}:${String(Math.round(audioClipDuration % 60)).padStart(2, '0')}`
				: '';
			const chipMeta = [durationLabel, audioClipSource].filter(Boolean).join(' · ');
			const musicIconHtml =
				typeof audioClipMusicIcon === 'function' ? audioClipMusicIcon('creation-detail-audio-clip-action-icon') : '';
			const pictureIconHtml =
				typeof pictureIcon === 'function' ? pictureIcon('creation-detail-audio-clip-action-icon') : '';
			const thumbInner = audioClipThumbUrl
				? `<img class="audio-clip-field-chip-thumb-img" src="${escapeHtml(audioClipThumbUrl)}" alt="" loading="lazy" decoding="async" />`
				: `<span class="audio-clip-field-chip-thumb-fallback">${typeof audioClipMusicIcon === 'function' ? audioClipMusicIcon('audio-clip-field-icon') : ''}</span>`;
			audioClipHtml = html`
				<div class="creation-detail-audio-clip-wrap" data-creation-detail-audio-clip data-clip-id="${audioClipId}">
					<div class="creation-detail-prompt-label">Audio clip</div>
					<div class="creation-detail-audio-clip-card">
						<span class="audio-clip-field-chip-thumb" data-audio-clip-thumb>${thumbInner}</span>
						<span class="audio-clip-field-chip-text">
							<span class="audio-clip-field-chip-title">${escapeHtml(audioClipTitle)}</span>
							${chipMeta ? `<span class="audio-clip-field-chip-meta">${escapeHtml(chipMeta)}</span>` : ''}
						</span>
						<div class="creation-detail-audio-clip-actions">
							<a href="${escapeHtml(clipHref)}" class="creation-detail-audio-clip-action" aria-label="Open audio clip in library">${musicIconHtml}</a>
							<a href="${sourceHref ? escapeHtml(sourceHref) : '#'}" class="creation-detail-audio-clip-action" data-audio-clip-source-link${audioClipSourceId ? '' : ' hidden'} aria-label="Open source creation">${pictureIconHtml}</a>
						</div>
					</div>
				</div>
			`;
		}

		const vynlyPosts = Number(creation?.user_id) === Number(currentUserId) && !hideIdentifyActionChrome
			? (Array.isArray(meta?.vynly?.posts) ? meta.vynly.posts : [])
				.map((post) => {
					try {
						const url = new URL(String(post?.url || ''));
						return url.protocol === 'https:' && url.hostname === 'vynly.co' && url.pathname.startsWith('/p/') && url.pathname.split('/').filter(Boolean).length === 2 ? url.href : '';
					} catch { return ''; }
				})
				.filter(Boolean)
			: [];
		const vynlyPostHtml = vynlyPosts.length
			? '<section class="creation-detail-vynly-posts" aria-label="Vynly posts"><span class="creation-detail-vynly-posts-label">On Vynly</span>' +
				vynlyPosts.map((url) => '<div class="creation-detail-vynly-post" data-vynly-post><a href="' + escapeHtml(url) + '" target="_blank" rel="noopener noreferrer">View post</a><button type="button" data-remove-vynly-post data-vynly-url="' + escapeHtml(url) + '" aria-label="Remove Vynly post link" title="Remove link">×</button></div>').join('') +
				'</section>'
			: '';

		// Show description block if we have user description, lineage (ancestors/descendants), prompt, style, or meta (server/method/duration).
		let descriptionHtml = '';
		const descriptionText = typeof creation.description === 'string' ? creation.description.trim() : '';
		const hasDescription = descriptionText.length > 0;
		const showGroupLeadDescription = isGroupCreation && hasDescription && !hideIdentifyActionChrome;
		const groupLeadDescriptionHtml = showGroupLeadDescription
			? html`
				<div class="creation-detail-group-lead-description">
					<div class="creation-detail-description">${processUserText(descriptionText, { messageMarkdown: true })}</div>
				</div>
			`
			: '';
		const hasMetaInDescription = !!(serverName || methodName || displayModel || durationStr || lorasUsed.length);
		// Pinned / results pages: announce + comments only — no prompt, lineage, or creation meta.
		const showDescriptionBlock =
			!hideIdentifyActionChrome &&
			(descriptionText ||
				hasPromptSection ||
				hasNegativePrompt ||
				hasLyrics ||
				hasAbc ||
				hasStyle ||
				hasAudioClip ||
				vynlyPosts.length > 0 ||
				lineageSectionHtml ||
				hasMetaInDescription);

		if (showDescriptionBlock) {
			const descriptionParts = [];
			const sameAsPrompt = hasDescription && hasPrompt && textsSameWithinTolerance(descriptionText, promptText);
			const renderDescriptionInMainBlock = hasDescription && !sameAsPrompt && !showGroupLeadDescription;

			if (renderDescriptionInMainBlock) {
				// Show description first (only when it differs from prompt)
				descriptionParts.push(processUserText(descriptionText, { messageMarkdown: true }));
			}

			if (hasPrompt) {
				// Show prompt section: when same as description, only show this; when different, show after description
				if (renderDescriptionInMainBlock) {
					descriptionParts.push('<br><br>');
				}
				descriptionParts.push(creationDetailCopyLabelRowHtml('Prompt', 'data-copy-prompt-btn'));
				descriptionParts.push(processUserText(promptText));
			} else if (legacyHydratedPromptOnly) {
				if (renderDescriptionInMainBlock) {
					descriptionParts.push('<br><br>');
				}
				descriptionParts.push(html`<div class="creation-detail-prompt-label">Prompt</div>`);
				descriptionParts.push(
					`<p class="creation-detail-prompt-legacy">The original prompt was not stored for this creation. Open <strong>More Info</strong> for the full provider payload (hydrated mentions and style).</p>`
				);
			}

			if (hasNegativePrompt) {
				if (descriptionParts.length) descriptionParts.push('<br><br>');
				descriptionParts.push(creationDetailCopyLabelRowHtml('Negative prompt', 'data-copy-negative-prompt-btn'));
				descriptionParts.push(processUserText(negativePromptText));
			}

			if (hasAbc) {
				if (descriptionParts.length) descriptionParts.push('<br><br>');
				descriptionParts.push(creationDetailCopyLabelRowHtml('ABC', 'data-copy-abc-btn'));
				descriptionParts.push(processUserText(abcText));
			}

			if (hasLyrics) {
				if (descriptionParts.length) descriptionParts.push('<br><br>');
				descriptionParts.push(creationDetailCopyLabelRowHtml('Lyrics', 'data-copy-lyrics-btn'));
				descriptionParts.push(processUserText(lyricsText));
			}

			if (hasStyle) {
				if (descriptionParts.length) descriptionParts.push('<br><br>');
				descriptionParts.push(html`<div class="creation-detail-prompt-label">Style</div>`);
				descriptionParts.push(escapeHtml(styleLabel));
				if (styleModifiers) {
					descriptionParts.push(html`<div class="creation-detail-style-modifiers">${escapeHtml(styleModifiers)}</div>`);
				}
			}

			const descriptionInnerHtml = descriptionParts.length ? descriptionParts.join('') : '';

			const metaLineHtml = isPinnedInteractiveDetail
				? ''
				: buildDescriptionMetaLineHtml({
						serverName,
						methodName,
						displayModel,
						durationStr,
						loras: lorasUsed,
						escapeHtml
					});

			const descriptionPlain = String(descriptionInnerHtml || '')
				.replace(/<[^>]+>/g, ' ')
				.replace(/\s+/g, ' ')
				.trim();
			const collapseDescription = descriptionPlain.length > 140;
			descriptionHtml = html`
				<div class="creation-detail-published${lineageSectionHtml ? ' has-history' : ''}">
					${descriptionInnerHtml ? html`
					<div class="creation-detail-description-wrap${collapseDescription ? ' is-collapsed' : ''}" data-description-wrap>
						<div class="creation-detail-description" data-description>${descriptionInnerHtml}</div>
						<div class="creation-detail-description-toggle-row">
							<button type="button" class="btn-secondary creation-detail-description-toggle" data-description-toggle${collapseDescription ? '' : ' hidden'}>View Full</button>
						</div>
					</div>
					` : ''}
					${vynlyPostHtml}
					${audioClipHtml}
					${lineageSectionHtml}
					${metaLineHtml}
				</div>
			`;
		}

		// More Info: full provider payload (meta.args) and/or provider error.
		const providerError = meta?.provider_error ?? null;
		let hasDetailsModalContent = false;
		if (isPlainObject && args && Object.keys(args).length > 0) {
			hasDetailsModalContent = true;
		}
		if (!hasDetailsModalContent && providerError && typeof providerError === 'object') {
			hasDetailsModalContent = true;
		}
		if (isGroupCreation && groupSources.length > 0) {
			hasDetailsModalContent = true;
		}
		if (hideIdentifyActionChrome) {
			hasDetailsModalContent = false;
		}
		// Get creator information
		const creatorUserName = typeof creation?.creator?.user_name === 'string' ? creation.creator.user_name.trim() : '';
		const creatorDisplayName = typeof creation?.creator?.display_name === 'string' ? creation.creator.display_name.trim() : '';
		const creatorEmailPrefix = creation.creator?.email
			? creation.creator.email.split('@')[0]
			: 'User';
		const creatorName = creatorDisplayName || creatorUserName || creatorEmailPrefix || 'User';
		const creatorHandle = creatorUserName
			? `@${creatorUserName}`
			: (creation.creator?.email ? `@${creatorEmailPrefix}` : '@user');
		const creatorInitial = creatorName.charAt(0).toUpperCase();
		const creatorAvatarUrl = avatarMod.normalizeAvatarUrl(creation?.creator?.avatar_url);
		const creatorId = Number(creation?.creator?.id ?? creation?.user_id ?? 0);
		const creatorColor = getAvatarColor(creatorUserName || creatorEmailPrefix || String(creatorId || '') || creatorName);
		const creatorProfileHref = buildProfilePath({ userName: creatorUserName, userId: creatorId });
		const creatorPlan = creation?.creator?.plan === 'founder';

		addPageUsers([{
			user_id: creatorId,
			user_name: creatorUserName || (creation?.creator?.email ? creatorEmailPrefix : undefined),
			display_name: creatorDisplayName,
			avatar_url: creatorAvatarUrl
		}]);

		let canShowFollowButton = false;
		let viewerFollowsCreator = false;
		let creatorFollowerCount = 0;

		if (profileSummary.ok && profileSummary.data) {
			creatorFollowerCount = Number(profileSummary.data.stats?.followers_count ?? 0) || 0;
			if (currentUserId && currentUserId !== creatorId) {
				viewerFollowsCreator = sessionViewerFollowsCreator(
					creatorId,
					profileSummary.data.viewer_follows
				);
				canShowFollowButton = !viewerFollowsCreator;
			}
			try {
				creationDetailSeedBundledMod.writeCreatorStripCache?.({
						userId: creatorId,
						plan: creatorPlan ? 'founder' : '',
						followerCount: creatorFollowerCount,
						avatarUrl: creatorAvatarUrl,
						displayName: creatorName,
				});
			} catch {}
		}
		perf.markReady('creatorProfile');

		const viewerUserName = typeof currentUserProfile?.user_name === 'string' ? currentUserProfile.user_name.trim() : '';
		const viewerDisplayName = typeof currentUserProfile?.display_name === 'string' ? currentUserProfile.display_name.trim() : '';
		const viewerEmailPrefix = currentUser?.email
			? String(currentUser.email).split('@')[0]
			: 'You';
		const viewerName = viewerDisplayName || viewerUserName || viewerEmailPrefix || 'You';
		const viewerInitial = viewerName.charAt(0).toUpperCase();
		const viewerAvatarUrl = avatarMod.normalizeAvatarUrl(currentUserProfile?.avatar_url);
		const viewerColor = getAvatarColor(viewerUserName || viewerEmailPrefix || String(currentUserId || '') || viewerName);
		const viewerPlan = currentUser?.plan === 'founder';

		const creatorAvatarContent = avatarMod.avatarPendingFaceHtml(creatorAvatarUrl, creatorInitial, { imgClass: 'creation-detail-author-avatar' });
		const authorAvatar = creatorPlan ? html`
			<div class="avatar-with-founder-flair avatar-with-founder-flair--sm">
				<div class="founder-flair-avatar-ring">
					<div class="founder-flair-avatar-inner"
						style="background: ${escapeHtml(creatorColor)};" aria-hidden="true">
						${creatorAvatarContent}
					</div>
				</div>
			</div>
		` : html`
			<span class="creation-detail-author-icon" style="background: ${escapeHtml(creatorColor)};">
				${creatorAvatarContent}
			</span>
		`;

		const authorIdentification = html`
			<span class="creation-detail-author-name${creatorPlan ? ' founder-name' : ''}">${escapeHtml(creatorHandle)}</span>
		`;

		const hasEngagementActions = !!(isPublished && !isFailed);
		const copyLinkButtonHtml = actionsContext.showCopyLink ? `
			<button class="feed-card-action" type="button" data-copy-link-button aria-label="Copy link">
				<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
					<rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
					<path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
				</svg>
				<span data-copy-link-label>Copy link</span>
			</button>
		` : '';
		const setAvatarButtonHtml = actionsContext.showSetAvatar ? `
			<button class="feed-card-action" type="button" data-set-avatar-button aria-label="Set as profile picture">
				<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
					<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
					<circle cx="12" cy="7" r="4"></circle>
				</svg>
				<span data-set-avatar-label>Set as profile picture</span>
			</button>
		` : '';

		const landscapeEligibility =
			typeof getLandscapeOutpaintEligibility === 'function'
				? getLandscapeOutpaintEligibility(creation)
				: { eligible: true };
		const showLandscapeMenu =
			isPublished &&
			isOwner &&
			!isAdmin &&
			status === 'completed' &&
			!isFailed &&
			mediaType === 'image' &&
			landscapeEligibility.eligible;
		const argsForLibraryClip =
			meta?.args && typeof meta.args === 'object' && !Array.isArray(meta.args) ? meta.args : null;
		const libraryAudioClipId =
			audioClipId > 0
				? audioClipId
				: (Number(argsForLibraryClip?.audio_clip_id) > 0 ? Number(argsForLibraryClip.audio_clip_id) : 0);
		const showShareAudio =
			!isGroupCreation &&
			!isAdmin &&
			status === 'completed' &&
			!isFailed &&
			mediaType === 'video' &&
			Boolean(creation.video_url) &&
			!(libraryAudioClipId > 0);

		const stripData = {
			creatorProfileHref,
			creatorPlan,
			creatorName: creatorHandle,
			authorAvatar,
			creatorFollowerCount,
			creatorId,
			isAdmin,
			canShowFollowButton,
			viewerFollowsCreator,
			hasEngagementActions,
			shareMountedPrivate,
			creationWithLikes,
			likeMetadataLoading,
			likeCount,
			actionsContext,
			isOwner,
			isFailed
		};
		const menuData = {
			isFailed,
			hasDetailsModalContent,
			isOwner,
			isAdmin,
			showLandscapeMenu,
			showShareAudio,
			actionsContext
		};

		const challengeTrophyIconSvg = html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
	stroke-linejoin="round" aria-hidden="true">
	<path d="M8 21h8"></path>
	<path d="M12 17v4"></path>
	<path d="M7 4h10v5a5 5 0 0 1-10 0V4z"></path>
	<path d="M7 8H5a2 2 0 0 1-2-2V5h4"></path>
	<path d="M17 8h2a2 2 0 0 0 2-2V5h-4"></path>
</svg>`;
		const challengeCogIconSvg = html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
	stroke-linejoin="round" aria-hidden="true">
	<circle cx="12" cy="12" r="3"></circle>
	<path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
</svg>`;
		const challengesChannelHref = '/challenges';
		// Withdrawal is only offered while at least one entered challenge is still active.
		const challengeWithdrawBtnHtml =
			isOwner && hasChallengeSubmission && challengeAnyActive
				? html`<button type="button" class="creation-detail-challenge-banner-withdraw" data-challenge-withdraw-btn>Remove from challenge</button>`
				: '';
		const challengeBanner = challengeEntryBannerModel({
			entries: enteredChallenges,
			allEnded: challengeAllEnded,
			isOwner,
			isPublished
		});
		const challengeLinksHtml = challengeBanner.links
			.map((link) => html`<a class="creation-detail-challenge-banner-link btn-outlined" href="${escapeHtml(link.href)}">${escapeHtml(link.label)}</a>`)
			.join('');
		const challengeDetailBannerHtml = hasChallengeSubmission
			? html`
			<div class="creation-detail-challenge-banner${challengeBanner.ended ? ' creation-detail-challenge-banner-ended' : ''}" role="status">
				<div class="creation-detail-challenge-banner-main">
					<div class="creation-detail-challenge-banner-icon">${challengeTrophyIconSvg}</div>
					<div class="creation-detail-challenge-banner-body">
						${challengeBanner.showKind ? html`<p class="creation-detail-challenge-banner-kind">${escapeHtml(challengeBanner.kind)}</p>` : ''}
						<p class="creation-detail-challenge-banner-title">${escapeHtml(challengeBanner.title)}</p>
						<p class="creation-detail-challenge-banner-detail">${escapeHtml(challengeBanner.detail)}</p>
					</div>
				</div>
				<div class="creation-detail-challenge-banner-actions">
					${challengeWithdrawBtnHtml}
					${challengeLinksHtml}
				</div>
			</div>`
			: '';

		const feedPinChallenge =
			feedPin?.challenge && typeof feedPin.challenge === 'object' ? feedPin.challenge : null;
		const feedPinChallengeId =
			(typeof feedPin?.challenge_id === 'string' && feedPin.challenge_id.trim()) ||
			(typeof feedPinChallenge?.challenge_id === 'string' && feedPinChallenge.challenge_id.trim()) ||
			(Array.isArray(feedPin?.pins)
				? feedPin.pins
						.map((p) => (typeof p?.challenge_id === 'string' ? p.challenge_id.trim() : ''))
						.find(Boolean)
				: '') ||
			(Array.isArray(meta?.challenge_feed_pins)
				? meta.challenge_feed_pins
						.map((p) => (typeof p?.challenge_id === 'string' ? p.challenge_id.trim() : ''))
						.find(Boolean)
				: '') ||
			'';
		const feedPinChallengeTitle =
			typeof feedPinChallenge?.title === 'string' ? feedPinChallenge.title.trim() : '';
		const feedPinChallengeDetails =
			typeof feedPinChallenge?.details === 'string' ? feedPinChallenge.details.trim() : '';
		const feedPinKindLabel = feedPinIsWinners
			? 'Challenge winners'
			: feedPinIsOpen
				? 'Challenge promo'
				: 'Challenge pin';
		const feedPinBannerTitle = feedPinChallengeTitle || feedPinKindLabel;
		const feedPinUntilLine = feedPinUntilLabel
			? `Featured until ${feedPinUntilLabel}.`
			: 'Featured for a community challenge.';
		const feedPinOwnerLockLine = isOwner
			? ' You can’t publish or delete it while it’s pinned — same as a challenge entry.'
			: '';
		const feedPinDetailsHtml = feedPinChallengeDetails
			? html`<div class="creation-detail-challenge-banner-details user-text">${processUserText(feedPinChallengeDetails, { messageMarkdown: true })}</div>`
			: '';
		const feedPinBannerDetail = `${feedPinUntilLine}${feedPinOwnerLockLine}`;
		const feedPinChallengeHref = feedPinChallengeId
			? `/challenges/details/${encodeURIComponent(feedPinChallengeId)}`
			: challengesChannelHref;
		const feedPinCtaLabel = feedPinChallengeId ? 'View challenge' : 'Open Challenges';
		const feedPinBannerHtml = hasActiveFeedPin
			? html`
			<div class="creation-detail-challenge-banner" role="status">
				<div class="creation-detail-challenge-banner-main">
					<div class="creation-detail-challenge-banner-icon">${challengeTrophyIconSvg}</div>
					<div class="creation-detail-challenge-banner-body">
						${feedPinChallengeTitle ? html`<p class="creation-detail-challenge-banner-kind">${feedPinKindLabel}</p>` : ''}
						<p class="creation-detail-challenge-banner-title">${escapeHtml(feedPinBannerTitle)}</p>
						${feedPinDetailsHtml}
						<p class="creation-detail-challenge-banner-detail">${feedPinBannerDetail}</p>
					</div>
				</div>
				<div class="creation-detail-challenge-banner-actions">
					<a class="creation-detail-challenge-banner-link btn-outlined" href="${feedPinChallengeHref}">${feedPinCtaLabel}</a>
				</div>
			</div>`
			: '';

		const organizerBannerDetail = isOwner
			? `This creation is attached to a challenge as ${organizerRefLabel.toLowerCase()}. It can’t be published, deleted, or submitted as an entry while that use remains.`
			: `This creation is used as challenge media (${organizerRefLabel.toLowerCase()}).`;
		const organizerBannerHtml =
			hasOrganizerRef && !hasActiveFeedPin
				? html`
			<div class="creation-detail-challenge-banner" role="status">
				<div class="creation-detail-challenge-banner-main">
					<div class="creation-detail-challenge-banner-icon">${challengeTrophyIconSvg}</div>
					<div class="creation-detail-challenge-banner-body">
						<p class="creation-detail-challenge-banner-title">${organizerRefLabel}</p>
						<p class="creation-detail-challenge-banner-detail">${organizerBannerDetail}</p>
					</div>
				</div>
				<div class="creation-detail-challenge-banner-actions">
					<a class="creation-detail-challenge-banner-link btn-outlined" href="${challengesChannelHref}">Open Challenges</a>
				</div>
			</div>`
				: '';

		const showChallengeSubmitCta = Boolean(creation.challenge_submit?.eligible) && groupCan('challenge_submit');
		const showOrganizerAssignCta = Boolean(isOwner && !isPublished && !hasActiveFeedPin) && groupCan('challenge_assign');
		const challengeActionsHtml =
			showChallengeSubmitCta || showOrganizerAssignCta
				? html`
			<div class="creation-detail-challenge-actions">
				<div class="creation-detail-challenge-actions-btns">
					${showChallengeSubmitCta
						? html`<button type="button" class="creation-detail-challenge-submit-btn" data-challenge-submit-detail-btn>
						<span class="creation-detail-challenge-submit-btn-icon" aria-hidden="true">${challengeTrophyIconSvg}</span>
						<span class="creation-detail-challenge-submit-btn-label">Submit to challenge</span>
					</button>`
						: ''}
					${showOrganizerAssignCta
						? html`<button type="button" class="creation-detail-challenge-submit-btn" data-organizer-assign-detail-btn>
						<span class="creation-detail-challenge-submit-btn-icon" aria-hidden="true">${challengeCogIconSvg}</span>
						<span class="creation-detail-challenge-submit-btn-label">Assign to challenge</span>
					</button>`
						: ''}
				</div>
				${showChallengeSubmitCta
					? html`<p class="creation-detail-challenge-submit-hint">Enter this creation in an active challenge (Chat → Challenges).</p>`
					: ''}
				${showOrganizerAssignCta && !showChallengeSubmitCta
					? html`<p class="creation-detail-challenge-submit-hint">Organizers can attach this creation as challenge media.</p>`
					: ''}
			</div>`
				: '';

		const challengeSubmitModalHtml = showChallengeSubmitCta
			? html`
			<div class="creation-detail-challenge-submit-modal-overlay" data-challenge-submit-modal aria-hidden="true">
				<div class="creation-detail-challenge-submit-modal" role="dialog" aria-modal="true"
					aria-labelledby="challenge-submit-modal-title">
					<div class="creation-detail-challenge-submit-modal-header">
						<h3 id="challenge-submit-modal-title" class="creation-detail-challenge-submit-modal-heading">Submit to challenge?</h3>
						<button type="button" class="creation-detail-challenge-submit-modal-dismiss" data-challenge-submit-modal-dismiss
							aria-label="Close">
							<span aria-hidden="true">×</span>
						</button>
					</div>
					<div class="creation-detail-challenge-submit-modal-body">
						<p class="creation-detail-challenge-submit-modal-section-label">Challenge</p>
						<div data-challenge-submit-modal-picker-host></div>
						<h4 class="creation-detail-challenge-submit-modal-challenge-title" data-challenge-submit-modal-challenge-title></h4>
						<div class="creation-detail-challenge-submit-modal-challenge-details user-text" data-challenge-submit-modal-challenge-details></div>
						<p class="creation-detail-challenge-submit-modal-verify">Please confirm this creation fits the challenge theme and rules before you submit.</p>
					</div>
					<p class="creation-detail-challenge-submit-modal-error" data-challenge-submit-modal-error role="alert" hidden></p>
					<div class="creation-detail-challenge-submit-modal-footer">
						<button type="button" class="creation-detail-challenge-submit-modal-cancel" data-challenge-submit-modal-cancel>Cancel</button>
						<button type="button" class="btn-primary creation-detail-challenge-submit-modal-confirm" data-challenge-submit-modal-confirm>
							<span class="creation-detail-challenge-submit-modal-confirm-label">Submit</span>
							<span class="creation-detail-challenge-submit-modal-confirm-spinner" aria-hidden="true"></span>
						</button>
					</div>
				</div>
			</div>`
			: '';

		const organizerAssignModalHtml = showOrganizerAssignCta
			? html`
			<div class="creation-detail-challenge-submit-modal-overlay" data-organizer-assign-modal aria-hidden="true">
				<div class="creation-detail-challenge-submit-modal creation-detail-organizer-assign-modal" role="dialog" aria-modal="true"
					aria-labelledby="organizer-assign-modal-title">
					<div class="creation-detail-challenge-submit-modal-header">
						<h3 id="organizer-assign-modal-title" class="creation-detail-challenge-submit-modal-heading">Assign to challenge</h3>
						<button type="button" class="creation-detail-challenge-submit-modal-dismiss" data-organizer-assign-modal-dismiss
							aria-label="Close">
							<span aria-hidden="true">×</span>
						</button>
					</div>
					<div class="creation-detail-challenge-submit-modal-body" data-organizer-assign-modal-body></div>
					<div class="creation-detail-challenge-submit-modal-footer">
						<button type="button" class="creation-detail-challenge-submit-modal-cancel" data-organizer-assign-modal-cancel>Close</button>
					</div>
				</div>
			</div>`
			: '';

		if (!isCurrentLoad()) return;

		const hasNsfwTag = Boolean(creation.nsfw ?? creation.meta?.nsfw);
		const needsTitleSlot =
			!hideIdentifyActionChrome && Boolean(displayTitle || (isGroupCreation && groupSources.length > 0));
		const showTitleRow = needsTitleSlot || hasNsfwTag;
		const challengeSlotHtml =
			organizerBannerHtml || feedPinBannerHtml || challengeDetailBannerHtml || challengeActionsHtml
				? html`<div class="creation-detail-challenge-slot" data-creation-detail-challenge-slot>
			${organizerBannerHtml}
			${feedPinBannerHtml}
			${challengeDetailBannerHtml}
			${challengeActionsHtml}
		</div>`
				: '';

		const detailRenderStart = performance.now();
		commitCreationDetailContentHtml(detailContent, html`
			${showTitleRow ? html`<div class="creation-detail-title-row">
				${hasNsfwTag ? html`<span class="creation-detail-nsfw-tag">NSFW</span>` : ''}
				${needsTitleSlot ? html`<div class="creation-detail-title${isUntitled ? ' creation-detail-title-untitled' : ''}"${displayTitle ? '' : ' hidden'}>${displayTitle ? escapeHtml(displayTitle) : ''}</div>` : ''}
			</div>` : ''}
			${hideIdentifyActionChrome ? '' : html`<div class="creation-detail-title-byline creation-detail-title-byline-mobile"${isPublished && publishedAtTitle ? ` title="${escapeHtml(publishedAtTitle)}"` : ''}>${escapeHtml(formatCreationPublishStatus(isPublished, isPublished ? publishedTimeAgo : ''))}</div>`}
			${hideIdentifyActionChrome ? '' : renderCreationDetailActionStrip(stripData, escapeHtml)}
			${hideIdentifyActionChrome ? '' : renderCreationDetailMoreMenu(menuData, escapeHtml)}
			${groupLeadDescriptionHtml}
			${groupSectionHtml}
			${groupSectionHtml ? html`<div class="creation-detail-group-divider" aria-hidden="true"></div>` : ''}
			${adminToolsHtml}
			
			${descriptionHtml}
			${challengeSlotHtml}
			<div class="creation-detail-meta-hidden" aria-hidden="true">
				${hasDetailsModalContent ? `
				<button class="feed-card-action" type="button" data-creation-details-link>
					<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"
						stroke-linejoin="round" aria-hidden="true">
						<circle cx="12" cy="12" r="10"></circle>
						<path d="M12 8v8"></path>
						<path d="M12 6h.01"></path>
					</svg>
					<span>More Info</span>
				</button>
				` : ''}
				${copyLinkButtonHtml}
				${setAvatarButtonHtml}
				<button class="feed-card-action" type="button" data-landscape-btn aria-label="Landscape" hidden>
					<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"
						stroke-linejoin="round" aria-hidden="true">
						<rect x="2" y="6" width="20" height="12" rx="1.5" /></svg>
					<span data-landscape-btn-text>Landscape</span>
				</button>
			</div>
			
			${!isPublished && !showCommentsWithoutPublish && !isFailed ? html`
			<p class="creation-detail-comments-disabled">Comments are not enabled on unpublished creations.</p>
			` : ''}
			${(isPublished || showCommentsWithoutPublish) && !isFailed ? html`
			<div data-creation-comments-host></div>

			${isPublished && !hideIdentifyActionChrome ? html`<section class="creation-detail-related" data-related-container aria-label="More like this" hidden>
				<div class="creation-detail-related-inner">
					<h2 class="creation-detail-related-heading">More like this</h2>
					<div class="route-cards content-cards-image-grid creation-detail-related-grid" data-related-grid role="list">
					</div>
					<div class="creation-detail-related-sentinel" data-related-sentinel aria-hidden="true"></div>
				</div>
			</section>` : ''}
			` : ''}
			<div class="creation-detail-set-avatar-modal-overlay" data-set-avatar-modal aria-hidden="true">
				<div class="creation-detail-set-avatar-modal">
					<h3>Set as profile picture?</h3>
					<p class="creation-detail-set-avatar-modal-message">This image will replace your current profile picture.</p>
					<p class="creation-detail-set-avatar-modal-error" data-set-avatar-modal-error role="alert"></p>
					<div class="creation-detail-set-avatar-modal-footer">
						<button type="button" class="btn-secondary" data-set-avatar-modal-cancel>Cancel</button>
						<button type="button" class="btn-primary creation-detail-set-avatar-confirm-btn"
							data-set-avatar-modal-confirm>
							<span class="creation-detail-set-avatar-confirm-label">Set as profile picture</span>
							<span class="creation-detail-set-avatar-confirm-spinner" aria-hidden="true"></span>
						</button>
					</div>
				</div>
			</div>
			${challengeSubmitModalHtml}
			${organizerAssignModalHtml}
			<div class="creation-detail-lineage-modal-overlay" data-lineage-modal aria-hidden="true">
				<div class="creation-detail-lineage-modal" role="dialog" aria-modal="true" aria-labelledby="lineage-modal-title">
					<div class="creation-detail-lineage-modal-desktop-chrome">
						<button type="button" class="creation-detail-lineage-modal-close" data-lineage-modal-dismiss
							aria-label="Close">×</button>
						<h3 id="lineage-modal-title" class="creation-detail-lineage-modal-heading">Lineage</h3>
					</div>
					<header class="creation-detail-lineage-modal-mobile-chrome chat-page-mobile-chrome"
						aria-label="Lineage navigation">
						<div class="creation-detail-lineage-modal-mobile-chrome-toolbar">
							<button type="button" class="chat-page-mobile-chrome-back" data-lineage-modal-dismiss
								aria-label="Back">
								<span class="chat-page-back-icon" aria-hidden="true">&lt;-</span>
							</button>
							<h1 class="chat-page-mobile-chrome-title">
								<span class="chat-page-mobile-chrome-channel-part">
									<span class="chat-page-header-title-text">Lineage</span>
								</span>
							</h1>
						</div>
					</header>
					<div class="creation-detail-lineage-modal-scroll">
						<div class="creation-detail-lineage-modal-columns">
							<div class="creation-detail-lineage-modal-media-wrap">
								<div class="creation-detail-lineage-modal-media-stage" data-lineage-modal-media-stage>
									<div class="creation-detail-lineage-modal-media-aspect">
										<div class="creation-detail-lineage-modal-media-placeholder" data-lineage-media-placeholder
											aria-hidden="true"></div>
										<div class="creation-detail-lineage-modal-media-active" data-lineage-modal-active-media>
										</div>
									</div>
								</div>
								<div class="creation-detail-lineage-modal-nav" data-lineage-modal-nav hidden>
									<button type="button" class="creation-detail-lineage-modal-nav-btn" data-lineage-modal-prev
										aria-label="Previous in lineage">
										<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor"
											stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
											<path d="M15 18l-6-6 6-6" /></svg>
									</button>
									<span class="creation-detail-lineage-modal-nav-counter" data-lineage-modal-counter></span>
									<button type="button" class="creation-detail-lineage-modal-nav-btn" data-lineage-modal-next
										aria-label="Next in lineage">
										<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor"
											stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
											<path d="M9 18l6-6-6-6" /></svg>
									</button>
								</div>
							</div>
							<div class="creation-detail-lineage-modal-body" data-lineage-modal-body></div>
						</div>
					</div>
				</div>
			</div>
		`);
		revealCreationDetailGroupThumbs();

		perf.recordStep('contentAboveComments', 'renderDom', performance.now() - detailRenderStart);

		// Group members still generating render a wait overlay; keep it live.
		if (isGroupCreation) scheduleCreationDetailGroupMemberPoll(creationId);

		const founderFlairEl = detailContent.querySelector('[data-founder-flair-avatar-bg]');
		if (founderFlairEl) founderFlairEl.style.setProperty('--avatar-bg', viewerColor);

		// Landscape (hidden trigger): published owner, square cover (groups use cover dimensions).
		lastDetailLandscapeOwner = Boolean(isOwner);
		lastDetailLandscapeEligibility = landscapeEligibility;
		const landscapeBtn = detailContent.querySelector('[data-landscape-btn]');
		if (landscapeBtn) {
			const lurl = meta?.landscapeUrl;
			const hasLandscapeUrl = typeof lurl === 'string' && lurl !== 'loading' && !lurl.startsWith('error:') && (lurl.startsWith('http') || lurl.startsWith('/'));
			landscapeBtn.dataset.landscapeIsSelf = isOwner ? '1' : '0';
			landscapeBtn.dataset.landscapeHasUrl = hasLandscapeUrl ? '1' : '0';
			if (!showLandscapeMenu) {
				landscapeBtn.hidden = true;
				landscapeBtn.disabled = true;
			} else {
				landscapeBtn.hidden = false;
				landscapeBtn.disabled = false;
				const labelEl = landscapeBtn.querySelector('[data-landscape-btn-text]');
				if (labelEl) labelEl.textContent = 'Landscape';
			}
		}

		// After rendering description (and initial scaffold), hydrate link titles + media embeds.
		const detailHydrateStart = performance.now();
		if (typeof hydrateRichUserTextEmbeds === 'function') {
			hydrateRichUserTextEmbeds(detailContent);
		} else {
			hydrateUserTextLinks(detailContent);
		}
		perf.recordStep('contentAboveComments', 'hydrateEmbeds', performance.now() - detailHydrateStart);
		setupCollapsibleDescription(detailContent);
		void hydrateCreationDetailAudioClips(detailContent);
		perf.markReady('contentAboveComments');

		const copyPromptBtn = detailContent.querySelector('[data-copy-prompt-btn]');
		if (copyPromptBtn instanceof HTMLButtonElement) {
			copyPromptBtn.addEventListener('click', async (e) => {
				e.preventDefault();
				e.stopPropagation();
				await copyTextToClipboard(promptText);
			});
		}
		const copyNegativePromptBtn = detailContent.querySelector('[data-copy-negative-prompt-btn]');
		if (copyNegativePromptBtn instanceof HTMLButtonElement) {
			copyNegativePromptBtn.addEventListener('click', async (e) => {
				e.preventDefault();
				e.stopPropagation();
				await copyTextToClipboard(negativePromptText);
			});
		}
		for (const removeButton of detailContent.querySelectorAll('[data-remove-vynly-post]')) {
			removeButton.addEventListener('click', async (event) => {
				event.preventDefault();
				event.stopPropagation();
				const url = removeButton.dataset.vynlyUrl || '';
				if (!window.confirm('Remove this Vynly link from the creation? This will not delete the post on Vynly.')) return;
				removeButton.disabled = true;
				try {
					const response = await fetch('/api/vynly/creations/' + encodeURIComponent(creation.id) + '/posts', {
						method: 'DELETE',
						credentials: 'include',
						headers: { 'Content-Type': 'application/json' },
						body: JSON.stringify({ url })
					});
					const data = await response.json().catch(() => null);
					if (!response.ok) throw new Error(String(data?.error || 'Could not remove the Vynly link'));
					const row = removeButton.closest('[data-vynly-post]');
					const section = removeButton.closest('.creation-detail-vynly-posts');
					row?.remove();
					if (section && !section.querySelector('[data-vynly-post]')) section.remove();
				} catch (error) {
					window.alert(error?.message || 'Could not remove the Vynly link');
					removeButton.disabled = false;
				}
			});
		}
		const copyAbcBtn = detailContent.querySelector('[data-copy-abc-btn]');
		if (copyAbcBtn instanceof HTMLButtonElement) {
			copyAbcBtn.addEventListener('click', async (e) => {
				e.preventDefault();
				e.stopPropagation();
				await copyTextToClipboard(abcText);
			});
		}
		const copyLyricsBtn = detailContent.querySelector('[data-copy-lyrics-btn]');
		if (copyLyricsBtn instanceof HTMLButtonElement) {
			copyLyricsBtn.addEventListener('click', async (e) => {
				e.preventDefault();
				e.stopPropagation();
				await copyTextToClipboard(lyricsText);
			});
		}

		const lineageModalOverlay = detailContent.querySelector('[data-lineage-modal]');
		const lineageModalDismissers = detailContent.querySelectorAll('[data-lineage-modal-dismiss]');
		const lineageModalActiveMedia = detailContent.querySelector('[data-lineage-modal-active-media]');
		const lineageModalMediaPlaceholder = detailContent.querySelector('[data-lineage-media-placeholder]');
		const lineageModalMediaStage = detailContent.querySelector('[data-lineage-modal-media-stage]');
		const lineageModalBody = detailContent.querySelector('[data-lineage-modal-body]');
		const lineageModalNav = detailContent.querySelector('[data-lineage-modal-nav]');
		let lineageModalEscHandler = null;
		let lineageNavIds = [];
		let lineageNavIndex = 0;
		const lineageModalCreationById = new Map();

		function creationJsonIsLineageVideo(c) {
			if (!c || typeof c !== 'object') return false;
			if ((c.status || 'completed') !== 'completed') return false;
			const m = c.meta && typeof c.meta === 'object' ? c.meta : {};
			const mt = typeof m.media_type === 'string' ? m.media_type : '';
			if (mt === 'video' && c.video_url) return true;
			return Boolean(c.video_url);
		}

		/** meta.history is oldest → newest; current is last in the chain. */
		async function collectLineageVideoSlidesOldestFirst() {
			const chain =
				lineageModalChainIdsOrdered.length > 0 ? [...lineageModalChainIdsOrdered] : [];
			if (chain.length === 0) return [];
			await prefetchLineageModalCreationsAndMedia(chain);
			const out = [];
			for (const id of chain) {
				const c = lineageModalCreationById.get(id);
				if (!creationJsonIsLineageVideo(c)) continue;
				const url = String(c.video_url || '').trim();
				if (!url) continue;
				const w = Number(c.width);
				const h = Number(c.height);
				const slide = { url, creationId: id };
				if (Number.isFinite(w) && w > 0 && Number.isFinite(h) && h > 0) {
					slide.width = w;
					slide.height = h;
				}
				out.push(slide);
			}
			return out;
		}

		async function openLineageVideoPlaylist() {
			const pageVideo = document.querySelector('video[data-video]');
			let shouldResumePageVideo = false;
			if (pageVideo instanceof HTMLVideoElement && !pageVideo.paused) {
				shouldResumePageVideo = true;
				pageVideo.pause();
			}
			const slides = await collectLineageVideoSlidesOldestFirst();
			if (slides.length === 0) {
				if (shouldResumePageVideo && pageVideo instanceof HTMLVideoElement) {
					if (typeof safeMediaPlay === 'function') safeMediaPlay(pageVideo);
					else void pageVideo.play().catch(() => {});
				}
				showToast('No videos in this lineage');
				return;
			}
			if (!creationDetailInlineLightboxMod?.openChatVideoGalleryLightbox) {
				if (shouldResumePageVideo && pageVideo instanceof HTMLVideoElement) {
					if (typeof safeMediaPlay === 'function') safeMediaPlay(pageVideo);
					else void pageVideo.play().catch(() => {});
				}
				return;
			}
			creationDetailInlineLightboxMod.openChatVideoGalleryLightbox(slides, {
				galleryLabel: 'Video lineage',
				startIndex: 0,
				loopGallery: true,
				autoAdvanceOnEnded: true,
				onClose: () => {
					if (!shouldResumePageVideo || !(pageVideo instanceof HTMLVideoElement)) return;
					shouldResumePageVideo = false;
					if (typeof safeMediaPlay === 'function') safeMediaPlay(pageVideo);
					else void pageVideo.play().catch(() => {});
				},
			});
		}


		function preloadLineageImageUrl(url) {
			if (!url || typeof url !== 'string') return Promise.resolve();
			return new Promise((resolve) => {
				const im = new Image();
				const done = () => resolve();
				im.onload = done;
				im.onerror = done;
				im.decoding = 'async';
				im.src = url;
				if (im.complete) done();
			});
		}

		function preloadLineageVideoUrl(url) {
			if (!url || typeof url !== 'string') return Promise.resolve();
			return new Promise((resolve) => {
				const v = document.createElement('video');
				const done = () => resolve();
				v.addEventListener('loadeddata', done, { once: true });
				v.addEventListener('error', done, { once: true });
				v.preload = 'auto';
				v.muted = true;
				v.playsInline = true;
				v.src = url;
				try {
					v.load();
				} catch {
					done();
				}
			});
		}

		function preloadLineageCreationMediaFromJson(c) {
			if (!c || typeof c !== 'object') return Promise.resolve();
			const m = c.meta && typeof c.meta === 'object' ? c.meta : {};
			const st = c.status || 'completed';
			if (st !== 'completed') return Promise.resolve();
			const mt = typeof m.media_type === 'string' ? m.media_type : 'image';
			if (mt === 'video' && c.video_url) return preloadLineageVideoUrl(String(c.video_url));
			if (c.url) return preloadLineageImageUrl(String(c.url));
			return Promise.resolve();
		}

		async function prefetchLineageModalCreationsAndMedia(ids) {
			const unique = [
				...new Set(
					(ids || [])
						.map((x) => Number(x))
						.filter((n) => Number.isFinite(n) && n > 0)
				),
			];
			if (unique.length === 0) return;
			await Promise.allSettled(
				unique.map(async (id) => {
					const res = await fetch(`/api/create/images/${id}${lineageOfQuerySuffix}`, lineageFetchInit);
					if (!res.ok) return null;
					const c = await res.json().catch(() => null);
					if (!c) return null;
					lineageModalCreationById.set(id, c);
					await preloadLineageCreationMediaFromJson(c);
					return c;
				})
			);
		}

		function showLineageMediaPlaceholder() {
			if (lineageModalMediaPlaceholder) lineageModalMediaPlaceholder.classList.remove('is-hidden');
			if (lineageModalMediaStage) lineageModalMediaStage.classList.remove('is-media-ready');
			if (lineageModalActiveMedia) lineageModalActiveMedia.innerHTML = '';
		}

		function showLineageModalMediaUnavailable() {
			if (lineageModalMediaPlaceholder) lineageModalMediaPlaceholder.classList.add('is-hidden');
			if (lineageModalMediaStage) lineageModalMediaStage.classList.add('is-media-ready');
			if (lineageModalActiveMedia) {
				lineageModalActiveMedia.innerHTML =
					'<div class="creation-detail-lineage-modal-media-unavailable" role="img" aria-label="Image unavailable"></div>';
			}
		}

		function showLineageModalStepLoadFailed(reason) {
			const r = reason === 'not_found' ? 'not_found' : reason === 'json' ? 'json' : reason === 'network' ? 'network' : 'http';
			const lines = {
				not_found: 'This step was not found or is not available with your account.',
				json: 'This step could not be loaded (invalid response from the server).',
				network: 'This step could not be loaded (network error).',
				http: 'This step could not be loaded (server error).',
			};
			const msg = lines[r] || lines.http;
			if (lineageModalBody) {
				lineageModalBody.innerHTML = `<p class="creation-detail-lineage-modal-load-fail" role="alert">${escapeHtml(msg)}</p>`;
			}
			showLineageModalMediaUnavailable();
			updateLineageNavControls();
		}

		function closeLineageModal() {
			if (!lineageModalOverlay) return;
			lineageModalOverlay.classList.remove('open');
			lineageModalOverlay.setAttribute('aria-hidden', 'true');
			document.body.classList.remove('modal-open');
			if (lineageModalEscHandler) {
				document.removeEventListener('keydown', lineageModalEscHandler);
				lineageModalEscHandler = null;
			}
			lineageNavIds = [];
			lineageNavIndex = 0;
			lineageModalCreationById.clear();
			if (lineageModalActiveMedia) lineageModalActiveMedia.innerHTML = '';
			if (lineageModalBody) lineageModalBody.innerHTML = '';
			if (lineageModalNav) lineageModalNav.hidden = true;
			showLineageMediaPlaceholder();
		}

		function updateLineageNavControls() {
			if (!lineageModalNav || !lineageModalOverlay) return;
			const prev = lineageModalOverlay.querySelector('[data-lineage-modal-prev]');
			const next = lineageModalOverlay.querySelector('[data-lineage-modal-next]');
			const counter = lineageModalOverlay.querySelector('[data-lineage-modal-counter]');
			if (lineageNavIds.length <= 1) {
				lineageModalNav.hidden = true;
				return;
			}
			lineageModalNav.hidden = false;
			if (prev) prev.disabled = lineageNavIndex <= 0;
			if (next) next.disabled = lineageNavIndex >= lineageNavIds.length - 1;
			if (counter) counter.textContent = `${lineageNavIndex + 1} / ${lineageNavIds.length}`;
		}

		function fillLineageModalFromCreation(c, opts = {}) {
			if (!lineageModalActiveMedia || !lineageModalBody) return;
			const skipMediaPlaceholder = opts.skipMediaPlaceholder === true;
			const m = c?.meta && typeof c.meta === 'object' ? c.meta : {};
			const args = m.args ?? null;
			const isPo = args && typeof args === 'object' && !Array.isArray(args);
			const storedPr = typeof m.user_prompt === 'string' ? m.user_prompt.trim() : '';
			const rawPr = isPo && typeof args.prompt === 'string' ? args.prompt.trim() : '';
			const pText = promptTextForMainUi(storedPr, rawPr);
			const pub = c.published === true || c.published === 1;
			const st = c.status || 'completed';
			const mt = typeof m.media_type === 'string' ? m.media_type : 'image';
			const revealMedia = () => {
				if (lineageModalMediaPlaceholder) lineageModalMediaPlaceholder.classList.add('is-hidden');
				if (lineageModalMediaStage) lineageModalMediaStage.classList.add('is-media-ready');
			};
			const w = Number(c.width);
			const h = Number(c.height);
			const dimAttr =
				Number.isFinite(w) && w > 0 && Number.isFinite(h) && h > 0
					? ` width="${Math.round(w)}" height="${Math.round(h)}"`
					: '';

			if (!skipMediaPlaceholder) showLineageMediaPlaceholder();

			if (st !== 'completed') {
				lineageModalActiveMedia.innerHTML = `<p class="creation-detail-lineage-modal-status">Status: ${escapeHtml(st)}</p>`;
				revealMedia();
			} else if (mt === 'video' && c.video_url) {
				lineageModalActiveMedia.innerHTML = `<video class="creation-detail-lineage-modal-img creation-detail-lineage-modal-img--contain" controls playsinline src="${escapeHtml(String(c.video_url))}"></video>`;
				const v = lineageModalActiveMedia.querySelector('video');
				if (v) {
					const done = () => revealMedia();
					v.addEventListener('loadeddata', done, { once: true });
					v.addEventListener('error', done, { once: true });
				} else {
					revealMedia();
				}
			} else if (c.url) {
				lineageModalActiveMedia.innerHTML = `<img class="creation-detail-lineage-modal-img creation-detail-lineage-modal-img--contain" src="${escapeHtml(String(c.url))}" alt="" decoding="async"${dimAttr} />`;
				const img = lineageModalActiveMedia.querySelector('img');
				if (img) {
					if (img.complete) revealMedia();
					else {
						img.addEventListener('load', () => revealMedia(), { once: true });
						img.addEventListener('error', () => revealMedia(), { once: true });
					}
				} else {
					revealMedia();
				}
			} else {
				lineageModalActiveMedia.innerHTML = '<p class="creation-detail-lineage-modal-status">No media available for this step.</p>';
				revealMedia();
			}

			const cr = c.creator && typeof c.creator === 'object' ? c.creator : null;
			const creatorUserName = typeof cr?.user_name === 'string' ? cr.user_name.trim() : '';
			const creatorDisplayName = typeof cr?.display_name === 'string' ? cr.display_name.trim() : '';
			const creatorEmailPrefix = cr?.email ? String(cr.email).split('@')[0] : '';
			const creatorName = creatorDisplayName || creatorUserName || creatorEmailPrefix || 'User';
			const creatorHandle = creatorUserName
				? `@${creatorUserName}`
				: (cr?.email ? `@${creatorEmailPrefix}` : '');
			const creatorInitial = creatorName.charAt(0).toUpperCase();
			const creatorAvatarUrl = avatarMod.normalizeAvatarUrl(cr?.avatar_url);
			const creatorId = Number(cr?.id ?? c.user_id ?? 0);
			const creatorColor = getAvatarColor(creatorUserName || creatorEmailPrefix || String(creatorId || '') || creatorName);
			const creatorProfileHref = buildProfilePath({ userName: creatorUserName, userId: creatorId });
			const creatorPlan = cr?.plan === 'founder';
			const avatarInner = avatarMod.avatarPendingFaceHtml(creatorAvatarUrl, creatorInitial, { imgClass: 'creation-detail-author-avatar' });
			const avatarSlot = creatorPlan
				? `<div class="avatar-with-founder-flair avatar-with-founder-flair--sm"><div class="founder-flair-avatar-ring"><div class="founder-flair-avatar-inner" style="background: ${escapeHtml(creatorColor)};" aria-hidden="true">${avatarInner}</div></div></div>`
				: `<span class="creation-detail-author-icon" style="background: ${escapeHtml(creatorColor)};">${avatarInner}</span>`;
			const rawTitle = c.title == null ? '' : String(c.title).trim();
			const headlineTitle = rawTitle || (pub ? 'Untitled' : `#${c.id}`);
			const isUntitledHeadline = Boolean(pub && !rawTitle);
			const descRaw = c.description == null ? '' : String(c.description).trim();
			const publishedDateRaw = c.published_at || c.created_at || null;
			const publishedDate = publishedDateRaw ? new Date(publishedDateRaw) : null;
			const hasPublishedDate = publishedDate instanceof Date && Number.isFinite(publishedDate.valueOf());
			const publishedTimeAgo =
				pub && hasPublishedDate ? formatRelativeTime(publishedDate) || '' : '';
			const bylineHtml = escapeHtml(formatCreationPublishStatus(pub, publishedTimeAgo));
			const descSection = descRaw
				? `<div class="creation-detail-lineage-modal-copy"><div class="creation-detail-prompt-label-row"><span class="creation-detail-prompt-label">Description</span></div><div class="creation-detail-description creation-detail-lineage-modal-prose">${processUserText(descRaw, { messageMarkdown: true })}</div></div>`
				: '';
			const promptSection = pText
				? `<div class="creation-detail-lineage-modal-copy"><div class="creation-detail-prompt-label-row"><span class="creation-detail-prompt-label">Prompt</span></div><div class="creation-detail-description creation-detail-lineage-modal-prose creation-detail-lineage-modal-prose--prompt">${processUserText(pText)}</div></div>`
				: '';
			const negativePromptText = negativePromptFromArgs(isPo ? args : null);
			const negativePromptSection = negativePromptText
				? `<div class="creation-detail-lineage-modal-copy"><div class="creation-detail-prompt-label-row"><span class="creation-detail-prompt-label">Negative prompt</span></div><div class="creation-detail-description creation-detail-lineage-modal-prose">${processUserText(negativePromptText)}</div></div>`
				: '';
			const abcText = abcTextFromArgs(isPo ? args : null);
			const abcSection = abcText
				? `<div class="creation-detail-lineage-modal-copy"><div class="creation-detail-prompt-label-row"><span class="creation-detail-prompt-label">ABC</span></div><div class="creation-detail-description creation-detail-lineage-modal-prose">${processUserText(abcText)}</div></div>`
				: '';
			const lyricsText = lyricsTextFromArgs(isPo ? args : null);
			const lyricsSection = lyricsText
				? `<div class="creation-detail-lineage-modal-copy"><div class="creation-detail-prompt-label-row"><span class="creation-detail-prompt-label">Lyrics</span></div><div class="creation-detail-description creation-detail-lineage-modal-prose">${processUserText(lyricsText)}</div></div>`
				: '';
			const serverName =
				typeof m.server_name === 'string' && m.server_name.trim()
					? m.server_name.trim()
					: (m.server_id != null ? String(m.server_id) : '');
			const methodName =
				typeof m.method_name === 'string' && m.method_name.trim()
					? m.method_name.trim()
					: typeof m.method === 'string'
						? m.method
						: '';
			const rawModel =
				isPo && Object.prototype.hasOwnProperty.call(args, 'model')
					? typeof args.model === 'string'
						? args.model.trim()
						: String(args.model ?? '').trim()
					: '';
			const displayModel =
				rawModel === '' ? '' : rawModel.includes(':') ? rawModel.split(':')[0] : rawModel;
			const durationStr = formatDuration(m || {});
			const lorasUsed = lorasUsedFromArgs(isPo ? args : null);
			let serverMethodMetaLine = '';
			if (serverName || methodName || displayModel || durationStr || lorasUsed.length) {
				const metaItems = [];
				if (serverName && serverName !== 'Parascene') {
					metaItems.push(
						`<span class="creation-detail-description-meta-label">Server</span> <span class="creation-detail-description-meta-value">${escapeHtml(serverName)}</span>`
					);
				}
				if (methodName && methodName !== 'Replicate') {
					metaItems.push(
						`<span class="creation-detail-description-meta-label">Method</span> <span class="creation-detail-description-meta-value">${escapeHtml(methodName)}</span>`
					);
				}
				if (displayModel) {
					metaItems.push(
						`<span class="creation-detail-description-meta-label">Model</span> <span class="creation-detail-description-meta-value">${escapeHtml(displayModel)}</span>`
					);
				}
				const loraText = lorasUsedText(lorasUsed);
				if (loraText) {
					metaItems.push(
						`<span class="creation-detail-description-meta-label">LoRAs</span> <span class="creation-detail-description-meta-value">${escapeHtml(loraText)}</span>`
					);
				}
				if (durationStr) {
					metaItems.push(
						`<span class="creation-detail-description-meta-label">Duration</span> <span class="creation-detail-description-meta-value">${escapeHtml(durationStr)}</span>`
					);
				}
				if (metaItems.length > 0) {
					serverMethodMetaLine = `<div class="creation-detail-description-meta-line creation-detail-lineage-modal-server-meta">${metaItems.join(' • ')}</div>`;
				}
			}
			const styleMeta = m.style && typeof m.style === 'object' ? m.style : null;
			const styleLabel = styleMeta && typeof styleMeta.label === 'string' ? styleMeta.label.trim() : '';
			const styleModifiers = styleMeta && typeof styleMeta.modifiers === 'string' ? styleMeta.modifiers.trim() : '';
			const styleSection =
				styleLabel.length > 0
					? `<div class="creation-detail-lineage-modal-copy"><div class="creation-detail-prompt-label-row"><span class="creation-detail-prompt-label">Style</span></div><div class="creation-detail-description creation-detail-lineage-modal-prose">${escapeHtml(styleLabel)}${styleModifiers ? `<div class="creation-detail-style-modifiers">${escapeHtml(styleModifiers)}</div>` : ''}</div></div>`
					: '';
			const createdRaw = c.created_at ? new Date(c.created_at) : null;
			const createdOk = createdRaw instanceof Date && Number.isFinite(createdRaw.valueOf());
			const createdRel =
				createdOk ? escapeHtml(formatRelativeTime(createdRaw) || formatDateTime(createdRaw)) : '';
			const creationHref = `/creations/${escapeHtml(String(c.id))}`;
			const stepIdNum = Number(c.id);
			const pageCreationIdNum = Number(creationId);
			const isCurrentCreation =
				Number.isFinite(stepIdNum) &&
				stepIdNum > 0 &&
				Number.isFinite(pageCreationIdNum) &&
				pageCreationIdNum > 0 &&
				stepIdNum === pageCreationIdNum;
			const openLinkSvg = `<svg class="creation-detail-lineage-modal-creation-link-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><path d="M15 3h6v6"/><path d="M10 14L21 3"/></svg>`;
			const publishedCta = pub && !isCurrentCreation
				? `<p class="creation-detail-lineage-modal-published"><span class="creation-detail-lineage-modal-published-label">Published</span><a class="creation-detail-lineage-modal-creation-link creation-detail-lineage-modal-creation-link--inline creation-detail-lineage-modal-creation-link--cta" href="${creationHref}" aria-label="View full creation">${openLinkSvg}<span class="creation-detail-lineage-modal-creation-link-text">View creation</span></a></p>`
				: '';
			const metaTitleAttr =
				createdOk ? ` title="${escapeHtml(formatDateTime(createdRaw))}"` : '';
			const avatarInnerCell = `<div class="creation-detail-author-avatar-slot">${avatarSlot}</div>`;
			const avatarCell = creatorProfileHref
				? `<a class="user-link user-avatar-link" href="${escapeHtml(creatorProfileHref)}" aria-label="View ${escapeHtml(creatorName)} profile">${avatarInnerCell}</a>`
				: `<div class="creation-detail-lineage-modal-avatar-wrap">${avatarInnerCell}</div>`;
			const currentBadge = isCurrentCreation
				? '<p class="creation-detail-lineage-modal-current">Current step</p>'
				: '';
			lineageModalBody.innerHTML = `
				<div class="creation-detail-lineage-modal-info">
					<div class="creation-detail-title-row">
						<div class="creation-detail-title${isUntitledHeadline ? ' creation-detail-title-untitled' : ''}">${escapeHtml(headlineTitle)}</div>
					</div>
					<div class="creation-detail-title-byline creation-detail-title-byline-mobile creation-detail-lineage-modal-byline">${bylineHtml}</div>
					${publishedCta}
					<div class="feed-card-footer-grid creation-detail-lineage-modal-footer">
						${avatarCell}
						<div class="feed-card-content">
							<div class="feed-card-title creation-detail-lineage-modal-creator-name${creatorPlan ? ' founder-name' : ''}">${escapeHtml(creatorName)}</div>
							<div class="feed-card-metadata creation-detail-lineage-modal-creation-meta"${metaTitleAttr}>
								<span>#${escapeHtml(String(c.id))}</span>${createdOk ? `<span class="creation-detail-lineage-modal-meta-sep" aria-hidden="true">·</span><span>${createdRel}</span>` : ''}
							</div>
						</div>
					</div>
					${currentBadge}
					${descSection}
					${promptSection}
					${negativePromptSection}
					${abcSection}
					${lyricsSection}
				${styleSection}
				${serverMethodMetaLine}
				</div>
			`;
			try {
				if (lineageModalOverlay) {
					if (typeof hydrateRichUserTextEmbeds === 'function') {
						hydrateRichUserTextEmbeds(lineageModalOverlay);
					} else {
						hydrateUserTextLinks(lineageModalOverlay);
					}
				}
			} catch {
				// ignore
			}
			updateLineageNavControls();
		}

		async function loadLineageModalAtCurrentIndex() {
			const id = Number(lineageNavIds[lineageNavIndex]);
			if (!lineageModalOverlay || !lineageModalActiveMedia || !lineageModalBody) return;
			if (!Number.isFinite(id) || id <= 0) return;
			updateLineageNavControls();
			const cached = lineageModalCreationById.get(id);
			if (cached) {
				fillLineageModalFromCreation(cached, { skipMediaPlaceholder: true });
				return;
			}
			showLineageMediaPlaceholder();
			lineageModalBody.innerHTML = '<p class="creation-detail-lineage-modal-loading">Loading…</p>';
			try {
				const res = await fetch(`/api/create/images/${id}${lineageOfQuerySuffix}`, lineageFetchInit);
				if (!res.ok) {
					showLineageModalStepLoadFailed(res.status === 404 ? 'not_found' : 'http');
					return;
				}
				const c = await res.json().catch(() => null);
				if (!c) {
					showLineageModalStepLoadFailed('json');
					return;
				}
				lineageModalCreationById.set(id, c);
				await preloadLineageCreationMediaFromJson(c);
				fillLineageModalFromCreation(c, { skipMediaPlaceholder: true });
			} catch {
				showLineageModalStepLoadFailed('network');
			}
		}

		async function openLineageModal(ancestorId) {
			if (!lineageModalOverlay || !lineageModalActiveMedia || !lineageModalBody) return;
			const idNum = Number(ancestorId);
			lineageModalCreationById.clear();
			lineageNavIds =
				lineageModalChainIdsOrdered.length > 0
					? [...lineageModalChainIdsOrdered]
					: (Number.isFinite(idNum) && idNum > 0 ? [idNum] : []);
			let idx = lineageNavIds.indexOf(idNum);
			if (idx < 0 && Number.isFinite(idNum) && idNum > 0) {
				lineageNavIds = [idNum];
				idx = 0;
			}
			lineageNavIndex = idx >= 0 ? idx : 0;
			showLineageMediaPlaceholder();
			lineageModalBody.innerHTML = '<p class="creation-detail-lineage-modal-loading">Loading…</p>';
			lineageModalOverlay.classList.add('open');
			lineageModalOverlay.setAttribute('aria-hidden', 'false');
			document.body.classList.add('modal-open');
			lineageModalEscHandler = (e) => {
				if (e.key === 'Escape') {
					closeLineageModal();
					return;
				}
				if (e.key === 'ArrowLeft' && lineageNavIndex > 0) {
					e.preventDefault();
					lineageNavIndex -= 1;
					void loadLineageModalAtCurrentIndex();
					return;
				}
				if (e.key === 'ArrowRight' && lineageNavIndex < lineageNavIds.length - 1) {
					e.preventDefault();
					lineageNavIndex += 1;
					void loadLineageModalAtCurrentIndex();
				}
			};
			document.addEventListener('keydown', lineageModalEscHandler);
			try {
				await prefetchLineageModalCreationsAndMedia(lineageNavIds);
			} catch {
				// still try to show current step from network
			}
			await loadLineageModalAtCurrentIndex();
		}

		async function hydrateLineageThumbnailsInDetail() {
			if (historyIds.length === 0) return;
			const historyRoot = detailContent.querySelector('[data-creation-history]');
			if (!historyRoot) return;
			const needThumb = Array.from(
				historyRoot.querySelectorAll('button[data-lineage-ancestor-open] img[data-history-img]')
			).filter((img) => img instanceof HTMLImageElement && !(img.getAttribute('src') || '').trim());
			if (needThumb.length === 0) return;
			const results = await Promise.allSettled(
				needThumb.map((img) => {
					const btn = img.closest('button[data-lineage-ancestor-open]');
					const raw = btn && btn.getAttribute('data-lineage-ancestor-open');
					const id = raw != null ? Number(raw) : NaN;
					if (!Number.isFinite(id) || id <= 0) return Promise.resolve(null);
					return fetch(`/api/create/images/${id}${lineageOfQuerySuffix}`, lineageFetchInit)
						.then((r) => (r.ok ? r.json() : null))
						.then((c) => (c?.thumbnail_url || c?.url || '').trim() || null);
				})
			);
			for (let i = 0; i < needThumb.length; i++) {
				const img = needThumb[i];
				const r = results[i];
				const url = r.status === 'fulfilled' ? r.value : null;
				if (!url || !(img instanceof HTMLImageElement)) continue;
				img.src = url;
				img.hidden = false;
				const fallback = img.closest('button')?.querySelector('[data-history-fallback]');
				if (fallback instanceof HTMLElement) fallback.hidden = true;
			}
		}

		function hydrateLineageDescendantsThumbnails() {
			const descendantsRoot = detailContent.querySelector('[data-creation-descendants]');
			if (!descendantsRoot) return;
			const imgs = descendantsRoot.querySelectorAll('img[data-child-img][data-bg-url]');
			for (const img of imgs) {
				if (!(img instanceof HTMLImageElement)) continue;
				const bgUrl = (img.getAttribute('data-bg-url') || '').trim();
				if (!bgUrl) continue;
				img.src = bgUrl;
				img.hidden = false;
				const link = img.closest('a');
				if (link && showUnobscured && link.classList.contains('nsfw')) {
					link.classList.add('nsfw-revealed');
				}
				const fallback = link?.querySelector('[data-child-fallback]');
				if (fallback instanceof HTMLElement) fallback.hidden = true;
			}
		}

		function wireLineageVideoPlaylistBtn() {
			const lineageVideoPlaylistBtn = detailContent.querySelector('[data-lineage-video-playlist-btn]');
			if (!(lineageVideoPlaylistBtn instanceof HTMLButtonElement) || lineageModalChainIdsOrdered.length < 2) return;
			if (lineageVideoPlaylistBtn.dataset.lineagePlaylistWired === '1') return;
			lineageVideoPlaylistBtn.dataset.lineagePlaylistWired = '1';
			lineageVideoPlaylistBtn.addEventListener('click', (e) => {
				e.preventDefault();
				void openLineageVideoPlaylist();
			});
			void (async () => {
				const slides = await collectLineageVideoSlidesOldestFirst();
				if (slides.length >= 2) lineageVideoPlaylistBtn.hidden = false;
			})();
		}

		if (!detailContent.dataset.lineageAncestorClickBound) {
			detailContent.dataset.lineageAncestorClickBound = '1';
			detailContent.addEventListener('click', (e) => {
				const btn = e.target.closest('[data-lineage-ancestor-open]');
				const historyRoot = detailContent.querySelector('[data-creation-history]');
				if (!btn || !historyRoot || !historyRoot.contains(btn)) return;
				e.preventDefault();
				const raw = btn.getAttribute('data-lineage-ancestor-open');
				const id = Number(raw);
				if (!Number.isFinite(id) || id <= 0) return;
				void openLineageModal(id);
			});
		}
		if (!detailContent.dataset.lineageHistoryThumbErrorBound) {
			detailContent.dataset.lineageHistoryThumbErrorBound = '1';
			detailContent.addEventListener(
				'error',
				(e) => {
					const t = e.target;
					if (!(t instanceof HTMLImageElement) || !t.classList.contains('creation-detail-history-thumb')) return;
					const historyRoot = detailContent.querySelector('[data-creation-history]');
					if (!historyRoot || !historyRoot.contains(t)) return;
					t.hidden = true;
					const fb = t.closest('button')?.querySelector('[data-history-fallback]');
					if (fb instanceof HTMLElement) fb.hidden = false;
				},
				true
			);
		}

		lineageModalDismissers.forEach((el) => {
			if (el instanceof HTMLElement) el.addEventListener('click', () => closeLineageModal());
		});
		if (lineageModalOverlay) {
			lineageModalOverlay.addEventListener('click', (e) => {
				if (e.target === lineageModalOverlay) {
					closeLineageModal();
					return;
				}
				if (e.target.closest('[data-lineage-modal-prev]')) {
					e.preventDefault();
					if (lineageNavIndex > 0) {
						lineageNavIndex -= 1;
						void loadLineageModalAtCurrentIndex();
					}
					return;
				}
				if (e.target.closest('[data-lineage-modal-next]')) {
					e.preventDefault();
					if (lineageNavIndex < lineageNavIds.length - 1) {
						lineageNavIndex += 1;
						void loadLineageModalAtCurrentIndex();
					}
				}
			});
		}

		void (async () => {
			if (!hasAncestorLineage) return;

			const lineagePrefetch = await perf.timeAsync('lineage', 'deferredHydrate', () => lineagePrefetchPromise);
			if (!isCurrentLoad()) return;

			const built = buildLineageSectionHtmlFromPrefetch(lineagePrefetch, {
				creationId,
				enableNsfw,
				showUnobscured,
				escapeHtml,
				currentIndicatorHtml,
				lineageVideoPlayBtnHtml,
			});
			historyIds = built.historyIds;
			const sectionHtml = built.sectionHtml;

			if (sectionHtml) {
				const mount = detailContent.querySelector('[data-lineage-deferred-mount]');
				if (mount) {
					mount.outerHTML = sectionHtml;
				} else {
					const publishedEl = detailContent.querySelector('.creation-detail-published');
					const metaLine = publishedEl?.querySelector('.creation-detail-description-meta-line');
					if (publishedEl && metaLine) {
						metaLine.insertAdjacentHTML('beforebegin', sectionHtml);
					} else if (publishedEl) {
						publishedEl.insertAdjacentHTML('beforeend', sectionHtml);
					} else {
						detailContent.insertAdjacentHTML('beforeend', sectionHtml);
					}
				}
				const publishedEl = detailContent.querySelector('.creation-detail-published');
				if (publishedEl) publishedEl.classList.add('has-history');
				await hydrateLineageThumbnailsInDetail();
				hydrateLineageDescendantsThumbnails();
				wireLineageVideoPlaylistBtn();
			} else {
				const mount = detailContent.querySelector('[data-lineage-deferred-mount]');
				if (mount) mount.remove();
			}

			perf.markReady('lineage', {
				ancestorCount: historyIds.length,
				descendantCount: Array.isArray(lineagePrefetch.descendantsList) ? lineagePrefetch.descendantsList.length : 0,
				deferred: true
			});
		})();

		if (!hasAncestorLineage) {
			if (Array.isArray(descendantsListResolved) && descendantsListResolved.length > 0) {
				hydrateLineageDescendantsThumbnails();
			}
			perf.markReady('lineage', {
				ancestorCount: historyIdsPrefetch.length,
				descendantCount: descendantsListResolved.length,
				deferred: false
			});
		}

		const likeButtons = detailContent.querySelectorAll('button[data-like-button]');
		if (!shareMountedPrivate) {
			likeButtons.forEach((btn) => { initLikeButton(btn, creationWithLikes); setCreationLikeLoading(btn, likeMetadataLoading); });
		} else {
			likeButtons.forEach((btn) => { btn.hidden = true; });
		}

		const copyLinkBtn = detailContent.querySelector('button[data-copy-link-button]');
		const copyLinkLabel = detailContent.querySelector('[data-copy-link-label]');
		if (copyLinkBtn instanceof HTMLButtonElement) {
			if (shareMountedPrivate) {
				copyLinkBtn.hidden = true;
			}
			copyLinkBtn.addEventListener('click', async () => {
				const url = getPrimaryLinkUrl(creationId);
				const ok = await copyTextToClipboard(url);
				if (copyLinkLabel) {
					if (ok) {
						copyLinkLabel.textContent = 'Copied';
						showToast('Link copied');
					} else {
						copyLinkLabel.textContent = 'Copy failed';
						showToast('Copy failed');
					}
					window.setTimeout(() => {
						if (copyLinkLabel && copyLinkLabel.isConnected) {
							copyLinkLabel.textContent = 'Copy link';
						}
					}, 1500);
				} else if (ok) {
					showToast('Link copied');
				} else {
					showToast('Copy failed');
				}
			});
		}

		const setAvatarBtn = detailContent.querySelector('button[data-set-avatar-button]');
		const setAvatarLabel = detailContent.querySelector('[data-set-avatar-label]');
		const setAvatarModal = detailContent.querySelector('[data-set-avatar-modal]');
		const setAvatarModalCancel = detailContent.querySelector('[data-set-avatar-modal-cancel]');
		const setAvatarModalConfirm = detailContent.querySelector('[data-set-avatar-modal-confirm]');
		const setAvatarModalError = detailContent.querySelector('[data-set-avatar-modal-error]');

		function openSetAvatarModal() {
			if (setAvatarModal) {
				setAvatarModal.classList.add('open');
				setAvatarModal.setAttribute('aria-hidden', 'false');
				document.body.classList.add('modal-open');
				setAvatarModalEscapeHandler = (e) => {
					if (e.key !== 'Escape') return;
					e.preventDefault();
					closeSetAvatarModal();
				};
				document.addEventListener('keydown', setAvatarModalEscapeHandler);
			}
			if (setAvatarModalError) {
				setAvatarModalError.textContent = '';
				setAvatarModalError.classList.remove('visible');
			}
			if (setAvatarModalConfirm) {
				setAvatarModalConfirm.disabled = false;
				setAvatarModalConfirm.classList.remove('is-loading');
			}
		}

		let setAvatarModalEscapeHandler = null;

		function closeSetAvatarModal() {
			if (setAvatarModal) {
				setAvatarModal.classList.remove('open');
				setAvatarModal.setAttribute('aria-hidden', 'true');
				document.body.classList.remove('modal-open');
				if (setAvatarModalEscapeHandler) {
					document.removeEventListener('keydown', setAvatarModalEscapeHandler);
					setAvatarModalEscapeHandler = null;
				}
			}
		}

		if (setAvatarBtn instanceof HTMLButtonElement) {
			setAvatarBtn.addEventListener('click', () => openSetAvatarModal());
		}

		if (setAvatarModalCancel) {
			setAvatarModalCancel.addEventListener('click', () => closeSetAvatarModal());
		}

		if (setAvatarModalConfirm) {
			setAvatarModalConfirm.addEventListener('click', async () => {
				if (setAvatarModalConfirm.classList.contains('is-loading')) return;
				if (setAvatarModalError) {
					setAvatarModalError.textContent = '';
					setAvatarModalError.classList.remove('visible');
				}
				setAvatarModalConfirm.disabled = true;
				setAvatarModalConfirm.classList.add('is-loading');
				try {
					const result = await fetchJsonWithStatusDeduped('/api/profile/avatar-from-creation', {
						method: 'POST',
						credentials: 'include',
						headers: { 'Content-Type': 'application/json' },
						body: JSON.stringify({ creation_id: creationId })
					}, { windowMs: 0 });
					if (result.ok) {
						await refreshAfterMutation('profile-updated', { creationId });
						return;
					}
					const errMsg = result.data?.error || 'Failed to set profile picture';
					if (setAvatarModalError) {
						setAvatarModalError.textContent = errMsg;
						setAvatarModalError.classList.add('visible');
					}
				} catch {
					if (setAvatarModalError) {
						setAvatarModalError.textContent = 'Something went wrong. Please try again.';
						setAvatarModalError.classList.add('visible');
					}
				} finally {
					setAvatarModalConfirm.disabled = false;
					setAvatarModalConfirm.classList.remove('is-loading');
				}
			});
		}

		// Close set-avatar modal on overlay click
		if (setAvatarModal) {
			setAvatarModal.addEventListener('click', (e) => {
				if (e.target === setAvatarModal) closeSetAvatarModal();
			});
		}

		// Admin: add or replace video on completed creation
		const adminVideoForm = detailContent.querySelector('[data-admin-video-form]');
		if (adminVideoForm) {
			const adminVideoInput = detailContent.querySelector('[data-admin-video-input]');
			const adminVideoSubmit = detailContent.querySelector('[data-admin-video-submit]');
			const adminVideoError = detailContent.querySelector('[data-admin-video-error]');
			adminVideoForm.addEventListener('submit', async (e) => {
				e.preventDefault();
				if (!adminVideoInput?.files?.length) {
					if (adminVideoError) {
						adminVideoError.textContent = 'Please select a video file.';
						adminVideoError.hidden = false;
					}
					return;
				}
				if (adminVideoError) {
					adminVideoError.textContent = '';
					adminVideoError.hidden = true;
				}
				if (adminVideoSubmit) {
					adminVideoSubmit.disabled = true;
				}
				try {
					const formData = new FormData();
					formData.append('video', adminVideoInput.files[0]);
					const res = await fetch(`/api/create/images/${creationId}/admin-add-video`, {
						method: 'POST',
						credentials: 'include',
						body: formData
					});
					const data = await res.json().catch(() => ({}));
					if (!res.ok) {
						if (adminVideoError) {
							adminVideoError.textContent = data?.message || data?.error || 'Upload failed.';
							adminVideoError.hidden = false;
						}
						return;
					}
					await refreshAfterMutation('status-changed', { creationId });
				} catch {
					if (adminVideoError) {
						adminVideoError.textContent = 'Upload failed. Please try again.';
						adminVideoError.hidden = false;
					}
				} finally {
					if (adminVideoSubmit) {
						adminVideoSubmit.disabled = false;
					}
				}
			});
		}

		const adminRestoreUserDeletedBtn = detailContent.querySelector('[data-admin-restore-user-deleted]');
		const adminRestoreUserDeletedErr = detailContent.querySelector('[data-admin-restore-user-deleted-error]');
		if (adminRestoreUserDeletedBtn instanceof HTMLButtonElement) {
			adminRestoreUserDeletedBtn.addEventListener('click', async () => {
				if (adminRestoreUserDeletedErr instanceof HTMLElement) {
					adminRestoreUserDeletedErr.hidden = true;
					adminRestoreUserDeletedErr.textContent = '';
				}
				adminRestoreUserDeletedBtn.disabled = true;
				adminRestoreUserDeletedBtn.classList.add('is-loading');
				adminRestoreUserDeletedBtn.setAttribute('aria-busy', 'true');
				try {
					const res = await fetch(`/api/create/images/${creationId}/admin-restore-user-delete`, {
						method: 'POST',
						credentials: 'include'
					});
					const data = await res.json().catch(() => ({}));
					if (!res.ok) {
						if (adminRestoreUserDeletedErr instanceof HTMLElement) {
							adminRestoreUserDeletedErr.textContent =
								data?.error || data?.message || `Request failed (${res.status})`;
							adminRestoreUserDeletedErr.hidden = false;
						}
						return;
					}
					await refreshAfterMutation('status-changed', { creationId });
				} catch {
					if (adminRestoreUserDeletedErr instanceof HTMLElement) {
						adminRestoreUserDeletedErr.textContent = 'Request failed. Please try again.';
						adminRestoreUserDeletedErr.hidden = false;
					}
				} finally {
					adminRestoreUserDeletedBtn.disabled = false;
					adminRestoreUserDeletedBtn.classList.remove('is-loading');
					adminRestoreUserDeletedBtn.setAttribute('aria-busy', 'false');
				}
			});
		}

		const adminProviderRepairBtn = detailContent.querySelector('[data-admin-provider-repair]');
		const adminProviderRepairStatus = detailContent.querySelector('[data-admin-provider-repair-status]');
		const adminProviderProbeBtn = detailContent.querySelector('[data-admin-provider-probe]');
		const adminProviderProbeStatus = detailContent.querySelector('[data-admin-provider-probe-status]');
		if (adminProviderProbeBtn instanceof HTMLButtonElement) {
			adminProviderProbeBtn.addEventListener('click', async () => {
				if (adminProviderProbeStatus) {
					adminProviderProbeStatus.hidden = false;
					adminProviderProbeStatus.textContent = 'Checking provider job…';
				}
				adminProviderProbeBtn.disabled = true;
				try {
					const res = await fetch(`/api/create/images/${creationId}/admin-provider-video-recovery`, {
						method: 'POST',
						credentials: 'include',
						headers: { 'Content-Type': 'application/json' },
						body: JSON.stringify({ mode: 'probe' }),
					});
					const data = await res.json().catch(() => ({}));
					const probe = data?.probe || data;
					const result = probe?.summary || probe?.message || probe?.reason || data?.error || `Probe failed (${res.status})`;
					if (adminProviderProbeStatus) adminProviderProbeStatus.textContent = res.ok ? result : `Probe failed: ${result}`;
				} catch (error) {
					if (adminProviderProbeStatus) adminProviderProbeStatus.textContent = error?.message || 'Probe request failed.';
				} finally {
					adminProviderProbeBtn.disabled = false;
				}
			});
		}
		if (adminProviderRepairBtn instanceof HTMLButtonElement) {
			adminProviderRepairBtn.addEventListener('click', async () => {
				const adminVideoErrorEl = detailContent.querySelector('[data-admin-video-error]');
				if (adminProviderRepairStatus) {
					adminProviderRepairStatus.hidden = false;
					adminProviderRepairStatus.textContent = 'Contacting provider…';
				}
				adminProviderRepairBtn.disabled = true;
				if (adminVideoErrorEl) {
					adminVideoErrorEl.textContent = '';
					adminVideoErrorEl.hidden = true;
				}
				try {
					const res = await fetch(`/api/create/images/${creationId}/admin-provider-video-recovery`, {
						method: 'POST',
						credentials: 'include',
						headers: { 'Content-Type': 'application/json' },
						body: JSON.stringify({ mode: 'repair' }),
					});
					const data = await res.json().catch(() => ({}));
					const repair = data.repair != null ? data.repair : data;
					const ok = res.ok && repair && repair.repaired === true;
					const detail =
						repair?.summary ||
						repair?.message ||
						(repair?.upload_error ? `Upload: ${repair.upload_error}` : '') ||
						data?.error ||
						(!res.ok ? `HTTP ${res.status}` : '');
					if (adminProviderRepairStatus) {
						adminProviderRepairStatus.textContent = ok
							? `${detail || 'Done.'} Reloading…`
							: detail || 'Could not recover video from provider.';
					}
					if (ok) {
						await refreshAfterMutation('status-changed', { creationId });
					} else if (adminVideoErrorEl && (detail || !res.ok)) {
						adminVideoErrorEl.textContent = adminProviderRepairStatus?.textContent || detail || 'Recovery failed';
						adminVideoErrorEl.hidden = false;
					}
				} catch (err) {
					if (adminProviderRepairStatus) {
						adminProviderRepairStatus.textContent = err?.message || 'Request failed';
					}
				} finally {
					adminProviderRepairBtn.disabled = false;
				}
			});
		}

		// Overflow indicators: left fade when scrolled, right fade when more content to scroll (fades are on outer strip so they stay fixed)
		const actionStrip = detailContent.querySelector('.creation-detail-action-strip');
		const actionStripScroll = detailContent.querySelector('.creation-detail-action-strip-scroll');
		const scrollEl = actionStripScroll || actionStrip;
		if (actionStrip && scrollEl) {
			const updateOverflowIndicator = () => {
				const hasOverflow = scrollEl.scrollWidth > scrollEl.clientWidth;
				const atStart = scrollEl.scrollLeft <= 2;
				const atEnd = scrollEl.scrollLeft >= scrollEl.scrollWidth - scrollEl.clientWidth - 2;
				actionStrip.classList.toggle('has-overflow-left', hasOverflow && !atStart);
				actionStrip.classList.toggle('has-overflow-right', hasOverflow && !atEnd);
			};
			updateOverflowIndicator();
			scrollEl.addEventListener('scroll', updateOverflowIndicator);
			const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateOverflowIndicator) : null;
			if (ro) ro.observe(scrollEl);
		}

		const tipCreatorBtn = detailContent.querySelector('button[data-tip-creator-button]');
		if (tipCreatorBtn instanceof HTMLButtonElement) {
			// Hide tip button for private shares, when viewer is the creator, or when credits are below threshold.
			const currentUserCredits = typeof currentUser?.credits === 'number' ? currentUser.credits : null;
			if (
				shareMountedPrivate ||
				currentUserId === creatorId ||
				(currentUserCredits !== null && currentUserCredits < TIP_MIN_VISIBLE_BALANCE)
			) {
				tipCreatorBtn.hidden = true;
			}
			tipCreatorBtn.addEventListener('click', () => {
				document.dispatchEvent(new CustomEvent('open-tip-creator-modal', {
					detail: {
						userId: creatorId,
						userName: creatorHandle || creatorName,
						createdImageId: creationId,
						viewerBalance: typeof currentUser?.credits === 'number' ? currentUser.credits : null
					}
				}));
			});
		}

		const detailsBtn = detailContent.querySelector('[data-creation-details-link]');
		const openDetailsModal = () => {
			const detail = {
				creationId,
				meta,
				description: descriptionText,
			};
			if (isGroupCreation && groupSources.length > 0) {
				const selectedId =
					Number(lastGroupSelectedSourceId) > 0
						? Number(lastGroupSelectedSourceId)
						: Number(groupSources[0]?.id);
				const selectedSource = groupSources.find((s) => Number(s.id) === selectedId) || groupSources[0];
				const sourceMeta =
					selectedSource?.meta && typeof selectedSource.meta === 'object' ? selectedSource.meta : null;
				detail.isGroupCreation = true;
				detail.groupContext = {
					groupCreationId: creationId,
					sourceCount: groupSources.length,
					coverSourceId: Number.isFinite(coverSourceIdFromMeta) ? coverSourceIdFromMeta : null,
					selectedSourceId: selectedSource?.id ?? null,
					selectedSourceTitle: selectedSource?.title ?? null,
					sourceIds: groupSources.map((s) => s.id)
				};
				if (sourceMeta) {
					detail.meta = {
						...(meta && typeof meta === 'object' ? meta : {}),
						...sourceMeta,
						group: groupMeta
					};
				}
			}
			document.dispatchEvent(new CustomEvent('open-creation-details-modal', { detail }));
		};
		if (detailsBtn && meta && hasDetailsModalContent) {
			detailsBtn.addEventListener('click', openDetailsModal);
		}
		detailContent.querySelectorAll('[data-more-info-btn]').forEach((btn) => {
			if (btn instanceof HTMLButtonElement && meta) {
				btn.addEventListener('click', openDetailsModal);
			}
		});

		const followButtons = detailContent.querySelectorAll('[data-follow-button]');
		followButtons.forEach((followButton) => {
			if (!(followButton instanceof HTMLButtonElement)) return;
			let busy = false;

			followButton.addEventListener('click', async () => {
				if (busy) return;

				const targetIdRaw = followButton.getAttribute('data-follow-user-id') || '';
				const targetId = Number.parseInt(targetIdRaw, 10);
				if (!Number.isFinite(targetId) || targetId <= 0) return;

				busy = true;
				followButtons.forEach((btn) => { btn.disabled = true; });

				const result = await fetchJsonWithStatusDeduped(
					`/api/users/${targetId}/follow`,
					{
						method: 'POST',
						credentials: 'include'
					},
					{ windowMs: 0 }
				).catch(() => ({ ok: false, status: 0, data: null }));

				if (!result.ok) {
					busy = false;
					followButtons.forEach((btn) => { btn.disabled = false; });
					return;
				}

				markCreatorFollowedInSession(targetId);
				invalidateCreatorProfileCache(targetId);

				// Once the viewer follows the creator, hide all follow buttons.
				followButtons.forEach((btn) => { btn.hidden = true; });
				busy = false;
			});
		});

		const challengeSubmitModal = detailContent.querySelector('[data-challenge-submit-modal]');
		const challengeSubmitModalDismiss = detailContent.querySelector('[data-challenge-submit-modal-dismiss]');
		const challengeSubmitModalCancel = detailContent.querySelector('[data-challenge-submit-modal-cancel]');
		const challengeSubmitModalConfirm = detailContent.querySelector('[data-challenge-submit-modal-confirm]');
		const challengeSubmitModalError = detailContent.querySelector('[data-challenge-submit-modal-error]');
		const challengeSubmitModalTitleSlot = detailContent.querySelector('[data-challenge-submit-modal-challenge-title]');
		const challengeSubmitModalDetailsSlot = detailContent.querySelector('[data-challenge-submit-modal-challenge-details]');
		const challengeSubmitModalPickerHost = detailContent.querySelector('[data-challenge-submit-modal-picker-host]');

		let challengeSubmitModalEscapeHandler = null;
		/** @type {string} */
		let challengeSubmitSelectedId = '';

		function loadChallengeSubmitPickerMod() {
			return challengeSubmitPickerBundledMod;
		}

		async function populateChallengeSubmitModal() {
			const pickerMod = loadChallengeSubmitPickerMod();
			const ctxMod = challengeSubmitContextBundledMod;
			const options = pickerMod.listChallengeSubmitOptions(lastCreationMeta?.challenge_submit);
			const ctx = ctxMod.readChallengeSubmitContext?.() || null;
			challengeSubmitSelectedId = pickerMod.resolveChallengeSubmitSelection(
				options,
				ctx?.challengeId
			);
			const selected = pickerMod.findChallengeSubmitOption(options, challengeSubmitSelectedId);
			const safeTitle = selected?.title || 'Challenge';
			if (challengeSubmitModalPickerHost instanceof HTMLElement) {
				challengeSubmitModalPickerHost.innerHTML = pickerMod.renderChallengeSubmitPickerHtml(
					options,
					challengeSubmitSelectedId
				);
				challengeSubmitModalPickerHost.hidden = options.length <= 1;
			}
			if (challengeSubmitModalTitleSlot) {
				challengeSubmitModalTitleSlot.hidden = options.length > 1;
				challengeSubmitModalTitleSlot.textContent = safeTitle;
			}
			if (challengeSubmitModalDetailsSlot) {
				const d = typeof selected?.details === 'string' ? selected.details.trim() : '';
				if (d) {
					challengeSubmitModalDetailsSlot.innerHTML = processUserText(d);
					if (typeof hydrateRichUserTextEmbeds === 'function') {
						hydrateRichUserTextEmbeds(challengeSubmitModalDetailsSlot);
					} else {
						hydrateUserTextLinks(challengeSubmitModalDetailsSlot);
					}
				} else {
					challengeSubmitModalDetailsSlot.innerHTML =
						'<p class="creation-detail-challenge-submit-modal-no-details">No additional description was provided for this challenge.</p>';
				}
			}
		}

		function openChallengeSubmitModal() {
			if (!(challengeSubmitModal instanceof HTMLElement)) return;
			void populateChallengeSubmitModal();
			if (challengeSubmitModalError instanceof HTMLElement) {
				challengeSubmitModalError.textContent = '';
				challengeSubmitModalError.hidden = true;
			}
			if (challengeSubmitModalConfirm instanceof HTMLButtonElement) {
				challengeSubmitModalConfirm.disabled = false;
				challengeSubmitModalConfirm.classList.remove('is-loading');
			}
			challengeSubmitModal.classList.add('open');
			challengeSubmitModal.setAttribute('aria-hidden', 'false');
			document.body.classList.add('modal-open');
			challengeSubmitModalEscapeHandler = (e) => {
				if (e.key !== 'Escape') return;
				e.preventDefault();
				closeChallengeSubmitModal();
			};
			document.addEventListener('keydown', challengeSubmitModalEscapeHandler);
		}

		function closeChallengeSubmitModal() {
			if (!(challengeSubmitModal instanceof HTMLElement)) return;
			challengeSubmitModal.classList.remove('open');
			challengeSubmitModal.setAttribute('aria-hidden', 'true');
			document.body.classList.remove('modal-open');
			if (challengeSubmitModalEscapeHandler) {
				document.removeEventListener('keydown', challengeSubmitModalEscapeHandler);
				challengeSubmitModalEscapeHandler = null;
			}
			if (challengeSubmitModalConfirm instanceof HTMLButtonElement) {
				challengeSubmitModalConfirm.disabled = false;
				challengeSubmitModalConfirm.classList.remove('is-loading');
			}
		}

		async function runChallengeSubmitFromModalConfirm() {
			const btn = challengeSubmitModalConfirm;
			if (!(btn instanceof HTMLButtonElement) || btn.disabled || btn.classList.contains('is-loading')) return;
			if (challengeSubmitModalError instanceof HTMLElement) {
				challengeSubmitModalError.textContent = '';
				challengeSubmitModalError.hidden = true;
			}
			btn.disabled = true;
			btn.classList.add('is-loading');
			try {
				const ctxMod = challengeSubmitContextBundledMod;
				const ctx = ctxMod.readChallengeSubmitContext?.() || null;
				const fromApi = Number(lastCreationMeta?.challenge_submit?.thread_id);
				const fromCtx = Number(ctx?.threadId);
				const tid =
					Number.isFinite(fromApi) && fromApi > 0
						? fromApi
						: Number.isFinite(fromCtx) && fromCtx > 0
							? fromCtx
							: NaN;
				if (!Number.isFinite(tid) || tid <= 0) {
					const msg = 'Could not resolve the Challenges channel. Open Chat → Challenges and try again.';
					if (challengeSubmitModalError instanceof HTMLElement) {
						challengeSubmitModalError.textContent = msg;
						challengeSubmitModalError.hidden = false;
					} else {
						showToast(msg);
					}
					return;
				}
				const fromApiChallenge =
					typeof lastCreationMeta?.challenge_submit?.challenge_id === 'string'
						? lastCreationMeta.challenge_submit.challenge_id.trim()
						: '';
				const fromCtxChallenge =
					typeof ctx?.challengeId === 'string' ? ctx.challengeId.trim() : '';
				const pickerRadio =
					challengeSubmitModal instanceof HTMLElement
						? challengeSubmitModal.querySelector(
								'input[data-challenge-submit-picker-radio]:checked'
							)
						: null;
				const fromPicker =
					pickerRadio instanceof HTMLInputElement ? pickerRadio.value.trim() : '';
				let challengeSubmitChallengeId =
					fromPicker || challengeSubmitSelectedId || fromCtxChallenge || fromApiChallenge || '';

				const pickerMod = await loadChallengeSubmitPickerMod();
				const options = pickerMod.listChallengeSubmitOptions(lastCreationMeta?.challenge_submit);
				if (
					challengeSubmitChallengeId &&
					options.length &&
					!options.some((o) => o.challenge_id === challengeSubmitChallengeId)
				) {
					// Stale context — fall back to picker / first eligible.
					challengeSubmitChallengeId = pickerMod.resolveChallengeSubmitSelection(options, '');
					challengeSubmitSelectedId = challengeSubmitChallengeId;
					if (challengeSubmitModalPickerHost instanceof HTMLElement) {
						challengeSubmitModalPickerHost.innerHTML =
							pickerMod.renderChallengeSubmitPickerHtml(options, challengeSubmitChallengeId);
						challengeSubmitModalPickerHost.hidden = options.length <= 1;
					}
					if (options.length > 1) {
						const msg = 'That challenge is no longer accepting submissions — pick another.';
						if (challengeSubmitModalError instanceof HTMLElement) {
							challengeSubmitModalError.textContent = msg;
							challengeSubmitModalError.hidden = false;
						}
						return;
					}
				}
				if (!challengeSubmitChallengeId && options.length > 1) {
					const msg = 'Choose which challenge to enter.';
					if (challengeSubmitModalError instanceof HTMLElement) {
						challengeSubmitModalError.textContent = msg;
						challengeSubmitModalError.hidden = false;
					}
					return;
				}
				if (!challengeSubmitChallengeId && options.length === 1) {
					challengeSubmitChallengeId = options[0].challenge_id;
				}

				const res = await fetch(`/api/create/images/${creationId}/challenge-submit`, {
					method: 'POST',
					credentials: 'include',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({
						thread_id: tid,
						...(challengeSubmitChallengeId
							? { challenge_id: challengeSubmitChallengeId }
							: {})
					})
				});
				const data = await res.json().catch(() => ({}));
				if (!res.ok) {
					const errMsg = data?.error || data?.message || 'Could not submit to challenge';
					const needsPick =
						/multiple challenges/i.test(String(errMsg)) ||
						/choose which challenge/i.test(String(errMsg)) ||
						/not accepting submissions/i.test(String(errMsg));
					if (needsPick && options.length > 1) {
						challengeSubmitSelectedId = '';
						await populateChallengeSubmitModal();
					}
					if (challengeSubmitModalError instanceof HTMLElement) {
						challengeSubmitModalError.textContent = errMsg;
						challengeSubmitModalError.hidden = false;
					} else {
						showToast(errMsg);
					}
					return;
				}
				closeChallengeSubmitModal();
				showToast('Submitted to challenge');
				refreshAfterMutation('challenge-submitted', { creationId });
			} catch (err) {
				const msg = err?.message || 'Could not submit';
				if (challengeSubmitModalError instanceof HTMLElement) {
					challengeSubmitModalError.textContent = msg;
					challengeSubmitModalError.hidden = false;
				} else {
					showToast(msg);
				}
			} finally {
				if (btn instanceof HTMLButtonElement) {
					btn.disabled = false;
					btn.classList.remove('is-loading');
				}
			}
		}

		const challengeSubmitDetailBtn = detailContent.querySelector('[data-challenge-submit-detail-btn]');
		if (challengeSubmitDetailBtn instanceof HTMLButtonElement) {
			challengeSubmitDetailBtn.addEventListener('click', (e) => {
				e.preventDefault();
				openChallengeSubmitModal();
			});
		}

		const organizerAssignModal = detailContent.querySelector('[data-organizer-assign-modal]');
		const organizerAssignModalBody = detailContent.querySelector('[data-organizer-assign-modal-body]');
		const organizerAssignModalDismiss = detailContent.querySelector('[data-organizer-assign-modal-dismiss]');
		const organizerAssignModalCancel = detailContent.querySelector('[data-organizer-assign-modal-cancel]');
		const organizerAssignDetailBtn = detailContent.querySelector('[data-organizer-assign-detail-btn]');
		let organizerAssignModalEscapeHandler = null;

		function closeOrganizerAssignModal() {
			if (!(organizerAssignModal instanceof HTMLElement)) return;
			organizerAssignModal.classList.remove('open');
			organizerAssignModal.setAttribute('aria-hidden', 'true');
			document.body.classList.remove('modal-open');
			if (organizerAssignModalEscapeHandler) {
				document.removeEventListener('keydown', organizerAssignModalEscapeHandler);
				organizerAssignModalEscapeHandler = null;
			}
		}

		async function openOrganizerAssignModal() {
			if (!(organizerAssignModal instanceof HTMLElement)) return;
			organizerAssignModal.classList.add('open');
			organizerAssignModal.setAttribute('aria-hidden', 'false');
			document.body.classList.add('modal-open');
			organizerAssignModalEscapeHandler = (e) => {
				if (e.key !== 'Escape') return;
				e.preventDefault();
				closeOrganizerAssignModal();
			};
			document.addEventListener('keydown', organizerAssignModalEscapeHandler);

			await fillOrganizerAssignModalContent(organizerAssignModalBody, creationId, {
				isChallengeEntry: hasChallengeSubmission
			});
		}

		if (organizerAssignDetailBtn instanceof HTMLButtonElement) {
			organizerAssignDetailBtn.addEventListener('click', (e) => {
				e.preventDefault();
				void openOrganizerAssignModal();
			});
		}
		if (organizerAssignModalDismiss instanceof HTMLElement) {
			organizerAssignModalDismiss.addEventListener('click', (e) => {
				e.preventDefault();
				closeOrganizerAssignModal();
			});
		}
		if (organizerAssignModalCancel instanceof HTMLElement) {
			organizerAssignModalCancel.addEventListener('click', (e) => {
				e.preventDefault();
				closeOrganizerAssignModal();
			});
		}
		if (organizerAssignModal instanceof HTMLElement) {
			organizerAssignModal.addEventListener('click', (e) => {
				if (e.target === organizerAssignModal) closeOrganizerAssignModal();
			});
		}

		const challengeWithdrawBtn = detailContent.querySelector('[data-challenge-withdraw-btn]');
		if (challengeWithdrawBtn instanceof HTMLButtonElement) {
			challengeWithdrawBtn.addEventListener('click', async () => {
				if (
					!window.confirm(
						'Remove this creation from the challenge? Your submission in the Challenges channel will be deleted.'
					)
				) {
					return;
				}
				challengeWithdrawBtn.disabled = true;
				try {
					const res = await fetch(`/api/create/images/${creationId}/challenge-withdraw`, {
						method: 'POST',
						credentials: 'include',
						headers: { 'Content-Type': 'application/json' }
					});
					const data = await res.json().catch(() => ({}));
					if (!res.ok) {
						showToast(data?.error || data?.message || 'Could not remove from challenge');
						return;
					}
					showToast('Removed from challenge');
					refreshAfterMutation('challenge-withdrawn', { creationId });
				} catch (err) {
					showToast(err?.message || 'Could not remove from challenge');
				} finally {
					challengeWithdrawBtn.disabled = false;
				}
			});
		}

		if (challengeSubmitModalDismiss instanceof HTMLButtonElement) {
			challengeSubmitModalDismiss.addEventListener('click', () => closeChallengeSubmitModal());
		}

		if (challengeSubmitModalCancel instanceof HTMLButtonElement) {
			challengeSubmitModalCancel.addEventListener('click', () => closeChallengeSubmitModal());
		}

		if (challengeSubmitModalConfirm instanceof HTMLButtonElement) {
			challengeSubmitModalConfirm.addEventListener('click', () => {
				void runChallengeSubmitFromModalConfirm();
			});
		}

		if (challengeSubmitModal instanceof HTMLElement) {
			challengeSubmitModal.addEventListener('click', (e) => {
				if (e.target === challengeSubmitModal) closeChallengeSubmitModal();
			});
			challengeSubmitModal.addEventListener('change', (e) => {
				const t = e.target;
				if (!(t instanceof HTMLInputElement) || !t.matches('[data-challenge-submit-picker-radio]')) {
					return;
				}
				challengeSubmitSelectedId = t.value.trim();
				void (async () => {
					const pickerMod = await loadChallengeSubmitPickerMod();
					const options = pickerMod.listChallengeSubmitOptions(
						lastCreationMeta?.challenge_submit
					);
					const selected = pickerMod.findChallengeSubmitOption(
						options,
						challengeSubmitSelectedId
					);
					if (challengeSubmitModalDetailsSlot instanceof HTMLElement) {
						const d = typeof selected?.details === 'string' ? selected.details.trim() : '';
						if (d) {
							challengeSubmitModalDetailsSlot.innerHTML = processUserText(d);
							if (typeof hydrateRichUserTextEmbeds === 'function') {
								hydrateRichUserTextEmbeds(challengeSubmitModalDetailsSlot);
							} else {
								hydrateUserTextLinks(challengeSubmitModalDetailsSlot);
							}
						} else {
							challengeSubmitModalDetailsSlot.innerHTML =
								'<p class="creation-detail-challenge-submit-modal-no-details">No additional description was provided for this challenge.</p>';
						}
					}
				})();
			});
		}

		// The more button and menu are kept across refreshes. A second listener
		// on the same button opens the menu and the first one immediately closes it.
		releaseCreationDetailMoreMenu();
		creationDetailMoreMenuAbort = new AbortController();
		const moreMenuSignal = creationDetailMoreMenuAbort.signal;
		const moreBtn = detailContent.querySelector('[data-creation-more-btn]');
		const moreMenu = detailContent.querySelector('[data-creation-more-menu]');
		if (moreBtn instanceof HTMLButtonElement && moreMenu instanceof HTMLElement) {
			const onDocumentClick = (e) => {
				if (!moreMenu.contains(e.target) && !moreBtn.contains(e.target)) {
					closeMobileMoreMenu();
				}
			};
			const onMoreMenuEscape = (e) => {
				if (e.key !== 'Escape') return;
				if (moreMenu.getAttribute('aria-hidden') === 'true') return;
				e.preventDefault();
				closeMobileMoreMenu();
			};
			const closeMobileMoreMenu = () => {
				moreMenu.setAttribute('aria-hidden', 'true');
				clearCreationDetailMoreMenuPosition(moreMenu);
				document.removeEventListener('click', onDocumentClick);
				document.removeEventListener('keydown', onMoreMenuEscape);
			};
			moreBtn.addEventListener('click', (e) => {
				e.preventDefault();
				e.stopPropagation();
				const isOpen = moreMenu.getAttribute('aria-hidden') !== 'true';
				if (isOpen) {
					closeMobileMoreMenu();
					return;
				}
				pauseCreationDetailPlayingVideos();
				clearCreationDetailMoreMenuPosition(moreMenu);
				moreMenu.setAttribute('aria-hidden', 'false');
				setTimeout(() => {
					if (moreMenuSignal.aborted) return;
					document.addEventListener('click', onDocumentClick, { signal: moreMenuSignal });
				}, 0);
				document.addEventListener('keydown', onMoreMenuEscape, { signal: moreMenuSignal });
			}, { signal: moreMenuSignal });
			moreMenu.addEventListener('click', (e) => {
				const item = e.target?.closest?.('[data-creation-more-action]');
				if (!item) return;
				e.preventDefault();
				e.stopPropagation();
				const action = item.getAttribute('data-creation-more-action');
				const targets = {
					'more-info': () => openDetailsModal(),
					'copy-link': () => detailContent.querySelector('[data-copy-link-button]')?.click(),
					'download-video': () => {
						closeMobileMoreMenu();
						void downloadOwnerCreationVideo().catch((err) => {
							if (typeof showToast === 'function') {
								showToast(err?.message || 'Could not download video');
							}
						});
					},
					'download-audio': () => {
						closeMobileMoreMenu();
						void downloadHostedCreationAudio().catch((err) => {
							if (typeof showToast === 'function') {
								showToast(err?.message || 'Could not download audio');
							}
						});
					},
					'recreate': () => {
						void handleRecreateInAdvanced();
					},
					'set-avatar': () => detailContent.querySelector('button[data-set-avatar-button]')?.click(),
					'landscape': () => openLandscapeModalFromLoadedCreation(),
					'unpublish': () => handleUnpublish(),
					'delete': () => {
						if (actionsContext?.deleteDisabled) return;
						handleDelete(actionsContext?.deletePermanent);
					},
					'queue-for-later': () => {
						if (!actionsContext.showQueueForLater) return;
						const queueTarget = isGroupCreation
							? getGroupActionTarget()
							: (normalizedImageUrlForQueue
								? { sourceId: Number(creationId), imageUrl: normalizedImageUrlForQueue }
								: null);
						if (!queueTarget?.imageUrl) {
							if (isGroupCreation) alert('Select a source image in the group first.');
							return;
						}
						const { sourceId: queueSourceId, imageUrl: queueImageUrl } = queueTarget;
						const labelEl = item.querySelector('[data-queue-for-later-label]');
						const currentlyQueued = loadMutateQueue().some((q) => {
							const sid = Number(q?.sourceId);
							const url = typeof q?.imageUrl === 'string' ? q.imageUrl : '';
							return (Number.isFinite(sid) && sid === queueSourceId)
								|| url === queueImageUrl
								|| normalizeImageUrlForQueue(url) === queueImageUrl;
						});
						if (currentlyQueued) {
							try {
								removeFromMutateQueueByImageUrl(queueImageUrl);
								if (labelEl) labelEl.textContent = 'Queue for later';
								showToast('Removed from queue');
								presentCreateQueue({ dismissOverlay: true });
							} catch {
								// ignore storage errors
							}
						} else {
							try {
								addToMutateQueue({ sourceId: queueSourceId, groupId: isGroupCreation ? getCreationId() : undefined, imageUrl: queueImageUrl, published: isPublished });
								if (labelEl) labelEl.textContent = 'Remove from queue';
								showToast('Added to queue');
								presentCreateQueue({ dismissOverlay: true });
							} catch {
								// ignore storage errors
							}
						}
					},
					'queue-from-frame': async () => {
						if (!showQueueFromFrame || !creation.video_url) return;
						closeMobileMoreMenu();
						if (typeof openQueueFromFrameModal !== 'function') return;
						openQueueFromFrameModal({
							videoUrl: String(creation.video_url),
							sourceId: Number(creationId),
							published: isPublished,
							uploadImageFile,
							addToMutateQueue: (item) => {
								addToMutateQueue(item);
								presentCreateQueue({ dismissOverlay: true });
							},
							showToast,
						});
					},
					'adjust-image': async () => {
						const adjustTarget = lastDetailIsGroupCreation
							? getGroupActionTarget()
							: { sourceId: Number(creationId), imageUrl: creation.url };
						if (!actionsContext.showAdjustImage || !adjustTarget?.sourceId || !adjustTarget.imageUrl) return;
						closeMobileMoreMenu();
						if (typeof openAdjustImageModal !== 'function') return;
						openAdjustImageModal({
							imageUrl: String(adjustTarget.imageUrl),
							sourceId: Number(adjustTarget.sourceId),
							showToast,
							onSave: async (file, adjustments) => {
								const formData = new FormData();
								formData.append('image', file);
								formData.append('brightness', String(adjustments.brightness));
								formData.append('contrast', String(adjustments.contrast));
								formData.append('saturation', String(adjustments.saturation));
								const res = await fetch(`/api/create/images/${encodeURIComponent(adjustTarget.sourceId)}/adjust`, {
									method: 'POST',
									credentials: 'include',
									body: formData,
								});
								const data = await res.json().catch(() => ({}));
								if (!res.ok) {
									throw new Error(data?.message || data?.error || 'Could not save adjusted image');
								}
								const newId = Number(data?.id);
								if (!Number.isFinite(newId) || newId <= 0) {
									throw new Error('Could not save adjusted image');
								}
								showToast('Adjusted image saved');
								await refreshAfterMutation('create-completed', {
									creationId: newId,
									creation: data.creation,
									skipContentRefresh: true,
								});
								navigateCreationDetail(`/creations/${newId}`);
							},
						});
					},
					'set-video-poster': async () => {
						if (!actionsContext.showSetVideoPoster || !creation.video_url) return;
						closeMobileMoreMenu();
						try {
							showToast('Saving poster…');
							await saveVideoFirstFramePosterBundledMod.saveVideoFirstFramePoster(creation);
							showToast('Poster updated');
						} catch (err) {
							showToast(err?.message || 'Could not set poster');
						}
					},
					'change-cover': () => {
						closeMobileMoreMenu();
						openAudioCoverModal();
					},
					'share-audio': async () => {
						if (!showShareAudio || !creation.video_url) return;
						closeMobileMoreMenu();
						if (typeof openShareAudioModal !== 'function') return;
						openShareAudioModal({
							creationId: Number(creationId),
							videoUrl: String(creation.video_url),
							shareAudio: meta?.share_audio ?? null,
							showToast,
							onSaved: (audioUrl) => {
								if (meta && typeof meta === 'object') {
									meta.share_audio = {
										...(meta.share_audio && typeof meta.share_audio === 'object' ? meta.share_audio : {}),
										file_path: audioUrl,
									};
								}
								if (lastCreationMeta?.meta && typeof lastCreationMeta.meta === 'object') {
									lastCreationMeta.meta.share_audio = meta?.share_audio ?? null;
								}
							},
						});
					},
				};
				if (typeof targets[action] === 'function') targets[action]();
				closeMobileMoreMenu();
			}, { signal: moreMenuSignal });
		}

		if (!shareMountedPrivate) {
			enableLikeButtons(detailContent);
		}

		if (isGroupCreation && groupSources.length > 0) {
			if (groupSources.length > 1) {
				perf.expectReady('groupHero');
			} else {
				perf.skipPart('groupHero', 'single-source');
			}
			const sourceById = new Map(groupSources.map((source) => [Number(source.id), source]));
			const orderedSourceIds = groupSources.map((source) => Number(source.id)).filter((id) => Number.isFinite(id) && id > 0);
			const sourceIndexById = new Map(orderedSourceIds.map((id, index) => [id, index]));
			const groupThumbButtons = Array.from(detailContent.querySelectorAll('[data-group-source-thumb]'));
			const setCoverBtn = detailContent.querySelector('[data-group-set-cover-btn]');
			const titleEl = detailContent.querySelector('.creation-detail-title');
			const mainDescriptionEl = detailContent.querySelector('[data-description]');
			const mainMetaLineEl = detailContent.querySelector('.creation-detail-description-meta-line');
			let selectedGroupSourceId = Number(groupSources[0]?.id);
			const currentCoverId = Number(groupSources[0]?.id);
			let groupCarouselEnabled = false;
			let groupVideoPlaylistEnabled = false;

			function syncSetCoverButton() {
				if (!(setCoverBtn instanceof HTMLButtonElement)) return;
				const canSetCover =
					Number.isFinite(selectedGroupSourceId) &&
					selectedGroupSourceId > 0 &&
					selectedGroupSourceId !== currentCoverId;
				setCoverBtn.disabled = !canSetCover;
			}

			function setActiveGroupSource(sourceId, options = {}) {
				const shouldUpdateMedia = options.updateMedia !== false;
				const source = sourceById.get(Number(sourceId));
				if (!source) return;
				selectedGroupSourceId = Number(source.id);
				lastGroupSelectedSourceId = selectedGroupSourceId;
				applyDetailHeroAspectLayout(source);
				for (const btn of groupThumbButtons) {
					const isActive = Number(btn.getAttribute('data-group-source-thumb')) === Number(source.id);
					btn.classList.toggle('is-active', isActive);
				}
				syncSetCoverButton();
				if (titleEl) {
					const sourceTitleRaw =
						typeof source.title === 'string' ? source.title.trim() : '';
					if (sourceTitleRaw) {
						titleEl.textContent = sourceTitleRaw;
						titleEl.hidden = false;
						titleEl.classList.remove('creation-detail-title-untitled');
					} else {
						titleEl.textContent = 'Untitled';
						titleEl.hidden = false;
						titleEl.classList.add('creation-detail-title-untitled');
					}
				}
				if (mainDescriptionEl) {
					const descriptionParts = [];
					if (source.description) {
						descriptionParts.push(processUserText(source.description, { messageMarkdown: true }));
					}
					if (source.prompt) {
						if (descriptionParts.length > 0) descriptionParts.push('<br><br>');
						descriptionParts.push('<div class="creation-detail-prompt-label">Prompt</div>');
						descriptionParts.push(processUserText(source.prompt));
					}
					if (source.negativePrompt) {
						if (descriptionParts.length > 0) descriptionParts.push('<br><br>');
						descriptionParts.push('<div class="creation-detail-prompt-label">Negative prompt</div>');
						descriptionParts.push(processUserText(source.negativePrompt));
					}
					if (source.abc) {
						if (descriptionParts.length > 0) descriptionParts.push('<br><br>');
						descriptionParts.push('<div class="creation-detail-prompt-label">ABC</div>');
						descriptionParts.push(processUserText(source.abc));
					}
					if (source.lyrics) {
						if (descriptionParts.length > 0) descriptionParts.push('<br><br>');
						descriptionParts.push('<div class="creation-detail-prompt-label">Lyrics</div>');
						descriptionParts.push(processUserText(source.lyrics));
					}
					mainDescriptionEl.innerHTML = descriptionParts.join('');
					if (typeof hydrateRichUserTextEmbeds === 'function') {
						hydrateRichUserTextEmbeds(mainDescriptionEl);
					} else if (typeof hydrateUserTextLinks === 'function') {
						hydrateUserTextLinks(mainDescriptionEl);
					}
				}
				if (mainMetaLineEl) {
					const parts = source.metaParts && typeof source.metaParts === 'object' ? source.metaParts : {};
					const metaItems = buildDescriptionMetaItems({
						serverName: parts.serverName || '',
						methodName: parts.methodName || '',
						displayModel: parts.displayModel || '',
						loras: parts.loras,
						durationStr: parts.durationStr || '',
						escapeHtml: (v) => String(v ?? '')
							.replace(/&/g, '&amp;')
							.replace(/</g, '&lt;')
							.replace(/>/g, '&gt;')
							.replace(/"/g, '&quot;')
							.replace(/'/g, '&#39;')
					});
					mainMetaLineEl.innerHTML = metaItems.join(' • ');
					mainMetaLineEl.hidden = !metaItems.length;
				}

				if (shouldUpdateMedia) {
					const clearGroupMemberAudio = () => {
						clearCreationDetailSunoPlayer(imageWrapper);
						if (typeof removeAudioCoverWaveform === 'function') {
							removeAudioCoverWaveform(imageWrapper);
						}
					};
					clearHeroGpuWait();
					const sourceTimedOut = isCreationTimedOutDisplay(source.status, source.meta);
					const sourceWaiting =
						!source.filePath && !source.videoUrl && (isCreationGpuInFlight(source.status) || sourceTimedOut);
					if (imageWrapper) {
						if (sourceTimedOut) imageWrapper.dataset.heroTimeout = '1';
						else imageWrapper.removeAttribute('data-hero-timeout');
					}
					if (sourceWaiting) {
						// Member still generating: gray hero + the same queued /
						// generating icons as My Creations. Deactivate the carousel
						// stack so the previous member's image doesn't show through
						// the overlay; navigating back re-activates it.
						if (isGroupVideo && groupVideoPlaylistEnabled) {
							// Keep the playlist player mounted; just hide it.
							imageWrapper?.classList.remove('group-video-playlist-active');
						} else {
							teardownGroupHeroVideoPlayer();
						}
						clearGroupMemberAudio();
						for (const img of groupHeroImageBySourceId.values()) {
							img.classList.remove('is-active');
						}
						if (sourceTimedOut && imageWrapper) imageWrapper.dataset.heroTimeout = '1';
						showHeroLoadingPlaceholder();
						const live = creationDetailGroupMemberLiveState.get(Number(source.id));
						mountHeroGpuWait(live?.status || source.status, live?.meta || source.meta, { timedOut: sourceTimedOut, key: `id:${source.id}` });
						imageWrapper?.classList.remove('image-error');
						markHeroReady({ state: live?.status || source.status || 'creating' });
					} else if (isGroupVideo && groupVideoPlaylistEnabled && source.videoUrl) {
						clearGroupMemberAudio();
						// Restore the playlist if a waiting member hid it.
						imageWrapper?.classList.add('group-video-playlist-active');
						imageWrapper?.classList.remove('image-loading');
						const idx = orderedSourceIds.indexOf(Number(source.id));
						if (idx >= 0 && creationDetailHeroVideoPlayer) {
							void creationDetailHeroVideoPlayer.goToIndex(idx, { autoplay: true });
						}
					} else if (!isGroupVideo && source.videoUrl) {
						clearGroupMemberAudio();
						teardownGroupHeroVideoPlayer();
						imageWrapper?.classList.add('image-loading', 'hero-video-pending');
						const memberPoster = detailHeroStillUrl({
							id: creation.id,
							video_url: source.videoUrl,
							media_type: source.mediaType,
							meta: source.meta,
							url: source.filePath,
							thumbnail_url: source.thumbnailUrl,
						});
						if (memberPoster && isDisplayableImageUrl(memberPoster)) {
							showHeroImage(memberPoster);
							setHeroBackgroundUrl(memberPoster);
						}
						void mountHeroVideoPlaybackEarly([source], source.id, {
							posterUrl: typeof memberPoster === 'string' ? memberPoster : '',
							onFirstReveal: () => markHeroReady({ state: 'group-member-video' }),
						});
					} else if (source.mediaType === 'audio') {
						teardownGroupHeroVideoPlayer();
						clearGroupMemberAudio();
						const memberCreation = {
							id: source.id,
							title: source.rawTitle || source.title,
							audio_url: source.audioUrl || '',
							url: source.filePath || '',
							media_type: 'audio',
							meta: source.meta,
						};
						const useWaveform =
							typeof creationNeedsAudioWaveformCover === 'function' &&
							creationNeedsAudioWaveformCover({ ...memberCreation, meta: source.meta });
						if (useWaveform && imageWrapper && typeof mountAudioCoverWaveform === 'function') {
							clearHeroImage();
							mountAudioCoverWaveform(imageWrapper);
						} else if (source.filePath) {
							showHeroImage(source.filePath);
						}
						mountCreationDetailAudioPlayer(imageWrapper, memberCreation, source.meta);
						markHeroReady({ state: 'group-member-audio' });
					} else if (source.filePath) {
						teardownGroupHeroVideoPlayer();
						clearGroupMemberAudio();
						if (!groupCarouselEnabled || !setGroupHeroCarouselActive(source.id)) {
							showHeroImage(source.filePath);
						}
					}
				}
			}

			function stepGroupSource(direction) {
				if (isGroupHeroBlurred(imageWrapper)) return;
				if (orderedSourceIds.length <= 1) return;
				const currentIndex = sourceIndexById.get(Number(selectedGroupSourceId)) ?? 0;
				const normalizedDirection = direction >= 0 ? 1 : -1;
				const nextIndex = (currentIndex + normalizedDirection + orderedSourceIds.length) % orderedSourceIds.length;
				const nextId = orderedSourceIds[nextIndex];
				setActiveGroupSource(nextId);
			}

			for (const btn of groupThumbButtons) {
				btn.addEventListener('click', (e) => {
					e.preventDefault();
					if (isGroupHeroBlurred(imageWrapper)) return;
					const sourceId = Number(btn.getAttribute('data-group-source-thumb'));
					if (!Number.isFinite(sourceId)) return;
					setActiveGroupSource(sourceId);
				});
			}
			const groupMoveLeftButtons = Array.from(detailContent.querySelectorAll('[data-group-move-left]'));
			function groupStripSlots() {
				const grid = detailContent.querySelector('.creation-detail-group-grid');
				if (!(grid instanceof HTMLElement)) return [];
				return [...grid.querySelectorAll(':scope > .creation-detail-group-slot')];
			}
			function applyGroupStripOrder(slots) {
				const grid = detailContent.querySelector('.creation-detail-group-grid');
				if (!(grid instanceof HTMLElement)) return;
				for (const slot of slots) grid.appendChild(slot);
			}
			function markGroupStripCover(sourceId) {
				for (const btn of detailContent.querySelectorAll('[data-group-source-thumb]')) {
					btn.classList.toggle('is-active', Number(btn.getAttribute('data-group-source-thumb')) === Number(sourceId));
				}
			}
			function setGroupMoveButtonsDisabled(disabled) {
				for (const button of detailContent.querySelectorAll('[data-group-move-left]')) {
					if (button instanceof HTMLButtonElement) button.disabled = disabled;
				}
			}
			for (const btn of groupMoveLeftButtons) {
				btn.addEventListener('click', async (e) => {
					e.preventDefault();
					e.stopPropagation();
					const sourceId = Number(btn.getAttribute('data-group-move-left'));
					if (!Number.isFinite(sourceId) || sourceId <= 0) return;
					const previous = groupStripSlots();
					const index = previous.findIndex((slot) => slot.querySelector(`[data-group-move-left="${sourceId}"]`));
					if (index <= 0) return;
					const next = previous.slice();
					[next[index - 1], next[index]] = [next[index], next[index - 1]];
					applyGroupStripOrder(next);
					if (index === 1) markGroupStripCover(sourceId);
					setGroupMoveButtonsDisabled(true);
					let saved = false;
					try {
						const res = await fetch(`/api/create/images/${creationId}/group-reorder`, {
							method: 'POST',
							credentials: 'include',
							headers: { 'content-type': 'application/json' },
							body: JSON.stringify({ source_id: sourceId })
						});
						const data = await res.json().catch(() => ({}));
						if (!res.ok) {
							throw new Error(data?.error || 'Failed to reorder group sources');
						}
						saved = true;
						await refreshAfterMutation('status-changed', { creationId });
					} catch (err) {
						if (!saved) {
							applyGroupStripOrder(previous);
							markGroupStripCover(currentCoverId);
							setGroupMoveButtonsDisabled(false);
						}
						alert(err?.message || 'Failed to reorder group sources');
					}
				});
			}
			if (hasGroupHeroNavigation && groupHeroPrevBtn instanceof HTMLButtonElement) {
				groupHeroPrevBtn.onclick = (e) => {
					e.preventDefault();
					stepGroupSource(-1);
				};
			}
			if (hasGroupHeroNavigation && groupHeroNextBtn instanceof HTMLButtonElement) {
				groupHeroNextBtn.onclick = (e) => {
					e.preventDefault();
					stepGroupSource(1);
				};
			}

			const groupHasVideoSources = isGroupVideo && groupSources.some(
				(source) => typeof source?.videoUrl === 'string' && source.videoUrl.trim()
			);
			if (groupHasVideoSources) {
				void (async () => {
					if (!isCurrentLoad()) return;
					const cover = groupSources[0];
					imageWrapper?.classList.remove('hero-video-revealed');
					imageWrapper?.classList.add('image-loading', 'hero-video-pending');
					const posterUrl = detailHeroStillUrl({
						id: creation.id,
						video_url: cover?.videoUrl,
						media_type: cover?.mediaType,
						meta: cover?.meta,
						url: cover?.filePath,
						thumbnail_url: cover?.thumbnailUrl,
					});
					if (posterUrl && isDisplayableImageUrl(posterUrl)) {
						showHeroImage(posterUrl);
						setHeroBackgroundUrl(posterUrl);
					}

					const mounted = await mountHeroVideoPlaybackEarly(groupSources, Number(cover.id), {
						posterUrl,
						onFirstReveal: () => markHeroReady({ state: 'group-video' }),
						onIndexChange: groupSources.length > 1
							? (index) => {
								const sourceId = orderedSourceIds[index];
								if (Number.isFinite(sourceId) && sourceId > 0) {
									setActiveGroupSource(sourceId, { updateMedia: false });
								}
							}
							: null,
					});
					groupVideoPlaylistEnabled = mounted;
					if (!isCurrentLoad()) return;
					if (!mounted) {
						perf.skipPart('groupHero', 'video-mount-failed');
						return;
					}
					perf.markReady('groupHero', { mode: 'video-playlist', sourceCount: groupSources.length });

					if (hasGroupHeroNavigation && groupHeroPrevBtn instanceof HTMLButtonElement && groupHeroNextBtn instanceof HTMLButtonElement) {
						groupHeroPrevBtn.hidden = false;
						groupHeroNextBtn.hidden = false;
						groupHeroPrevBtn.disabled = false;
						groupHeroNextBtn.disabled = false;
					}
				})();
			} else if (groupSources.length > 1) {
				void (async () => {
					if (!isCurrentLoad()) return;
					const cover = groupSources[0];
					const coverUrl = typeof cover?.filePath === 'string' ? cover.filePath.trim() : '';
					if (!coverUrl) {
						perf.skipPart('groupHero', 'no-cover-url');
						return;
					}
					const coverLoaded = await preloadHeroImageUrl(coverUrl);
					if (!isCurrentLoad()) return;
					if (!coverLoaded?.ok) {
						perf.skipPart('groupHero', 'cover-preload-failed');
						return;
					}

					const mounted = await perf.timeAsync('groupHero', 'mountCarousel', () =>
						mountGroupHeroCarousel(groupSources, Number(cover.id))
					);
					groupCarouselEnabled = mounted;
					if (!mounted) {
						perf.skipPart('groupHero', 'carousel-mount-failed');
						return;
					}
					perf.markReady('groupHero', { mode: 'image-carousel', sourceCount: groupSources.length });

					const remainingUrls = groupSources
						.slice(1)
						.map((source) => (typeof source?.filePath === 'string' ? source.filePath.trim() : ''))
						.filter(Boolean);
					if (remainingUrls.length > 0) {
						await Promise.allSettled(remainingUrls.map((url) => preloadHeroImageUrl(url)));
					}

					if (!isCurrentLoad()) return;
					if (hasGroupHeroNavigation && groupHeroPrevBtn instanceof HTMLButtonElement && groupHeroNextBtn instanceof HTMLButtonElement) {
						groupHeroPrevBtn.hidden = false;
						groupHeroNextBtn.hidden = false;
						groupHeroPrevBtn.disabled = false;
						groupHeroNextBtn.disabled = false;
					}
				})();
			} else if (typeof groupSources[0]?.filePath === 'string' && groupSources[0].filePath.trim()) {
				showHeroImage(groupSources[0].filePath.trim());
			}
			if (setCoverBtn instanceof HTMLButtonElement) {
				setCoverBtn.addEventListener('click', async () => {
					if (!Number.isFinite(selectedGroupSourceId) || selectedGroupSourceId <= 0) return;
					const previous = groupStripSlots();
					const slot = previous.find((item) => item.querySelector(`[data-group-source-thumb="${selectedGroupSourceId}"]`));
					const next = slot ? [slot, ...previous.filter((item) => item !== slot)] : previous;
					applyGroupStripOrder(next);
					markGroupStripCover(selectedGroupSourceId);
					setCoverBtn.disabled = true;
					let saved = false;
					try {
						const res = await fetch(`/api/create/images/${creationId}/group-cover`, {
							method: 'POST',
							credentials: 'include',
							headers: { 'content-type': 'application/json' },
							body: JSON.stringify({ source_id: selectedGroupSourceId })
						});
						const data = await res.json().catch(() => ({}));
						if (!res.ok) {
							throw new Error(data?.error || 'Failed to set cover');
						}
						saved = true;
						await refreshAfterMutation('status-changed', { creationId });
					} catch (err) {
						if (!saved) {
							applyGroupStripOrder(previous);
							markGroupStripCover(currentCoverId);
							syncSetCoverButton();
						}
						alert(err?.message || 'Failed to set cover');
					}
				});
			}
			const requestedSourceId = Number(new URLSearchParams(window.location.search).get('source_id'));
			const initialSourceId = sourceById.has(requestedSourceId) ? requestedSourceId : Number(groupSources[0].id);
			setActiveGroupSource(initialSourceId, { updateMedia: initialSourceId !== Number(groupSources[0].id) });
		} else {
			perf.skipPart('groupHero', isGroupCreation ? 'no-sources' : 'not-group');
		}

		const ungroupBtn = detailContent.querySelector('[data-ungroup-btn]');
		if (ungroupBtn instanceof HTMLButtonElement) {
			ungroupBtn.addEventListener('click', async () => {
				if (!window.confirm('Ungroup this creation and restore the original creations?')) return;
				ungroupBtn.disabled = true;
				try {
					const res = await fetch(`/api/create/images/${creationId}/ungroup`, {
						method: 'POST',
						credentials: 'include'
					});
					const data = await res.json().catch(() => ({}));
					if (!res.ok) {
						const msg = typeof data?.error === 'string' ? data.error : 'Failed to ungroup creation';
						alert(msg);
						ungroupBtn.disabled = false;
						return;
					}
					await refreshAfterMutation('ungrouped', {
						creationId,
						restoredCreationIds: Array.isArray(data?.restored_creation_ids) ? data.restored_creation_ids : [],
						skipContentRefresh: true
					});
					shellOut('/creations');
				} catch (err) {
					alert(err?.message || 'Failed to ungroup creation');
					ungroupBtn.disabled = false;
				}
			});
		}

		const commentsHost = detailContent.querySelector('[data-creation-comments-host]');
		if (commentsHost instanceof HTMLElement) {
			perf.expectReady('comments');
			const threadMod = await perf.timeAsync('comments', 'importModule', () =>
				Promise.resolve(creationCommentsThreadBundledMod)
			);
			let lastSyncedCommentCount = null;
			await perf.timeAsync('comments', 'mount', () =>
				threadMod.mountCreationCommentsThread(commentsHost, {
					createdImageId: creationId,
					initialCommentCount: (() => {
						if (Object.prototype.hasOwnProperty.call(commentsHost.dataset, 'seedCommentCount')) {
							const seedCount = Number(commentsHost.dataset.seedCommentCount);
							if (Number.isFinite(seedCount) && seedCount >= 0) return seedCount;
						}
						if (creation.comment_count != null && creation.comment_count !== '') {
							const apiCount = Number(creation.comment_count);
							if (Number.isFinite(apiCount) && apiCount >= 0) return apiCount;
						}
						return undefined;
					})(),
					viewer: {
						id: currentUserId,
						userName: viewerUserName,
						displayName: viewerDisplayName,
						avatarUrl: viewerAvatarUrl,
						plan: viewerPlan ? 'founder' : null,
						color: viewerColor,
						initial: viewerInitial,
					},
					isAdmin,
					autoScrollOnHash: true,
					onCommentCountChange: (count) => {
						const n = Number(count);
						if (!Number.isFinite(n)) return;
						if (n === lastSyncedCommentCount) return;
						lastSyncedCommentCount = n;
						announceCreationChange({
							creationId,
							reason: 'comment-changed',
							comment_count: n,
						});
					},
				})
			);
			perf.markReady('comments');
		} else {
			perf.skipPart('comments', isFailed ? 'failed' : 'not-published');
		}

		// Related section and transition recording: only when creation is published and not failed.
		if (isCurrentLoad() && creationDetailViewMounted && activeCreationDetailId === Number(creationId) && isPublished && !isFailed && !hideIdentifyActionChrome) {
			recordTransitionFromQuery(creationId);
			perf.expectReady('related');
			stopRelatedSection?.();
			stopRelatedSection = initRelatedSection(detailContent.parentElement, creationId, {
				onFirstBatchReady: (meta) => {
					if (meta?.fetchMs != null) {
						perf.recordStep('related', 'fetch', meta.fetchMs);
					}
					if (meta?.renderMs != null) {
						perf.recordStep('related', 'renderCards', meta.renderMs);
					}
					perf.markReady('related', meta || null);
				},
			});
		} else {
			perf.skipPart('related', hideIdentifyActionChrome ? 'challenge-pin' : 'not-published-or-failed');
		}

		if (isCurrentLoad() && !creationDetailUserHasScrolled()) {
			resetCreationDetailScroll();
		}

		void perf.waitAndLog();

	} catch (error) {
		console.error("Error loading creation detail:", error);
		releaseDetailHeroLayout(imageWrapper);
		detailContent.innerHTML = renderEmptyState({
			title: 'Unable to load creation',
			message: 'An error occurred while loading the creation.',
		});
	}
}

let currentCreationId = null;
let stopRelatedSection = null;
let lastCreationMeta = null;
let detailNsfwRevealed = false;

function detailNsfwAllowsClear() {
	return detailNsfwRevealed
		|| readNsfwPolicy().presentation === 'clear'
		|| document.body.classList.contains(nsfwBundledMod.NSFW_VIEW_BODY_CLASS);
}
let applyCreationDetailNsfwMedia = null;
let loadCreationSequence = 0;
let lastDetailLandscapeOwner = false;
let lastDetailLandscapeEligibility = { eligible: true };
/** Group detail: selected thumb / carousel source for mutate + queue. */
let lastDetailIsGroupCreation = false;
let lastGroupSelectedSourceId = null;
/** @type {Map<number, { id: number, filePath?: string, title?: string, meta?: object | null }>} */
let lastGroupSourcesById = new Map();

/**
 * Audio creations and videos without a stored clip cannot use Vynly sharing.
 * @returns {boolean}
 */
function isCurrentCreationUnsupportedForVynly() {
	const c = lastCreationMeta;
	if (!c || typeof c !== 'object') return false;
	let meta = c.meta;
	if (typeof meta === 'string') {
		try {
			meta = JSON.parse(meta);
		} catch {
			meta = null;
		}
	}
	if (meta && typeof meta === 'object') {
		if (meta.import && typeof meta.import === 'object') return false;
		if (meta.media_type === 'video') return !(meta.video && typeof meta.video === 'object');
		if (typeof meta.media_type === 'string' && meta.media_type === 'audio') return true;
	}
	const mediaType = typeof c.media_type === 'string' ? c.media_type : 'image';
	return mediaType === 'audio' || (mediaType === 'video' && !(meta?.video && typeof meta.video === 'object'));
}

function paintCreationDetailFromSeed(seed, detailContent, imageEl, chromeHtmlFromSeed, applyHeroAspect) {
	if (!seed || typeof seed !== 'object') return false;
	const imgUrl = detailHeroStillUrl(seed);
	const wrap = imageEl instanceof HTMLImageElement ? imageEl.closest?.('.creation-detail-image-wrapper') : null;
	const seedNsfw = itemIsNsfw(seed);
	const seedClear = seedNsfw && detailNsfwAllowsClear();
	const src = nsfwMediaUrl(imgUrl, seed, { revealed: seedClear, sourceVariant: 'original' });
	if (wrap instanceof HTMLElement) {
		wrap.classList.toggle('nsfw', seedNsfw);
		wrap.classList.toggle('nsfw-revealed', seedClear);
		wrap.classList.toggle('nsfw-server-blur', seedNsfw && !seedClear);
	}
	if (wrap instanceof HTMLElement && typeof applyHeroAspect === 'function') {
		applyInitialDetailHeroLayout(wrap, seed);
	}
	if (imageEl instanceof HTMLImageElement && src && isDisplayableImageUrl(src)) {
		const current = String(imageEl.getAttribute('src') || '').trim();
		const same = Boolean(current) && current === src;
		const decoded = same && imageEl.complete && imageEl.naturalWidth > 0;
		if (!decoded) imageEl.classList.add('is-hero-concealed');
		imageEl.alt = '';
		if (!same) imageEl.src = src;
		const markHeroSettled = () => {
			if (!(wrap instanceof HTMLElement)) return;
			if (wrap.dataset.heroLayoutKnown !== '1' && imageEl.naturalWidth > 0) {
				applyInitialDetailHeroLayout(wrap, { width: imageEl.naturalWidth, height: imageEl.naturalHeight });
			}
			if (imageEl.complete && imageEl.naturalWidth > 0) {
				wrap.classList.remove('hero-aspect-pending', 'image-loading');
				imageEl.classList.remove('is-hero-concealed');
				delete wrap.dataset.heroResolving;
			}
		};
		if (wrap instanceof HTMLElement) {
			wrap.classList.add('hero-aspect-pending');
			if (!decoded) wrap.dataset.heroResolving = '1';
		}
		if (decoded) {
			markHeroSettled();
		} else {
			imageEl.addEventListener('load', markHeroSettled, { once: true });
			imageEl.addEventListener('error', () => {
				imageEl.classList.add('is-hero-concealed');
			}, { once: true });
		}
	} else if (wrap instanceof HTMLElement) {
		wrap.classList.add('image-loading', 'hero-aspect-pending');
	}
	if (detailContent instanceof HTMLElement) {
		const chrome = typeof chromeHtmlFromSeed === 'function' ? chromeHtmlFromSeed(seed) : '';
		if (chrome) {
			detailContent.innerHTML = chrome;
			detailContent.dataset.creationSeedPainted = '1';
			const showComments = Boolean(detailContent.querySelector('[data-creation-comments-host]'));
			detailContent.dataset.creationShowComments = showComments ? '1' : '0';
			const published = seed.published === true || seed.published === 1 || seed.published === '1';
			const unpublished = seed.published === false || seed.published === 0 || seed.published === '0';
			if (unpublished) detailContent.dataset.creationPublished = '0';
			else if (published) detailContent.dataset.creationPublished = '1';
			else delete detailContent.dataset.creationPublished;
		}
	}
	notifyCreationDetailEmbedReady();
	return true;
}

async function checkAndLoadCreation() {
	const creationId = getCreationId();
	if (creationId && creationId !== currentCreationId) {
		detailNsfwRevealed = false;
		const nextLoadToken = loadCreationSequence + 1;
		beginCreationDetailScrollEngagement(nextLoadToken, { resetUserScrolled: true });
		resetCreationDetailScroll({ force: true });
		const detailContent = document.querySelector('[data-detail-content]');
		const imageEl = document.querySelector('[data-image]');
		let paintedSeed = false;
		if (activeCreationDetailSeed && Number(activeCreationDetailSeed.id) === Number(creationId)) {
			paintedSeed = paintCreationDetailFromSeed(
				activeCreationDetailSeed,
				detailContent,
				imageEl,
				creationDetailSeedBundledMod.creationDetailChromeHtmlFromSeed,
				aspectRatioBundledMod.applyHeroAspectLayoutToElement
			);
		}
		try {
			const seedMod = creationDetailSeedBundledMod;
			const aspectMod = aspectRatioBundledMod;
			const cachedSeed = seedMod.readCreationDetailSeed(creationId);
			const seed = seedMod.withDecodedParentImage(
				activeCreationDetailSeed
					? seedMod.mergeCreationDetailSeeds(activeCreationDetailSeed, cachedSeed)
					: cachedSeed ? { ...cachedSeed, viewer_liked: undefined } : null,
				cachedSeed
			);
			if (seed) {
				paintedSeed = paintCreationDetailFromSeed(
					seed,
					detailContent,
					imageEl,
					seedMod.creationDetailChromeHtmlFromSeed,
					aspectMod.applyHeroAspectLayoutToElement
				);
				if (paintedSeed && typeof seedMod.bindCreationDetailDescriptionCollapse === 'function') {
					seedMod.bindCreationDetailDescriptionCollapse(detailContent);
				}
			}
		} catch {
			// ignore
		}
		if (!paintedSeed) {
			showCreationDetailContentSkeleton(detailContent);
			prepareCreationDetailHeroForLoad(imageEl, imageEl?.closest?.('.creation-detail-image-wrapper'), {
				resetMedia: currentCreationId != null
			});
		}
	}
	if (creationId && creationId !== currentCreationId) {
		currentCreationId = creationId;
		await loadCreation();
	} else if (!creationId && currentCreationId !== null) {
		// If we're no longer on a creation detail page, reset
		// console.log('No longer on creation detail page');
		currentCreationId = null;
		navigateToCurrentUrlIfLeftCreationDetail();
	}
}

async function bootCreationDetailPage() {
	bindCreationDetailHeroPlaybackPagehide();
	bindCreationDetailEmbedStopPlaybackFromParent();
	await checkAndLoadCreation();
}

let creationDetailViewMounted = false;

/**
 * Naive SPA adaptation of the legacy creation-detail page.
 * The full legacy fragment is mounted first; the existing page runtime then boots
 * against the document as it did when this was a standalone page.
 */
export function renderCreationDetailView({ outlet, creationId, initialSeed = null, onNavigate, createProvider, setTitle = () => {} } = {}) {
	if (!(outlet instanceof HTMLElement)) return { destroy() {} };
	const id = Number(creationId);
	if (!Number.isFinite(id) || id <= 0) return { destroy() {} };
	const listenerController = new AbortController();
	creationDetailViewMounted = true;
	activeCreationDetailId = id;
	const mappedSeed = initialSeed && Number(initialSeed.created_image_id ?? initialSeed.id) === id
		? creationDetailSeedBundledMod.feedItemToCreationDetailSeed(initialSeed)
		: null;
	activeCreationDetailSeed = mappedSeed
		? creationDetailSeedBundledMod.applyCreatorStripCacheToSeed({
			...initialSeed,
			...mappedSeed,
			id,
			viewer_user_id: initialSeed.viewer_user_id ?? mappedSeed.viewer_user_id,
			viewer_role: typeof initialSeed.viewer_role === 'string' ? initialSeed.viewer_role : mappedSeed.viewer_role,
		}) : null;
	activeCreationDetailNavigate = onNavigate || null;
	registerCreationDetailRefreshHandler(() => loadCreation());
	activeCreateProvider = createProvider || null;
	document.body.classList.add('creation-detail-page');
	outlet.innerHTML = template;
	bindAudioCoverModal();
	outlet.querySelector('main')?.classList.add('creation-detail-layout-pending');
	applyInitialDetailHeroLayout(outlet.querySelector('.creation-detail-image-wrapper'), activeCreationDetailSeed);
	outlet.querySelector('.creation-detail-image-wrapper')?.insertAdjacentHTML('beforeend',
		`<span class="creation-detail-nsfw-badge" role="img" aria-label="NSFW">${iconMarkup('eyeHidden')}</span>`);
	const stopGroupNavigation = watchGroupNavigation(outlet.querySelector('.creation-detail-image-wrapper'));
	nsfwBundledMod.bindNsfwClicks(outlet, { signal: listenerController.signal });
	setTitle('Creation · parascene');
	for (const [type, listener, options] of creationDetailDocumentListeners) {
		document.addEventListener(type, listener, { ...(typeof options === 'object' ? options : {}), signal: listenerController.signal });
	}
	const backgroundReady = bootCreationDetailPage().catch((error) => {
		if (!creationDetailViewMounted || activeCreationDetailId !== id) return;
		releaseDetailHeroLayout(outlet.querySelector('.creation-detail-image-wrapper'));
		console.error('[creation-detail] view boot failed', error);
	});
	return {
		backgroundReady,
		hasOpenEscapeTarget: creationDetailPageHasOpenEscapeTarget,
		destroy() {
			loadCreationSequence += 1;
			releaseCreationDetailMoreMenu();
			stopCreationDetailHeroPlayback();
			listenerController.abort();
			stopGroupNavigation();
		stopRelatedSection?.();
		stopRelatedSection = null;
		stopCreationDetailInFlightPoll();
		stopCreationDetailGroupMemberPoll();
		clearCreationDetailSunoPlayer(outlet.querySelector('.creation-detail-image-wrapper'));
		outlet.querySelectorAll('video, audio').forEach((media) => {
			try { media.pause(); } catch { /* already stopped */ }
			media.removeAttribute('src');
			try { media.load(); } catch { /* ignore */ }
		});
		creationDetailViewMounted = false;
  activeCreateProvider = null;
		activeCreationDetailId = null;
		activeCreationDetailSeed = null;
		activeCreationDetailNavigate = null;
		registerCreationDetailRefreshHandler(null);
		detailNsfwRevealed = false;
		applyCreationDetailNsfwMedia = null;
		currentCreationId = null;
		document.body.classList.remove('creation-detail-page');
		outlet.replaceChildren();
		},
	};
}

addCreationDetailDocumentListener('creation-video-placeholder-updated', (event) => {
	const detail = event?.detail || {};
	const updatedId = Number(detail.creationId);
	const pageId = Number(getCreationId());
	if (!Number.isFinite(updatedId) || !Number.isFinite(pageId) || updatedId !== pageId) return;
	void refreshAfterMutation('status-changed', { creationId: pageId });
});

addCreationDetailDocumentListener('creation-detail:mutation', (event) => {
	const detail = event?.detail || {};
	if (detail.source !== 'publish-modal') return;
	const updatedId = Number(detail.creationId);
	const pageId = Number(getCreationId());
	if (!Number.isFinite(updatedId) || !Number.isFinite(pageId) || updatedId !== pageId) return;
	void loadCreation();
});

// Open modal when publish button is clicked
addCreationDetailDocumentListener('click', (e) => {
	const publishBtn = e.target.closest('[data-publish-btn]');
	if (publishBtn && !publishBtn.disabled) {
		e.preventDefault();
		const step = pendingOriginStep();
		if (step) {
			document.dispatchEvent(new CustomEvent('origin-story-open', { detail: { step } }));
			return;
		}
		const creationId = getCreationId();
		document.dispatchEvent(new CustomEvent('open-publish-modal', {
			detail: { creationId }
		}));
	}
});

// Delete button handler
addCreationDetailDocumentListener('click', (e) => {
	const deleteBtn = e.target.closest('[data-delete-btn]');
	if (deleteBtn && !deleteBtn.disabled) {
		e.preventDefault();
		handleDelete();
	}
});

// Edit button handler
addCreationDetailDocumentListener('click', (e) => {
	const editBtn = e.target.closest('[data-edit-btn]');
	if (editBtn && !editBtn.disabled) {
		e.preventDefault();
		const creationId = getCreationId();
		document.dispatchEvent(new CustomEvent('open-edit-modal', {
			detail: { creationId }
		}));
	}
});

// Un-publish button handler
addCreationDetailDocumentListener('click', (e) => {
	const unpublishBtn = e.target.closest('[data-unpublish-btn]');
	if (unpublishBtn && !unpublishBtn.disabled) {
		e.preventDefault();
		handleUnpublish();
	}
});

// Check again: peek Blue for a timed-out creation (not a new generate).
addCreationDetailDocumentListener('click', (e) => {
	const checkBtn = e.target.closest('[data-check-again-btn]');
	if (checkBtn && !checkBtn.disabled) {
		e.preventDefault();
		handleCheckAgain();
	}
});

// Retry button handler
addCreationDetailDocumentListener('click', (e) => {
	const retryBtn = e.target.closest('[data-retry-btn]');
	if (retryBtn && !retryBtn.disabled) {
		e.preventDefault();
		handleRetry();
	}
});

// Mutate button handler
addCreationDetailDocumentListener('click', (e) => {
	const mutateBtn = e.target.closest('[data-mutate-btn]');
	if (mutateBtn && !mutateBtn.disabled) {
		e.preventDefault();
		void (async () => {
			if (lastDetailIsGroupCreation) {
				const target = getGroupActionTarget();
				if (!target) {
					alert('Select a source image in the group first.');
					return;
				}
				const groupId = getCreationId();
				if (!groupId || !Number.isFinite(Number(groupId))) return;
				await writeMutateSeedFromOpenDetail({
					sourceId: target.sourceId,
					imageUrl: target.imageUrl,
				});
				if (!advancedCreatePaneEnabled()) {
					shellOut(`/creations/${groupId}/mutate?source_id=${encodeURIComponent(String(target.sourceId))}`);
					return;
				}
				const published = lastCreationMeta?.published === true || lastCreationMeta?.published === 1;
				const source = lastGroupSourcesById.get(target.sourceId);
				const meta = source?.meta && typeof source.meta === 'object' ? source.meta : lastCreationMeta?.meta;
				await openDetailCreationInPane({
					meta,
					output: source?.mediaType === 'video' ? 'video' : source?.mediaType === 'audio' ? 'audio' : 'image',
					image: target.imageUrl,
					sourceId: target.sourceId,
					groupId: Number(groupId) > 0 ? Number(groupId) : null,
					published,
				});
				return;
			}
			const creationId = getCreationId();
			if (!creationId) return;
			await writeMutateSeedFromOpenDetail();
			if (!advancedCreatePaneEnabled()) {
				shellOut(`/creations/${creationId}/mutate`);
				return;
			}
			const image = normalizeImageUrlForQueue(lastCreationMeta?.url);
			const published = lastCreationMeta?.published === true || lastCreationMeta?.published === 1;
			await openDetailCreationInPane({
				meta: lastCreationMeta?.meta,
				output: creationOutput(lastCreationMeta, lastCreationMeta?.meta),
				image,
				sourceId: Number(creationId),
				groupId: null,
				published,
			});
		})();
	}
});

// Share button handler — prefetch Vynly status so the share modal can show the Vynly row before it opens.
addCreationDetailDocumentListener('click', async (e) => {
	const shareBtn = e.target.closest('[data-share-btn]');
	if (shareBtn && !shareBtn.disabled) {
		e.preventDefault();
		const creationId = getCreationId();
		if (!creationId) return;
		const vynlyVideo = lastCreationMeta?.media_type === 'video' || lastCreationMeta?.meta?.media_type === 'video';
		const imageExportEligible = shareBtn.dataset.imageExportEligible === '1';
		const creationMeta =
			lastCreationMeta?.meta && typeof lastCreationMeta.meta === 'object' ? lastCreationMeta.meta : null;
		const isGroupCreation = creationMeta?.group?.kind === 'group_creations';
		const vynlyGroupImages = isGroupCreation && !vynlyVideo && lastCreationMeta?.media_type !== 'audio';
		const vynlyShareEligible = isGroupCreation ? vynlyGroupImages : !isCurrentCreationUnsupportedForVynly();
		let vynlyConfigured = false;
		if (vynlyShareEligible) {
			try {
				const res = await fetch('/api/vynly/status', { credentials: 'include' });
				if (res.ok) {
					const data = await res.json().catch(() => null);
					vynlyConfigured = Boolean(data?.configured);
				}
			} catch {
				// leave false
			}
		}
		document.dispatchEvent(new CustomEvent('open-share-modal', {
			detail: {
				creationId,
				vynlyShareEligible,
				vynlyVideo,
				vynlyGroupImages,
				vynlyConfigured,
				imageExportEligible,
				isGroupCreation
			}
		}));
	}
});

function defaultAudioCoverPrompt(creation) {
	const title = typeof creation?.title === 'string' ? creation.title.trim() : '';
	const meta = creation?.meta && typeof creation.meta === 'object' ? creation.meta : {};
	const args = meta.args && typeof meta.args === 'object' ? meta.args : {};
	const prompt = typeof args.prompt === 'string' ? args.prompt.trim() : '';
	const importTitle = typeof meta.import?.title === 'string' ? meta.import.title.trim() : '';
	const base = title || importTitle || prompt || 'abstract atmospheric music';
	return `${base}. Square album cover, atmospheric, no text, no letters, no watermark.`;
}

function setAudioCoverError(message) {
	const errorEl = document.querySelector('[data-audio-cover-error]');
	if (!(errorEl instanceof HTMLElement)) return;
	const text = typeof message === 'string' ? message.trim() : '';
	errorEl.textContent = text;
	errorEl.hidden = !text;
}

let audioCoverBusy = false;
let audioCoverGenerateAvailable = false;
let audioCoverCostToken = 0;

function audioCoverModalEl() {
	const modal = document.querySelector('[data-audio-cover-modal]');
	return modal instanceof HTMLDialogElement ? modal : null;
}

function syncAudioCoverIdleControls(modal) {
	if (!(modal instanceof HTMLElement)) return;
	syncAudioCoverUrlSubmit(modal);
	syncAudioCoverResetButton(modal);
	modal.querySelectorAll('[data-audio-cover-tab], [data-audio-cover-pick], [data-audio-cover-url], [data-audio-cover-prompt], [data-audio-cover-file]').forEach((el) => {
		if (el instanceof HTMLButtonElement || el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
			el.disabled = false;
		}
	});
	const generateBtn = modal.querySelector('[data-audio-cover-generate]');
	if (generateBtn instanceof HTMLButtonElement) generateBtn.disabled = !audioCoverGenerateAvailable;
	const resetBtn = modal.querySelector('[data-audio-cover-reset]');
	if (resetBtn instanceof HTMLButtonElement && !resetBtn.hidden) resetBtn.disabled = false;
}

function setAudioCoverBusy(activeSelector) {
	const busy = Boolean(activeSelector);
	audioCoverBusy = busy;
	const modal = audioCoverModalEl();
	if (!modal) return;
	modal.classList.toggle('is-busy', busy);
	modal.setAttribute('aria-busy', busy ? 'true' : 'false');
	modal.querySelectorAll('button, input, textarea').forEach((el) => {
		if (!(el instanceof HTMLButtonElement || el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) return;
		el.classList.remove('is-loading');
		el.removeAttribute('aria-busy');
		if (el.matches('[data-audio-cover-close]')) {
			el.disabled = busy;
			return;
		}
		if (!busy) return;
		el.disabled = true;
		if (activeSelector && el.matches(activeSelector)) {
			el.classList.add('is-loading');
			el.setAttribute('aria-busy', 'true');
		}
	});
	if (!busy) syncAudioCoverIdleControls(modal);
}

function isAudioCoverSourceValue(value) {
	const raw = typeof value === 'string' ? value.trim() : '';
	if (!raw) return false;
	if (/^\d+$/.test(raw) && Number(raw) > 0) return true;
	if (/\/creations\/\d+/.test(raw)) return true;
	try {
		const parsed = new URL(raw);
		return parsed.protocol === 'http:' || parsed.protocol === 'https:';
	} catch {
		return false;
	}
}

function syncAudioCoverUrlSubmit(modal) {
	const input = modal?.querySelector('[data-audio-cover-url]');
	const submit = modal?.querySelector('[data-audio-cover-url-submit]');
	const hint = modal?.querySelector('[data-audio-cover-url-hint]');
	if (!(input instanceof HTMLInputElement) || !(submit instanceof HTMLButtonElement)) return;
	const raw = input.value.trim();
	const hasText = raw.length > 0;
	const valid = isAudioCoverSourceValue(raw);
	submit.hidden = !hasText;
	submit.disabled = !valid;
	if (hint instanceof HTMLElement) hint.classList.toggle('is-visible', hasText && !valid);
}

function openAudioCoverModal() {
	if (audioCoverBusy) return;
	const modal = audioCoverModalEl();
	if (!modal) return;
	const promptEl = modal.querySelector('[data-audio-cover-prompt]');
	const costEl = modal.querySelector('[data-audio-cover-cost]');
	const urlEl = modal.querySelector('[data-audio-cover-url]');
	if (promptEl) promptEl.value = defaultAudioCoverPrompt(lastCreationMeta);
	if (costEl) costEl.textContent = '';
	if (urlEl instanceof HTMLInputElement) urlEl.value = '';
	audioCoverGenerateAvailable = false;
	setAudioCoverError('');
	setAudioCoverTab('upload');
	syncAudioCoverIdleControls(modal);
	void refreshAudioCoverCost();
	if (typeof modal.showModal === 'function' && !modal.open) modal.showModal();
	queueMicrotask(() => urlEl?.focus?.());
}

function canResetCurrentAudioCover() {
	const meta = lastCreationMeta?.meta && typeof lastCreationMeta.meta === 'object' ? lastCreationMeta.meta : {};
	const source = typeof meta.cover_source === 'string' ? meta.cover_source.trim() : '';
	if (source === 'upload' || source === 'generate') return true;
	return Boolean(meta.cover_original?.file_path);
}

function syncAudioCoverResetButton(modal) {
	const resetBtn = modal?.querySelector('[data-audio-cover-reset]');
	if (!(resetBtn instanceof HTMLElement)) return;
	resetBtn.hidden = !canResetCurrentAudioCover();
}

function setAudioCoverTab(tab) {
	const modal = document.querySelector('[data-audio-cover-modal]');
	if (!modal) return;
	modal.querySelectorAll('[data-audio-cover-tab]').forEach((btn) => {
		const on = btn.getAttribute('data-audio-cover-tab') === tab;
		btn.classList.toggle('is-active', on);
		btn.setAttribute('aria-selected', on ? 'true' : 'false');
	});
	modal.querySelectorAll('[data-audio-cover-panel]').forEach((panel) => {
		panel.classList.toggle('is-active', panel.getAttribute('data-audio-cover-panel') === tab);
	});
}

async function refreshAudioCoverCost() {
	const modal = audioCoverModalEl();
	const costEl = modal?.querySelector('[data-audio-cover-cost]');
	const creationId = getCreationId();
	const token = ++audioCoverCostToken;
	if (!costEl || !creationId) return;
	audioCoverGenerateAvailable = false;
	if (!audioCoverBusy) {
		const generateBtn = modal.querySelector('[data-audio-cover-generate]');
		if (generateBtn instanceof HTMLButtonElement) generateBtn.disabled = true;
	}
	costEl.textContent = 'Checking cost…';
	try {
		const prompt = modal.querySelector('[data-audio-cover-prompt]')?.value || '';
		const res = await fetch(`/api/create/images/${encodeURIComponent(creationId)}/cover/query`, {
			method: 'POST',
			credentials: 'include',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ prompt }),
		});
		const data = await res.json().catch(() => ({}));
		if (token !== audioCoverCostToken) return;
		if (!res.ok || data?.supported === false) {
			audioCoverGenerateAvailable = false;
			costEl.textContent = data?.message || data?.error || 'Generate is not available right now.';
			return;
		}
		audioCoverGenerateAvailable = true;
		const credits = Number(data.credits);
		const amount = Number.isFinite(credits) ? credits : 0;
		costEl.textContent = `This uses ${amount} credit${amount === 1 ? '' : 's'}.`;
	} catch {
		if (token !== audioCoverCostToken) return;
		audioCoverGenerateAvailable = false;
		costEl.textContent = 'Could not check generate cost.';
	} finally {
		if (token === audioCoverCostToken && !audioCoverBusy && modal) syncAudioCoverIdleControls(modal);
	}
}

async function uploadAudioCoverFile(file) {
	const creationId = getCreationId();
	if (audioCoverBusy || !creationId || !file) return;
	if (!(file instanceof File) || (file.type && !file.type.startsWith('image/'))) {
		setAudioCoverError('Choose an image file.');
		return;
	}
	setAudioCoverError('');
	setAudioCoverBusy('[data-audio-cover-pick]');
	try {
		const formData = new FormData();
		formData.append('image', file);
		const res = await fetch(`/api/create/images/${encodeURIComponent(creationId)}/cover`, {
			method: 'POST',
			credentials: 'include',
			body: formData,
		});
		const data = await res.json().catch(() => ({}));
		if (!res.ok) throw new Error(data?.message || data?.error || 'Could not update cover');
		audioCoverModalEl()?.close?.();
		if (typeof showToast === 'function') showToast('Cover updated');
		await refreshAfterMutation('status-changed', { creationId });
	} catch (err) {
		setAudioCoverError(err?.message || 'Could not update cover');
	} finally {
		setAudioCoverBusy(null);
	}
}

async function applyAudioCoverFromUrl(rawUrl) {
	const creationId = getCreationId();
	const url = typeof rawUrl === 'string' ? rawUrl.trim() : '';
	if (audioCoverBusy || !creationId || !url || !isAudioCoverSourceValue(url)) return;
	const modal = audioCoverModalEl();
	setAudioCoverError('');
	setAudioCoverBusy('[data-audio-cover-url-submit]');
	try {
		const res = await fetch(`/api/create/images/${encodeURIComponent(creationId)}/cover`, {
			method: 'POST',
			credentials: 'include',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ mode: 'url', url }),
		});
		const data = await res.json().catch(() => ({}));
		if (!res.ok) throw new Error(data?.message || data?.error || 'Could not update cover');
		modal?.close?.();
		if (typeof showToast === 'function') showToast('Cover updated');
		await refreshAfterMutation('status-changed', { creationId });
	} catch (err) {
		setAudioCoverError(err?.message || 'Could not update cover');
	} finally {
		setAudioCoverBusy(null);
	}
}

async function generateAudioCover() {
	const modal = audioCoverModalEl();
	const creationId = getCreationId();
	if (audioCoverBusy || !creationId || !audioCoverGenerateAvailable) return;
	setAudioCoverError('');
	setAudioCoverBusy('[data-audio-cover-generate]');
	try {
		const prompt = modal?.querySelector('[data-audio-cover-prompt]')?.value || '';
		const res = await fetch(`/api/create/images/${encodeURIComponent(creationId)}/cover`, {
			method: 'POST',
			credentials: 'include',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ mode: 'generate', prompt }),
		});
		const data = await res.json().catch(() => ({}));
		if (!res.ok) throw new Error(data?.message || data?.error || 'Could not generate cover');
		await waitForAudioCoverJob(creationId);
		modal?.close?.();
		if (typeof showToast === 'function') showToast('Cover updated');
		await refreshAfterMutation('status-changed', { creationId });
	} catch (err) {
		setAudioCoverError(err?.message || 'Could not generate cover');
	} finally {
		setAudioCoverBusy(null);
	}
}

async function waitForAudioCoverJob(creationId) {
	const started = Date.now();
	while (Date.now() - started < 120000) {
		const res = await fetch(`/api/create/images/${encodeURIComponent(creationId)}`, { credentials: 'include' });
		const data = await res.json().catch(() => ({}));
		if (!res.ok) throw new Error(data?.message || data?.error || 'Could not check cover generation');
		const status = data?.meta?.cover_generate?.status;
		if (status === 'error') throw new Error(data.meta.cover_generate.message || 'Cover generation failed');
		if (status !== 'loading') return;
		await new Promise((resolve) => setTimeout(resolve, 2000));
	}
	throw new Error('Cover generation is taking longer than expected. Refresh in a moment.');
}

function bindAudioCoverModal() {
	const modal = document.querySelector('[data-audio-cover-modal]');
	if (!(modal instanceof HTMLDialogElement) || modal.dataset.bound === '1') return;
	modal.dataset.bound = '1';
	modal.addEventListener('cancel', (event) => {
		if (audioCoverBusy) event.preventDefault();
	});
	modal.querySelector('[data-audio-cover-close]')?.addEventListener('click', () => {
		if (audioCoverBusy) return;
		modal.close();
	});
	modal.querySelectorAll('[data-audio-cover-tab]').forEach((btn) => {
		btn.addEventListener('click', () => {
			if (audioCoverBusy) return;
			setAudioCoverTab(btn.getAttribute('data-audio-cover-tab'));
		});
	});
	const fileInput = modal.querySelector('[data-audio-cover-file]');
	const urlInput = modal.querySelector('[data-audio-cover-url]');
	const urlSubmit = modal.querySelector('[data-audio-cover-url-submit]');
	modal.querySelector('[data-audio-cover-pick]')?.addEventListener('click', () => {
		if (audioCoverBusy) return;
		fileInput?.click();
	});
	fileInput?.addEventListener('change', () => {
		const file = fileInput.files?.[0];
		fileInput.value = '';
		if (!file) return;
		void uploadAudioCoverFile(file);
	});
	urlInput?.addEventListener('input', () => {
		setAudioCoverError('');
		syncAudioCoverUrlSubmit(modal);
	});
	urlInput?.addEventListener('paste', (e) => {
		if (audioCoverBusy) {
			e.preventDefault();
			return;
		}
		const items = e.clipboardData?.items;
		if (items) {
			for (const item of items) {
				if (!item.type.startsWith('image/')) continue;
				e.preventDefault();
				const file = item.getAsFile();
				if (!file) return;
				void uploadAudioCoverFile(file);
				return;
			}
		}
		const text = e.clipboardData?.getData?.('text/plain');
		const next = typeof text === 'string' ? text.trim() : '';
		if (next) {
			e.preventDefault();
			urlInput.value = next;
			syncAudioCoverUrlSubmit(modal);
		}
	});
	urlInput?.addEventListener('keydown', (e) => {
		if (e.key !== 'Enter') return;
		const v = (urlInput.value || '').trim();
		if (!isAudioCoverSourceValue(v)) return;
		e.preventDefault();
		void applyAudioCoverFromUrl(v);
	});
	urlSubmit?.addEventListener('click', () => {
		const v = (urlInput?.value || '').trim();
		if (!isAudioCoverSourceValue(v)) return;
		void applyAudioCoverFromUrl(v);
	});
	modal.querySelector('[data-audio-cover-generate]')?.addEventListener('click', () => {
		void generateAudioCover();
	});
	modal.querySelector('[data-audio-cover-reset]')?.addEventListener('click', () => {
		void resetAudioCover();
	});
}

async function resetAudioCover() {
	const creationId = getCreationId();
	const modal = audioCoverModalEl();
	if (audioCoverBusy || !creationId) return;
	setAudioCoverError('');
	setAudioCoverBusy('[data-audio-cover-reset]');
	try {
		const res = await fetch(`/api/create/images/${encodeURIComponent(creationId)}/cover`, {
			method: 'POST',
			credentials: 'include',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ mode: 'reset' }),
		});
		const data = await res.json().catch(() => ({}));
		if (!res.ok) throw new Error(data?.message || data?.error || 'Could not restore cover');
		modal?.close?.();
		if (typeof showToast === 'function') showToast('Original cover restored');
		await refreshAfterMutation('status-changed', { creationId });
	} catch (err) {
		setAudioCoverError(err?.message || 'Could not restore cover');
	} finally {
		setAudioCoverBusy(null);
	}
}

bindAudioCoverModal();

// Landscape: single modal — opens with placeholder or image; cost query only when user clicks Generate/Re-generate
const landscapeModal = document.querySelector('[data-landscape-modal]');
const landscapeGeneratePrompt = document.querySelector('[data-landscape-generate-prompt]');
const landscapePlaceholder = document.querySelector('[data-landscape-placeholder]');
const landscapePlaceholderSpinner = document.querySelector('[data-landscape-placeholder-spinner]');
const landscapeImage = document.querySelector('[data-landscape-image]');
const landscapeErrorEl = document.querySelector('[data-landscape-error]');
const landscapeCostDialog = document.querySelector('[data-landscape-cost-dialog]');
const landscapeCostDialogMessage = document.querySelector('[data-landscape-cost-dialog-message]');
const landscapeCostCancel = document.querySelector('[data-landscape-cost-cancel]');
const landscapeCostContinue = document.querySelector('[data-landscape-cost-continue]');
const landscapePrimaryBtn = document.querySelector('[data-landscape-primary-btn]');
const landscapePrimaryBtnText = landscapePrimaryBtn?.querySelector?.('[data-landscape-btn-text]') ?? null;
const landscapeRemoveBtn = document.querySelector('[data-landscape-remove-btn]');
const landscapeCloseBtn = document.querySelector('[data-landscape-close-btn]');
const landscapeCopyDebugBtn = document.querySelector('[data-landscape-copy-debug]');
const debugCopiedModal = document.querySelector('[data-debug-copied-modal]');
const debugCopiedMessage = document.querySelector('[data-debug-copied-message]');
const debugCopiedSummary = document.querySelector('[data-debug-copied-summary]');
const debugCopiedStatus = document.querySelector('[data-debug-copied-status]');
const debugCopiedCancel = document.querySelector('[data-debug-copied-cancel]');
const debugCopiedSend = document.querySelector('[data-debug-copied-send]');

let landscapeModalCreationId = null;
let landscapeModalIsOwner = false;
let landscapePendingCost = null;
/** Last modal open state, for "Copy debug info" (remote troubleshooting without DevTools). */
let lastLandscapeDiagnostic = null;

function setLandscapePrimaryButtonLoading(loading) {
	if (!landscapePrimaryBtn) return;
	landscapePrimaryBtn.classList.toggle('is-loading', !!loading);
	landscapePrimaryBtn.disabled = !!loading;
}

function openLandscapeModalFromLoadedCreation() {
	const creationId = getCreationId();
	if (!creationId) return;
	const meta = lastCreationMeta?.meta || {};
	const landscapeUrl = meta.landscapeUrl;
	const isLoading = landscapeUrl === 'loading';
	const hasImage = typeof landscapeUrl === 'string' && (landscapeUrl.startsWith('http') || landscapeUrl.startsWith('/'));
	const errorFromMeta =
		typeof landscapeUrl === 'string' && landscapeUrl.startsWith('error:') ? landscapeUrl.slice(6).trim() : null;
	const eligibility = lastDetailLandscapeEligibility || { eligible: true };
	const errorMsg = eligibility.eligible
		? errorFromMeta || null
		: eligibility.reason || 'Landscape is not supported for this creation.';
	openLandscapeModal(creationId, {
		landscapeUrl: hasImage ? landscapeUrl : null,
		isOwner: lastDetailLandscapeOwner,
		isLoading,
		errorMsg,
		canGenerate: eligibility.eligible
	});
}

function openLandscapeModal(creationId, { landscapeUrl, isOwner, isLoading, errorMsg, canGenerate = true } = {}) {
	landscapeModalCreationId = creationId;
	landscapeModalIsOwner = isOwner;
	landscapePendingCost = null;
	setLandscapePrimaryButtonLoading(false);

	const hasImage = typeof landscapeUrl === 'string' && (landscapeUrl.startsWith('http') || landscapeUrl.startsWith('/'));
	const showPlaceholder = !hasImage || isLoading;
	const showSpinner = isLoading;

	lastLandscapeDiagnostic = { creationId, isOwner: !!isOwner, hasImage, isLoading: !!isLoading, errorMsg: errorMsg || null };
	if (typeof console !== 'undefined' && console.debug) {
		console.debug('[Landscape modal]', { ...lastLandscapeDiagnostic, generateButtonShown: lastLandscapeDiagnostic.isOwner });
	}

	if (landscapeGeneratePrompt) {
		landscapeGeneratePrompt.hidden = !(!hasImage && !showSpinner && !errorMsg);
	}
	if (landscapePlaceholder) {
		landscapePlaceholder.hidden = !showPlaceholder;
		landscapePlaceholder.classList.toggle('is-loading', !!showSpinner);
	}
	if (landscapePlaceholderSpinner) {
		landscapePlaceholderSpinner.hidden = !showSpinner;
	}
	if (landscapeImage) {
		landscapeImage.hidden = !(hasImage && !showSpinner);
		if (hasImage && landscapeUrl) landscapeImage.src = landscapeUrl;
	}
	if (landscapeErrorEl) {
		landscapeErrorEl.hidden = !errorMsg;
		landscapeErrorEl.textContent = errorMsg || '';
	}

	if (landscapePrimaryBtn) {
		landscapePrimaryBtn.hidden = !(isOwner && canGenerate);
		landscapePrimaryBtn.disabled = !!isLoading;
		if (landscapePrimaryBtnText) landscapePrimaryBtnText.textContent = hasImage ? 'Re-generate' : 'Generate';
	}
	if (landscapeRemoveBtn) {
		landscapeRemoveBtn.hidden = !(isOwner && hasImage);
		landscapeRemoveBtn.disabled = !!isLoading;
	}
	if (landscapeCloseBtn) {
		landscapeCloseBtn.onclick = () => landscapeModal?.close();
	}

	document.body.classList.add('modal-open');
	landscapeModal?.showModal();
}

function buildSupportReportPayload() {
	const d = lastLandscapeDiagnostic || (() => {
		const creationId = getCreationId();
		const meta = lastCreationMeta?.meta || {};
		const lurl = meta.landscapeUrl;
		const hasImage = typeof lurl === 'string' && (lurl.startsWith('http') || lurl.startsWith('/'));
		const isLoading = lurl === 'loading';
		const errorMsg = typeof lurl === 'string' && lurl.startsWith('error:') ? lurl.slice(6).trim() : null;
		return { creationId: creationId || 0, isOwner: !!landscapeModalIsOwner, hasImage, isLoading, errorMsg };
	})();
	const genBtnExists = !!landscapePrimaryBtn;
	const genBtnDisplay = genBtnExists && typeof getComputedStyle === 'function'
		? getComputedStyle(landscapePrimaryBtn).display
		: (genBtnExists ? (landscapePrimaryBtn.style.display || '') || 'inline-block' : 'n/a');
	const genBtnVisible = genBtnExists && genBtnDisplay !== 'none' && !landscapePrimaryBtn.disabled;
	const genPromptDisplay = landscapeGeneratePrompt && typeof getComputedStyle === 'function'
		? getComputedStyle(landscapeGeneratePrompt).display
		: (landscapeGeneratePrompt ? (landscapeGeneratePrompt.style.display || '') : 'n/a');
	const placeholderDisplay = landscapePlaceholder && typeof getComputedStyle === 'function'
		? getComputedStyle(landscapePlaceholder).display
		: (landscapePlaceholder ? (landscapePlaceholder.style.display || '') : 'n/a');
	const errorDisplay = landscapeErrorEl && typeof getComputedStyle === 'function'
		? getComputedStyle(landscapeErrorEl).display
		: (landscapeErrorEl ? (landscapeErrorEl.style.display || '') : 'n/a');

	const landscape = {
		creationId: d.creationId,
		isOwner: d.isOwner,
		hasImage: d.hasImage,
		loading: d.isLoading,
		errorMsg: d.errorMsg || null,
		genBtnExists,
		genBtnVisible,
		genBtnDisplay,
		genPromptDisplay,
		placeholderDisplay,
		errorElDisplay: errorDisplay
	};

	const domSummary = {};
	if (landscapeModal) {
		try {
			const cs = typeof getComputedStyle === 'function' ? getComputedStyle(landscapeModal) : null;
			domSummary.modalDisplay = cs ? cs.display : (landscapeModal.style?.display || '');
			domSummary.modalOpen = landscapeModal.open;
		} catch (e) {
			domSummary.modalError = String(e?.message || e);
		}
		if (landscapePlaceholder) {
			try {
				domSummary.placeholderDisplay = typeof getComputedStyle === 'function'
					? getComputedStyle(landscapePlaceholder).display : landscapePlaceholder.style?.display;
				domSummary.placeholderVisible = landscapePlaceholder.offsetParent != null;
			} catch (e) {
				domSummary.placeholderError = String(e?.message || e);
			}
		}
		if (landscapePrimaryBtn) {
			try {
				domSummary.primaryBtnDisplay = typeof getComputedStyle === 'function'
					? getComputedStyle(landscapePrimaryBtn).display : landscapePrimaryBtn.style?.display;
				domSummary.primaryBtnVisible = landscapePrimaryBtn.offsetParent != null;
				domSummary.primaryBtnDisabled = landscapePrimaryBtn.disabled;
			} catch (e) {
				domSummary.primaryBtnError = String(e?.message || e);
			}
		}
		// Truncated HTML snippet of modal content for deep debugging (no user content)
		try {
			const content = landscapeModal.querySelector('[data-landscape-content]');
			if (content) {
				const raw = content.innerHTML.replace(/\s+/g, ' ').trim();
				domSummary.modalContentLength = raw.length;
				domSummary.modalContentSnippet = raw.slice(0, 800) + (raw.length > 800 ? '…' : '');
			}
		} catch (e) {
			domSummary.contentError = String(e?.message || e);
		}
	}

	const context = {
		url: typeof window?.location?.href === 'string' ? window.location.href : '',
		viewportWidth: typeof window?.innerWidth === 'number' ? window.innerWidth : null,
		viewportHeight: typeof window?.innerHeight === 'number' ? window.innerHeight : null,
		screenWidth: typeof window?.screen?.width === 'number' ? window.screen.width : null,
		screenHeight: typeof window?.screen?.height === 'number' ? window.screen.height : null,
		devicePixelRatio: typeof window?.devicePixelRatio === 'number' ? window.devicePixelRatio : null
	};

	return {
		creationId: d.creationId,
		landscape,
		domSummary,
		context
	};
}

function openSupportReportModal() {
	if (debugCopiedStatus) debugCopiedStatus.textContent = '';
	if (debugCopiedSend) debugCopiedSend.disabled = false;
	debugCopiedModal?.showModal();
}

async function sendSupportReport() {
	if (!debugCopiedSend) return;
	debugCopiedSend.disabled = true;
	if (debugCopiedStatus) debugCopiedStatus.textContent = 'Sending…';
	const report = buildSupportReportPayload();
	const userSummary = debugCopiedSummary?.value?.trim() ?? '';
	if (userSummary) report.userSummary = userSummary;
	try {
		const res = await fetch('/api/support-report', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			credentials: 'include',
			body: JSON.stringify({ report })
		});
		const data = await res.json().catch(() => ({}));
		if (res.ok && data?.ok) {
			if (debugCopiedStatus) debugCopiedStatus.textContent = 'Report sent.';
			if (debugCopiedSummary) debugCopiedSummary.value = '';
			setTimeout(() => {
				debugCopiedModal?.close();
				if (debugCopiedStatus) debugCopiedStatus.textContent = '';
				if (debugCopiedSend) debugCopiedSend.disabled = false;
			}, 1500);
		} else {
			if (debugCopiedStatus) debugCopiedStatus.textContent = data?.error || 'Failed to send report.';
			debugCopiedSend.disabled = false;
		}
	} catch (err) {
		if (debugCopiedStatus) debugCopiedStatus.textContent = err?.message || 'Failed to send report.';
		debugCopiedSend.disabled = false;
	}
}

async function landscapePollUntilDone(creationId) {
	const pollMs = 2500;
	const maxPolls = 120;
	for (let i = 0; i < maxPolls; i++) {
		await new Promise(r => setTimeout(r, pollMs));
		const res = await fetch(`/api/create/images/${creationId}`, { credentials: 'include' });
		if (!res.ok) continue;
		const creation = await res.json();
		const meta = creation?.meta || {};
		const lurl = meta.landscapeUrl;
		if (typeof lurl === 'string' && lurl.startsWith('error:')) {
			const msg = lurl.slice(6).trim() || 'The image failed to generate.';
			openLandscapeModal(creationId, { landscapeUrl: null, isOwner: landscapeModalIsOwner, isLoading: false, errorMsg: msg });
			return;
		}
		if (typeof lurl === 'string' && (lurl.startsWith('http') || lurl.startsWith('/'))) {
			lastCreationMeta = creation;
			openLandscapeModal(creationId, { landscapeUrl: lurl, isOwner: landscapeModalIsOwner, isLoading: false });
			void refreshAfterMutation('status-changed', { creationId });
			return;
		}
	}
	openLandscapeModal(creationId, { landscapeUrl: null, isOwner: landscapeModalIsOwner, isLoading: false, errorMsg: 'Taking longer than usual. You can close and check back later.' });
}

function landscapeStartGenerate(creationId, cost) {
	landscapePendingCost = null;
	openLandscapeModal(creationId, { landscapeUrl: null, isOwner: landscapeModalIsOwner, isLoading: true });
	fetch('/api/create/landscape', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		credentials: 'include',
		body: JSON.stringify({ creation_id: creationId, credit_cost: cost })
	})
		.then(async (res) => {
			const data = await res.json().catch(() => ({}));
			if (!res.ok) {
				openLandscapeModal(creationId, { landscapeUrl: null, isOwner: landscapeModalIsOwner, isLoading: false, errorMsg: data?.message || data?.error || 'Failed to start' });
				return;
			}
			landscapePollUntilDone(creationId);
		})
		.catch((err) => {
			openLandscapeModal(creationId, { landscapeUrl: null, isOwner: landscapeModalIsOwner, isLoading: false, errorMsg: err?.message || 'Failed to start landscape' });
		});
}

// Prevent background scroll when landscape or cost dialog is open (same as other modals)
if (landscapeModal) {
	landscapeModal.addEventListener('close', () => document.body.classList.remove('modal-open'));
}
if (landscapeCostDialog) {
	landscapeCostDialog.addEventListener('close', () => document.body.classList.remove('modal-open'));
}

if (landscapeCostCancel) {
	landscapeCostCancel.addEventListener('click', () => {
		landscapePendingCost = null;
		landscapeCostDialog?.close();
		const meta = lastCreationMeta?.meta || {};
		const lurl = meta?.landscapeUrl;
		const hasImage = typeof lurl === 'string' && (lurl.startsWith('http') || lurl.startsWith('/'));
		openLandscapeModal(landscapeModalCreationId, { landscapeUrl: hasImage ? lurl : null, isOwner: landscapeModalIsOwner, isLoading: false });
	});
}

if (landscapeCostContinue) {
	landscapeCostContinue.addEventListener('click', () => {
		if (!landscapePendingCost) return;
		const { creationId, cost } = landscapePendingCost;
		landscapePendingCost = null;
		landscapeCostDialog?.close();
		landscapeStartGenerate(creationId, cost);
	});
}

if (landscapePrimaryBtn) {
	landscapePrimaryBtn.addEventListener('click', async () => {
		const creationId = landscapeModalCreationId;
		if (!creationId || !landscapeModalIsOwner) return;
		landscapePendingCost = null;
		setLandscapePrimaryButtonLoading(true);
		try {
			const queryRes = await fetch('/api/create/landscape/query', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				credentials: 'include',
				body: JSON.stringify({ creation_id: creationId })
			});
			const queryData = await queryRes.json().catch(() => ({}));
			const meta = lastCreationMeta?.meta || {};
			const lurl = meta?.landscapeUrl;
			const hasImage = typeof lurl === 'string' && (lurl.startsWith('http') || lurl.startsWith('/'));
			if (!queryRes.ok) {
				setLandscapePrimaryButtonLoading(false);
				openLandscapeModal(creationId, { landscapeUrl: hasImage ? lurl : null, isOwner: true, isLoading: false, errorMsg: queryData?.message || queryData?.error || 'Failed to query' });
				return;
			}
			const supported = queryData?.supported === true || queryData?.supported === 'true';
			const cost = typeof queryData.cost === 'number' ? queryData.cost : Number(queryData.cost);
			if (!supported || !Number.isFinite(cost) || cost <= 0) {
				setLandscapePrimaryButtonLoading(false);
				openLandscapeModal(creationId, { landscapeUrl: hasImage ? lurl : null, isOwner: true, isLoading: false, errorMsg: 'This server does not support landscape for this creation.' });
				return;
			}
			landscapePendingCost = { creationId, cost };
			setLandscapePrimaryButtonLoading(false);
			if (landscapeCostDialogMessage) landscapeCostDialogMessage.textContent = `This will cost ${cost} credit${cost === 1 ? '' : 's'}.`;
			document.body.classList.add('modal-open');
			landscapeCostDialog?.showModal();
		} catch (err) {
			setLandscapePrimaryButtonLoading(false);
			openLandscapeModal(creationId, { landscapeUrl: null, isOwner: true, isLoading: false, errorMsg: err?.message || 'Failed to query' });
		}
	});
}

if (landscapeRemoveBtn) {
	landscapeRemoveBtn.addEventListener('click', async () => {
		const creationId = landscapeModalCreationId;
		if (!creationId || !landscapeModalIsOwner) return;
		landscapeRemoveBtn.disabled = true;
		try {
			const res = await fetch(`/api/create/images/${creationId}/landscape`, { method: 'DELETE', credentials: 'include' });
			if (!res.ok) throw new Error('Failed to remove');
			landscapeModal?.close();
			void refreshAfterMutation('status-changed', { creationId });
		} catch (err) {
			alert(err?.message || 'Failed to remove landscape');
		} finally {
			landscapeRemoveBtn.disabled = false;
		}
	});
}

if (landscapeCopyDebugBtn) {
	landscapeCopyDebugBtn.addEventListener('click', openSupportReportModal);
}

if (debugCopiedCancel) {
	debugCopiedCancel.addEventListener('click', () => debugCopiedModal?.close());
}

if (debugCopiedSend) {
	debugCopiedSend.addEventListener('click', () => void sendSupportReport());
}

addCreationDetailDocumentListener('click', (e) => {
	const landscapeBtn = e.target.closest('[data-landscape-btn]');
	if (!landscapeBtn || landscapeBtn.disabled) return;
	e.preventDefault();
	openLandscapeModalFromLoadedCreation();
});

/**
 * @param {boolean} [isPermanent] - When true, permanent delete (admin). When omitted, derived from a [data-delete-btn][data-permanent-delete] in the DOM if present.
 */
async function handleDelete(isPermanent) {
	const creationId = getCreationId();
	if (!creationId) {
		alert('Invalid creation ID');
		return;
	}

	const deleteBtn = document.querySelector('[data-delete-btn]');
	const resolvedPermanent = typeof isPermanent === 'boolean' ? isPermanent : (deleteBtn?.dataset?.permanentDelete === '1');

	const challengeSubs = lastCreationMeta?.meta?.challenge_submissions;
	if (!resolvedPermanent && Array.isArray(challengeSubs) && challengeSubs.length > 0) {
		alert('This creation is entered in a challenge. Remove it from the challenge before deleting.');
		return;
	}

	const deleteConfirmMessage = resolvedPermanent
		? 'Permanently delete this creation? This cannot be undone.'
		: (lastDetailIsGroupCreation
			? 'Delete this grouped creation? The group will be removed from your library; archived source images are not deleted.'
			: 'Are you sure you want to delete this creation? This action cannot be undone.');
	if (!confirm(deleteConfirmMessage)) {
		return;
	}

	if (deleteBtn) {
		deleteBtn.disabled = true;
	}

	const deleteUrl = resolvedPermanent ? `/api/create/images/${creationId}?permanent=1` : `/api/create/images/${creationId}`;
	try {
		const response = await fetch(deleteUrl, {
			method: 'DELETE',
			credentials: 'include'
		});

		if (!response.ok) {
			const error = await response.json();
			throw new Error(error.error || 'Failed to delete creation');
		}

		await refreshAfterMutation('deleted', { creationId, skipContentRefresh: true });

		// Success: after permanent delete (admin), go back to that user's profile; otherwise creations list
		if (resolvedPermanent && lastCreationMeta?.user_id) {
			const profilePath = buildProfilePath({
				userName: lastCreationMeta?.creator?.user_name || lastCreationMeta?.user_name || null,
				userId: lastCreationMeta.user_id
			});
			shellOut(profilePath || `/user/${lastCreationMeta.user_id}`);
		} else {
			shellOut('/creations');
		}
	} catch (error) {
		// console.error('Error deleting creation:', error);
		alert(error.message || 'Failed to delete creation. Please try again.');

		if (deleteBtn) {
			deleteBtn.disabled = false;
		}
	}
}

async function handleCheckAgain() {
	const creationId = getCreationId();
	if (!creationId) {
		alert('Invalid creation ID');
		return;
	}

	const checkBtn = document.querySelector('[data-detail-content] [data-check-again-btn], .creation-detail-action-strip [data-check-again-btn]');
	if (checkBtn) checkBtn.disabled = true;

	try {
		const response = await fetch(`/api/create/images/${encodeURIComponent(String(creationId))}/check`, {
			method: 'POST',
			credentials: 'include',
		});
		const data = await response.json().catch(() => ({}));
		if (!response.ok || data?.ok !== true) {
			throw new Error(data.error || 'Failed to check creation');
		}
		await loadCreation();
	} catch (error) {
		alert(error.message || 'Failed to check this creation. Please try again.');
		if (checkBtn) checkBtn.disabled = false;
	}
}

function retrySubject() {
	if (lastDetailIsGroupCreation && lastGroupSelectedSourceId != null) {
		const source = lastGroupSourcesById.get(Number(lastGroupSelectedSourceId));
		if (source && isCreationTimedOutDisplay(source.status, source.meta)) {
			return { id: source.id, meta: source.meta || null };
		}
	}
	return {
		id: getCreationId(),
		meta: lastCreationMeta && lastCreationMeta.meta ? lastCreationMeta.meta : null,
	};
}

async function handleRetry() {
	const subject = retrySubject();
	const creationId = subject.id;
	if (!creationId) {
		alert('Invalid creation ID');
		return;
	}

	const meta = subject.meta;
	const serverId = meta && meta.server_id;
	const method = meta && meta.method;
	const args = (meta && meta.args) ? meta.args : {};

	if (!serverId || !method) {
		alert('Cannot retry this creation because server or method information is missing.');
		return;
	}

	const retryButtons = [...document.querySelectorAll('[data-retry-btn]')];
	for (const retryBtn of retryButtons) retryBtn.disabled = true;

	let retryArgs = args || {};
	try {
		const occupancy = await confirmGpuOccupancyIfNeeded({
			serverId,
			method,
			args: args || {},
			lane: 'product',
		});
		if (!occupancy.ok) {
			for (const retryBtn of retryButtons) retryBtn.disabled = false;
			return;
		}
		retryArgs = applyGpuBid(args || {}, occupancy.bid, 'product');
	} catch (err) {
		for (const retryBtn of retryButtons) retryBtn.disabled = false;
		if (err?.code === 'occupancy_cancelled') return;
		throw err;
	}

	const creationToken = `crt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;

	try {
		const response = await fetch("/api/create", {
			method: "POST",
			headers: {
				"Content-Type": "application/json"
			},
			credentials: "include",
			body: JSON.stringify({
				server_id: serverId,
				method,
				args: retryArgs,
				creation_token: creationToken,
				retry_of_id: Number(creationId)
			})
		});

		if (!response.ok) {
			const error = await response.json();
			if (response.status === 402) {
				document.dispatchEvent(new CustomEvent('credits-updated', {
					detail: { count: error.current ?? 0 }
				}));
				alert(error.message || "Insufficient credits");
				return;
			}
			throw new Error(error.error || "Failed to retry creation");
		}

		const data = await response.json();
		if (typeof data.credits_remaining === 'number') {
			document.dispatchEvent(new CustomEvent('credits-updated', {
				detail: { count: data.credits_remaining }
			}));
		}

		// Same row, known id. Show it queued on the grid the way a new create does,
		// then leave detail. The grid poll replaces that with the server status.
		await refreshAfterMutation('status-changed', {
			creationId,
			status: 'pending',
			skipContentRefresh: true,
		});
		shellOut('/creations');
	} catch (error) {
		alert(error.message || 'Failed to retry creation. Please try again.');
	} finally {
		for (const retryBtn of retryButtons) retryBtn.disabled = false;
	}
}


async function handleUnpublish() {
	const creationId = getCreationId();
	if (!creationId) {
		alert('Invalid creation ID');
		return;
	}

	// Confirm unpublishing
	if (!confirm('Are you sure you want to un-publish this creation? It will be removed from the feed and no longer visible to other users. You will also lose all likes and comments.')) {
		return;
	}

	const unpublishBtn = document.querySelector('[data-unpublish-btn]');
	if (unpublishBtn) {
		unpublishBtn.disabled = true;
	}

	try {
		const response = await fetch(`/api/create/images/${creationId}/unpublish`, {
			method: 'POST',
			credentials: 'include'
		});

		if (!response.ok) {
			const error = await response.json();
			throw new Error(error.error || 'Failed to unpublish creation');
		}

		await refreshAfterMutation('unpublished', { creationId });
	} catch (error) {
		// console.error('Error unpublishing creation:', error);
		alert(error.message || 'Failed to unpublish creation. Please try again.');

		if (unpublishBtn) {
			unpublishBtn.disabled = false;
		}
	}
}
