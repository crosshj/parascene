import { buildProviderHeaders, resolveProviderAuthToken } from '../create/providerAuth.js';

function discoveryError(code, message, providerStatus) {
	return Object.assign(new Error(message), { status: 503, discoveryCode: code, providerStatus });
}

export const environment = process.env.AGENT_ENV || 'local';
if (!['beta', 'prod', 'local'].includes(environment)) throw new Error('Invalid Agent environment');

// Only the configured first-party server may receive Agent transcripts.
// Match both spellings of its existing /api registration. Never choose an arbitrary media server.
export function createInferenceProvider({ client, env = environment,
	serverUrl = process.env.AGENT_PROVIDER_URL || 'https://provider.parascene.com/api', request = fetch } = {}) {
	const base = serverUrl.replace(/\/$/, '');
	let credential;
	let refreshAt = 0;
	async function token() {
		if (credential && refreshAt > Date.now()) return credential;
		const {data,error} = await client.from('prsn_servers').select('auth_token').eq('status','active')
			.in('server_url',[base,base+'/']).order('id').limit(1).maybeSingle();
		if (error) throw discoveryError('provider_lookup_failed', 'Could not read the provider registration.');
		credential = resolveProviderAuthToken(data?.auth_token);
		if (!data) throw discoveryError('provider_missing', 'No active provider matches the configured API address.');
		if (!credential) throw discoveryError('provider_token_missing', 'The registered provider has no API key.');
		refreshAt = Date.now()+60000;
		return credential;
	}
	async function call(path, body) {
		const key = await token();
		const response = await request(base + path, {
			method: body ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(30000),
			headers: buildProviderHeaders({ 'X-Agent-Environment': env, 'Content-Type': 'application/json' },key),
			body: body && JSON.stringify(body),
		});
		if (response.status === 401) refreshAt = 0;
		if (!response.ok) {
			let providerError = '';
			try {
				const result = await response.json();
				if (typeof result?.error === 'string') providerError = result.error.slice(0, 120);
			} catch {}
			throw Object.assign(new Error('Agent provider unavailable.'), {
				providerStatus: response.status, providerError, status: 503,
			});
		}
		return response.json();
	}
	return {
		submit: input => call('/llm', input),
		status: id => call('/llm/' + encodeURIComponent(id)),
		cancel: id => call('/llm/' + encodeURIComponent(id) + '/cancel', {}),
	};
}
