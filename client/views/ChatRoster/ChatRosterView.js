import { inviteTokenFromHash, privateChannelPath } from '../../shared/chatInvites.js';

// The roster is the persistent shell Sidebar; this route never mounts a second one.
// `/chat#ci=` is a private-channel invite link. Accept it, then open that channel.
export const ChatRosterView = {
	mount({ outlet, services, actions, hash = '' }) {
		const message = document.createElement('p');
		message.textContent = 'Choose a conversation from the sidebar.';
		outlet.replaceChildren(message);
		let destroyed = false;
		let accepting = '';
		function acceptFromHash(nextHash) {
			const token = inviteTokenFromHash(nextHash);
			if (!token || token === accepting) return;
			accepting = token;
			message.textContent = 'Joining private channel…';
			void (async () => {
				try {
					const data = await services.providers.threads.api.acceptChannelInvite(token);
					if (destroyed) return;
					await services.providers.threads.query?.refresh?.({ force: true }).catch(() => undefined);
					if (destroyed) return;
					const path = privateChannelPath(data?.thread_id);
					if (!path) throw new Error('Invite could not be accepted.');
					await actions.navigate(path, { replace: true });
				} catch (error) {
					if (destroyed) return;
					accepting = '';
					if (error?.status === 401) {
						services.session.redirectToLogin();
						return;
					}
					message.textContent = error?.message || 'Invite could not be accepted.';
					if (String(location.hash || '').includes('ci=')) {
						await actions?.navigate?.('/chat', { replace: true });
					}
				}
			})();
		}
		acceptFromHash(hash || (typeof location !== 'undefined' ? location.hash : ''));
		return {
			update({ hash: nextHash = '' } = {}) { acceptFromHash(nextHash); },
			destroy() { destroyed = true; message.remove(); },
		};
	},
};
