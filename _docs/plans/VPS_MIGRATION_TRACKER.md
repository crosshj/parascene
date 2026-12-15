# VPS migration tracker

This is an open-work list only. Completed ports and confirmed behavior are intentionally omitted. The [migration guide](../reference/VPS_MIGRATION_GUIDE.md) owns WWW parity and build boundaries; the [VPS deployment guide](../reference/VPS_DEPLOYMENT.md) owns deployment details.

## Remaining work

- [ ] Remove remaining `_legacy` imports from maintained scripts and tests. The current references are in feed/visit-pulse job scripts, blog migration, audio/video backfills and video metadata repair, debug/monitoring scripts, and `test/messages-presentation-parity.test.js`. Port only supported tooling to root-owned modules; retire obsolete one-off scripts or replace the test's source dependency with root-owned fixtures. Do not port the legacy DB wholesale to preserve scripts.

## Client architecture checks

The former client architecture checklist called out router-owned navigation, shell-owned sidebar mounting, and session/router composition in `app.js`. Check current ownership against the [client architecture reference](../reference/VPS_CLIENT_ARCHITECTURE.md) before opening follow-up work.

Mobile slice progress and proposed changes are tracked in the [mobile follow-up plan](PLAN_vps_mobile_followups.md).

## Historical cutover follow-up

The [November 6 cutover snapshot](../archive/www_cutover.png) predates the completed hostname move. VPS serves the API worker routes and QStash remains the scheduler. The snapshot's proposal to replace QStash with container timers was superseded by that deployment.

- [ ] Review rate-limit parity. The old WWW API mounted route-level rate limits, and the root app has nginx traffic filtering. Check which application limits still need equivalent coverage before closing this item.
