# Plan: placements

A creation is the thing. Each place it shows up is a placement: a record that points at it. The homepage, your profile, a channel, a direct chat, a challenge, a comment, and a group are the same kind of record, with different audiences. Opening the creation lists the placements you are allowed to see. Deleting it names those places first.

Today `published` means the homepage and the profile. Every other appearance is a side path: a URL in a chat or comment, a challenge config, a folder, a group list, or an editorial pin. Nothing lists those paths on the creation. Delete only checks challenges and pins. Unpublish clears the feed item and the comments and likes on that creation, and leaves the other links in place. Access for unpublished work is reconstructed by scanning message text in `server/services/create/postedCreationAccess.js`.

## What the owner sees

- Placements they made, including a direct chat or a private channel.
- Public placements anyone made: the public feed and profile, a public channel, a challenge, a comment on a published creation, a published group.

Other people's private chats stay in the table so access and deletion still know about them. The owner sees only a count, such as "2 private conversations," with no names and no thread ids.

## The record

One table, `prsn_placements`, in `server/db/schemas/supabase_18_placements.sql`.

- `creation_id` points at `prsn_created_images`.
- `kind` is `public`, `thread`, `challenge`, `comment`, or `group`.
- `destination_id` is empty for public, otherwise the thread id, challenge id, comment id, or group creation id.
- `actor_id` is who placed it.
- `source_ref` is the message or comment id when the placement came from text.
- A unique key on creation, kind, destination, and source keeps a retry from inserting a second row.
- `removed_at` drops it from the live list.

Public is one placement. The homepage (`server/db/homeLatest.js`) and the profile grid (`server/routes/profile.js`) both read it. A channel and a person are both `thread` placements. A person opens the direct chat and posts there.

Share links stay tokens. Folders stay library rows and show for the owner from `prsn_library_folder_items`. Remix stays lineage on the child. Editorial pins stay the existing delete block. Challenge ids are stored as `challenge_id`, so this still fits if challenges later become their own record in `_docs/plans/PLAN_project_model.md`.

## How a placement is made

The publish dialog in `client/elements/modals/publish.js` becomes a multi-select: Public, a channel, a person, a challenge. Title, description, and the NSFW checkbox stay on the dialog and apply when Public is selected. One submit may create several placements.

- Public calls the current publish path in `server/services/create/publishCreation.js` and writes the public placement.
- A channel or a person sends a normal chat message through `send` in `server/db/threads.js`. The message is what people see in the thread. The placement is the index, written from the plaintext at send time. Private channel bodies are stored as ciphertext, so a later scan of the row cannot see the link.
- A challenge uses the current submit path and writes a challenge placement.
- Pasting a creation link into chat or into a comment still counts. `send` in `server/db/threads.js` and comment create, edit, and delete in `server/db/comments.js` parse the text with `postedTextReferencesCreation` and sync the placements for that message.

Taking Public off runs unpublish: clear `published`, remove the feed item, mark that placement removed. It stops deleting the comments and likes on the creation. Those belong to the creation, and a chat or challenge placement may still be live. Homepage and profile hide it because the public placement is gone.

A thread placement lives as long as its message. Removing it means deleting the message or editing the link out. The creation page links to that message.

## Delete

`handleDelete` in `client/views/CreationDetail/CreationDetailView.js` asks for the placement list before the confirm. The confirm names the public places and the places the owner made, then adds the unnamed private count. The existing challenge block still refuses the delete until the entry is withdrawn. Soft delete still sets `unavailable_at` and marks the live placements removed, so the links stop opening the file.

## Access, after the index is trustworthy

`byIdForViewer` in `server/db/creations.js` grants the file when the viewer owns it, holds a share token, or can see at least one live placement. A thread placement is visible to thread members. A public placement is visible to anyone. Until that switch, `postedCreationAccess.js` keeps deciding access by scanning the one message in the query string. New writes fill the index in parallel, so nothing depends on the scan being gone.

## Order

1. Add the table and dual-write on publish, unpublish, chat send and edit and delete, comment create and edit and delete, and challenge submit. Reads stay as they are.
2. Backfill public rows: published creations, public chat and comment text, challenge configs and submissions, group member ids. Private history syncs when a member loads that thread and the server has the plaintext. There is no job that decrypts every private channel.
3. Add `GET /api/creations/:id/placements` with the named list plus `private_other_count`. Show it on the creation for the owner. Use it in the delete confirm.
4. Change the publish dialog to the destination picker. One submit may create several placements.
5. Switch access over to placements, and stop unpublish from deleting comments and likes.

## Done when

- The owner can open a creation and see where they placed it and where it is public.
- Delete names those places, and gives a count for other people's private chats.
- Publish can send the same creation to the public feed and profile, a channel, a person, and a challenge.
- A pasted link creates the same kind of record as the picker.
- Unpublishing from the public feed leaves a chat or challenge placement in place.
