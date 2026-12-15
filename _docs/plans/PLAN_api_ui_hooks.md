# Plan: Hook cutover APIs to the UI

This tracks product callers for the root app. Use the [VPS migration guide](../reference/VPS_MIGRATION_GUIDE.md) for legacy references and import boundaries.

## Existing callers

- Comment stickers: `client/shared/creationCommentsThread.js` loads and saves `/api/profile/comment-stickers`.
- Support report: `client/views/CreationDetail/CreationDetailView.js` posts `/api/support-report`.
- Landscape: that same detail view queries `/api/create/landscape/query`, starts `/api/create/landscape`, and removes with `DELETE /api/create/images/:id/landscape`.
- Policy write: profile and `client/views/Sidebar/SidebarOriginStory.js` post `/api/policy/seen`.
- Policy read on a share: `server/pages/share/share.js` gets `/api/policy` and sends an unseen visitor to `/try`.

- Private-channel invites: the conversation controller and thread provider create and accept invites. `ChatRosterView.js` handles the `/chat#ci=` entry point.
- Explore semantic search: the root app has a dedicated `/api/explore/search/semantic` endpoint.

## Remaining decisions and wiring

- Landing policy. Decide where signed-out visitors should go before adding landing policy calls. The existing Share policy flow still references `/try`; the sidebar avatar flow also uses the Try API. See the [original auth proposal](../archive/PLAN_auth_gate.md) for context.
- Templates. The only caller is `_legacy/public/components/routes/templates.js` (`GET /api/templates`). There is no templates screen in the current client. Bring that screen over with the same fetch.
- Landing events. The video landing in `_legacy/pages/index-video.html` posts `/api/landing/event` for `video_play`, `video_complete`, and `cta_click`, with utm when present. The current home posts none of these. Put those three posts on the live landing controls. Do not add a video just to have an event.
- Feature requests. Nothing posts `/api/feature-requests`. Help at `server/pages/help/02-connect/04-request-a-feature.md` only tells people to use in-app feedback. Add a short signed-in form on that page that posts the message.
- Party group list. Create links to `/party`, and the list fetch is only in `_legacy/pages/party.html` (`GET /api/party/groups` on load). That page is not in the VPS image. The served `/party` page has to make that call. Other party work stays in `_docs/plans/PLAN_party_mode.md`.
- Kiosk. The only caller is `_legacy/pages/kiosk.html`, which polls `/api/kiosk/:slug/viewers`, `/shares`, and `/latest-share` with the token. Copy that page into the app so those three requests run.
- Provider register and test. Admin Connect tests a saved server with `POST /api/servers/:id/test`. Nothing calls `POST /api/provider/register` or `POST /api/provider/test`. On the Connect server form, an admin or provider role gets those two actions: register the URL, then test it. Leave the existing server test in place.
- Semantic related. Detail related already calls `/api/creations/:id/related`. `/api/creations/:id/semantic-related` is only used by `_legacy/public/test/embed.html`. On the detail related grid, ask semantic-related first. On 404 (no embedding), stay on the current `/related` feed. Page with `limit` and `offset`. Render `items`.
- Embeddings search. Switch Explore to the generic endpoint only if there is a product reason and the response fits the current view.
- Creation summary. Nothing calls `GET /api/creations/:id/summary`. On creation detail load, request it and show the text it returns. A failed or empty summary leaves the rest of the page as it is.

Verify each remaining caller through its served UI when it is wired. The caller inventory reflects source inspection.
