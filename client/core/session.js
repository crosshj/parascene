import { clearCachedDocuments } from './shellCache.js';

// One reload per tab when a saved page belonged to another account, so a cache that
// cannot be cleared shows the page instead of reloading forever.
const ACCOUNT_RELOAD_KEY = 'prsn-account-mismatch-reload';

function reloadedForAccount() {
	try { return sessionStorage.getItem(ACCOUNT_RELOAD_KEY) === '1'; } catch { return true; }
}

function markReloadedForAccount(value) {
	try {
		if (value) sessionStorage.setItem(ACCOUNT_RELOAD_KEY, '1');
		else sessionStorage.removeItem(ACCOUNT_RELOAD_KEY);
	} catch { /* Storage may be unavailable. */ }
}

function currentReturnUrl() {
	return location.pathname + location.search + location.hash;
}

export function createSession({ initialUser = null, onChange, onLogout }) {
	let user = initialUser;
	let initialized = false;
	let redirecting = false;

	function redirectToLogin() {
		if (redirecting) return;
		redirecting = true;
		const go = () => location.replace(`/auth?returnUrl=${encodeURIComponent(currentReturnUrl())}#login`);
		Promise.resolve(clearCachedDocuments()).then(go, go);
	}

	async function refresh() {
		try {
			const response = await fetch('/api/me', { credentials: 'include' });
			if (response.status === 401) {
				user = null;
				onChange?.(user);
				redirectToLogin();
				return null;
			}
			if (!response.ok) throw new Error('Session unavailable');
			const data = await response.json();
			const mismatched = initialUser?.id && data.user?.id && String(data.user.id) !== String(initialUser.id);
			if (mismatched && !redirecting && !reloadedForAccount()) {
				redirecting = true;
				markReloadedForAccount(true);
				const reload = () => location.reload();
				Promise.resolve(clearCachedDocuments()).then(reload, reload);
				return null;
			}
			if (!mismatched) markReloadedForAccount(false);
			user = data.user || null;
			onChange?.(user);
			return user;
		} catch {
			if (!user) redirectToLogin();
			return user;
		}
	}

	async function logout() {
		try {
			onLogout?.();
		} catch {
			// Cache cleanup must not leave the session signed in.
		}
		try {
			await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
		} finally {
			await clearCachedDocuments();
			location.href = '/auth#login';
		}
	}

	async function initialize() {
		if (!initialized) initialized = true;
		onChange?.(user);
		return refresh();
	}

	function destroy() {
		if (!initialized) return;
		initialized = false;
	}

	return {
		get user() {
			return user;
		},
		initialize,
		refresh,
		logout,
		redirectToLogin,
		destroy
	};
}
