# Plan: Shell sync

Sync is a write of client info, plus the small per-person values that are quick to read. Home stays current through broadcast topics. Page bodies stay off this call: feed, a channel’s messages, files, a creation, and the notification list.

## Sync call

One authenticated call on the heartbeat timer replaces the heartbeat. The client sends the app version, the path, and activity. The server records last seen, path, and app version.

The response may bring back credits, the notification count, and the inbox summary. It does not bring home, channel heads, or the notification list. The list still loads when the bell opens.

Who is online stays its own read, so a hidden tab still moves the dot. Last-active for the people in your DMs comes back on the heartbeat.

The same ping is a local TTL check. It does not ask the server about home. If a row’s deadline has passed, that ping pulls the row. A hidden tab, or a visible tab with no input for a couple of minutes, does not ping. The deadline can pass then. The next touch or the next load notices. That wait is accepted.

## Topics

`global` is one channel. Images, videos, and songs are views of it, not three topics. A later channel is one name and one dirty signal, the same way. Chat is not published there.

`system.comments`, `system.newbies`, and `system.articles` exist only as cache helpers. Nothing is published to them as a destination.

The API writes the topic. The route that commits the change broadcasts it with realtime.send, so Supabase keeps it for replay. A socket or REST send is delivered and then forgotten. The creation-detail embed does not write a topic. That embed only tells the open overlay to refresh itself.

The client sync owns the subscriptions, the replay, the deadlines, and the decision to pull. Home stores the rows. It paints the store when the page opens. A pull that finishes while Home is open writes the store and does not repaint that page. A publish, unpublish, a comment that can enter the comments row, a published article, or a new person’s intro is a topic write. A like, a countdown, a read, and a challenge post are not.

Challenges stay on the chat channel the app already holds open. Home reads that store. A phase with no new message is recomputed from the messages already stored.

A broadcast is sent after the write commits. Any signed-in client can hear these topics with the current realtime policy, so the payload stays a signal, not a private row.

## Catch-up

The client stores, per row, when a pull of that row last succeeded. Replay is the broadcasts since that row’s cursor, kept by Supabase for about 72 hours, about 25 messages per request.

On load, paint the stored rows, then subscribe.

- A complete log with no relevant publish leaves the row alone, even if the stored rows are old.
- A log that names the row pulls it.
- A full page is inconclusive. A 26th message may be newer than the newest one returned. Do not treat that page as proof, and do not move a cursor to its newest event.
- A saved time older than the replay window, or a replay that cannot be read, pulls.

While the socket is up, a live broadcast pulls what it names and writes the store. One broadcast on a channel also checks every row that channel owns. A ping on `global` does not check `system.comments`. The open Home page stays as it is until the next visit.

A quiet log is proof only until the row’s deadline. The deadline is 30 minutes, set when a pull succeeds. A reload inside the deadline does not pull again. Sitting on the app does not watch the deadline. When the deadline has passed, the next load or the next ping pulls that row even if the log is quiet or full. A failed pull does not reset the deadline.

`global` has one replay cursor and three rows. A video-only pull must not move that cursor. The cursor moves only when the pull covered the rows it is acknowledging. The healing pull, which fetches images, videos, and songs together, is the pull that may move it. A row that was not pulled keeps the cursor where it was, or a buried image is skipped forever.

Chat on a normal channel can fill the same short log and bury a publish. The media cache uses this same rule. The conversation itself stays on the chat room, because those messages have to arrive while you sit there.

## Done

A quiet minute is one presence write. A reload inside the deadline, with a complete quiet log, does not download home. A broadcast, an expired deadline, a full replay page, or a gap older than the replay window pulls only the rows that rule names. Credits, the notification count, and the inbox summary still move. The notification list is not on the timer.
