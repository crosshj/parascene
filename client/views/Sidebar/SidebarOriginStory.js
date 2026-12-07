import { iconMarkup } from '../../components/Icon/Icon.js';
import { escapeHtml } from '../../utils/dom.js';
import { setButtonBusy } from '../../shared/buttonBusy.js';
import { dialogShell } from './SidebarSectionModals.js';
import './SidebarOriginStory.css';

const USERNAME_PATTERN = /^[a-z0-9][a-z0-9_]{2,23}$/;
const USERNAME_RULE = '3–24 lowercase letters, numbers or underscores.';
const TRY_POLL_MS = 2000;
const TRY_MAX_POLLS = 120;
const STEP_LABELS = { account: 'Create your account', username: 'Claim your name', avatar: 'Choose your avatar' };
const DONE_ICON = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="m8.5 12.2 2.4 2.3 4.6-4.9"/></svg>';
const STEP_ICONS = {
	account: iconMarkup('user'),
	username: '<span class="origin-story__at">@</span>',
	avatar: iconMarkup('user')
};

function sparkle(x, y, size, modifier = '') {
	const s = size / 2;
	const k = size / 8;
	return `<path class="origin-art__spark${modifier ? ` origin-art__spark--${modifier}` : ''}" d="M${x} ${y - s}c${k} ${s - k} ${2 * k} ${s - 2 * k} ${s} ${s}-${s - 2 * k} ${k}-${s - k} ${2 * k}-${s} ${s}c-${k}-${s - k}-${2 * k}-${s - 2 * k}-${s}-${s} ${s - 2 * k}-${k} ${s - k}-${2 * k} ${s}-${s}Z"/>`;
}

const DEFAULT_SPARKS = sparkle(130, 22, 32) + sparkle(30, 67, 18) + sparkle(226, 29, 22, 'green');

function artFrame(content, { sparks = DEFAULT_SPARKS } = {}) {
	return `<svg class="origin-art" viewBox="0 0 260 150" aria-hidden="true">
		<ellipse class="origin-art__orbit" cx="130" cy="96" rx="118" ry="34"/>
		${content}
		${sparks}
		<circle class="origin-art__dot" cx="74" cy="20" r="3"/>
		<circle class="origin-art__dot" cx="244" cy="90" r="3"/>
		<circle class="origin-art__dot origin-art__dot--green" cx="58" cy="130" r="3"/>
	</svg>`;
}

// Its embedded <style> is document-global, so every rule is scoped to .origin-art--book.
const BOOK_ART = `<svg class="origin-art origin-art--book" viewBox="0 0 260 150" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
	<defs>
		<radialGradient id="originGlow" cx="50%" cy="45%" r="60%">
			<stop class="origin-art__glow-stop" offset="0%" stop-opacity=".30"/>
			<stop class="origin-art__glow-stop" offset="100%" stop-opacity="0"/>
		</radialGradient>
		<linearGradient id="coverGrad" x1="0%" y1="0%" x2="100%" y2="100%">
			<stop class="origin-art__cover-stop-start" offset="0%"/>
			<stop class="origin-art__cover-stop-end" offset="100%"/>
		</linearGradient>
		<linearGradient id="pageGrad" x1="0%" y1="0%" x2="100%" y2="100%">
			<stop class="origin-art__page-stop-start" offset="0%"/>
			<stop class="origin-art__page-stop-end" offset="100%"/>
		</linearGradient>
		<linearGradient id="coinGrad" x1="0%" y1="0%" x2="100%" y2="100%">
			<stop class="origin-art__coin-stop-start" offset="0%"/>
			<stop class="origin-art__coin-stop-end" offset="100%"/>
		</linearGradient>
		<filter id="softGlow" x="-40%" y="-40%" width="180%" height="180%">
			<feGaussianBlur stdDeviation="8" result="blur"/>
			<feMerge>
				<feMergeNode in="blur"/>
				<feMergeNode in="SourceGraphic"/>
			</feMerge>
		</filter>
		<style>
			.origin-art--book .origin-art__glow { fill: url(#originGlow); }
			.origin-art--book .origin-art__glow-stop { stop-color: var(--color-purple); }
			.origin-art--book .origin-art__orbit { fill: none; stroke: var(--color-purple-fg); stroke-opacity: .45; stroke-width: 1.5; stroke-dasharray: 4 7; }
			.origin-art--book .origin-art__book-shadow { fill: var(--color-purple); opacity: .14; }
			.origin-art--book .origin-art__cover-stop-start { stop-color: #8b5cf6; }
			.origin-art--book .origin-art__cover-stop-end { stop-color: #5b21b6; }
			.origin-art--book .origin-art__page-stop-start { stop-color: #ffffff; }
			.origin-art--book .origin-art__page-stop-end { stop-color: #efe7ff; }
			.origin-art--book .origin-art__cover { fill: url(#coverGrad); stroke: #6d28d9; stroke-width: 2.2; stroke-linejoin: round; }
			.origin-art--book .origin-art__spine { fill: none; stroke: #a78bfa; stroke-opacity: .8; stroke-width: 2; stroke-linecap: round; }
			.origin-art--book .origin-art__page { fill: url(#pageGrad); stroke: #c4b5fd; stroke-width: 1.6; stroke-linejoin: round; }
			.origin-art--book .origin-art__page-shade { fill: #a78bfa; opacity: .14; }
			.origin-art--book .origin-art__lines { fill: none; stroke: var(--color-purple); stroke-width: 2.1; stroke-linecap: round; opacity: .42; }
			.origin-art--book .origin-art__coin-stop-start { stop-color: var(--gradient-action-1); }
			.origin-art--book .origin-art__coin-stop-end { stop-color: var(--gradient-action-2); }
			.origin-art--book .origin-art__coin-glow { fill: var(--gradient-action-2); opacity: .4; }
			.origin-art--book .origin-art__coin-halo { fill: var(--surface); }
			.origin-art--book .origin-art__coin-ring { fill: url(#coinGrad); stroke: var(--gradient-action-border); stroke-width: 2.2; }
			.origin-art--book .origin-art__coin-shine { fill: #ffffff; opacity: .28; }
			.origin-art--book .origin-art__coin-inner { fill: none; stroke: rgba(255, 255, 255, .35); stroke-width: 1.5; }
			.origin-art--book .origin-art__coin-text { font: 800 19px system-ui, sans-serif; fill: var(--gradient-action-text); letter-spacing: .5px; }
			.origin-art--book .origin-art__spark { fill: var(--color-purple); opacity: .7; }
			.origin-art--book .origin-art__spark--green { fill: var(--color-green); opacity: .85; }
			@media (prefers-color-scheme: dark) {
				.origin-art--book .origin-art__book-shadow { fill: #120f1d; opacity: .45; }
				.origin-art--book .origin-art__cover-stop-start { stop-color: #46315f; }
				.origin-art--book .origin-art__cover-stop-end { stop-color: #2b213b; }
				.origin-art--book .origin-art__page-stop-start { stop-color: #f1e9ff; }
				.origin-art--book .origin-art__page-stop-end { stop-color: #cbb6ee; }
				.origin-art--book .origin-art__cover { stroke: #b695ef; }
				.origin-art--book .origin-art__spine { stroke: #cfb6ff; stroke-opacity: .75; }
				.origin-art--book .origin-art__page { stroke: #d9c6ff; }
				.origin-art--book .origin-art__page-shade { fill: #a88ed8; opacity: .18; }
				.origin-art--book .origin-art__lines { stroke: #8f78bc; opacity: .95; }
				.origin-art--book .origin-art__spark { fill: var(--color-purple-fg); opacity: .75; }
				.origin-art--book .origin-art__spark--green { fill: var(--color-green-fg); opacity: 1; }
			}
			.origin-art--book .origin-art__dot { fill: color-mix(in srgb, var(--color-purple) 60%, transparent); }
			.origin-art--book .origin-art__dot--green { fill: var(--color-green); }
		</style>
	</defs>
	<ellipse class="origin-art__glow" cx="130" cy="78" rx="112" ry="70"/>
	<ellipse class="origin-art__orbit" cx="130" cy="96" rx="112" ry="30"/>
	<g class="origin-art__book">
		<path class="origin-art__book-shadow" d="M130 137c-25-10-53-13-84-9V60c31-4 59-1 84 10 25-11 53-14 84-10v68c-31-4-59-1-84 9Z"/>
		<path class="origin-art__cover" d="M130 132c-24-12-54-15-88-10V54c34-5 64-2 88 10 24-12 54-15 88-10v68c-34-5-64-2-88 10Z"/>
		<path class="origin-art__page" d="M130 57c-18-11-44-15-75-12v70c31-3 56 1 75 13Z"/>
		<path class="origin-art__page" d="M130 57c18-11 44-15 75-12v70c-31-3-56 1-75 13Z"/>
		<path class="origin-art__page-shade" d="M130 57c-14-8-34-12-58-12v8c23 0 43 3 58 11Z"/>
		<path class="origin-art__page-shade" d="M130 57c14-8 34-12 58-12v8c-23 0-43 3-58 11Z"/>
		<path class="origin-art__spine" d="M130 57v75"/>
		<path class="origin-art__lines" d="M69 67c15-2 30 1 45 8"/>
		<path class="origin-art__lines" d="M69 81c15-2 30 1 45 8"/>
		<path class="origin-art__lines" d="M69 95c15-2 30 1 45 8"/>
		<path class="origin-art__lines" d="M146 75c15-7 29-9 45-8"/>
		<path class="origin-art__lines" d="M146 89c15-7 29-9 45-8"/>
		<path class="origin-art__lines" d="M146 103c15-7 29-9 45-8"/>
	</g>
	<g class="origin-art__coin" transform="translate(198 112)">
		<circle class="origin-art__coin-glow" r="24" filter="url(#softGlow)"/>
		<circle class="origin-art__coin-halo" r="21.5"/>
		<circle class="origin-art__coin-ring" r="18.5"/>
		<ellipse class="origin-art__coin-shine" cx="-4" cy="-10" rx="9" ry="3.5" transform="rotate(-20 -4 -10)"/>
		<circle class="origin-art__coin-inner" r="13.5"/>
		<text class="origin-art__coin-text" y="6" text-anchor="middle">P</text>
	</g>
	<path class="origin-art__spark" d="M130 8c3.5 10 6.5 7 14 14-7.5 3.5-10.5 6.5-14 14-3.5-7.5-6.5-10.5-14-14 7.5-7 10.5-4 14-14Z"/>
	<path class="origin-art__spark" d="M31 57c2.2 6.5 4.3 4.3 8.6 8.6-4.3 2.2-6.4 4.3-8.6 8.6-2.2-4.3-4.3-6.4-8.6-8.6 4.3-4.3 6.4-2.1 8.6-8.6Z"/>
	<path class="origin-art__spark origin-art__spark--green" d="M226 18c2.8 8.2 5.5 5.5 11 11-5.5 2.8-8.2 5.5-11 11-2.8-5.5-5.5-8.2-11-11 5.5-5.5 8.2-2.8 11-11Z"/>
	<circle class="origin-art__dot" cx="74" cy="20" r="3"/>
	<circle class="origin-art__dot" cx="242" cy="92" r="3"/>
	<circle class="origin-art__dot origin-art__dot--green" cx="58" cy="129" r="3"/>
</svg>`;

const TAG_ART = artFrame(`<g class="origin-art__tag" transform="rotate(-10 130 84)">
		<path class="origin-art__cover" d="M74 60h96l36 30-36 30H74a12 12 0 0 1-12-12V72a12 12 0 0 1 12-12Z" transform="translate(4 6)"/>
		<path class="origin-art__page" d="M74 60h96l36 30-36 30H74a12 12 0 0 1-12-12V72a12 12 0 0 1 12-12Z"/>
		<circle class="origin-art__hole" cx="180" cy="90" r="5"/>
		<text class="origin-art__at" x="122" y="106" text-anchor="middle">@</text>
	</g>`);

const PORTRAIT_ART = artFrame(`<g class="origin-art__portrait">
		<circle class="origin-art__page" cx="130" cy="80" r="60"/>
		<circle class="origin-art__lines" cx="130" cy="68" r="18"/>
		<path class="origin-art__lines" d="M96 124c5-18 18-28 34-28s29 10 34 28"/>
	</g>`, { sparks: sparkle(58, 34, 26) + sparkle(28, 92, 16) + sparkle(208, 26, 22, 'green') });

const CARD_ART = `<svg class="sidebar-view__origin-art" viewBox="0 0 48 48" aria-hidden="true">
	<circle class="sidebar-view__origin-art-disc" cx="24" cy="26" r="18"/>
	<path class="sidebar-view__origin-art-book" d="M24 21.5c-3.6-2.6-8.1-3.5-12.8-2.7v13.8c4.7-.8 9.2.1 12.8 2.7 3.6-2.6 8.1-3.5 12.8-2.7V18.8c-4.7-.8-9.2.1-12.8 2.7Z" stroke-width="1.7" stroke-linejoin="round"/>
	<path class="sidebar-view__origin-art-lines" d="M24 21.5v13.9" fill="none" stroke-width="1.4" stroke-linecap="round"/>
	<path class="sidebar-view__origin-art-lines" d="M14.2 23.9c2.5-.3 5 .1 7 1.2M14.2 27.4c2.5-.3 5 .1 7 1.2M27.8 25.1c2-1.1 4.5-1.5 7-1.2M27.8 28.6c2-1.1 4.5-1.5 7-1.2" fill="none" stroke-width="1.15" stroke-linecap="round" opacity=".85"/>
	<path class="sidebar-view__origin-art-spark" d="M37 5.5Q38 9 41.5 10Q38 11 37 14.5Q36 11 32.5 10Q36 9 37 5.5Z"/>
	<circle class="sidebar-view__origin-art-dot" cx="8" cy="11" r="1.8"/>
</svg>`;

export function activeOriginStory(user) {
	const story = user?.origin_story;
	return story && !story.complete ? story : null;
}

function progressMarkup(story, className, currentKey = '') {
	return (story?.steps || []).map((step) => {
		const state = step.done ? ' is-done' : step.key === currentKey ? ' is-current' : '';
		return `<span class="${className}${state}"></span>`;
	}).join('');
}

export function originStoryMarkup(story) {
	const left = Math.max(0, (Number(story.possible) || 0) - (Number(story.earned) || 0));
	const subtitle = `${left} credits left to earn`;
	return `<button class="sidebar-view__origin-card" type="button" data-origin-open="help" aria-label="Your origin story, ${escapeHtml(subtitle)}">
		${CARD_ART}
		<span class="sidebar-view__origin-text">
			<span class="sidebar-view__origin-title">Your origin story</span>
			<span class="sidebar-view__origin-subtitle">${escapeHtml(subtitle)}</span>
		</span>
		${iconMarkup('chevronRight', 'sidebar-view__origin-chevron')}
		<span class="sidebar-view__origin-bar" aria-hidden="true">${progressMarkup(story, 'sidebar-view__origin-bar-step')}</span>
	</button>`;
}

function buildAvatarPrompt(description) {
	const variation = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
	return [
		`Portrait of ${description}. Avoid showing body, focus on face and head.`,
		'Head-and-shoulders framing, square composition.',
		'Clean, plain and simple background colorful and contrasting with subject.',
		'Expressive eyes, clear facial details, emotive head position.',
		'Stylized digital portrait suitable for a social profile photo.',
		`No text, no logo, no watermark, no frame. Variation hint: ${variation}.`
	].join('\n');
}

async function readJson(response) {
	return response.json().catch(() => null);
}

async function saveProfile(fields) {
	const body = new FormData();
	for (const [key, value] of Object.entries(fields)) body.append(key, value);
	const response = await fetch('/api/profile', { method: 'POST', credentials: 'include', body });
	const data = await readJson(response);
	if (!response.ok) throw Object.assign(new Error(data?.message || data?.error || 'Could not save.'), { status: response.status, data });
	return data;
}

async function generatePortrait(description, isCancelled) {
	await fetch('/api/policy/seen', {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		credentials: 'include',
		body: JSON.stringify({ tz: Intl.DateTimeFormat().resolvedOptions()?.timeZone || '', screen: `${screen.width}x${screen.height}` })
	}).catch(() => null);
	const response = await fetch('/api/try/create', {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		credentials: 'include',
		body: JSON.stringify({ prompt: buildAvatarPrompt(description), context: { source: 'profile_avatar', feature: 'origin_story_avatar' } })
	});
	const created = await readJson(response);
	if (!response.ok) throw new Error(created?.message || created?.error || 'Could not start the portrait.');
	if (created?.status === 'completed' && typeof created.url === 'string' && created.url.trim()) return created.url.trim();
	for (let attempt = 0; attempt < TRY_MAX_POLLS; attempt++) {
		await new Promise((resolve) => setTimeout(resolve, TRY_POLL_MS));
		if (isCancelled()) return null;
		const list = await fetch('/api/try/list', { credentials: 'include' }).then((res) => (res.ok ? readJson(res) : null), () => null);
		const item = Array.isArray(list) ? list.find((entry) => Number(entry?.id) === Number(created?.id)) : null;
		if (item?.status === 'completed' && typeof item.url === 'string' && item.url.trim()) return item.url.trim();
		if (item?.status === 'failed') throw new Error(String(item.meta?.error || '').trim() || 'The portrait failed. Try again.');
	}
	throw new Error('The portrait took too long. Try again.');
}

// One dialog walks the whole origin story: the overview, then each unfinished step in place.
export function mountOriginStoryDialog({ getStory, getUserId, refreshSession, refreshCredits } = {}) {
	const draftKey = () => `prsn-origin-avatar-draft:${getUserId?.() || 'me'}`;
	function readAvatarDraft() {
		try {
			const draft = JSON.parse(localStorage.getItem(draftKey()) || '{}');
			return {
				prompt: typeof draft?.prompt === 'string' ? draft.prompt : '',
				tryUrl: typeof draft?.tryUrl === 'string' ? draft.tryUrl : ''
			};
		} catch {
			return { prompt: '', tryUrl: '' };
		}
	}
	function writeAvatarDraft(changes) {
		try { localStorage.setItem(draftKey(), JSON.stringify({ ...readAvatarDraft(), ...changes })); } catch { /* Storage may be unavailable. */ }
	}
	function clearAvatarDraft() {
		try { localStorage.removeItem(draftKey()); } catch { /* Storage may be unavailable. */ }
	}

	const shell = dialogShell({ title: 'Your origin story', label: 'Your origin story' });
	shell.dialog.classList.add('origin-story');
	shell.dialog.querySelector('.app-dialog__title').innerHTML = `${iconMarkup('book', 'origin-story__title-icon')}<span>Your origin story</span>`;
	shell.body.innerHTML = `<section class="origin-story__view" data-origin-view="overview"></section>
		<section class="origin-story__view" data-origin-view="username" hidden>
			${TAG_ART}
			<div class="origin-story__progress" data-origin-progress></div>
			<h3 class="origin-story__headline">Claim your name.</h3>
			<p class="origin-story__lede">How should the community know you?</p>
			<label class="origin-story__label" for="origin-username">Username</label>
			<div class="sidebar-section-dialog__input origin-story__prefix-field">
				<span aria-hidden="true">@</span>
				<input id="origin-username" type="text" maxlength="24" autocomplete="off" spellcheck="false" autocapitalize="off" placeholder="mina_lane" data-origin-username>
			</div>
			<p class="origin-story__hint" data-origin-availability>${USERNAME_RULE}</p>
			<p class="origin-story__hint origin-story__hint--info">${iconMarkup('info', 'origin-story__hint-icon')}<span>Choose carefully. Your username is permanent.</span></p>
			<button type="button" class="btn-primary btn-gradient origin-story__action" data-origin-save="username">Claim name · +25 credits</button>
		</section>
		<section class="origin-story__view" data-origin-view="avatar" hidden>
			<div class="origin-story__portrait">${PORTRAIT_ART}<img alt="" data-origin-preview-image hidden></div>
			<div class="origin-story__progress" data-origin-progress></div>
			<h3 class="origin-story__headline">Choose your avatar.</h3>
			<p class="origin-story__lede">Give the community a face to go with your name.</p>
			<label class="origin-story__label" for="origin-character">Character</label>
			<textarea id="origin-character" class="sidebar-section-dialog__input origin-story__character" rows="3" maxlength="400" placeholder="A person in a wool coat, soft window light" data-origin-character></textarea>
			<p class="origin-story__hint">Describe a character to generate a portrait, or upload your own image.</p>
			<div class="origin-story__pair">
				<button type="button" class="btn-secondary" data-origin-upload>Upload</button>
				<button type="button" class="btn-secondary" data-origin-generate>Generate</button>
				<input type="file" accept="image/*" hidden data-origin-file>
			</div>
			<button type="button" class="btn-primary btn-gradient origin-story__action" data-origin-save="avatar" disabled>Save avatar · +50 credits</button>
		</section>
		<section class="origin-story__view" data-origin-view="welcome" hidden></section>`;

	const views = Object.fromEntries([...shell.body.querySelectorAll('[data-origin-view]')].map((node) => [node.dataset.originView, node]));
	const usernameInput = shell.body.querySelector('[data-origin-username]');
	const availability = shell.body.querySelector('[data-origin-availability]');
	const usernameSave = shell.body.querySelector('[data-origin-save="username"]');
	const character = shell.body.querySelector('[data-origin-character]');
	const portraitBox = shell.body.querySelector('.origin-story__portrait');
	const previewImage = shell.body.querySelector('[data-origin-preview-image]');
	const fileInput = shell.body.querySelector('[data-origin-file]');
	const uploadButton = shell.body.querySelector('[data-origin-upload]');
	const generateButton = shell.body.querySelector('[data-origin-generate]');
	const avatarSave = shell.body.querySelector('[data-origin-save="avatar"]');
	let destroyed = false;
	let checkTimer = 0;
	let checkToken = 0;
	let generation = 0;
	let portrait = null;

	function renderOverview(story) {
		const steps = (story?.steps || []).map((step) => {
			const label = STEP_LABELS[step.key] || step.key;
			const credits = Number(step.credits) || 0;
			return `<li class="origin-story__step${step.done ? ' is-done' : ''}" aria-label="${escapeHtml(`${label}, ${step.done ? 'done' : 'not done'}, ${credits} credits`)}">
				<span class="origin-story__tile" aria-hidden="true">${step.done ? DONE_ICON : STEP_ICONS[step.key] || ''}</span>
				<span class="origin-story__step-label" aria-hidden="true">${escapeHtml(label)}</span>
				<span class="origin-story__pay" aria-hidden="true">+${credits}</span>
			</li>`;
		}).join('');
		views.overview.innerHTML = `${BOOK_ART}
			<h3 class="origin-story__headline">Every creator has a beginning.</h3>
			<p class="origin-story__lede">Make yourself at home and earn <strong>${Number(story?.possible) || 100} credits</strong> along the way.</p>
			<ul class="origin-story__steps">${steps}</ul>
			<p class="origin-story__note">You’re already free to explore and create. Complete your origin story to publish, chat, comment and join challenges.</p>
			${story?.next ? '<button type="button" class="btn-primary btn-gradient origin-story__action" data-origin-continue>Continue your story →</button>' : ''}`;
	}

	function show(view) {
		const story = getStory?.();
		if (view === 'welcome') {
			showWelcome(story);
			return;
		}
		if (view !== 'overview' && !story?.steps?.some((step) => step.key === view && !step.done)) view = 'overview';
		shell.setStatus('');
		if (view === 'overview') renderOverview(story);
		else views[view].querySelector('[data-origin-progress]').innerHTML = progressMarkup(story, 'origin-story__progress-step', view);
		for (const [key, node] of Object.entries(views)) node.hidden = key !== view;
		if (!shell.dialog.open) shell.show();
		if (view === 'username') usernameInput.focus();
	}

	function showWelcome(story) {
		const finished = {
			steps: (story?.steps?.length ? story.steps : [
				{ key: 'account' },
				{ key: 'username' },
				{ key: 'avatar' }
			]).map((step) => ({ ...step, done: true }))
		};
		views.welcome.innerHTML = `${BOOK_ART}
			<div class="origin-story__progress">${progressMarkup(finished, 'origin-story__progress-step')}</div>
			<h3 class="origin-story__headline">Congratulations!</h3>
			<p class="origin-story__lede">Welcome! You're all set.</p>
			<button type="button" class="btn-primary btn-gradient origin-story__action" data-origin-done>Let's go</button>`;
		shell.setStatus('');
		for (const [key, node] of Object.entries(views)) node.hidden = key !== 'welcome';
		if (!shell.dialog.open) shell.show();
	}

	async function advance() {
		await refreshSession?.();
		refreshCredits?.();
		const next = getStory?.()?.next?.key;
		if (next) show(next);
		else shell.close();
	}

	function normalizedUsername() {
		return usernameInput.value.trim().replace(/^@+/, '').toLowerCase();
	}

	async function checkUsername() {
		const name = normalizedUsername();
		const token = ++checkToken;
		shell.setStatus('');
		if (!name) {
			availability.textContent = USERNAME_RULE;
			return;
		}
		if (!USERNAME_PATTERN.test(name)) {
			availability.textContent = 'Use 3–24 lowercase letters, numbers or underscores, starting with a letter or number.';
			return;
		}
		availability.textContent = 'Checking…';
		const response = await fetch(`/api/username-suggest?user_name=${encodeURIComponent(name)}`, { credentials: 'include' }).catch(() => null);
		const data = response ? await readJson(response) : null;
		if (destroyed || token !== checkToken) return;
		if (!response?.ok) availability.textContent = data?.message || 'Could not check that name right now.';
		else if (data?.available) availability.textContent = `@${name} is available.`;
		else availability.textContent = `@${name} is taken. Try @${data?.suggested || 'another name'}.`;
	}

	async function saveUsername() {
		const name = normalizedUsername();
		if (!USERNAME_PATTERN.test(name)) {
			shell.setStatus('Use 3–24 lowercase letters, numbers or underscores, starting with a letter or number.');
			return;
		}
		setButtonBusy(usernameSave, true);
		try {
			await saveProfile({ user_name: name });
			await advance();
		} catch (error) {
			shell.setStatus(error.status === 409 ? 'That username is taken. Try another one.' : error.message);
		} finally {
			setButtonBusy(usernameSave, false);
		}
	}

	function setPortrait(next) {
		if (portrait?.objectUrl) URL.revokeObjectURL(portrait.objectUrl);
		portrait = next;
		previewImage.hidden = !portrait;
		portraitBox.classList.toggle('has-preview', Boolean(portrait));
		if (portrait) previewImage.src = portrait.objectUrl || portrait.tryUrl;
		else previewImage.removeAttribute('src');
		avatarSave.disabled = !portrait;
	}

	async function generate() {
		const description = character.value.trim();
		if (!description) {
			shell.setStatus('Describe your character first.');
			character.focus();
			return;
		}
		const run = ++generation;
		shell.setStatus('');
		setGenerating(true);
		try {
			const url = await generatePortrait(description, () => destroyed || run !== generation);
			if (url && run === generation) {
				setPortrait({ tryUrl: url });
				writeAvatarDraft({ tryUrl: url });
			}
		} catch (error) {
			if (run === generation) shell.setStatus(error.message);
		} finally {
			if (run === generation) setGenerating(false);
		}
	}

	function setGenerating(busy) {
		setButtonBusy(generateButton, busy);
		uploadButton.disabled = busy;
		if (!busy) generateButton.textContent = portrait?.tryUrl ? 'Try Again' : 'Generate';
	}

	async function saveAvatar() {
		if (!portrait) return;
		setButtonBusy(avatarSave, true);
		try {
			const description = character.value.trim();
			const fields = portrait.file ? { avatar_file: portrait.file } : { avatar_try_url: portrait.tryUrl };
			if (description) fields.character_description = description;
			const before = getStory?.();
			await saveProfile(fields);
			clearAvatarDraft();
			character.value = '';
			setPortrait(null);
			setGenerating(false);
			await refreshSession?.();
			refreshCredits?.();
			const next = getStory?.()?.next?.key;
			if (next) show(next);
			else showWelcome(before);
		} catch (error) {
			shell.setStatus(error.message);
		} finally {
			setButtonBusy(avatarSave, false, { enabled: Boolean(portrait) });
		}
	}

	views.overview.addEventListener('click', (event) => {
		if (!event.target.closest('[data-origin-continue]')) return;
		const next = getStory?.()?.next?.key;
		if (next) show(next);
	});
	views.welcome.addEventListener('click', (event) => {
		if (event.target.closest('[data-origin-done]')) shell.close();
	});
	usernameInput.addEventListener('input', () => {
		clearTimeout(checkTimer);
		checkTimer = setTimeout(() => { void checkUsername(); }, 300);
	});
	usernameInput.addEventListener('keydown', (event) => {
		if (event.key === 'Enter') { event.preventDefault(); void saveUsername(); }
	});
	usernameSave.addEventListener('click', () => { void saveUsername(); });
	uploadButton.addEventListener('click', () => fileInput.click());
	fileInput.addEventListener('change', () => {
		const file = fileInput.files?.[0];
		fileInput.value = '';
		if (!file) return;
		generation++;
		shell.setStatus('');
		setPortrait({ file, objectUrl: URL.createObjectURL(file) });
		setGenerating(false);
	});
	character.addEventListener('input', () => writeAvatarDraft({ prompt: character.value }));
	generateButton.addEventListener('click', () => { void generate(); });
	avatarSave.addEventListener('click', () => { void saveAvatar(); });

	const savedDraft = readAvatarDraft();
	if (savedDraft.prompt) character.value = savedDraft.prompt;
	if (savedDraft.tryUrl) {
		setPortrait({ tryUrl: savedDraft.tryUrl });
		setGenerating(false);
	}

	return {
		open(view = 'overview') {
			show(view);
		},
		destroy() {
			destroyed = true;
			generation++;
			clearTimeout(checkTimer);
			setPortrait(null);
			shell.close();
			shell.dialog.remove();
		}
	};
}

// The server names the missing step in a response header. Watching fetch here
// covers requests made through requestJson and through direct fetch calls.
export function watchOriginStoryResponses({ onStepRequired, onProfileSaved }) {
	const original = window.fetch;
	window.fetch = async function originStoryFetch(input, init) {
		const response = await original.call(this, input, init);
		const step = response.headers.get('X-Origin-Step');
		if (step) queueMicrotask(() => onStepRequired?.(step));
		else if (response.ok) {
			const method = String(init?.method || input?.method || 'GET').toUpperCase();
			const url = typeof input === 'string' ? input : input?.url || '';
			if (method !== 'GET' && /^(?:https?:\/\/[^/]+)?\/api\/profile(?:[/?]|$)/.test(url)) queueMicrotask(() => onProfileSaved?.());
		}
		return response;
	};
	return () => {
		if (window.fetch.name === 'originStoryFetch') window.fetch = original;
	};
}
