# Plan: Track Origin Story in Admin Users

The [sidebar Origin Story](../../client/views/Sidebar/SidebarOriginStory.js) is live. Add an admin view of users who are still completing it so an admin can see who is waiting and where they stopped.

## Admin Users

- Add an Origin Story filter to the existing Users page.
- Include accounts with a signup timestamp in `meta.origin_story.account` and an incomplete Origin Story. Use the [existing server step logic](../../server/services/account/originStory.js) to identify the next step, username or avatar.
- Show the next step, time since signup, and time on the current step when the stored timestamps support it. A missing step timestamp leaves that duration unknown.
- Use existing profile fields and timestamps. Keep the view read-only and within the existing admin access boundary.

Verify that a new account appears with Username next, advances to Avatar after saving a username, and leaves the list after saving an avatar. Legacy accounts marked `existing` stay outside the list.
