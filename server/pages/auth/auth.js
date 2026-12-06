const sections = ['login', 'signup', 'forgot', 'account'];

const returnUrl = () => {
	const value = new URLSearchParams(location.search).get('returnUrl');
	return value && value.startsWith('/') && !value.startsWith('//') ? value : '/';
};

// Same contract as client/shared/buttonBusy.js, which this standalone page cannot import.
function setBusy(button, busy) {
	button.classList.toggle('button-busy', busy);
	button.toggleAttribute('aria-busy', busy);
	if (busy) button.setAttribute('aria-busy', 'true');
	button.disabled = busy;
}

// Saved pages embed their signed-in user. Drop them whenever the account changes;
// older workers cannot find them by request mode, so delete them from the page too.
async function deleteCachedDocuments() {
	if (!window.caches) return;
	try {
		for (const name of await caches.keys()) {
			if (!name.startsWith('parascene-')) continue;
			const cache = await caches.open(name);
			const requests = await cache.keys();
			await Promise.all(requests.filter((request) => !/\.[a-z0-9]+$/i.test(new URL(request.url).pathname)).map((request) => cache.delete(request)));
		}
	} catch {
		// Cache Storage can be unavailable.
	}
}

function clearCachedDocuments() {
	return Promise.all([askWorkerToClear(), deleteCachedDocuments()]);
}

function askWorkerToClear() {
	const controller = navigator.serviceWorker?.controller;
	if (!controller) return Promise.resolve();
	return new Promise((resolve) => {
		const channel = new MessageChannel();
		const timer = setTimeout(resolve, 400);
		channel.port1.onmessage = () => {
			clearTimeout(timer);
			resolve();
		};
		try {
			controller.postMessage({ type: 'PARASCENE_CLEAR_DOCUMENTS' }, [channel.port2]);
		} catch {
			clearTimeout(timer);
			resolve();
		}
	});
}

const show = (id) => sections.forEach((name) => {
	document.getElementById(name).hidden = name !== id;
});

const showHashSection = () => {
	const hash = location.hash;
	show(hash === '#signup' ? 'signup' : hash === '#forgot' ? 'forgot' : 'login');
};

const errorFor = (name, message) => {
	const node = document.getElementById(`${name}-error`);
	node.textContent = message;
	node.hidden = false;
};

async function session() {
	const response = await fetch('/api/auth/session', { credentials: 'include' });
	const data = await response.json();
	if (data.user) {
		await clearCachedDocuments();
		location.replace(returnUrl());
	} else {
		showHashSection();
	}
}

window.addEventListener('hashchange', showHashSection);

document.querySelectorAll('[data-auth-form]').forEach((form) => {
	const name = form.dataset.authForm;
	const login = name === 'login';
	const button = form.querySelector('button[type="submit"]');
	let pending = false;

	function syncButton() {
		setBusy(button, pending);
		button.disabled = pending || (login && (!form.elements.email.value.trim() || !form.elements.password.value));
	}

	if (login) {
		form.addEventListener('input', syncButton);
		form.addEventListener('change', syncButton);
	}
	window.addEventListener('pageshow', () => {
		pending = false;
		syncButton();
	});
	syncButton();

	form.addEventListener('submit', async (event) => {
		event.preventDefault();
		if (pending) return;
		pending = true;
		syncButton();
		document.getElementById(name + '-error').hidden = true;
		let leaving = false;
		try {
			const response = await fetch('/api/auth/' + name, {
				method: 'POST',
				credentials: 'include',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(Object.fromEntries(new FormData(form)))
			});
			const data = await response.json();
			if (!response.ok) return errorFor(name, data.message || 'Unable to complete request.');
			if (data.user) {
				leaving = true;
				await clearCachedDocuments();
				location.replace(returnUrl());
			}
		} catch {
			errorFor(name, 'Unable to reach Parascene. Please try again.');
		} finally {
			if (!leaving) {
				pending = false;
				syncButton();
			}
		}
	});
});

document.querySelector('#forgot form').addEventListener('submit', (event) => {
	setBusy(event.currentTarget.querySelector('button[type="submit"]'), true);
});

window.addEventListener('pageshow', () => {
	for (const button of document.querySelectorAll('#forgot button, #logout')) setBusy(button, false);
});

document.getElementById('logout').addEventListener('click', async (event) => {
	setBusy(event.currentTarget, true);
	await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
	await clearCachedDocuments();
	location.href = '/auth.html#login';
});

session();
