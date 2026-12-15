# VPS application boundaries and WWW parity

VPS is the deployed application. Use this reference when maintaining the build boundary or checking behavior against the previous WWW SPA. The [remaining VPS work](../plans/VPS_MIGRATION_TRACKER.md) lives in the plans folder.

## Reference implementation

**For WWW parity checks, use the SPA implementation in `_legacy/`.**

When checking or restoring WWW parity:

1. Find the active WWW SPA route and its actual DOM hierarchy.
2. Find the shared SPA builders and behavior modules that produce that hierarchy.
3. Trace the active SPA parent-to-child CSS chain, including containing widths, gaps, padding, breakpoints, and container queries.
4. Port that structure and behavior into VPS, replacing only API, resource, navigation, and build seams.
5. If no active SPA equivalent exists, document the exception and the new decision before introducing a pattern.

## Deployment and build boundary

The app root is the repo root. The previous www app lives in `_legacy/` for reference. The server process is `server/server.js`, with `server/routes`, `server/pages`, `server/services`, `server/db`, and `server/utils` beside it. `client/` stays at the root.

**App code must never import runtime code from `_legacy/`.**

That includes `_legacy/api_routes/`, `_legacy/public/`, `_legacy/src/`, and the rest of that tree. Those files may be inspected as references, but required behavior must be deliberately ported into the app. The Docker image excludes `_legacy/`. An import from `_legacy/` is a deployment bug.

When shared behavior is needed:

- use the active WWW SPA code under `_legacy/` as the reference;
- port the required implementation into the app root;
- keep the port’s boundary and ownership clear;
- keep browser/server-independent modules in root `shared/`, export them through `shared/index.js`, and consume them through `client/shared.js` or `server/shared.js`;
- verify the module graph from the Docker image’s `/app` root before deploying.

**The server must not import `client/`, including `client/shared`.** That tree is client-only. Code shared by client and server lives in `shared`. If the server needs a helper that currently sits under `client/shared`, move the helper into `shared` and have the client import it. A server import of a client module loads that module in Node, and a CSS import there exits the process on startup.

## Creations example

The Creations browse feature is a completed port of the active WWW SPA chat/pseudo-channel surface. It is not a port of the deprecated standalone `app-route-creations` page or the abandoned `prsn_creations` table. The VPS `/api/creations` endpoint is canonical for `prsn_created_images`; the view owns list loading, offset pagination, optimistic pending cards, status polling, bounded lazy media loading, media selection, grouped covers/carousels/playlists, badges/privacy/status presentation, refresh/filter state, and grid markup/styles. Create workflow/composers and Creation Detail have separate owners and are not missing pieces of the browse view.

The active source surface is:

- route construction: `src/chat/chatPage.js`
- card construction: `public/shared/feedCardBuild.js`
- browse layout: `public/global.css` around `.chat-page--pseudo-browse-view`
- shared media/group/badge helpers under `public/shared/`

The feature replaces WWW network/navigation seams with the VPS request/resource client and route hooks, scopes WWW global CSS to VPS feature CSS, and uses VPS-owned events. Do not import the deprecated `public/components/routes/creations.js` module or its older fixed `content-cards-image-grid` rules.

`GET /api/creations?limit=50&offset=0&challenge_only=0` returns `{ creations: [], has_more, limit, offset }`. Each row supplies the media and presentation fields consumed by the grid, including `id`, `filename`, `file_path`, media URLs/type, dimensions, status, timestamps, title/description, metadata, NSFW, and moderation state. The API owns visibility filtering and pagination; the client must not paginate a broad local list.

The Creations browse migration is complete. Its regression checklist covers loading strategy, pagination, media thumbnail selection, badges/privacy, infinite scrolling, grouped items, and header/empty-state behavior.

## Feed and Doom Scroll port

The Feed port uses the active lane construction in `src/chat/chatPage.js`,
`src/chat/feed/feedChannelView.js`, `feedChannelData.js`, and
`feedChannelChallenge.js`; card/media behavior comes from the active shared
`feedCardBuild.js`. Preserve desktop API ordering and the mobile alternating
spotlight/card layout. The first mobile page requests `mobile_chat_v1`; later
pages carry the server cursor and ranked-feed acknowledgement.

Doom Scroll uses the active `src/chat/feed/doomScrollMount.js` and
`doomScrollView.js`, including native/group video playback, YouTube Shorts,
mute/progress controls, follow, likes, sharing and comments. VPS owns its native
overlay and comments dialog, with router-owned slide URL changes. The API port
retains WWW ranking, catalog fallback, composition, editorial pins, challenge
engagement, seen/impression tracking and timeline selection in `server/services/feed`.

The Feed and Doom Scroll ports, including live review, are complete. These
behaviors are regression criteria for future changes.

## Import adaptation

- Port required modules into their canonical owner; do not create `client/vendor` or a mirrored WWW source tree.
- Adapt imports in source files using native VPS dependencies. Do not use Rollup aliases, path remapping, dynamic-import rewriting or file-specific transforms to compensate for WWW paths.
- Keep Rollup limited to general build responsibilities: HTML/CSS loading, output, minification and boundary validation.
- `npm run build` from the repo root must pass before a frontend change is complete. Unresolved local runtime imports remain incomplete even if output is generated.

## Admin document pages exception

The admin workspace is intentionally separate from the consumer SPA. For a signed-in admin, `/` serves `server/pages/admin/index.html`; short paths such as `/users` serve their matching page under `server/pages/admin/<page>/index.html`. Each page owns its HTML and page-specific assets in its own subfolder. Non-admin requests continue through the root app’s consumer routing. The server checks the admin role before serving documents or admin assets, admin APIs enforce the role independently, and every served admin document includes a logout control. This is a deliberate exception to the SPA reference rule; do not import runtime code from `_legacy/`.

## Creation-detail overlay

See the [client architecture](VPS_CLIENT_ARCHITECTURE.md#5-routes-describe-layout-compositions) for overlay ownership and regression checks.

## Regression checks

- Preserve the requested feature scope. No silent deletion or replacement of behavior during cleanup.
- A shell, static imports or successful initial load do not establish a completed feature port.
- Resolve document-wide selectors, delayed listeners and navigation globals into mounted feature lifetimes; verify action-specific API contracts and teardown.
- Review deep links, seed handoff, Back/Forward, dismiss/reopen, dismissal during loading, scroll retention and session expiry. Retained controllers must survive overlays without duplicate subscriptions; unmount must dispose owned work.
- Building alone does not verify browser behavior. Resolve unclear WWW behavior or ownership before continuing the affected migration step.
