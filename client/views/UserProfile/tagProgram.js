import { nsfwMediaUrl, nsfwShouldBlur } from '../../shared/nsfwPolicy.js';
import { featuredTag } from '../../../shared/featuredHref.js';
import { programLabel } from '../../../shared/featuredProgram.js';

const html = String.raw;

function escapeHtml(value) {
	return String(value ?? '')
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;');
}

function brandMarkup() {
	return html`<a class="tag-program__brand" href="/" data-spa-link aria-label="parascene home"><svg class="tag-program__brand-mark" viewBox="4.2 8.97 178 27.35" aria-hidden="true"><use href="#parascene-brand-paths"></use></svg></a><span class="tag-program__rule" aria-hidden="true"></span>`;
}

function placeholderRow() {
	return '<li><div class="tag-program__row tag-program__row--placeholder" aria-hidden="true"><span class="tag-program__thumb"></span><span class="tag-program__name"><span class="tag-program__placeholder-name"></span></span></div></li>';
}

/** Title already shown on Home, so the program header can paint the real word before the tag fetch. */
export function cachedProgramTitle(tag) {
	const needle = featuredTag(tag);
	if (!needle || typeof localStorage === 'undefined') return '';
	try {
		for (let i = 0; i < localStorage.length; i += 1) {
			const key = localStorage.key(i);
			if (!key || !key.startsWith('prsn-home-v21:')) continue;
			const parsed = JSON.parse(localStorage.getItem(key) || 'null');
			const sections = parsed?.data?.sections;
			if (!Array.isArray(sections)) continue;
			const stories = sections.find((row) => row?.id === 'stories');
			const items = Array.isArray(stories?.items) ? stories.items : [];
			const hit = items.find((item) => featuredTag(item?.tag) === needle || featuredTag(item?.href) === needle);
			const title = String(hit?.title || '').trim();
			if (title) return title;
		}
	} catch { /* Home cache is optional. */ }
	return '';
}

function headingMarkup(title) {
	const label = String(title || '').trim();
	if (!label) return '<span class="tag-program__heading" aria-hidden="true"></span>';
	return `<span class="tag-program__heading">${escapeHtml(label)}</span>`;
}

export function programPlaceholder(tag = '') {
	const rows = Array.from({ length: 7 }, placeholderRow).join('');
	return `<div class="route-header tag-program__header"><div class="route-header-title-row"><h3 class="tag-program__title">${brandMarkup()}${headingMarkup(cachedProgramTitle(tag))}</h3></div></div><div class="tag-program" aria-busy="true" aria-label="Loading"><div class="tag-program__stage"><div class="tag-program__player tag-program__player--placeholder" aria-hidden="true"></div><ol class="tag-program__list">${rows}</ol></div></div>`;
}

/** Add rows until the list fills the player. A sideways thumbnail row already runs offscreen. */
export function fillProgramPlaceholder(root) {
	const list = root?.querySelector?.('.tag-program__list');
	const sample = list?.querySelector('li');
	if (!list || !sample?.querySelector('.tag-program__row--placeholder')) return;
	if (getComputedStyle(list).flexDirection === 'row') return;
	const rowHeight = sample.getBoundingClientRect().height;
	if (!rowHeight) return;
	const target = () => {
		const scrolling = getComputedStyle(list).overflowY !== 'visible';
		if (scrolling) return list.clientHeight;
		const top = list.getBoundingClientRect().top;
		return Math.max(0, window.innerHeight - Math.max(top, 0));
	};
	let guard = 0;
	while (list.querySelectorAll('li').length * rowHeight + 1 < target() && guard < 40) {
		list.insertAdjacentHTML('beforeend', placeholderRow());
		guard += 1;
	}
}

function posterUrl(item) {
	return nsfwMediaUrl(item?.thumbnail_url || item?.url || '', item);
}

function mediaKind(item) {
	const kind = String(item?.media_type || item?.meta?.media_type || '').toLowerCase();
	if (kind === 'video' || kind === 'audio' || kind === 'image') return kind;
	if (item?.video_url) return 'video';
	if (item?.audio_url) return 'audio';
	return 'image';
}

function youtubeEmbed(item, { autoplay = false } = {}) {
	if (nsfwShouldBlur(item)) return '';
	const imported = item?.meta?.import;
	if (!imported || typeof imported !== 'object' || Array.isArray(imported)) return '';
	const embedUrl = typeof imported.embed_url === 'string' ? imported.embed_url.trim() : '';
	const videoId = typeof imported.video_id === 'string' ? imported.video_id.trim() : '';
	let embedSrc = '';
	if (embedUrl) {
		try {
			const parsed = new URL(embedUrl);
			const host = parsed.hostname.toLowerCase();
			const allowed = host === 'www.youtube-nocookie.com' || host === 'youtube-nocookie.com' || host === 'www.youtube.com' || host === 'youtube.com';
			if (allowed && parsed.pathname.startsWith('/embed/')) embedSrc = parsed.toString();
		} catch {
			embedSrc = '';
		}
	}
	if (!embedSrc && /^[a-zA-Z0-9_-]{6,}$/.test(videoId)) {
		embedSrc = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?rel=0`;
	}
	if (!embedSrc) return '';
	try {
		const playUrl = new URL(embedSrc);
		playUrl.searchParams.set('enablejsapi', '1');
		if (typeof location !== 'undefined' && location.origin && location.origin !== 'null') {
			playUrl.searchParams.set('origin', location.origin);
		}
		if (autoplay) playUrl.searchParams.set('autoplay', '1');
		return playUrl.toString();
	} catch {
		return embedSrc;
	}
}

/** Player state from a YouTube widget message. 0 is the end, 1 is playing, 2 is paused. */
export function youtubePlayerState(data) {
	if (!data || typeof data !== 'object') return null;
	if (data.event === 'onStateChange') {
		const info = data.info;
		const state = typeof info === 'number' ? info : Number(info && typeof info === 'object' ? info.playerState : info);
		return Number.isFinite(state) ? state : null;
	}
	if (data.event === 'infoDelivery' && typeof data.info?.playerState === 'number') return data.info.playerState;
	return null;
}

/** YouTube posts this when playback reaches the end. Pausing is a different state. */
export function youtubePlaybackEnded(data) {
	return data?.event === 'onStateChange' && youtubePlayerState(data) === 0;
}

function youtubeVideoId(item) {
	const imported = item?.meta?.import;
	if (!imported || typeof imported !== 'object' || Array.isArray(imported)) return '';
	const videoId = typeof imported.video_id === 'string' ? imported.video_id.trim() : '';
	if (/^[a-zA-Z0-9_-]{6,}$/.test(videoId)) return videoId;
	const embedUrl = typeof imported.embed_url === 'string' ? imported.embed_url.trim() : '';
	try {
		const parsed = new URL(embedUrl);
		const fromPath = parsed.pathname.split('/').filter(Boolean).pop() || '';
		return /^[a-zA-Z0-9_-]{6,}$/.test(fromPath) ? fromPath : '';
	} catch {
		return '';
	}
}

function postYouTube(iframe, payload) {
	iframe.contentWindow?.postMessage(JSON.stringify({
		...payload,
		id: iframe.id,
		channel: 'widget'
	}), '*');
}

function subscribeYouTube(iframe) {
	postYouTube(iframe, { event: 'listening' });
	postYouTube(iframe, { event: 'command', func: 'addEventListener', args: ['onStateChange'] });
}

function playableSrc(item) {
	if (nsfwShouldBlur(item)) return '';
	if (youtubeEmbed(item)) return youtubeEmbed(item);
	const kind = mediaKind(item);
	if (kind === 'video') return String(item?.video_url || '').trim();
	if (kind === 'audio') return String(item?.audio_url || '').trim();
	return '';
}

function formatTime(seconds) {
	if (!Number.isFinite(seconds) || seconds <= 0) return '';
	const total = Math.round(seconds);
	const hours = Math.floor(total / 3600);
	const minutes = Math.floor((total % 3600) / 60);
	const remain = total % 60;
	const clock = `${minutes}:${String(remain).padStart(2, '0')}`;
	return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${String(remain).padStart(2, '0')}` : clock;
}

function checkMarkup() {
	return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"/></svg>';
}

function playGlyphMarkup() {
	return '<span class="chat-doom-play-overlay-inner"><svg class="chat-doom-play-glyph" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"></path></svg></span>';
}

function playOverlayMarkup() {
	return `<span class="chat-doom-play-overlay" aria-hidden="true">${playGlyphMarkup()}</span>`;
}

function flatItems(program) {
	return program.sections.flatMap((section) => section.items);
}

export function mountTagProgram(container, program, { navigate, tag = '', own = () => {} } = {}) {
	const items = flatItems(program);
	const labels = new Map(items.map((item, index) => [Number(item.id), programLabel(item.title, index + 1)]));
	const title = program.title || (tag ? `#${tag}` : 'Story');
	const linkRow = program.links?.length
		? html`<div class="tag-program__links">${program.links.map((link) => {
			const label = link.label || link.href;
			return html`<a class="tag-program__link" href="${escapeHtml(link.href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(label)}</a>`;
		}).join('')}</div>`
		: '';
	const sections = program.sections.map((section) => {
		const heading = section.title
			? html`<li class="tag-program__section" role="presentation">${escapeHtml(section.title)}</li>`
			: '';
		const rows = section.items.map((item) => {
			const label = labels.get(Number(item.id));
			const poster = posterUrl(item);
			const thumb = poster
				? html`<img class="tag-program__thumb" src="${escapeHtml(poster)}" alt="" draggable="false">`
				: html`<span class="tag-program__thumb tag-program__thumb--empty" aria-hidden="true"></span>`;
			return html`<li><button type="button" class="tag-program__row" data-program-id="${Number(item.id)}" aria-label="${escapeHtml(label)}">${thumb}<span class="tag-program__name">${escapeHtml(label)}</span><span class="tag-program__time" data-program-time></span><span class="tag-program__check">${checkMarkup()}</span></button></li>`;
		}).join('');
		return heading + rows;
	}).join('');
	const other = program.other.length
		? html`<section class="tag-program__other" aria-label="Other"><h4 class="tag-program__other-title">Other</h4><div class="tag-program__other-grid">${program.other.map((item) => otherCard(item)).join('')}</div></section>`
		: '';
	container.innerHTML = html`
		<div class="route-header tag-program__header">
			<div class="route-header-title-row">
				<h3 class="tag-program__title">${brandMarkup()}<span class="tag-program__heading">${escapeHtml(title)}</span></h3>
			</div>
			${linkRow}
		</div>
		<div class="tag-program">
			<div class="tag-program__stage">
				<div class="tag-program__player">
					<div class="tag-program__frame" data-program-frame></div>
					<button type="button" class="chat-doom-play-overlay tag-program__play" data-program-play aria-label="Play">${playGlyphMarkup()}</button>
					<div class="tag-program__caption" data-program-caption></div>
				</div>
				<ol class="tag-program__list">${sections}</ol>
			</div>
			${other}
		</div>
	`;
	const byId = new Map(items.map((item) => [Number(item.id), item]));
	const frame = container.querySelector('[data-program-frame]');
	const playButton = container.querySelector('[data-program-play]');
	const caption = container.querySelector('[data-program-caption]');
	const list = container.querySelector('.tag-program__list');
	let currentId = 0;
	let player = null;
	let playerSerial = 0;
	let sawPlayback = false;

	function onYouTubeMessage(event) {
		if (!(player instanceof HTMLIFrameElement) || event.source !== player.contentWindow) return;
		let host = '';
		try {
			host = new URL(event.origin).hostname;
		} catch {
			return;
		}
		if (host !== 'www.youtube.com' && host !== 'youtube.com' && host !== 'www.youtube-nocookie.com' && host !== 'youtube-nocookie.com') return;
		let data = event.data;
		if (typeof data === 'string') {
			try {
				data = JSON.parse(data);
			} catch {
				return;
			}
		}
		const state = youtubePlayerState(data);
		if (state === 1) sawPlayback = true;
		if (state !== 0 || !sawPlayback) return;
		sawPlayback = false;
		const next = items[items.findIndex((entry) => Number(entry.id) === currentId) + 1];
		const nextVideoId = youtubeVideoId(next);
		if (next && nextVideoId) {
			markCurrent(Number(next.id));
			postYouTube(player, { event: 'command', func: 'loadVideoById', args: [nextVideoId] });
			return;
		}
		if (next) show(Number(next.id), { autoplay: true });
	}
	window.addEventListener('message', onYouTubeMessage);
	own(() => window.removeEventListener('message', onYouTubeMessage));

	function reveal(row) {
		if (!list || !row) return;
		const listBox = list.getBoundingClientRect();
		const rowBox = row.getBoundingClientRect();
		if (list.scrollWidth > list.clientWidth + 1) {
			if (rowBox.left < listBox.left) list.scrollLeft -= listBox.left - rowBox.left;
			else if (rowBox.right > listBox.right) list.scrollLeft += rowBox.right - listBox.right;
		}
		if (list.scrollHeight > list.clientHeight + 1) {
			if (rowBox.top < listBox.top) list.scrollTop -= listBox.top - rowBox.top;
			else if (rowBox.bottom > listBox.bottom) list.scrollTop += rowBox.bottom - listBox.bottom;
		}
	}

	function markCurrent(id) {
		currentId = id;
		for (const row of container.querySelectorAll('.tag-program__row')) {
			const on = Number(row.dataset.programId) === id;
			row.classList.toggle('is-current', on);
			row.setAttribute('aria-current', on ? 'true' : 'false');
			if (on) reveal(row);
		}
		const label = labels.get(id) || '';
		if (caption) caption.textContent = label;
		const item = byId.get(id);
		const kind = mediaKind(item);
		playButton.hidden = kind === 'image';
	}

	function show(id, { autoplay = false } = {}) {
		const item = byId.get(id);
		if (!item || !frame) return;
		if (player) {
			if (typeof player.pause === 'function') player.pause();
			if (typeof player.load === 'function') {
				player.removeAttribute('src');
				player.load();
			}
			player = null;
		}
		frame.replaceChildren();
		frame.classList.remove('is-playing');
		sawPlayback = false;
		const poster = posterUrl(item);
		const kind = mediaKind(item);
		const embed = youtubeEmbed(item, { autoplay });
		const src = embed || playableSrc(item);
		if (poster) {
			const image = document.createElement('img');
			image.className = 'tag-program__still';
			image.alt = '';
			image.draggable = false;
			image.src = poster;
			frame.appendChild(image);
		}
		if (embed && autoplay) {
			const iframe = document.createElement('iframe');
			iframe.id = `tag-program-yt-${Number(item.id)}-${++playerSerial}`;
			iframe.className = 'tag-program__media';
			iframe.title = labels.get(Number(item.id)) || 'Video';
			iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen';
			iframe.allowFullscreen = true;
			iframe.referrerPolicy = 'strict-origin-when-cross-origin';
			iframe.addEventListener('load', () => subscribeYouTube(iframe));
			const src = new URL(embed);
			src.searchParams.set('widgetid', iframe.id);
			iframe.src = src.toString();
			frame.appendChild(iframe);
			frame.classList.add('is-playing');
			player = iframe;
		} else if (!embed && src && (kind === 'video' || kind === 'audio')) {
			const media = document.createElement(kind === 'audio' ? 'audio' : 'video');
			media.className = 'tag-program__media';
			media.controls = true;
			media.playsInline = true;
			media.preload = 'metadata';
			if (poster && kind === 'video') media.poster = poster;
			media.addEventListener('loadedmetadata', () => {
				const row = container.querySelector(`[data-program-id="${id}"] [data-program-time]`);
				if (row) row.textContent = formatTime(media.duration);
			});
			media.addEventListener('play', () => frame.classList.add('is-playing'));
			media.addEventListener('pause', () => frame.classList.remove('is-playing'));
			media.addEventListener('ended', () => {
				frame.classList.remove('is-playing');
				const next = items[items.findIndex((entry) => Number(entry.id) === id) + 1];
				if (next) show(Number(next.id), { autoplay: true });
			});
			frame.appendChild(media);
			media.src = src;
			player = media;
			if (autoplay) {
				const played = media.play();
				if (played && typeof played.catch === 'function') played.catch(() => {});
			}
		}
		markCurrent(id);
	}

	list?.addEventListener('click', (event) => {
		const row = event.target.closest('.tag-program__row');
		if (!row) return;
		const id = Number(row.dataset.programId);
		if (!byId.has(id)) return;
		if (id === currentId && player && typeof player.play === 'function') {
			const played = player.play();
			if (played && typeof played.catch === 'function') played.catch(() => {});
			return;
		}
		show(id, { autoplay: Boolean(playableSrc(byId.get(id))) });
	});
	playButton?.addEventListener('click', () => {
		const item = byId.get(currentId);
		if (!item) return;
		if (!playableSrc(item)) {
			navigate?.(`/creations/${currentId}`, item);
			return;
		}
		if (!player || player.tagName === 'IFRAME') show(currentId, { autoplay: true });
		else {
			const played = player.play();
			if (played && typeof played.catch === 'function') played.catch(() => {});
		}
	});
	container.querySelector('.tag-program__other-grid')?.addEventListener('click', (event) => {
		const card = event.target.closest('[data-program-other]');
		if (!card) return;
		const id = Number(card.dataset.programOther);
		const item = program.other.find((entry) => Number(entry.id) === id);
		if (item) navigate?.(`/creations/${id}`, item);
	});
	show(program.startId);
}

function otherCard(item) {
	const kind = mediaKind(item);
	const poster = posterUrl(item);
	const title = String(item?.title || '').trim() || 'Untitled';
	const image = poster
		? html`<img class="tag-program__other-img" src="${escapeHtml(poster)}" alt="" draggable="false">`
		: '';
	const play = kind === 'video' || kind === 'audio'
		? playOverlayMarkup()
		: '';
	return html`<button type="button" class="tag-program__other-card" data-program-other="${Number(item.id)}" aria-label="${escapeHtml(title)}">${image}${play}<span class="tag-program__other-name">${escapeHtml(title)}</span></button>`;
}
