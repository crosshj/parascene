import {
	CHALLENGE_SCORE_REACTION_KEYS,
	challengeReactionKeyToScore,
	challengeScoreToReactionKey,
	parseIso
} from '../../shared.js';
import { arrowBackIcon, trophyIcon } from '../../icons/svg-strings.js';
import { MODAL_DISMISS_ICON_SVG } from '../../shared/modalDismiss.js';
import { afterNextPaint } from '../../shared/afterPaint.js';
import { dropMissingVoteSlide, shouldSkipVoteSlideForCreation } from './voteSlideSkip.js';
import { sunoCardTitleQuery } from '../../shared/audioCoverWaveform.js';
import { itemIsNsfw, nsfwMediaUrl, nsfwShouldBlur } from '../../shared/nsfwPolicy.js';

export { dropMissingVoteSlide, shouldSkipVoteSlideForCreation };

/**
 * @param {{ viewerVote?: string | null }} row
 * @returns {number} 0 = none, 1–10 = score
 */
export function scoreFromChallengeRow(row) {
	const k = row.viewerVote;
	if (!k) return 0;
	return challengeReactionKeyToScore(k) ?? 0;
}

/**
 * Submissions with message id for blind voting: **unvoted entries first**, then by **`created_at` descending**
 * (newest among unvoted, newest among voted).
 * @param {object[]} ranked — ranked submission rows from participant model
 */
export function buildVoteSlidesNewestFirst(ranked) {
	const votedRank = (row) => (scoreFromChallengeRow(row) > 0 ? 1 : 0);
	return [...ranked]
		.filter((r) => r.messageId && Number(r.messageId) > 0)
		.sort((a, b) => {
			const ra = votedRank(a);
			const rb = votedRank(b);
			if (ra !== rb) return ra - rb;
			const tb = parseIso(b.msg?.created_at) ?? 0;
			const ta = parseIso(a.msg?.created_at) ?? 0;
			return tb - ta;
		});
}

/**
 * @param {object} row — ranked submission row (mutates msg.viewer_reactions + viewerVote)
 * @param {number} score0to10
 */
function patchRowViewerChallengeVote(row, score0to10) {
	const targetKey = challengeScoreToReactionKey(score0to10);
	const prev = Array.isArray(row.msg.viewer_reactions) ? row.msg.viewer_reactions : [];
	const kept = prev.filter((k) => !CHALLENGE_SCORE_REACTION_KEYS.includes(k));
	row.msg.viewer_reactions = targetKey ? [...kept, targetKey] : kept;
	row.viewerVote = targetKey || null;
}

/**
 * @param {number} messageId
 * @param {number} score0to10
 * @param {object} row
 * @param {(mid: number, key: string, opts?: { op?: 'add' | 'remove' }) => Promise<{ ok?: boolean }>} toggleReaction
 */
export async function applyChallengeVoteScore(messageId, score0to10, row, toggleReaction) {
	const targetKey = challengeScoreToReactionKey(score0to10);

	if (!targetKey) {
		// Clear: force-remove every score key (safe no-op when already absent).
		for (const k of CHALLENGE_SCORE_REACTION_KEYS) {
			const res = await toggleReaction(messageId, k, { op: 'remove' });
			if (!res.ok) throw new Error('Could not update vote');
		}
		patchRowViewerChallengeVote(row, 0);
		return;
	}

	// Set: one add — server strips sibling score keys on challenge submissions.
	const res = await toggleReaction(messageId, targetKey, { op: 'add' });
	if (!res.ok) throw new Error('Could not update vote');
	patchRowViewerChallengeVote(row, score0to10);
}

function escAttr(s) {
	return String(s)
		.replace(/&/g, '&amp;')
		.replace(/"/g, '&quot;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;');
}

/** @param {number} score 1–10 (fractional allowed for smooth hue) */
function heatHue(score) {
	const n = Math.min(10, Math.max(1, Number(score)) || 1);
	return Math.round(218 - ((n - 1) / 9) * 208);
}

/** Thumb position along padded track: 0 = unpicked (center); 1–10 continuous left→right. */
function thumbFracFromHeatScore(v) {
	const n = Number(v);
	if (!Number.isFinite(n) || n <= 0) return 0.5;
	const clamped = Math.min(10, Math.max(1, n));
	return (clamped - 1) / 9;
}

/**
 * @param {{
 *   toggleReaction: (messageId: number, emojiKey: string, opts?: { op?: 'add' | 'remove' }) => Promise<{ ok?: boolean }>,
 *   onAfterVote?: () => void,
 * }} opts
 */
export function createChallengeVoteModal(opts) {
	const { toggleReaction, onAfterVote } = opts;
	let unsubscribeVotes = null;
	let overlay = /** @type {HTMLElement | null} */ (null);
	let slides = /** @type {object[]} */ ([]);
	let slideIdx = 0;
	let cacheByCreationId = /** @type {Map<number, object | null>} */ (new Map());
	/** In-flight creation fetches so prefetch + main render share one network request. */
	let creationFetchInflight = /** @type {Map<number, Promise<object | null>>} */ (new Map());
	/** Keeps preload Image/Video elements alive so decoding/buffering isn’t GC’d mid-load. */
	let prefetchKeepAlive = /** @type {(HTMLImageElement | HTMLVideoElement)[]} */ ([]);
	/** Avoid assigning the same media URL to multiple warm loaders. */
	let mediaWarmByCreationId = /** @type {Set<number>} */ (new Set());
	const PREFETCH_KEEPALIVE_CAP = 24;
	let sliderBusy = false;
	/** True until the heat slider has been painted once from row data for the current slide (each navigation seeds once). */
	let heatNeedsSeedFromRow = true;
	/** Last value passed to paintHeatUi — thumb stays here; row/reactions must not override until the next slide. */
	let lastPaintedHeatScore = 0;
	/** While voting API runs, keep slider paint aligned to the score being committed (row updates after await). */
	let pendingHeatScore = /** @type {number | null} */ (null);
	/** Debounced vote API: latest score wins; cancelled on slide change / modal teardown. */
	const VOTE_COMMIT_DEBOUNCE_MS = 420;
	let voteCommitTimer = /** @type {ReturnType<typeof setTimeout> | null} */ (null);
	let queuedVoteScore = /** @type {number | null} */ (null);
	let queuedVoteMessageId = /** @type {number | null} */ (null);
	let heatDragCleanup = /** @type {null | (() => void)} */ (null);
	let mediaSwipeCleanup = /** @type {null | (() => void)} */ (null);
	/** Skip replacing media when the same creation is already shown (prevents layout flicker). */
	let lastVoteMediaCreationId = /** @type {number | null} */ (null);
	/** Challenge track for this open (`suno` keeps prev/next visible when only one slide). */
	let modalTrack = /** @type {string} */ ('');

	function dropCurrentSlideAsMissing() {
		const dropped = dropMissingVoteSlide(slides, slideIdx);
		slides = dropped.slides;
		slideIdx = dropped.index;
		lastVoteMediaCreationId = null;
		syncChrome({ reloadMedia: true });
	}

	function cancelVoteCommitDebounce() {
		if (voteCommitTimer != null) {
			clearTimeout(voteCommitTimer);
			voteCommitTimer = null;
		}
		queuedVoteScore = null;
		queuedVoteMessageId = null;
	}

	/** Run any pending debounced score immediately (e.g. modal closing). */
	function flushPendingVoteCommit() {
		if (voteCommitTimer != null) {
			clearTimeout(voteCommitTimer);
			voteCommitTimer = null;
		}
		const s = queuedVoteScore;
		const mid = queuedVoteMessageId;
		queuedVoteScore = null;
		queuedVoteMessageId = null;
		if (s == null || mid == null) return;
		const currentRow = slides[slideIdx];
		if (!currentRow || Number(currentRow.messageId) !== mid) return;
		if (scoreFromChallengeRow(currentRow) === s) return;
		void commitSliderScoreImmediate(s);
	}

	function scheduleVoteCommit(nextScore) {
		if (opts.setVote) { void commitSliderScoreImmediate(nextScore); return; }
		const row = slides[slideIdx];
		if (!row?.messageId) return;
		let score = nextScore;
		if (score === 0 && scoreFromChallengeRow(row) >= 1) {
			score = 1;
		}
		const mid = Number(row.messageId);
		const prevScore = scoreFromChallengeRow(row);
		if (score === prevScore) {
			cancelVoteCommitDebounce();
			return;
		}
		queuedVoteScore = score;
		queuedVoteMessageId = mid;
		if (voteCommitTimer != null) clearTimeout(voteCommitTimer);
		voteCommitTimer = setTimeout(() => {
			voteCommitTimer = null;
			const score = queuedVoteScore;
			const expectedMid = queuedVoteMessageId;
			queuedVoteScore = null;
			queuedVoteMessageId = null;
			if (score == null || expectedMid == null) return;
			const r = slides[slideIdx];
			if (!r || Number(r.messageId) !== expectedMid) return;
			let commitScore = score;
			if (commitScore === 0 && scoreFromChallengeRow(r) >= 1) {
				commitScore = 1;
			}
			if (scoreFromChallengeRow(r) === commitScore) return;
			void commitSliderScoreImmediate(commitScore);
		}, VOTE_COMMIT_DEBOUNCE_MS);
	}

	const voteDialogKey = 'challenge-vote';
	let voteDialogInHistory = false;
	let voteHistoryGeneration = 0;
	function dispatchVoteDialogHistory(open) {
		document.dispatchEvent(new CustomEvent('parascene:dialog-history', {
			detail: { key: voteDialogKey, open },
		}));
	}
	function onVoteDialogDismiss(event) {
		if (event.detail?.key !== voteDialogKey || !overlay) return;
		// Back already popped the marker. Closing must not pop again.
		voteDialogInHistory = false;
		destroy();
	}
	function rememberVoteDialogHistory() {
		const generation = ++voteHistoryGeneration;
		// Push after the modal has painted. A history change in the reveal turn
		// can keep iOS from painting the modal until the next touch.
		void afterNextPaint().then(() => {
			if (generation !== voteHistoryGeneration || !overlay?.isConnected) return;
			voteDialogInHistory = true;
			dispatchVoteDialogHistory(true);
		});
	}

	function destroy(replacing = false) {
		const wasOpen = Boolean(overlay);
		voteHistoryGeneration += 1;
		document.removeEventListener('parascene:dialog-dismiss', onVoteDialogDismiss);
		const inHistory = voteDialogInHistory;
		const markerStillCurrent = history.state?.parasceneDialog === voteDialogKey;
		voteDialogInHistory = false;
		// Replacing an open modal keeps this entry and drops the marker. A real
		// close steps back after the modal is gone, so the next back leaves the page.
		if (replacing && (inHistory || markerStillCurrent)) dispatchVoteDialogHistory(false);
		unsubscribeVotes?.(); unsubscribeVotes = null;
		flushPendingVoteCommit();
		sliderBusy = false;
		heatNeedsSeedFromRow = true;
		lastPaintedHeatScore = 0;
		pendingHeatScore = null;



		document.removeEventListener('keydown', onVoteModalDocumentKeydown, true);
		if (typeof heatDragCleanup === 'function') {
			try {
				heatDragCleanup();
			} catch {
				// ignore
			}
			heatDragCleanup = null;
		}
		if (typeof mediaSwipeCleanup === 'function') {
			try {
				mediaSwipeCleanup();
			} catch {
				// ignore
			}
			mediaSwipeCleanup = null;
		}
		if (overlay) {
			overlay.remove();
			overlay = null;
			prefetchKeepAlive.length = 0;
			document.body.classList.remove('modal-open');
			document.documentElement.classList.remove('modal-open');
		}
		if (wasOpen) opts.onClose?.();
		if (inHistory && !replacing) {
			const generation = voteHistoryGeneration;
			void afterNextPaint().then(() => {
				if (generation !== voteHistoryGeneration) return;
				if (history.state?.parasceneDialog !== voteDialogKey) return;
				history.back();
			});
		}
	}

	/**
	 * Capture-phase listener so shortcuts work even when focus stayed on the page behind the overlay (common on chat).
	 */
	function onVoteModalDocumentKeydown(e) {
		if (!overlay?.isConnected) return;
		if (e.isComposing) return;

		if (e.key === 'Escape') {
			e.preventDefault();
			e.stopPropagation();
			destroy(false);
			return;
		}

		if (
			e.key === 'ArrowUp' ||
			e.key === 'ArrowDown' ||
			e.key === 'PageUp' ||
			e.key === 'PageDown'
		) {
			if (slides.length <= 1) return;
			e.preventDefault();
			e.stopPropagation();
			if (e.key === 'ArrowUp' || e.key === 'PageUp') go(-1);
			else go(1);
			return;
		}

		/* Score keys: Left/Right adjust horizontal heat slider (never gate on sliderBusy — same rationale as before). */
		if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home' || e.key === 'End') {
			if (slides.length === 0) return;
			const rootEl = overlay.querySelector('[data-challenge-vote-slider]');
			if (!(rootEl instanceof HTMLElement)) return;
			const cur = Number(rootEl.getAttribute('aria-valuenow'));
			const base = Number.isFinite(Number(cur)) ? Number(cur) : 0;
			const row = slides[slideIdx];
			const rowVote = row ? scoreFromChallengeRow(row) : 0;
			const pendingScore =
				pendingHeatScore != null
					? pendingHeatScore
					: queuedVoteScore != null
						? queuedVoteScore
						: null;
			const voteLocked =
				rowVote >= 1 || (pendingScore != null && pendingScore >= 1);
			const floor = voteLocked ? 1 : 0;
			let next = base;
			if (e.key === 'ArrowRight') {
				next = base === 0 ? 6 : Math.min(10, base + 1);
			} else if (e.key === 'ArrowLeft') {
				if (base === 0) {
					next = voteLocked ? 1 : 5;
				} else {
					next = Math.max(floor, base - 1);
				}
			} else if (e.key === 'Home') {
				next = 1;
			} else if (e.key === 'End') {
				next = 10;
			} else {
				return;
			}
			e.preventDefault();
			e.stopPropagation();
			paintHeatUi(next);
			syncHintForLiveScore(next);
			scheduleVoteCommit(next);
		}
	}

	function voteFetchCacheKey(creationId, challengeMessageId) {
		const id = Number(creationId);
		const mid =
			challengeMessageId != null &&
			Number.isFinite(Number(challengeMessageId)) &&
			Number(challengeMessageId) > 0
				? Number(challengeMessageId)
				: 0;
		if (!Number.isFinite(id) || id <= 0) return '';
		return `${id}:${mid}`;
	}

	function challengeMessageQueryParam(row) {
		const mid = row?.messageId != null ? Number(row.messageId) : NaN;
		return Number.isFinite(mid) && mid > 0 ? mid : null;
	}

	function creationWithChallengeAudioProof(creation, messageId) {
		if (!creation || creation._error || !messageId || typeof creation.audio_url !== 'string') return creation;
		try {
			const audioUrl = new URL(creation.audio_url, window.location.origin);
			audioUrl.searchParams.set('challenge_message_id', String(messageId));
			return { ...creation, audio_url: `${audioUrl.pathname}${audioUrl.search}` };
		} catch {
			return creation;
		}
	}

	async function fetchCreation(creationId, challengeMessageId) {
		const id = Number(creationId);
		const ck = voteFetchCacheKey(id, challengeMessageId);
		if (!ck) return null;
		if (cacheByCreationId.has(ck)) return cacheByCreationId.get(ck);
		const existing = creationFetchInflight.get(ck);
		if (existing) return existing;

		const qs =
			challengeMessageId != null &&
			Number.isFinite(Number(challengeMessageId)) &&
			Number(challengeMessageId) > 0
				? `?challenge_message_id=${encodeURIComponent(String(Number(challengeMessageId)))}`
				: '';

		const p = (async () => {
			try {
				const res = await fetch(`/api/create/images/${encodeURIComponent(String(id))}${qs}`, {
					credentials: 'include'
				});
				const data = res.ok ? await res.json().catch(() => null) : null;
				cacheByCreationId.set(ck, data);
				return data;
			} catch {
				cacheByCreationId.set(ck, null);
				return null;
			} finally {
				if (creationFetchInflight.get(ck) === p) {
					creationFetchInflight.delete(ck);
				}
			}
		})();

		creationFetchInflight.set(ck, p);
		return p;
	}

	function trimPrefetchKeepAlive() {
		while (prefetchKeepAlive.length > PREFETCH_KEEPALIVE_CAP) {
			prefetchKeepAlive.shift();
		}
	}

	/**
	 * Start loading neighbor media URLs into the HTTP cache / decode pipeline so prev/next feel instant.
	 * Mirrors URL rules in injectVoteMediaFromCreation.
	 */
	function warmCreationMediaInBrowser(cid, c) {
		if (!c || c._error || mediaWarmByCreationId.has(cid)) return;
		mediaWarmByCreationId.add(cid);

		const mediaType = typeof c.media_type === 'string' ? c.media_type : 'image';
		const videoUrl = !nsfwShouldBlur(c) && typeof c.video_url === 'string' ? c.video_url.trim() : '';
		const url = nsfwMediaUrl(typeof c.url === 'string' ? c.url.trim() : '', c, { sourceVariant: 'original' });
		const thumb = nsfwMediaUrl(typeof c.thumbnail_url === 'string' ? c.thumbnail_url.trim() : '', c);

		/* External audio uses cover art + its provider player; hosted Parascene audio
		 * warms the cover while the inline hosted player loads its audio URL. */
		if (sunoEmbedFromCreation(c) || (mediaType === 'audio' && c?.audio_url)) {
			const artSrc = (url || thumb).trim();
			if (!artSrc) return;
			const im = new Image();
			im.decoding = 'async';
			im.src = artSrc;
			prefetchKeepAlive.push(im);
			trimPrefetchKeepAlive();
			return;
		}

		if (mediaType === 'video' && videoUrl) {
			/* Warm the still only. A hidden video here would download the file for slides the viewer is not on. */
			const poster = voteVideoPosterUrl(c);
			if (!poster) return;
			const posterImg = new Image();
			posterImg.decoding = 'async';
			posterImg.src = poster;
			prefetchKeepAlive.push(posterImg);
			trimPrefetchKeepAlive();
			return;
		}

		const imgSrc = (url || thumb).trim();
		if (!imgSrc) return;
		const im = new Image();
		im.decoding = 'async';
		im.src = imgSrc;
		prefetchKeepAlive.push(im);
		trimPrefetchKeepAlive();
	}

	async function prefetchSlideMedia(row) {
		if (!overlay?.isConnected) return;
		const cid = row.creationId != null ? Number(row.creationId) : NaN;
		if (!Number.isFinite(cid) || cid <= 0) return;
		const msgId = challengeMessageQueryParam(row);
		const c = await fetchCreation(cid, msgId);
		if (!overlay?.isConnected || !c || c._error) return;
		warmCreationMediaInBrowser(cid, c);
	}

	function prefetchNeighborSlides() {
		if (!overlay?.isConnected || slides.length <= 1) return;
		const want = new Set([slideIdx - 1, slideIdx + 1]);
		for (const i of want) {
			if (i < 0 || i >= slides.length) continue;
			void prefetchSlideMedia(slides[i]);
		}
	}

	/* Stroke chevrons (matches `.feed-card-group-nav svg`); up/down for submission stepping. */
	const navUpSvg =
		'<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M18 15l-6-6-6 6" /></svg>';
	const navDownSvg =
		'<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 9l6 6 6-6" /></svg>';

	function el(sel) {
		return overlay?.querySelector(sel) ?? null;
	}

	/**
	 * First-frame still for a video entry. Prefer the server frame over the grid thumbnail.
	 * @param {object | null | undefined} c
	 * @returns {string}
	 */
	function voteVideoPosterUrl(c) {
		const frame = typeof c?.video_thumbnail_url === 'string' ? c.video_thumbnail_url.trim() : '';
		if (frame) return frame;
		const thumb = typeof c?.thumbnail_url === 'string' ? c.thumbnail_url.trim() : '';
		const url = typeof c?.url === 'string' ? c.url.trim() : '';
		return thumb || url;
	}

	/** @param {HTMLElement} stage */
	function setVoteMediaSunoMode(stage, on) {
		const media = stage.closest('.challenge-vote-modal-media');
		if (media instanceof HTMLElement) {
			media.classList.toggle('challenge-vote-modal-media--suno', !!on);
		}
	}

	/**
	 * Resolve Suno embed URL from creation meta.import (same rules as creation detail).
	 * @param {object | null | undefined} c
	 * @returns {{ embedSrc: string, title: string } | null}
	 */
	function sunoEmbedFromCreation(c) {
		const meta = c?.meta && typeof c.meta === 'object' && !Array.isArray(c.meta) ? c.meta : null;
		const importMeta =
			meta?.import && typeof meta.import === 'object' && !Array.isArray(meta.import)
				? meta.import
				: null;
		const provider =
			typeof importMeta?.provider === 'string' ? importMeta.provider.trim().toLowerCase() : '';
		const mediaType =
			typeof c?.media_type === 'string'
				? c.media_type
				: typeof meta?.media_type === 'string'
					? meta.media_type
					: '';
		if (provider !== 'suno') return null;
		if (mediaType !== 'audio') return null;

		const songId = typeof importMeta?.song_id === 'string' ? importMeta.song_id.trim() : '';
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
		if (!id || !/^[a-f0-9-]{36}$/i.test(id)) return null;
		const embedSrc = `/suno-card.html?id=${encodeURIComponent(id.toLowerCase())}${
			title ? `&t=${encodeURIComponent(title)}` : ''
		}`;
		return { embedSrc, title: title || 'Suno song' };
	}

	/**
	 * Audio vote UI: Suno embeds use their provider card; Parascene creations use
	 * the hosted player over the cover art.
	 */
	function injectVoteMediaFromCreation(stage, c, cid) {
		const mediaType = typeof c.media_type === 'string' ? c.media_type : 'image';
		const nsfwBlur = nsfwShouldBlur(c);
		const videoUrl = !nsfwBlur && typeof c.video_url === 'string' ? c.video_url.trim() : '';
		const url = nsfwMediaUrl(typeof c.url === 'string' ? c.url.trim() : '', c, { sourceVariant: 'original' });
		const thumb = nsfwMediaUrl(typeof c.thumbnail_url === 'string' ? c.thumbnail_url.trim() : '', c);
		const nsfwClass = itemIsNsfw(c) ? ' nsfw' : '';
		const idAttr = ` data-vote-media-id="${cid}"`;

		const suno = sunoEmbedFromCreation(c);
		if (suno) {
			setVoteMediaSunoMode(stage, true);
			const artSrc = url || thumb;
			const artHtml = artSrc
				? `<img class="challenge-vote-modal-suno-art${nsfwClass}" src="${escAttr(artSrc)}" alt="" decoding="async" draggable="false" />`
				: `<div class="challenge-vote-modal-suno-art challenge-vote-modal-suno-art--empty" aria-hidden="true"></div>`;
			stage.innerHTML = `<div class="challenge-vote-modal-suno-stage"${idAttr}>
				${artHtml}
				<div class="challenge-vote-modal-suno-dock">
					<iframe class="challenge-vote-modal-suno-embed-iframe" src="${escAttr(suno.embedSrc)}" title="${escAttr(suno.title)}" allow="autoplay; encrypted-media; fullscreen" allowfullscreen referrerpolicy="no-referrer-when-downgrade"></iframe>
				</div>
			</div>`;
			lastVoteMediaCreationId = cid;
			return;
		}
		setVoteMediaSunoMode(stage, false);
		if (mediaType === 'audio' && typeof c.audio_url === 'string' && c.audio_url.trim()) {
			const artSrc = url || thumb;
			const artHtml = artSrc
				? `<img class="challenge-vote-modal-suno-art${nsfwClass}" src="${escAttr(artSrc)}" alt="" decoding="async" draggable="false" />`
				: `<div class="challenge-vote-modal-suno-art challenge-vote-modal-suno-art--empty" aria-hidden="true"></div>`;
			const title = typeof c.title === 'string' && c.title.trim() ? c.title.trim() : 'Audio';
			const duration = Number(c.meta?.audio?.duration);
			const playerUrl = new URL('/audio-card.html', window.location.origin);
			playerUrl.searchParams.set('src', c.audio_url.trim());
			playerUrl.searchParams.set('t', title);
			if (Number.isFinite(duration) && duration > 0) playerUrl.searchParams.set('d', String(duration));
			stage.innerHTML = `<div class="challenge-vote-modal-suno-stage"${idAttr}>
				${artHtml}
				<div class="challenge-vote-modal-suno-dock">
					<iframe class="challenge-vote-modal-suno-embed-iframe" src="${escAttr(`${playerUrl.pathname}${playerUrl.search}`)}" title="${escAttr(title)}" allow="autoplay; encrypted-media; fullscreen" allowfullscreen></iframe>
				</div>
			</div>`;
			lastVoteMediaCreationId = cid;
			return;
		}

		if (mediaType === 'video' && videoUrl) {
			const posterRaw = voteVideoPosterUrl(c);
			const poster = posterRaw ? escAttr(posterRaw) : '';
			stage.innerHTML = `<video class="challenge-vote-modal-video" controls playsinline preload="metadata"${poster ? ` poster="${poster}"` : ''} src="${escAttr(videoUrl)}"${idAttr}></video>`;
			lastVoteMediaCreationId = cid;
			return;
		}
		const imgSrc = url || thumb;
		if (!imgSrc) {
			stage.innerHTML =
				'<p class="challenge-vote-modal-media-fallback" role="status">No media available.</p>';
			lastVoteMediaCreationId = null;
			return;
		}
		stage.innerHTML = `<img class="challenge-vote-modal-media-img${nsfwClass}" src="${escAttr(imgSrc)}" alt="" decoding="async"${idAttr} />`;
		lastVoteMediaCreationId = cid;
	}

	async function renderMedia(stage, row) {
		const cid = row.creationId != null ? Number(row.creationId) : NaN;
		if (!Number.isFinite(cid) || cid <= 0) {
			dropCurrentSlideAsMissing();
			return;
		}

		const existing = stage.querySelector(`[data-vote-media-id="${cid}"]`);
		if (lastVoteMediaCreationId === cid && existing) {
			return;
		}

		const msgId = challengeMessageQueryParam(row);
		const fetchKey = voteFetchCacheKey(cid, msgId);
		const cached = fetchKey && cacheByCreationId.has(fetchKey) ? cacheByCreationId.get(fetchKey) : undefined;
		if (cached !== undefined) {
			if (!overlay) return;
			if (shouldSkipVoteSlideForCreation(cached)) {
				dropCurrentSlideAsMissing();
				return;
			}
			injectVoteMediaFromCreation(stage, creationWithChallengeAudioProof(cached, msgId), cid);
			return;
		}

		setVoteMediaSunoMode(stage, false);
		stage.innerHTML = '<p class="challenge-vote-modal-media-loading" role="status">Loading…</p>';
		const c = await fetchCreation(cid, msgId);
		if (!overlay) return;
		if (shouldSkipVoteSlideForCreation(c)) {
			dropCurrentSlideAsMissing();
			return;
		}
		injectVoteMediaFromCreation(stage, creationWithChallengeAudioProof(c, msgId), cid);
	}

	function paintHeatUi(value) {
		const rootEl = el('[data-challenge-vote-slider]');
		const thumb = el('[data-challenge-vote-thumb]');
		const fill = el('[data-challenge-vote-heat-fill]');
		const glow = el('[data-challenge-vote-heat-glow]');
		if (!(rootEl instanceof HTMLElement)) return;

		const raw = Number(value);
		const v = Number.isFinite(raw) ? raw : 0;
		const frac = thumbFracFromHeatScore(v);
		const roundedAria =
			v <= 0 ? 0 : Math.min(10, Math.max(1, Math.round(v)));

		rootEl.setAttribute('aria-valuenow', String(roundedAria));
		rootEl.dataset.score = String(roundedAria);
		rootEl.classList.toggle('challenge-vote-modal-heat--unpicked', v === 0);
		rootEl.classList.toggle('challenge-vote-modal-heat--hot', roundedAria >= 8);

		const hue = v === 0 ? 218 : heatHue(v);
		rootEl.style.setProperty('--vote-hue', String(hue));

		const glowOpacity =
			v === 0 ? 0.28 : 0.55 + (Math.min(10, Math.max(1, v)) / 10) * 0.35;

		if (thumb instanceof HTMLElement) {
			thumb.style.left = `calc(var(--heat-pad) + (100% - (var(--heat-pad) * 2)) * ${frac})`;
		}
		if (fill instanceof HTMLElement) {
			fill.style.width = `calc(var(--heat-pad) + (100% - (var(--heat-pad) * 2)) * ${frac})`;
		}
		if (glow instanceof HTMLElement) {
			glow.style.opacity = String(glowOpacity);
			glow.style.left = thumb instanceof HTMLElement ? thumb.style.left : '';
		}

		lastPaintedHeatScore = v;
	}

	function syncHintForLiveScore(v) {
		const hint = el('[data-challenge-vote-new-hint]');
		if (!(hint instanceof HTMLElement)) return;
		const live = Number(v);
		const showHint = !Number.isFinite(live) || live === 0;
		hint.textContent = showHint
			? 'Neutral until you move the slider. Cooler toward 1, warmer toward 10. Tap, drag, or use Left/Right keys.'
			: '';
		hint.classList.toggle('challenge-vote-modal-hint--inactive', !showHint);
	}

	function syncDelivery() {
  const status = el('[data-challenge-vote-delivery]'); if (!status) return;
  const delivery = opts.getVoteDelivery?.(slides[slideIdx]?.messageId);
  status.textContent = !delivery ? '' : delivery.status === 'saved' ? 'Vote saved' : delivery.status === 'blocked' ? `Vote not saved: ${delivery.error}. Your selection is kept; retry from Challenges.` : delivery.error ? 'Vote pending — retrying automatically' : 'Saving vote…';
 }
 function syncHeatAndBusyOnly() {
  syncDelivery();
		const row = slides[slideIdx];
		const heatRoot = el('[data-challenge-vote-slider]');
		let score;
		if (opts.setVote && row && !heatRoot?.classList.contains('challenge-vote-modal-heat--dragging')) {
			score = scoreFromChallengeRow(row);
		} else if (pendingHeatScore != null) {
			score = pendingHeatScore;
		} else if (heatNeedsSeedFromRow) {
			score = row ? scoreFromChallengeRow(row) : 0;
			heatNeedsSeedFromRow = false;
		} else {
			score = lastPaintedHeatScore;
		}
		paintHeatUi(score);
		syncHintForLiveScore(score);
		if (heatRoot instanceof HTMLElement) {
			heatRoot.toggleAttribute('aria-disabled', !row || sliderBusy);
			heatRoot.classList.toggle('challenge-vote-modal-heat--busy', sliderBusy);
			const minAria = row && scoreFromChallengeRow(row) >= 1 ? 1 : 0;
			heatRoot.setAttribute('aria-valuemin', String(minAria));
		}
	}

	function syncChrome(opts = {}) {
		const reloadMedia = opts.reloadMedia !== false;
		const controls = el('.challenge-vote-modal-controls');
		if (controls instanceof HTMLElement) {
			controls.hidden = slides.length === 0;
			controls.setAttribute('aria-hidden', slides.length === 0 ? 'true' : 'false');
		}
		if (slides.length === 0) {
			const prevBtn = el('[data-challenge-vote-prev]');
			const nextBtn = el('[data-challenge-vote-next]');
			if (prevBtn instanceof HTMLButtonElement) {
				prevBtn.hidden = true;
				prevBtn.setAttribute('aria-hidden', 'true');
				prevBtn.disabled = true;
			}
			if (nextBtn instanceof HTMLButtonElement) {
				nextBtn.hidden = true;
				nextBtn.setAttribute('aria-hidden', 'true');
				nextBtn.disabled = true;
			}
			const stage = el('[data-challenge-vote-media]');
			if (stage instanceof HTMLElement) {
				setVoteMediaSunoMode(stage, false);
				stage.innerHTML =
					'<p class="challenge-vote-modal-media-fallback challenge-vote-modal-media-fallback--empty" role="status">No entries available to score right now.</p>';
			}
			return;
		}

		const row = slides[slideIdx];
		const prevBtn = el('[data-challenge-vote-prev]');
		const nextBtn = el('[data-challenge-vote-next]');

		const multi = slides.length > 1;
		/* Music (Suno): always show chevrons so single-entry votes still match image layout — both disabled. */
		const showNav = multi || modalTrack === 'suno';
		if (prevBtn instanceof HTMLButtonElement) {
			prevBtn.hidden = !showNav;
			prevBtn.setAttribute('aria-hidden', showNav ? 'false' : 'true');
			prevBtn.disabled = !multi || slideIdx <= 0;
			prevBtn.tabIndex = showNav ? 0 : -1;
		}
		if (nextBtn instanceof HTMLButtonElement) {
			nextBtn.hidden = !showNav;
			nextBtn.setAttribute('aria-hidden', showNav ? 'false' : 'true');
			nextBtn.disabled = !multi || slideIdx >= slides.length - 1;
			nextBtn.tabIndex = showNav ? 0 : -1;
		}

		syncHeatAndBusyOnly();

		if (reloadMedia) {
			void renderMedia(/** @type {HTMLElement} */ (el('[data-challenge-vote-media]')), row);
		}
		prefetchNeighborSlides();
	}

	async function commitSliderScoreImmediate(nextScore) {
		const row = slides[slideIdx];
		if (!row || !row.messageId) return;
		let score = nextScore;
		if (score === 0 && scoreFromChallengeRow(row) >= 1) {
			score = 1;
		}
		const mid = Number(row.messageId);
		const prevScore = scoreFromChallengeRow(row);
		if (score === prevScore) return;

  if (opts.setVote) {
   paintHeatUi(score);
   try {
    opts.setVote(mid, score);
    patchRowViewerChallengeVote(row, score);
    onAfterVote?.();
   } catch(error) {
    patchRowViewerChallengeVote(row, prevScore);
    const status = el('[data-challenge-vote-delivery]');
    if (status) status.textContent = error.message || 'Vote could not be queued. Try again.';
   }
   syncChrome({ reloadMedia: false });
   return;
  }
		pendingHeatScore = score;
		sliderBusy = true;
		syncChrome({ reloadMedia: false });
		try {
			await applyChallengeVoteScore(mid, score, row, toggleReaction);
			if (typeof onAfterVote === 'function') onAfterVote();
		} catch {
			pendingHeatScore = null;
			paintHeatUi(prevScore);
			syncHintForLiveScore(prevScore);
		} finally {
			sliderBusy = false;
			pendingHeatScore = null;
			syncChrome({ reloadMedia: false });
		}
	}

	function go(delta) {
		const next = slideIdx + delta;
		if (next < 0 || next >= slides.length) return;
		flushPendingVoteCommit();
		pendingHeatScore = null;
		const vid = overlay?.querySelector('.challenge-vote-modal-video');
		if (vid instanceof HTMLVideoElement) {
			try {
				vid.pause();
				vid.removeAttribute('src');
				vid.load();
			} catch {
				// ignore
			}
		}
		/* Drop Suno iframes before swap so audio does not keep playing under the next slide. */
		const sunoIframes = overlay?.querySelectorAll('.challenge-vote-modal-suno-embed-iframe');
		if (sunoIframes) {
			for (const frame of sunoIframes) {
				if (frame instanceof HTMLIFrameElement) {
					try {
						frame.src = 'about:blank';
					} catch {
						// ignore
					}
				}
			}
		}
		slideIdx = next;
		heatNeedsSeedFromRow = true;
		syncChrome();
	}

	/** Continuous 1–10 along the track (no rounding). */
	function continuousScoreFromPointer(track, clientX) {
		const r = track.getBoundingClientRect();
		const padRaw = getComputedStyle(track).getPropertyValue('--heat-pad').trim();
		const pad = Number.parseFloat(padRaw) || 18;
		const usable = Math.max(1, r.width - pad * 2);
		const x = Math.min(Math.max(clientX - r.left - pad, 0), usable);
		const raw = 1 + (x / usable) * 9;
		return Math.min(10, Math.max(1, raw));
	}

	/** Maps pointer to committed integer scores 1–10 for API / keyboard parity. */
	function scoreFromPointer(track, clientX) {
		return Math.round(continuousScoreFromPointer(track, clientX));
	}

	function bindHeatControl() {
		const rootEl = overlay?.querySelector('[data-challenge-vote-slider]');
		const track = overlay?.querySelector('[data-challenge-vote-track]');
		if (!(rootEl instanceof HTMLElement && track instanceof HTMLElement)) return;

		let dragPid = /** @type {number | null} */ (null);

		function endDrag(ev) {
			if (dragPid == null || ev.pointerId !== dragPid) return;
			rootEl.classList.remove('challenge-vote-modal-heat--dragging');
			try {
				track.releasePointerCapture(ev.pointerId);
			} catch {
				// ignore
			}
			dragPid = null;
			track.removeEventListener('pointermove', moveDrag);
			track.removeEventListener('pointerup', endDrag);
			track.removeEventListener('pointercancel', endDrag);
			const continuous = continuousScoreFromPointer(track, ev.clientX);
			const committed = scoreFromPointer(track, ev.clientX);
			const row = slides[slideIdx];
			const prevScore = row ? scoreFromChallengeRow(row) : 0;
			paintHeatUi(continuous);
			syncHintForLiveScore(continuous);
			if (committed === prevScore) {
				paintHeatUi(committed);
				syncHintForLiveScore(committed);
				return;
			}
			scheduleVoteCommit(committed);
		}

		function moveDrag(ev) {
			if (dragPid == null || ev.pointerId !== dragPid || sliderBusy) return;
			ev.preventDefault();
			const continuous = continuousScoreFromPointer(track, ev.clientX);
			paintHeatUi(continuous);
			syncHintForLiveScore(continuous);
		}

		const onTrackDown = (ev) => {
			if (sliderBusy || !(ev.isPrimary ?? true)) return;
			ev.preventDefault();
			rootEl.classList.add('challenge-vote-modal-heat--dragging');
			const continuous = continuousScoreFromPointer(track, ev.clientX);
			paintHeatUi(continuous);
			syncHintForLiveScore(continuous);
			dragPid = ev.pointerId;
			try {
				track.setPointerCapture(ev.pointerId);
			} catch {
				// ignore
			}
			track.addEventListener('pointermove', moveDrag);
			track.addEventListener('pointerup', endDrag);
			track.addEventListener('pointercancel', endDrag);
		};

		track.addEventListener('pointerdown', onTrackDown);

		heatDragCleanup = () => {
			rootEl.classList.remove('challenge-vote-modal-heat--dragging');
			track.removeEventListener('pointerdown', onTrackDown);
			track.removeEventListener('pointermove', moveDrag);
			track.removeEventListener('pointerup', endDrag);
			track.removeEventListener('pointercancel', endDrag);
			if (dragPid != null) {
				try {
					track.releasePointerCapture(dragPid);
				} catch {
					// ignore
				}
				dragPid = null;
			}
		};
	}

	/**
	 * Vertical swipe on the media frame (Pointer Events — touch + mouse).
	 * Swipe up → older submission (same as on-screen “down” nav); swipe down → newer (“up” nav).
	 * Arrow/Page keys stay ↑ newer / ↓ older. pointerup on document ends gestures outside the frame.
	 */
	function bindMediaSwipeNav() {
		const mediaEl = overlay?.querySelector('.challenge-vote-modal-media');
		if (!(mediaEl instanceof HTMLElement)) return;

		/** @type {{ x: number, y: number, pid: number } | null} */
		let swipeStart = null;

		const clearStart = (ev) => {
			if (swipeStart && ev.pointerId === swipeStart.pid) swipeStart = null;
		};

		const onPointerDown = (ev) => {
			if (slides.length <= 1) return;
			if (!(ev.isPrimary ?? true)) return;
			swipeStart = { x: ev.clientX, y: ev.clientY, pid: ev.pointerId };
		};

		const onPointerUp = (ev) => {
			if (!swipeStart || ev.pointerId !== swipeStart.pid) return;
			if (slides.length <= 1) {
				swipeStart = null;
				return;
			}
			const dx = ev.clientX - swipeStart.x;
			const dy = ev.clientY - swipeStart.y;
			swipeStart = null;
			const threshold = 28;
			if (Math.abs(dy) < threshold) return;
			if (Math.abs(dx) > Math.abs(dy) * 1.2) return;
			/*
			 * Mobile swipe vs chevrons (same as nextBtn/prevBtn click handlers ~30 lines below):
			 * - Finger moves UP on screen → dy < 0 → go(+1) → older submission → lower chevron “down”.
			 * - Finger moves DOWN → dy > 0 → go(-1) → newer submission → upper chevron “up”.
			 * (Arrow keys unchanged: ↑ newer, ↓ older.)
			 */
			const fingerMovedUp = dy < 0;
			if (fingerMovedUp) go(1);
			else go(-1);
		};

		mediaEl.addEventListener('pointerdown', onPointerDown, { passive: true });
		document.addEventListener('pointerup', onPointerUp, true);
		document.addEventListener('pointercancel', clearStart, true);

		mediaSwipeCleanup = () => {
			mediaEl.removeEventListener('pointerdown', onPointerDown);
			document.removeEventListener('pointerup', onPointerUp, true);
			document.removeEventListener('pointercancel', clearStart, true);
			swipeStart = null;
			mediaSwipeCleanup = null;
		};
	}

	function bindOverlay() {
		if (!overlay) return;

		document.addEventListener('keydown', onVoteModalDocumentKeydown, true);

		for (const dismiss of overlay.querySelectorAll('[data-challenge-vote-dismiss]')) {
			if (dismiss instanceof HTMLButtonElement) {
				dismiss.addEventListener('click', () => destroy(false));
			}
		}

		if (slides.length > 0) {
			const prevBtn = overlay.querySelector('[data-challenge-vote-prev]');
			if (prevBtn instanceof HTMLButtonElement) {
				prevBtn.addEventListener('click', () => go(-1));
			}
			const nextBtn = overlay.querySelector('[data-challenge-vote-next]');
			if (nextBtn instanceof HTMLButtonElement) {
				nextBtn.addEventListener('click', () => go(1));
			}

			bindHeatControl();
			bindMediaSwipeNav();
		}
	}

	function voteModalHeadingText(challengeTitle) {
		const t = typeof challengeTitle === 'string' ? challengeTitle.trim() : '';
		return t || 'Vote';
	}

	return {
		/**
		 * @param {object[]} nextSlides — ranked rows, newest-first order
		 * @param {{ challengeTitle?: string, track?: string }} [openOpts]
		 */
		open(nextSlides, openOpts = {}) {
			slides = Array.isArray(nextSlides) ? nextSlides : [];
			cacheByCreationId = new Map();
			creationFetchInflight = new Map();
			mediaWarmByCreationId = new Set();
			prefetchKeepAlive.length = 0;
			lastVoteMediaCreationId = null;
			modalTrack =
				typeof openOpts.track === 'string' ? openOpts.track.trim().toLowerCase() : '';
			heatNeedsSeedFromRow = true;
			lastPaintedHeatScore = 0;
			// Replace the previous modal within this mounted view.
			destroy(true);

			const headingText = voteModalHeadingText(openOpts.challengeTitle);

			overlay = document.createElement('div');
			overlay.className = 'challenge-vote-modal-overlay';
			overlay.innerHTML = `
				<div class="challenge-vote-modal" role="dialog" aria-modal="true" aria-labelledby="challenge-vote-modal-title" tabindex="-1">
					<header class="challenge-vote-modal-mobile-header">
						<button type="button" class="challenge-vote-modal-back" data-challenge-vote-dismiss aria-label="Back">${arrowBackIcon('challenge-vote-modal-back-icon')}</button>
						<h2 class="challenge-vote-modal-screen-title">${trophyIcon('challenge-vote-modal-screen-icon')}<span>Challenge Vote</span></h2>
					</header>
					<div class="challenge-vote-modal-top">
						<h2 id="challenge-vote-modal-title" class="challenge-vote-modal-title"></h2>
						<button type="button" class="modal-dismiss challenge-vote-modal-close" data-challenge-vote-dismiss aria-label="Close">${MODAL_DISMISS_ICON_SVG}</button>
					</div>
					<div class="challenge-vote-modal-stack">
					<div class="challenge-vote-modal-main">
						<div class="challenge-vote-modal-media-column">
							<button type="button" class="feed-card-group-nav challenge-vote-nav-out challenge-vote-nav-up" data-challenge-vote-prev aria-label="Newer submission" hidden>${navUpSvg}</button>
							<div class="challenge-vote-modal-media">
								<div class="challenge-vote-modal-media-stage" data-challenge-vote-media></div>
							</div>
							<button type="button" class="feed-card-group-nav challenge-vote-nav-out challenge-vote-nav-down" data-challenge-vote-next aria-label="Older submission" hidden>${navDownSvg}</button>
						</div>
					</div>
					<div class="challenge-vote-modal-controls">
						<div class="challenge-vote-modal-heat" data-challenge-vote-slider tabindex="0" role="slider"
							aria-valuemin="0" aria-valuemax="10" aria-valuenow="0"
							aria-label="Vote score: neutral until you move. Arrow Left and Right adjust score (cooler vs warmer). Arrow Up, Down, Page Up, and Page Down switch submissions when there is more than one. Swipe up on the image for the next submission down the list; swipe down for the newer submission.">
							<div class="challenge-vote-modal-heat-track" data-challenge-vote-track>
								<div class="challenge-vote-modal-heat-fill" data-challenge-vote-heat-fill aria-hidden="true"></div>
								<div class="challenge-vote-modal-heat-glow" data-challenge-vote-heat-glow aria-hidden="true"></div>
								<div class="challenge-vote-modal-heat-thumb" data-challenge-vote-thumb>
									<span class="challenge-vote-modal-heat-thumb-inner" aria-hidden="true"></span>
								</div>
							</div>
						</div>
						<p class="challenge-vote-modal-hint-wrap" aria-live="polite">
							<span class="challenge-vote-modal-hint" data-challenge-vote-new-hint></span><span class="challenge-vote-modal-delivery" data-challenge-vote-delivery role="status"></span>
						</p>
					</div>
					</div>
					<div class="challenge-vote-modal-balance" aria-hidden="true"></div>
				</div>
			`;

			document.body.appendChild(overlay);
			unsubscribeVotes = opts.subscribeVotes?.(syncDelivery);
			overlay.classList.toggle('challenge-vote-modal-overlay--empty', slides.length === 0);
			const titleEl = overlay.querySelector('#challenge-vote-modal-title');
			if (titleEl instanceof HTMLElement) titleEl.textContent = headingText;

			document.body.classList.add('modal-open');
			document.documentElement.classList.add('modal-open');
			slideIdx = 0;
			document.addEventListener('parascene:dialog-dismiss', onVoteDialogDismiss);
			rememberVoteDialogHistory();
			bindOverlay();
			syncChrome();
			const panelFocus = overlay.querySelector('.challenge-vote-modal');
			if (panelFocus instanceof HTMLElement) {
				requestAnimationFrame(() => panelFocus.focus());
			}

		},
		isOpen: () => Boolean(overlay?.isConnected),
		refreshDelivery: syncHeatAndBusyOnly,
		destroy
	};
}
