# VPS mobile follow-ups

The [mobile parity contract](../reference/VPS_MOBILE_PARITY.md) owns accepted behavior and verification. The implementation notes and proposed sequence below are carried forward from that document. Recheck the recorded slice status against the current app before starting work.

## Port progress

### Navigation slice (in progress)

- Ported the WWW `mobile.js` footer structure/actions and the corresponding
  `public/global.css` dock rules into `views/MobileNavigation`. The five buttons,
  order, Home/Trophy SVGs, center Create action, active Home treatment, unread
  badge slots and gradient dock are retained. VPS route navigation, Create overlay
  opening, and thread-provider unread state supply the application seams.
- Added a mobile app header with the WWW logo/action arrangement and moved the
  existing VPS route actions into it while it is active. Notifications, credits
  and account actions call the existing Sidebar controller. Desktop header DOM
  and CSS are untouched.
- `/chat#channels` resolves to a roster route. It retains the app Sidebar's
  existing roster/controller/provider and applies WWW's mobile full-screen,
  viewport-scrolling roster presentation. It does not mount another roster.
- Conversations hide the app footer/header and show a Back to Chat control with
  the existing route title/actions. Route overlays hide app chrome; overlay's
  own header remains visible.
- `mobilePresentation.test.js` covers primary lanes, roster, conversations,
  secondary pages and overlays. Layout/CSS use the declared presentation state.
- Rendered a representative 390×844 Chromium fixture using the built stylesheet:
  header and dock were visible, the outlet spans x=0..390 and ends directly above
  the 72px dock, and there was no horizontal overflow. This was not a WWW
  screenshot comparison or a mounted app/route test. iOS/Android behavior has
  not been checked.
- Mobile pull-to-refresh remains unverified for every route. The browse scroll
  slice below records the routes now using WWW's document scroll owner; remaining
  routes retain their existing VPS scroll owners pending audit. Do not claim
  refresh parity until native-device checks pass.

### Browse scroll slice (in progress)

The active WWW \`setMobileSidebarMode\` enables viewport scroll for Feed, Explore,
Creations, Challenges and the mobile roster. Conversation routes retain their
message-pane owner; challenge subpages retain viewport scroll while hiding the
primary app chrome. Doom Scroll and route overlays own their visible scroll
surface while the background route stays retained.

The VPS layout now gives Feed, Explore, Creations, Comments, Challenges
(including their subpages) and \`/chat#channels\` document scroll at the 768px
mobile breakpoint.
This is mobile scoped; desktop still uses \`.app-outlet__scroll\`. Feed/creation
pagination, feed media visibility, thumbnail lookahead, Explore pagination and
Creations' scroll-to-top follow the active scroll owner. Crossing the breakpoint
rebinds their observers without replacing the feature/controller.

Follow-up density corrections from the mobile review: Feed no longer inherits
the desktop 24px inline gutter and its loading cards use mobile spacing; the VPS
right sidebar becomes a full-viewport surface above app chrome; Profile reduces
overlay gutters and hero, stats and tab spacing on phones. These are mobile-only
CSS changes. A rendered comparison is still pending.

Current scroll inventory:

| VPS route/surface | WWW mobile owner | VPS mobile owner | Refresh status |
| --- | --- | --- | --- |
| \`/feed\`, \`/explore\`, \`/creations\`, \`/comments\`, \`/challenges\`, challenge subpages | Document/viewport | Document/viewport | Native-device check pending |
| \`/chat#channels\` | Document/viewport | Document/viewport | Native-device check pending |
| \`/ch/:slug\`, \`/dm/:slug\`, \`/notes\`, \`/feedback\` | Conversation/message surface | Existing outlet/message surface | Not yet verified |
| \`/files\`, \`/library\`, other page routes | Route-specific; audit pending | Existing outlet surface | Not yet verified |
| Creation/profile/Create/Doom route overlays | Overlay surface; background retained | Overlay content; background retained | Not yet verified |

The layout locks the document position while an overlay covers a document-scrolled
background and restores the captured position on dismissal. This needs browser
Back/Forward and device verification before the slice is complete.

### Conversation chrome/composer slice (in progress)

WWW's active mobile rules are in `public/pages/chat.css` (the 768px composer
rules and contextual topbar rules), with the conversation tree keeping its
message pane and composer as siblings. VPS already has the same shell-owned
composer controls and a route-owned message pane, so the implementation leaves
that DOM/lifetime intact. Mobile-only `layout.css` now removes the desktop shell
inset for conversations, applies the safe-area offset to the contextual header
and message content, and gives the composer the WWW translucent tray, input
shell, and touch target sizing. The breakpoint does not alter desktop geometry.

Build and targeted route/layout/feed checks pass after these styles. A rendered
conversation screenshot comparison, keyboard/attachment/reply flows, mobile
resize behavior, and native pull-to-refresh have not been verified; this slice
remains in progress until those checks are recorded.

### Feed skeleton and Creation Detail corrections (in progress)

The Feed loading skeleton now uses WWW's separate author row and action row,
with narrower action spacing below 480px. Creation Detail's nested `main` no
longer adds its standalone 56px mobile offset inside the overlay; the overlay
already reserves the 58px header plus safe area. Its mobile hero track now uses
the full available width for square, portrait and landscape media while keeping
each image's aspect-driven height. Structural tests and build pass; rendered
mobile comparison remains pending.

## Proposed sequence

1. Agree presentation matrix and capture WWW baselines; establish browser checks.
2. Port primary header/footer and mobile roster as one navigation slice.
3. Port full-bleed shell/scroll geometry across representative browse and chat views.
4. Port conversation chrome/composer, keyboard and canvas behavior.
5. Verify overlay variants and all return/deep-link flows, then remaining routes.

Each slice must pass its structural, behavioral and rendered checks before being
called complete. Do not substitute a handful of visually plausible CSS changes
for completion of the matrix.
