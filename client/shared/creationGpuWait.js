/** Creation GPU wait: optimistic or in line (queued/pending) vs the server working (creating/processing/running). */

import { generatingGearsIcon } from '../icons/svg-strings.js';

const IN_FLIGHT = new Set(["creating", "queued", "pending", "processing", "running"]);

const WATCH_SVG =
	'<svg class="creation-wait-watch" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="6"></circle><polyline points="12 10 12 12 13.5 13"></polyline><path d="m16.13 7.66-.81-1.41a2 2 0 0 0-1.74-1h-3.16a2 2 0 0 0-1.74 1l-.81 1.41"></path><path d="m16.13 16.34-.81 1.41a2 2 0 0 1-1.74 1h-3.16a2 2 0 0 1-1.74-1l-.81-1.41"></path></svg>';

const TIMEOUT_SVG =
	'<svg class="creation-wait-timeout" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 2h4"></path><path d="M4.6 11a8 8 0 0 0 1.7 8.7 8 8 0 0 0 8.7 1.7"></path><path d="M7.4 7.4a8 8 0 0 1 10.3 1 8 8 0 0 1-1 10.3"></path><path d="m2 2 20 20"></path><path d="M12 12v-2"></path></svg>';

export function isCreationGpuInFlight(status) {
	return IN_FLIGHT.has(String(status ?? "").trim().toLowerCase());
}

export function isCreationInLine(status) {
	const s = String(status ?? "").trim().toLowerCase();
	return s === "queued" || s === "pending";
}

export function isCreationGenerating(status) {
	const s = String(status ?? "").trim().toLowerCase();
	return s === "creating" || s === "processing" || s === "running";
}

export function creationGpuWaitLabel(status, place, opts = {}) {
	if (opts.timedOut || isCreationTimedOutDisplay(status, opts.meta)) return "TIMED OUT";
	if (isCreationGenerating(status)) return "Generating…";
	if (isCreationGpuInFlight(status)) return "QUEUED";
	return "";
}

export function creationGpuWaitDetail(status, place, opts = {}) {
	if (opts.timedOut || isCreationTimedOutDisplay(status, opts.meta)) {
		return "Check again to see if it finished.";
	}
	if (isCreationGenerating(status)) return "";
	if (!isCreationGpuInFlight(status)) return "";
	const n = Number(place);
	return Number.isFinite(n) && n > 0 ? `${n} in line` : "";
}

function creationTimeoutAtMs(meta) {
	const raw = meta && typeof meta === "object" ? meta.timeout_at : null;
	if (raw == null || raw === "") return NaN;
	const parsed = typeof raw === "number" ? raw : Date.parse(String(raw));
	return Number.isFinite(parsed) ? parsed : NaN;
}

function creationTimeoutMessage(meta) {
	if (!meta || typeof meta !== "object") return "";
	const parts = [meta.error, meta.error_message];
	const provider = meta.provider_error;
	if (provider && typeof provider === "object") {
		parts.push(provider.message, provider.error);
	} else if (typeof provider === "string") {
		parts.push(provider);
	}
	return parts.filter((part) => typeof part === "string").join(" ");
}

export function isCreationFinishTimedOut(status, meta, now = Date.now()) {
	const s = String(status ?? "").trim().toLowerCase();
	if (s === "creating" || s === "queued" || s === "pending") return false;
	if (s !== "processing" && s !== "running") return false;
	const timeoutAt = creationTimeoutAtMs(meta);
	return Number.isFinite(timeoutAt) && now > timeoutAt;
}

export function isCreationTimedOutDisplay(status, meta, now = Date.now()) {
	const s = String(status ?? "").trim().toLowerCase();
	if (s === "completed") return false;
	if (s === "timed_out" || s === "timeout") return true;
	if (String(meta?.error_code ?? "").trim().toLowerCase() === "timeout") return true;
	if (/\btimed?\s*out\b/i.test(creationTimeoutMessage(meta))) return true;
	if (s === "failed") {
		const timeoutAt = creationTimeoutAtMs(meta);
		if (Number.isFinite(timeoutAt) && now > timeoutAt) return true;
	}
	return isCreationFinishTimedOut(status, meta, now);
}

const INDICATOR_HOLD_MS = 700;
const indicatorPhaseState = new Map();

// Generating and queued swap on every list read while a job is admitted.
// Keep the icon that is already showing until the other one has stayed.
export function settleCreationIndicatorPhase(key, phase, now = Date.now()) {
	const name = String(key || '');
	if (!name || phase === 'failed' || phase === 'timeout' || phase === 'done' || !phase) {
		if (name) indicatorPhaseState.delete(name);
		return phase;
	}
	const current = indicatorPhaseState.get(name);
	if (!current || current.phase === phase || phase === 'generating') {
		indicatorPhaseState.set(name, { phase, pending: '', pendingAt: 0 });
		return phase;
	}
	if (current.pending !== phase) {
		indicatorPhaseState.set(name, { phase: current.phase, pending: phase, pendingAt: now });
		return current.phase;
	}
	if (now - current.pendingAt < INDICATOR_HOLD_MS) return current.phase;
	indicatorPhaseState.set(name, { phase, pending: '', pendingAt: 0 });
	return phase;
}

export function creationLinePlace(meta) {
	const n = Number(meta?.line_place ?? meta?.provider_last_payload?.place);
	return Number.isFinite(n) && n > 0 ? n : null;
}

function escapeHtmlDefault(str) {
	return String(str ?? "")
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;");
}

export function creationGpuWaitMarkup(status, place, { escapeHtml = escapeHtmlDefault, timedOut = false, meta = null, key = '' } = {}) {
	const expired = timedOut || isCreationTimedOutDisplay(status, meta);
	const rawPhase = expired ? 'timeout' : isCreationGenerating(status) ? 'generating' : isCreationGpuInFlight(status) ? 'queued' : 'done';
	const phase = key ? settleCreationIndicatorPhase(key, rawPhase) : rawPhase;
	if (phase === 'done') return '';
	if (phase === 'timeout') {
		const label = creationGpuWaitLabel(status, place, { timedOut: true, meta });
		return `<span class="route-media-wait is-timeout" data-creation-gpu-wait>${TIMEOUT_SVG}<span class="route-media-wait-label">${escapeHtml(label)}</span></span>`;
	}
	const label = phase === 'generating' ? 'Generating…' : 'QUEUED';
	const generating = phase === 'generating';
	const kind = generating ? "generating" : "queued";
	const n = Number(place);
	const badge =
		!generating && Number.isFinite(n) && n > 0
			? `<span class="creation-wait-place">${escapeHtml(String(n))}</span>`
			: "";
	const icon = generating ? generatingGearsIcon() : `<span class="creation-wait-icon">${WATCH_SVG}${badge}</span>`;
	return `<span class="route-media-wait is-${kind}" data-creation-gpu-wait>${icon}<span class="route-media-wait-label">${escapeHtml(label)}</span></span>`;
}

export function creationCanRecheckAfterTimeout(status, meta) {
	if (String(status ?? "").trim().toLowerCase() === "completed") return false;
	if (!isCreationTimedOutDisplay(status, meta)) return false;
	const jobId =
		(typeof meta?.provider_job_id === "string" && meta.provider_job_id.trim()) ||
		(typeof meta?.provider_last_payload?.job_id === "string" &&
			meta.provider_last_payload.job_id.trim());
	return Boolean(jobId);
}

export function creationCanCheckProviderStatus(status, meta) {
	if (creationCanRecheckAfterTimeout(status, meta)) return true;
	if (!meta?.provider_async || !isCreationGpuInFlight(status)) return false;
	const jobId =
		(typeof meta?.provider_job_id === "string" && meta.provider_job_id.trim()) ||
		(typeof meta?.provider_last_payload?.job_id === "string" && meta.provider_last_payload.job_id.trim());
	return Boolean(jobId);
}

