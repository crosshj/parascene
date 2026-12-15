import { createThreadsRealtime } from './threads/realtime.js';
import { createAssistantProvider } from './assistant/index.js';
import { createCreateProvider } from './create/index.js';
import { createQueryRegistry } from '../core/queryRegistry.js';
import { createThreadsProvider } from './threads/index.js';
import { createChallengeHistoryProvider } from './challenges/history.js';
import { createPromoPinsProvider } from './challenges/promoPins.js';
import { createCreationsProvider } from './creations/index.js';
import { createFilesProvider } from './files/index.js';
import { createCreditsProvider } from './credits/index.js';
import { createAvatarsProvider } from './avatars/index.js';
import { createProfileProvider } from './profile/index.js';
import { createPresenceProvider } from './presence/index.js';
import { createNotificationsProvider } from './notifications/index.js';
import { createDocumentProvider } from './document/index.js';
import { createHomeProvider } from './home/index.js';
import { createSyncProvider } from './sync/index.js';

export function createAppProviders({ bootstrap = {} } = {}) {
	const viewerId = Number(bootstrap.user?.id) || null;
	const registry = createQueryRegistry();
	const creations = createCreationsProvider({ viewerId, registry });
	const challengeHistory = createChallengeHistoryProvider({ viewerId });
	const realtime = viewerId ? createThreadsRealtime({ viewerId }) : null;
	const providers = {
		assistant: createAssistantProvider({ viewerId, realtime, onChange() {
			const {query,listQuery} = providers.notifications;
			void query?.refresh({force:true}).catch(()=>{});
			if (listQuery?.data) void listQuery.refresh({force:true}).catch(()=>{});
		} }),
		presence: createPresenceProvider({ viewerId }),
		create: createCreateProvider({ viewerId, pendingCreations: creations.pending }),
		threads: createThreadsProvider({
			realtimeFactory: () => realtime,
			viewerId,
			registry,
			onChallengeChannel({ threadId, messages }) {
				challengeHistory.applyChannelSnapshot(threadId, messages);
			},
			onChallengePing(threadId) {
				challengeHistory.noteChallengePing(threadId);
			},
		}),
		challengeHistory,
		promoPins: createPromoPinsProvider({ viewerId, registry }),
		creations,
		files: createFilesProvider({ viewerId, registry, origin: bootstrap.filesOrigin || '' }),
		credits: createCreditsProvider({ viewerId, registry }),
		avatars: createAvatarsProvider(),
		profile: createProfileProvider(),
		notifications: createNotificationsProvider({ viewerId, registry }),
	};
	providers.home = createHomeProvider({ viewerId, threads: providers.threads });
	providers.sync = createSyncProvider({
		viewerId,
		home: providers.home,
		credits: providers.credits,
		notifications: providers.notifications,
		threads: providers.threads,
		listen: (topic, options) => providers.threads.listen(topic, options)
	});
	providers.document = createDocumentProvider({
		threads: providers.threads,
		notifications: providers.notifications,
		credits: providers.credits,
	});

	return {
		viewerId,
		...providers,
		preload() {
			for (const provider of Object.values(providers)) provider.preload();
		},
		syncExternalCache(event) {
			for (const provider of Object.values(providers)) provider.syncExternalCache(event);
		},
		clearCaches() {
			for (const provider of Object.values(providers)) provider.clearCache?.();
		},
		destroy() { for (const provider of Object.values(providers)) provider.destroy?.(); registry.clear(); },
	};
}
