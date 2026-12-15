export const bucket = 'prsn-agent-images';
export function validAttachment(key, viewer, env) {
	const prefix = env + '/' + Number(viewer) + '/';
	return typeof key === 'string' && key.startsWith(prefix) &&
		/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}\.jpg$/.test(key.slice(prefix.length));
}
