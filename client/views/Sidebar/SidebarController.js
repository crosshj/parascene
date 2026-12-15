import { showToast } from '../../shared/toast.js';
import { assistantChatPath, canUseAssistant } from '../../providers/assistant/index.js';
import { createSidebarModel } from './SidebarModel.js';
import { pinDmKey, unpinDmKey } from '../../shared/chatDmPins.js';
import { isSidebarRouteActive } from '../../utils/sidebarRoutes.js';
import { mountSidebarOverlays } from '../SidebarOverlays/SidebarOverlaysView.js';
import { mountSidebarSectionModals } from './SidebarSectionModals.js';
import { claimedOnUtcDay, settleCredits } from '../../providers/credits/dailyClaim.js';
import { activeOriginStory, mountOriginStoryDialog, watchOriginStoryResponses } from './SidebarOriginStory.js';

const ORIGIN_HIDDEN_NAVIGATION = new Set(['files', 'notes', 'library']);

function originStepDone(story, key) {
	return Boolean(story?.steps?.find((step) => step.key === key)?.done);
}

function routePath(navigation) {
	const raw = navigation?.backgroundUrl || navigation?.url || location.pathname;
	try { return new URL(raw, location.origin).pathname; } catch { return location.pathname; }
}

export function createSidebarController({ view, services, actions } = {}) {
	const { providers, state, session } = services;
const settings=document.createElement('app-modal-profile'),about=document.createElement('app-modal-about'),serverModal=document.createElement('app-modal-server');document.body.append(settings,about,serverModal);const accountMenu=document.createElement('app-account-menu');accountMenu.onSettings=()=>settings.open();accountMenu.onAbout=()=>about.open();accountMenu.onNavigate=actions?.navigate;accountMenu.onLogout=session.logout;document.body.appendChild(accountMenu);function refreshServers(){void threadsQuery?.refresh({force:true});}document.addEventListener('servers-updated',refreshServers);document.addEventListener('server-updated',refreshServers);
	const threadsQuery = providers.threads.query;
	const creditsQuery = providers.credits.query;

	function model() {
		const preference = state.selectors.sidebarPreference();
		const roster = threadsQuery?.data || { viewerId: providers.viewerId, threads: [], servers: [] };
		const next = createSidebarModel(preference, roster, providers.presence);
		if (activeOriginStory(session.user)) next.navigation = next.navigation.filter((item) => !ORIGIN_HIDDEN_NAVIGATION.has(item.id));
		next.footer.creditsView = providers.credits.viewState();
		next.footer.notificationsView = providers.document.attention().bell;
		const challenges = next.navigation.find((item) => item.id === 'challenges');
		if (challenges && providers.threads.challengeUnread) challenges.unread = providers.threads.challengeUnread(roster.unreadSummary);
		return next;
	}

	let assistantListVersion = 0;
	let assistantEnabled = false;
	function refreshAssistantChats() {
		const version = ++assistantListVersion;
		if (!assistantEnabled) {
			view.updateAssistantChats({ chats: [], folders: [] });
			return;
		}
		void providers.assistant?.listLibrary().then(library => {
			if (version === assistantListVersion) view.updateAssistantChats(library);
		}).catch(() => {
			if (version === assistantListVersion) showToast('Unable to load Agent chats.');
		});
	}
	const unsubscribeAssistant = providers.assistant?.subscribe(refreshAssistantChats);

	function renderState(appState = state.get()) {
		view.update(model());
		view.syncRoute(routePath(appState.navigation));
		view.updateAccount(session.user);
		const enabled = canUseAssistant(session.user);
		if (enabled !== assistantEnabled) {
			assistantEnabled = enabled;
			refreshAssistantChats();
		}
		const story = activeOriginStory(session.user);
		view.updateOriginStory(story);
		const missing = story && !originStepDone(story, 'username') ? 'username' : story && !originStepDone(story, 'avatar') ? 'avatar' : '';
		if (missing) document.documentElement.dataset.originStep = missing;
		else delete document.documentElement.dataset.originStep;
	}

	const originDialog = mountOriginStoryDialog({
		getStory: () => activeOriginStory(session.user),
		getUserId: () => session.user?.id,
		refreshSession: () => session.refresh(),
		refreshCredits: () => creditsQuery?.refresh({ force: true }),
	});

	function openOriginStep(step) {
		document.dispatchEvent(new CustomEvent('close-publish-modal'));
		const story = activeOriginStory(session.user);
		if (!story) return;
		if (step === 'help') return originDialog.open('overview');
		if (step === 'next') step = story.next?.key;
		if (!step || originStepDone(story, step)) return originDialog.open('overview');
		if (step === 'avatar' && !originStepDone(story, 'username')) step = 'username';
		originDialog.open(step);
	}

	function onOriginOpenRequest(event) {
		const trigger = event.target.closest?.('[data-origin-open]');
		if (!trigger || view.root.contains(trigger)) return;
		event.preventDefault();
		openOriginStep(trigger.dataset.originOpen);
	}
	document.addEventListener('click', onOriginOpenRequest);
	function onOriginStoryOpen(event) {
		openOriginStep(event.detail?.step || 'next');
	}
	document.addEventListener('origin-story-open', onOriginStoryOpen);

	const stopWatchingOriginResponses = watchOriginStoryResponses({
		onStepRequired: async (step) => {
			if (!activeOriginStory(session.user)) await session.refresh();
			openOriginStep(step);
		},
		onProfileSaved: () => {
			if (activeOriginStory(session.user)) void session.refresh();
		},
	});

	function onModalClosed() {
		if (activeOriginStory(session.user)) void session.refresh();
	}
	document.addEventListener('modal-closed', onModalClosed);

	function findItem(id) {
		const current = model();
		return [...current.directMessages, ...current.servers, ...current.channels].find((entry) => entry.id === id) || null;
	}

	const sectionModals = mountSidebarSectionModals({
		api: providers.threads.api,
		getThreads: () => threadsQuery?.data?.threads || [],
		getViewerId: () => providers.viewerId,
		navigate: (href) => actions?.navigate(href),
		refresh: () => threadsQuery?.refresh({ force: true }),
		openConversation: (id) => providers.threads.ensureDm({ otherUserId: id }),
	});

	async function handleRosterAction(action) {
		const item = findItem(action?.row);
		if (!item) return;
		const threadId = Number(item.route?.threadId);
		if (action.action === 'profile' && item.profilePath) {
			void actions?.navigate(item.profilePath);
			return;
		}
		if (action.action === 'server-details' && item.server?.id) {
			void serverModal.open({ mode: item.server.canManage ? 'edit' : 'view', serverId: item.server.id });
			return;
		}
		if ((action.action === 'pin' || action.action === 'unpin') && item.pinKey) {
			if (action.action === 'pin') pinDmKey(item.pinKey);
			else unpinDmKey(item.pinKey);
			renderState();
			return;
		}
		if (action.action === 'mark-read') {
			if (!(threadId > 0)) return;
			if (!(item.lastMessageId > 0)) {
				threadsQuery?.update((current) => current ? {
					...current,
					threads: current.threads.map((row) => Number(row.id) === threadId ? { ...row, unread_count: 0 } : row),
				} : current);
				return;
			}
			await providers.threads.markRead(threadId, item.lastMessageId);
			return;
		}
		if (action.action === 'hide' || action.action === 'leave') {
			if (!(threadId > 0)) return;
			const closing = action.action === 'hide';
			const confirmed = await sectionModals.confirm({
				title: closing ? 'Close DM' : 'Leave channel',
				message: closing
					? `Close your DM with ${item.label}? It will reappear in your sidebar if they message you again.`
					: `Leave ${item.label}?`,
				confirmLabel: closing ? 'Close DM' : 'Leave channel',
				run: async () => {
					if (closing) {
						await providers.threads.api.markThreadHidden(threadId);
						if (item.pinKey) unpinDmKey(item.pinKey);
					} else await providers.threads.api.leaveThread(threadId);
					await threadsQuery?.refresh({ force: true });
				},
			});
			if (confirmed && isSidebarRouteActive(item, routePath(state.get().navigation))) void actions?.navigate('/feed');
		}
	}

	const overlays = mountSidebarOverlays({
		onAction: handleAction,
		credits: providers.credits,
		notifications: providers.notifications,
		onClaimCredits: async () => {
			try {
				const result = await providers.credits.api.claimDaily();
				creditsQuery?.update((current) => settleCredits({ ...current, ...result, canClaim: false, viewerId: providers.viewerId }, current));
				return result;
			} catch (error) {
				if (error?.data?.success === false && claimedOnUtcDay(error.data.lastClaimDate)) {
					creditsQuery?.update((current) => settleCredits({ ...current, ...error.data, canClaim: false, viewerId: providers.viewerId }, current));
				}
				throw error;
			}
		},
		onRefreshCredits: () => creditsQuery?.refresh({ force: true }),
	});

	async function organizeAssistant({ change, label }) {
		const { type, chatId } = change;
		const apply = () => providers.assistant.organize(change);
		if (type === 'copy') {
			const chat = await providers.assistant.getSession(chatId);
			while (chat.hasMore) {
				const older = await providers.assistant.page(chatId,chat.messages[0].id);
				chat.messages.unshift(...older.messages);
				chat.hasMore = older.hasMore;
			}
			await navigator.clipboard.writeText(chat.messages.map(message =>
				(message.role === 'user' ? 'You' : 'Agent') + ': ' + message.body
			).join('\n\n'));
			showToast('Transcript copied.');
			return;
		}
		if (type === 'delete' || type === 'deleteFolder') {
			const folder = type === 'deleteFolder';
			const confirmed = await sectionModals.confirm({
				title: folder ? 'Delete folder' : 'Delete chat',
				message: folder ? `Delete “${label}”? All chats will be kept.` : `Delete “${label}”? This cannot be undone.`,
				confirmLabel: 'Delete',
				run: apply,
			});
			if (confirmed && !folder && routePath(state.get().navigation) === assistantChatPath(chatId)) {
				actions.navigate('/assistant/new', { replace: true });
			}
			return;
		}
		await apply();
	}

	function handleAction(action) {
		if (action?.action === 'assistant' && assistantEnabled) {
			const result = organizeAssistant(action);
			if (['rename', 'renameFolder', 'createFolder', 'move'].includes(action.change.type)) return result;
			return result.catch(error => showToast(error.message || 'Unable to update Agent chats.'));
		}
		if (action?.action === 'open-overlay') {
			if (action.overlay === 'account') {
				void accountMenu.open(action.anchor, { limited: Boolean(activeOriginStory(session.user)) });
				return;
			}
			overlays.open(action.overlay, action.anchor);
			return;
		}
		if (action?.action === 'logout') {
			void session.logout();
			return;
		}
		if (action?.action === 'origin-open') {
			openOriginStep(action.step);
			return;
		}
		if (action?.action === 'open-section') {
			if (activeOriginStory(session.user)) {
				openOriginStep('next');
				return;
			}
			sectionModals.open(action.section);
			return;
		}
		void handleRosterAction(action).catch(() => undefined);
	}

	const unsubscribeState = state.subscribe(renderState);
	const unsubscribePresence = providers.presence?.query.subscribe((snapshot) => {
		// WWW paints its cached snapshot before fetching, then paints the result.
		// Both renders participate in the offline-grace calculation.
		if (snapshot.data) view.update(model());
	});
	const unsubscribeRoster = threadsQuery?.subscribe((snapshot) => {
		if (snapshot.error?.status === 401) return session.redirectToLogin();
		if (snapshot.data) {
			providers.presence?.setThreads(snapshot.data.threads);
			renderState();
		}
	});
	const unsubscribeCredits = creditsQuery?.subscribe((snapshot) => {
		if (snapshot.error?.status === 401) return session.redirectToLogin();
		if (snapshot.data) renderState();
	});
	const unsubscribeChallengeAttention = providers.threads.subscribeChallengeAttention?.(() => renderState());
	const unsubscribeDocumentAttention = providers.document.subscribe?.(() => renderState());
	const unsubscribeNotifications = providers.notifications.query?.subscribe((snapshot) => {
		if (snapshot.error?.status === 401) return session.redirectToLogin();
		if (snapshot.data) renderState();
	});

	renderState();
	if (threadsQuery) void threadsQuery.loadIfNeeded().catch(() => undefined);

	return {
		handleAction,
		destroy() {
			assistantListVersion++;
			unsubscribeAssistant?.();
			unsubscribeState();
			unsubscribePresence?.();
			unsubscribeRoster?.();
			unsubscribeCredits?.();
			unsubscribeNotifications?.();
			unsubscribeChallengeAttention?.();
			unsubscribeDocumentAttention?.();
			document.removeEventListener('servers-updated', refreshServers);
			document.removeEventListener('server-updated', refreshServers);
			document.removeEventListener('click', onOriginOpenRequest);
			document.removeEventListener('origin-story-open', onOriginStoryOpen);
			document.removeEventListener('modal-closed', onModalClosed);
			stopWatchingOriginResponses();
			originDialog.destroy();
			delete document.documentElement.dataset.originStep;
			overlays.destroy();sectionModals.destroy();accountMenu.remove();settings.close();settings.remove();about.close();about.remove();serverModal.close();serverModal.remove();
		},
	};
}
