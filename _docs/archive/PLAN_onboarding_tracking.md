> Superseded by the [admin Origin Story tracking plan](../plans/PLAN_origin_story.md). This document preserves the earlier instrumentation proposal.

# Plan: Onboarding tracking

Goal: see who is still in the origin story, how long they have been there, and what they did before they finished. 

The flow is the sidebar card in `client/views/Sidebar/SidebarOriginStory.js`, not `/welcome`. `/welcome` redirects home. Steps are account, username, avatar. `server/services/account/originStory.js` stores a timestamp on `user.meta.origin_story` when each step is saved. Legacy accounts are marked `existing` and are not in the flow.

## What that already answers

For someone who finished a step: time from account to username, username to avatar, account to done. Those clocks exist only after the save.

For someone still incomplete: current step, from whether `user_name` and `avatar_url` are set. Age in the flow is `now - origin_story.account`. Age on the current step is `now -` the previous step's timestamp.

That is the floor. A read-only pass over `prsn_users.meta.origin_story` can list who is in it and how long, with no new writes.

## What it cannot answer

Opening the card, opening a step, dismissing it, generating a portrait and not saving it, or hitting a blocked action. None of those write a time. `scripts/monitoring/onboarding-health-check.cjs` only flags "no username and a live session," so a person who set a username and stalled on the avatar is invisible to it.

Visit pulse and the signup funnel are the wrong grain. They count people per day after signup. They do not follow one person through this flow.

## Events

Append-only, one row per action, while the story is open. Fields: user id, time, kind, step. No character text, no portrait prompt. Those already live on the profile and the try job.

Server writes the ones it already sees:

- username saved, avatar saved (the timestamps already on `origin_story`)
- gate block (`ORIGIN_STEP_REQUIRED`: which request, which missing step)
- portrait generate tagged `origin_story_avatar` on `POST /api/try/create` (start, fail, complete)

Client beacons only what never hits an API: card opened, step shown, step dismissed.

Do not add a second log for a generate the try job already records. Point at that job.

## Clock

- In flow: `origin_story` present, story not complete, account value is a timestamp (not `existing`).
- Starts: `origin_story.account`.
- Still here: incomplete, and an onboarding event or a session inside the last day.
- Left: incomplete, and nothing since then. The step timestamps stay. The absence is the exit.
- Done: avatar timestamp set. Duration is that stamp minus account. Stop recording.

`20` minutes with a live session is "stuck right now," which is all the health check knows. Keep that as an alert on top of these rows. It is not the definition of being in the flow.

## Report

One small report beside the existing analytics scripts. Not a visit-pulse day row.

- In flow now, split by next step (username or avatar).
- Age in flow and age on the current step.
- Among people who finished: time to username, time to avatar.
- Action counts for this flow only: card opens, dismisses, generates, gate blocks, saves.

## Order

1. Read path over the timestamps we already store. List who is incomplete, the step, and the age. Done when that list is trustworthy for new accounts and skips `existing`.
2. Persist gate blocks and point portrait attempts at the try job. Done when a stalled person shows the blocked actions and the generates, not only the missing field.
3. Beacon card open, step shown, step dismissed. Done when "opened and left" is distinct from "never opened."
4. Report from those rows. Retire the health check's private definition; it should read the same rows.

## Out

Changing steps, credits, or gates. Say-hello and greet. Rebuilding site-health rollups. The old welcome wizard.
