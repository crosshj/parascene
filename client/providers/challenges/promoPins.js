import { createQuery } from '../../core/query.js';
import { createStorageCache } from '../../core/storageCache.js';
import { ApiError, requestJson } from '../../core/request.js';

const ENDPOINT = '/api/chat/challenges/organize/promo-pins';
const CACHE_PREFIX = 'prsn-promo-pins-v1';

/** @param {any} data @param {string} [today] */
function normalize(data, today = '') {
	if (!Array.isArray(data?.pins)) throw new ApiError('The pins response was incomplete. Try again.');
	return { today: typeof data.today === 'string' ? data.today : today, pins: data.pins };
}

/**
 * Organizer daily / weekly feed pins. Cached per viewer so the board paints
 * the last list at once and refreshes it in the background. Saves and removes
 * replace the cached list with the server's answer.
 * @param {{ viewerId?: number | null, registry: ReturnType<typeof import('../../core/queryRegistry.js').createQueryRegistry> }} opts
 */
export function createPromoPinsProvider({ viewerId, registry } = {}) {
	const id = Number(viewerId) || 0;
	const cacheKey = `${CACHE_PREFIX}:${id}`;
	const cache = id
		? createStorageCache(cacheKey, { validate: (data) => Array.isArray(data?.pins) })
		: null;
	const lease = id
		? registry.acquire(['promo-pins', id], () => createQuery({
			key: ['promo-pins', id],
			cache,
			maxAge: 60_000,
			load: async ({ signal }) => normalize(await requestJson(ENDPOINT, { signal }))
		}))
		: null;
	const query = lease?.query || null;

	async function write(body) {
		const data = await requestJson(ENDPOINT, { method: 'POST', body });
		const next = normalize(data, query?.data?.today || '');
		query?.setData(next);
		return next;
	}

	return {
		query,
		/** @param {string} ref @param {{ signal?: AbortSignal }} [opts] */
		async lookup(ref, { signal } = {}) {
			const data = await requestJson(`${ENDPOINT}?creation_ref=${encodeURIComponent(ref)}`, { signal });
			return data?.creation || null;
		},
		/** @param {{ kind: 'daily' | 'weekly', ymd: string, creation_ref: string, replaces?: string }} pin */
		save: (pin) => write(pin),
		/** @param {string} pinId */
		remove: (pinId) => write({ remove: pinId }),
		preload() {},
		syncExternalCache(event) {
			if (!query || event?.key !== cacheKey) return;
			const entry = cache?.read();
			if (entry) query.setData(entry.data, { persist: false, updated: entry.updatedAt });
		},
		clearCache() { cache?.clear(); },
		destroy() { lease?.release(); }
	};
}
