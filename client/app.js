import './styles/index.js';
import './elements/index.js';
import { connectLifecycle } from './app/lifecycle.js';
import { createAppProviders } from './providers/index.js';
import { createAppRoutes } from './app/routes.js';
import { createApplicationState } from './app/state.js';
import { createLayout } from './core/layout.js';
import { createRouter } from './core/router.js';
import { createSession } from './core/session.js';
import { appViews as views } from './views/index.js';
import { initCommandPalette } from './shared/commandPalette/commandPalette.js';
import { initNsfwViewPreference, setNsfwContentEnabled } from './shared/nsfwView.js';
import { setAfterCreateSubmitHandoff } from './shared/createPageRuntime.js';
import { installConsoleGen } from './shared/consoleGen.js';
import { bindCreationDetailHashtagClicks } from './shared/creationDetailRuntime.js';
import { bindCreationChangeParent } from './shared/creationDetailEmbedShell.js';
import { bindCreationEngagement } from './shared/creationEngagement.js';
import { installUnbrokenImages } from './shared/unbrokenImages.js';
import { startCreateFavoritesSync } from './components/AdvancedCreate/favorites.js';
import './styles/touch.css';

installUnbrokenImages();

function hydrateNsfwFromBootstrap(user) {
	const meta = user?.meta && typeof user.meta === 'object' ? user.meta : null;
	const enabled = typeof user?.enableNsfw === 'boolean'
		? user.enableNsfw
		: meta && typeof meta.enableNsfw === 'boolean'
			? meta.enableNsfw
			: null;
	if (enabled !== null) setNsfwContentEnabled(enabled);
	initNsfwViewPreference();
}

// One worker url. A new build rewrites its bytes, the browser installs that version,
// and this page reloads once when the new worker takes control.
if ('serviceWorker' in navigator) {
	let reloading = false;
	navigator.serviceWorker.addEventListener('controllerchange', () => {
		if (reloading) return;
		reloading = true;
		location.reload();
	});
	const register = () => {
		navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).then((registration) => {
			const check = () => { void registration.update().catch(() => {}); };
			document.addEventListener('visibilitychange', () => {
				if (document.visibilityState === 'visible') check();
			});
			setInterval(check, 60 * 1000);
			check();
		}).catch(() => {});
	};
	if (document.readyState === 'complete') register();
	else window.addEventListener('load', register, { once: true });
}

const legacyThreadRoutes = [
	// TODO: Deprecate these legacy thread URLs in favor of the /ch/ channel route pattern;
	// migrate private-channel URL generation when replacing these routes.
	{
		path: '/chat/t/:threadId/:threadName',
		view: views.Channel,
		titleMode: 'thread',
		icon: 'comments',
		composer: 'message',
	},
	{
		path: '/chat/t/:threadId',
		view: views.Channel,
		titleMode: 'thread',
		icon: 'comments',
		composer: 'message',
	},
];

const routeDefinitions = [
	{ path: '/assistant/new', view: views.Assistant, title: 'New Agent session', icon: 'sparkles', composer: 'message' },
	{ path: '/assistant/chat/:sessionId', view: views.Assistant, title: 'Agent', icon: 'sparkles', composer: 'message' },
	{ path: '/chat', view: views.ChatRoster, title: 'Chat', icon: 'comments', composer: 'none' },
	{
		path: '/',
		view: views.Home,
		title: 'Home',
		icon: 'home',
		composer: 'creation',
	},
	{
		path: '/feed',
		view: views.Feed,
		title: 'Feed',
		icon: 'feed',
		composer: 'creation',
	},
	{
		path: '/feed/images',
		view: views.Feed,
		title: 'Images',
		icon: 'feed',
		composer: 'creation',
	},
	{
		path: '/feed/images/more',
		view: views.Feed,
		title: 'Images',
		icon: 'feed',
		composer: 'creation',
	},
	{
		path: '/feed/video',
		view: views.Feed,
		title: 'Videos',
		icon: 'feed',
		composer: 'creation',
	},
	{
		path: '/feed/video/more',
		view: views.Feed,
		title: 'Videos',
		icon: 'feed',
		composer: 'creation',
	},
	{
		path: '/feed/songs',
		view: views.Feed,
		title: 'Songs',
		icon: 'feed',
		composer: 'creation',
	},
	{
		path: '/feed/songs/more',
		view: views.Feed,
		title: 'Songs',
		icon: 'feed',
		composer: 'creation',
	},
	{
		path: '/feed/doom/:creationId',
		view: views.DoomScroll,
		title: 'Doom Scroll',
		retainOverlay: true,
		icon: 'chart',
		presentation: 'overlay',
		defaultBackground: '/feed',
		composer: 'none',
	},
	{
		path: '/explore',
		view: views.Explore,
		title: 'Explore',
		icon: 'globe',
		composer: 'search',
	},
	{
		path: '/challenges',
		view: views.Challenges,
		title: 'Challenges',
		icon: 'trophy',
		composer: 'creation',
	},
	{
		path: '/challenges/organize',
		view: views.Challenges,
		title: 'Organizer Tools',
		viewName: 'Challenges · Organizer Tools',
		icon: 'trophy',
		composer: 'none',
	},
	{
		path: '/challenges/details/:challengeId',
		view: views.Challenges,
		title: 'Challenge Details',
		viewName: 'Challenges · Details',
		icon: 'trophy',
		composer: 'challenge',
	},
	{
		path: '/comments',
		view: views.Comments,
		title: 'Comments',
		icon: 'comments',
		composer: 'none',
	},
	{
		path: '/ch/:slug',
		view: views.Channel,
		titleMode: 'channel',
		icon: 'comments',
		composer: 'message',
	},
	{
		path: '/dm/:slug',
		view: views.DirectMessage,
		titleMode: 'dm',
		icon: 'user',
		composer: 'message',
	},
	{
		path: '/notes',
		view: views.DirectMessage,
		titleMode: 'notes',
		slug: 'self',
		icon: 'notes',
		composer: 'message',
	},
	{
		path: '/library',
		view: views.Library,
		title: 'Library',
		icon: 'book',
		composer: 'none',
	},
{path:'/user',view:views.UserProfile,returnFromCreation:true,presentation:'overlay',defaultBackground:'/feed',title:'My profile',composer:'none'},
{path:'/user/:userId',view:views.UserProfile,returnFromCreation:true,presentation:'overlay',defaultBackground:'/feed',title:'Profile',composer:'none'},
{path:'/p/:username',view:views.UserProfile,returnFromCreation:true,presentation:'overlay',defaultBackground:'/feed',title:'Profile',composer:'none'},
{path:'/t/:tag/pg',view:views.UserProfile,returnFromCreation:true,presentation:'overlay',defaultBackground:'/feed',title:'Tag',composer:'none',overlayChrome:false},
{path:'/t/:tag',view:views.UserProfile,returnFromCreation:true,presentation:'overlay',defaultBackground:'/feed',title:'Tag',composer:'none'},
{path:'/integrations',view:views.Connections,presentation:'overlay',defaultBackground:'/creations',title:'Connections',composer:'none'},
	{ path: '/pricing', view: views.Pricing, presentation: 'overlay', defaultBackground: '/feed', title: 'Pricing', icon: 'credits', composer: 'none' },
{ path: '/prompt-library', view: views.Library, title: 'Prompt Library', icon: 'book', composer: 'none' },
	{ path: '/styles/new', view: views.Library, title: 'Library', icon: 'book', composer: 'none' },
	{ path: '/styles/:slug', view: views.Library, title: 'Library', icon: 'book', composer: 'none' },
	{ path: '/audio-clips/:clipId', view: views.Library, presentation: 'page', title: 'Library', composer: 'none' },
	{
		path: '/feedback',
		view: views.Channel,
		title: 'Feedback',
		slug: 'feedback',
		icon: 'megaphone',
		composer: 'message',
	},
	{
		path: '/creations',
		view: views.Creations,
		title: 'My Creations',
		icon: 'picture',
		composer: 'creation',
	},
	{
		path: '/files',
		view: views.FileManager,
		title: 'My Files',
		icon: 'files',
		composer: 'none',
	},
	{
		path: '/create',
		view: views.Create,
		presentation: 'overlay',
		defaultBackground: '/creations',
		restoreBackgroundOnLoad: false,
		title: 'Create',
		icon: 'plus',
		composer: 'none',
	},
	{
		path: '/creations/:creationId',
		view: views.CreationDetail,
		icon: 'picture',
		presentation: 'overlay',
		defaultBackground: '/creations',
	},
	{
		path: '/creations/:creationId/edit',
		dismissToPreviousOverlay: true,
		view: views.Create,
		presentation: 'overlay',
		defaultBackground: '/creations',
		restoreBackgroundOnLoad: false,
		title: 'Mutate',
		icon: 'plus',
		composer: 'none',
	},
	{
		path: '/creations/:creationId/mutate',
		dismissToPreviousOverlay: true,
		view: views.Create,
		presentation: 'overlay',
		defaultBackground: '/creations',
		restoreBackgroundOnLoad: false,
		title: 'Mutate',
		icon: 'plus',
		composer: 'none',
	},
	...legacyThreadRoutes,
	{
		path: '*',
		view: views.NotFound,
		title: 'Not Found',
		icon: 'info',
		composer: 'none',
	},
];

const bootstrap = window.__PARASCENE_BOOTSTRAP__ || {};
hydrateNsfwFromBootstrap(bootstrap.user);
installConsoleGen();
startCreateFavoritesSync();
const state = createApplicationState({ bootstrap });
const providers = createAppProviders({ bootstrap });
// Avatar-bearing dialogs and overlays can be mounted beside the app shell.
providers.avatars.start(document.documentElement);
const session = createSession({
	initialUser: bootstrap.user,
	onChange: (user) => state.actions.sessionChanged({ status: 'ready', user }),
	onLogout: () => providers.clearCaches(),
});
const services = { state, session, providers };
const routes = createAppRoutes({ definitions: routeDefinitions });
const layout = createLayout({
	root: document.getElementById('app-shell'),
	views,
	services,
});
const router = createRouter({ routes, state, layout });
setAfterCreateSubmitHandoff({
	sync() {
		document.dispatchEvent(new CustomEvent('credits-updated'));
		return providers.creations.query?.refresh({ force: true });
	},
	navigate(href, options) {
		return router.navigate(href, options);
	},
});
const commandPalette = initCommandPalette({
	getThreads: () => providers.threads.query?.data?.threads || [],
	getJoinedServers: () => providers.threads.query?.data?.servers || [],
	getViewerId: () => state.selectors.session().userId,
	navigateToPath: (href) => {
		void router.navigate(href);
	},
});
const stopCommandPaletteRoster = providers.threads.query?.subscribe(() => commandPalette.refresh());
providers.threads.preload();
void providers.threads.ensureChallenges().then(() => providers.home.syncChallenges()).catch(() => undefined);
providers.document.start();
window.state = {
	title: {
		explain() {
			const report = providers.document.explain();
			console.log(report.text);
			if (report.messages.length) console.table(report.messages);
			if (report.notifications.length) console.table(report.notifications);
			if (report.skipped.length) console.table(report.skipped);
			return report;
		},
	},
};
const lifecycle = connectLifecycle({ state, session, providers, router });

await lifecycle.start();
bindCreationChangeParent();
bindCreationEngagement();
bindCreationDetailHashtagClicks();
window.addEventListener('pagehide', () => {
	stopCommandPaletteRoster?.();
	commandPalette.destroy();
	lifecycle.destroy();
}, { once: true });
