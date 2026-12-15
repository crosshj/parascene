import { AssistantView } from './Assistant/AssistantView.js';
import {UserProfileView} from './UserProfile/UserProfileView.js';
import {ConnectionsView} from './Connections/ConnectionsView.js';
import { StyleDetailView } from './StyleDetail/StyleDetailView.js';
import { AudioClipDetailView } from './AudioClipDetail/AudioClipDetailView.js';
import { renderCreationDetailView } from './CreationDetail/CreationDetailView.js';
import { renderCreationsView } from './Creations/CreationsView.js';
import { renderFileManagerView } from './FileManager/FileManagerView.js';
import { mountMobileNavigationView } from './MobileNavigation/MobileNavigationView.js';
import { mountMobileHeaderView } from './MobileHeader/MobileHeaderView.js';
import { ChatRosterView } from './ChatRoster/ChatRosterView.js';
import { mountSidebarView } from './Sidebar/SidebarView.js';
import { FeedView } from './Feed/FeedView.js';
import { HomeView } from './Home/HomeView.js';
import { ExploreView } from './Explore/ExploreView.js';
import { ChallengesView } from './Challenges/ChallengesView.js';
import { CommentsView } from './Comments/CommentsView.js';
import { ChannelView } from './Channel/ChannelView.js';
import { DirectMessageView } from './DirectMessage/DirectMessageView.js';
import { LibraryView } from './Library/LibraryView.js';
import { NotFoundView } from './NotFound/NotFoundView.js';
import { CreateView } from './Create/CreateView.js';
import { PricingView } from './Pricing/PricingView.js';
import { DoomScrollView } from './DoomScroll/DoomScrollView.js';

function cleanup(outlet, dispose) {
	return {
		destroy() {
			dispose?.();
			outlet.replaceChildren();
		},
	};
}

export const appViews = Object.freeze({
 UserProfile:UserProfileView, Connections:ConnectionsView,
	StyleDetail: StyleDetailView,
	AudioClipDetail: AudioClipDetailView,
	Sidebar: { mount: mountSidebarView },
	MobileNavigation: { mount: mountMobileNavigationView },
	MobileHeader: { mount: mountMobileHeaderView },
	ChatRoster: ChatRosterView,
	Assistant: AssistantView,
	Creations: {
		mount({ outlet, services, actions, setHeaderMenu }) {
			return cleanup(outlet, renderCreationsView({
				outlet,
				creationsProvider: services.providers.creations,
				creationsApi: services.providers.creations.api,
				creationsQuery: services.providers.creations.query,
    pendingCreations: services.providers.creations.pending,
				onUnauthorized: services.session.redirectToLogin,
				setHeaderMenu,
				onOpenCreation: (id, seed) => actions.navigate(`/creations/${id}`, { seed }),
				setTitle: (title) => services.providers.document.setTitle(title),
			}));
		},
	},
	FileManager: {
		mount({ outlet, services, actions, setHeaderMenu, setHeaderAccessories }) {
			return cleanup(outlet, renderFileManagerView({
				outlet,
				filesApi: services.providers.files.api,
				filesQuery: services.providers.files.query,
				onUnauthorized: services.session.redirectToLogin,
				setHeaderMenu,
				setHeaderAccessories,
				actions,
				setTitle: (title) => services.providers.document.setTitle(title),
			}));
		},
	},
	Feed: FeedView,
	Home: HomeView,
	Explore: ExploreView,
	Challenges: ChallengesView,
	Comments: CommentsView,
	Channel: ChannelView,
	DirectMessage: DirectMessageView,
	Library: LibraryView,
	Create: CreateView,
	Pricing: PricingView,
	DoomScroll: DoomScrollView,
	NotFound: NotFoundView,
	CreationDetail: {
		mount({ outlet, creationId, seed, actions, services }) {
			const viewer = services.session.user;
			if (seed && viewer) {
				const profile = viewer.profile && typeof viewer.profile === 'object' ? viewer.profile : {};
				seed = {
					...seed,
					viewer_user_id: seed.viewer_user_id ?? viewer.id,
					viewer_role: typeof seed.viewer_role === 'string' ? seed.viewer_role : (typeof viewer.role === 'string' ? viewer.role : ''),
				};
				if (!seed.creator && Number(seed.user_id) === Number(viewer.id)) {
					seed = { ...seed, creator: { id: viewer.id, ...profile } };
				}
			}
			return renderCreationDetailView({
				outlet,
				creationId,
				initialSeed: seed,
				createProvider: services.providers.create,
				setTitle: (title) => services.providers.document.setTitle(title),
				onNavigate: actions.navigate,
				onDismiss: actions.dismissOverlay,
			});
		},
	},
});
