const sections = ['login', 'signup', 'forgot', 'account'];

const returnUrl = () => {
	const value = new URLSearchParams(location.search).get('returnUrl');
	return value && value.startsWith('/') && !value.startsWith('//') ? value : '/';
};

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
	const label = button.textContent;
	let pending = false;

	function syncLoginButton() {
		button.disabled = pending || !form.elements.email.value.trim() || !form.elements.password.value;
		button.textContent = pending ? 'Logging in…' : label;
	}

	if (login) {
		form.addEventListener('input', syncLoginButton);
		form.addEventListener('change', syncLoginButton);
		window.addEventListener('pageshow', syncLoginButton);
		syncLoginButton();
	}

	form.addEventListener('submit', async (event) => {
		event.preventDefault();
		if (pending) return;
		pending = true;
		if (login) syncLoginButton();
		document.getElementById(name + '-error').hidden = true;
		try {
			const response = await fetch('/api/auth/' + name, {
				method: 'POST',
				credentials: 'include',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(Object.fromEntries(new FormData(form)))
			});
			const data = await response.json();
			if (!response.ok) return errorFor(name, data.message || 'Unable to complete request.');
			if (data.user) location.replace(returnUrl());
		} catch {
			errorFor(name, 'Unable to reach Parascene. Please try again.');
		} finally {
			pending = false;
			if (login) syncLoginButton();
		}
	});
});

document.getElementById('logout').addEventListener('click', async () => {
	await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
	location.href = '/auth.html#login';
});

session();
