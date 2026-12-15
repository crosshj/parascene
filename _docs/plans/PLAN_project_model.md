# Plan: projects as their own record

Creations already hold images, video, audio, groups, and the desktop project stamp. Challenges are a separate system: a config message in the challenges channel, plus hero and results URL fields. Those fields can drift apart from the saved preview and from the creation thumbnail. A new project record is under consideration so that kind of split cannot happen again. Creations stay the media.

A project has one owner and one record. The website and the desktop client both read it. Each kind only offers actions that kind allows, so a form cannot save a broken one. The record points at creation ids. It does not store image URLs.

## Kinds to decide

These exist today. Decide which are kinds of the new record, and which stay what they are.

- Desktop project. A creation with `type: project` and a group v2 item list. Desktop writes the list. The website only views it. `server/services/create/projectGroupV2.js`.
- Challenge. A `challenge_config` message, plus hero and results URL fields. Assigning the wrong creation, and a hero preview that still shows after the organize thumbnail fails, are the bugs this model is meant to make impossible.
- Group. A creation whose body is other creations (the old source list, or group v2 items). It is still media someone publishes.
- Folder. Owner-scoped library metadata: a flat list of creation ids, not a file tree. A folder can be marked as belonging to a desktop project. `server/pages/help/05-developer/11-api-library-folders.md`.
- Party. A group creation with `meta.party`. `_docs/plans/PLAN_party_mode.md`.

## Challenge, as the kind that sets the rules

Anyone can make one. One owner manages it.

- The cover is one creation id. That creation's image is the hero.
- Submissions are comments on the project. Each entry comment attaches exactly one creation. Replies are talk and take no votes.
- Votes are reactions on the entry comment. One score per person. A person cannot score their own entry. Scores freeze when the window ends.
- Two timestamps. The phase is derived from them. The ranked comments are the result.
- The cover and each entered creation stay creations. They lock until the project is over, the same way an entry locks today.
- Opening the cover opens the project. The cover has no comment thread of its own.
- The owner finds it from their creations because the cover lives there.

## Shared record

Sketch this only after the kind list is settled. Likely shared: owner, title, kind, cover creation id, and the actions that kind allows. Likely per kind: a desktop project's ordered members, a challenge's two deadlines and accepted media, a folder's filing rules if folders join.

Leave `prsn_created_images` free of a new type stamp while this is open. The current project stamp and the current challenge config stay in place until a kind list and a field list exist.

## Shown as a creation

The website does not get a new card or a new detail page. Reading the cover returns a creation-shaped payload, built from the project plus that cover's image. Library, detail, and share keep using the cover's id. Group v2 already does this kind of read-time costume in `costumeGroupV2Meta` / `applyCostumeToCreationPayload`. Desktop and editors ask for the raw project, the same way `wantsRawGroupV2` skips the costume.

The costume is computed on read. It is not a second stored creation. Writes go to the project record. The comment list on the detail page can stay, aimed at the project, so an entry follows the challenge rules. Remix, mutate, and the other creation actions stay off through the kind's supported flags.

## Done when

- Each candidate above is either a project kind or explicitly left as a creation or a folder.
- Shared fields and per-kind fields are written in this file.
- The challenge rules above still hold in that sketch.
- The website shows a project by reading it as its cover creation. No second stored row, and no new page.
- No schema or migration until that list is settled.

Current challenge organizer, voting, and payouts keep working. Remaining work on that system stays in `_docs/plans/PLAN_challenges_v2.md`.
