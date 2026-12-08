import './FeedCards.css';
import './FeedView.css';
import './feedChallengeCard.css';
import { createFeedController } from './FeedController.js';
import { chronologicalFeedStart, chronologicalFeedType } from '../../providers/feed/chronological.js';

const TITLES = { image: 'Images', video: 'Videos', audio: 'Songs' };

export const FeedView = Object.freeze({
 mount(context) {
  const chronological = chronologicalFeedType(context.url);
  const startCursor = chronologicalFeedStart(context.url);
  const root = document.createElement('section'); root.className = 'feed-view';
  if (chronological) root.dataset.feedKind = chronological;
  root.innerHTML = '<div class="feed-view__status" role="status" hidden></div><div data-feed-content></div><button class="feed-view__more btn-outlined" type="button" hidden>Load more</button>';
  context.outlet.replaceChildren(root);
  context.services.providers.document.setTitle(`${TITLES[chronological] || 'Feed'} · Parascene`);
  const controller = createFeedController({ ...context, root, chronological, startCursor });
  return { destroy() { controller.destroy(); root.remove(); } };
 }
});
