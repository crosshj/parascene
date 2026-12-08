import { requestJson } from '../../core/request.js';
export function fetchExplorePage({ q = '', semantic = false, tab = '', limit = 50, offset = 0, signal } = {}) {
 const path = q ? `/api/explore/search${semantic ? '/semantic' : ''}` : '/api/explore';
 const params = { limit, offset };
 if (q) params.q = q;
 else if (tab) params.tab = tab;
 return requestJson(`${path}?${new URLSearchParams(params)}`, { signal });
}
