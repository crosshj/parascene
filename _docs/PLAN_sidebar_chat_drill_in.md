# Plan: Chat sidebar drill-in

Future sidebar behavior. The screenshots are a pattern reference from another product. They are not a design to copy.

Reference images. DO NOT implement the surrounding product in these pictures. The only pattern to take is a menu row with a trailing chevron, and a drill-in with a back control at the top.

![Root menu. The only relevant row is Traces: a label with a trailing chevron.](sidebar-chat-drill-in-menu.png)

![Drill-in. The only relevant control is the back chevron at the top of the replaced menu.](sidebar-chat-drill-in-panel.png)

Today the sidebar is `client/views/Sidebar`: brand, primary links (Home, Feed, Challenges, My Creations, My Files, My Notes, Comments, Explore, Library, Feedback), then Direct messages, Servers, and Channels, then the account footer. Unread counts already render on nav items and roster rows, hidden at 0, capped at 99+.

## Understood

- The root sidebar gains one menu row, Chat, with a trailing chevron, placed where Direct messages, Servers, and Channels sit today. It is not a page link, so it does not take the active style of Home or Feed. The highlight on Traces in the first image is that product's current page.
- The count is the sum of unreads on the Direct messages, Servers, and Channels rows. It does not include Challenges, Feedback, Notes, or hidden DMs. Show it when it is greater than 0. At 0, show no count.
- Choosing Chat replaces the menu body with a drill-in. The brand header and the account footer stay. It does not navigate the main panel by itself.
- The drill-in shows the three chat roster sections that sit under the primary links today: Direct messages, Servers, and Channels. Each keeps its current heading, order, rows, and add action (new DM, join a server, open or browse channels). A back control sits at the top.
- Back is the only way out of the drill-in. Opening a conversation, or moving the main panel to Home, Feed, or any other page, leaves the drill-in open. Back does not use browser history and does not change the open page. A fresh load starts on the root menu.
- Choosing a direct message, server, or channel inside the drill-in still opens that conversation the way those rows do now.
- Existing row behavior stays: unread badges, presence, pins, row menus, and show more / show less.
- My Notes, Comments, and Feedback stay primary links on the root menu. They are not part of the drill-in.
- Mobile is unchanged. The footer Chat action already opens the mobile roster. These screenshots are the desktop sidebar.

## DO NOT

The screenshots are another product. A reading that copies anything below is wrong. Stop and leave it out.

- DO NOT add a team switcher, team name, Paused badge, or project menu.
- DO NOT add a Find field or an F shortcut.
- DO NOT add that product's nav: Projects, Deployments, CI, Logs, Traces, Analytics, Speed Insights, Observability, Firewall, CDN, Environment Variables, Domains, Connect, Integrations, Storage, Flags, Agent.
- DO NOT add a chevron or a drill-in to any row except Chat. Logs, Observability, Firewall, and Agent have chevrons in the first image. Home, Feed, and the other primary links do not get submenus.
- DO NOT copy the orange 20 pill, and DO NOT put a badge on every row. That 20 is an environment-variable count. Chat uses the existing unread treatment, and only when its count is greater than 0.
- DO NOT treat the highlighted Traces row as a style to apply to Chat. That highlight means the current page. Chat is not a page.
- DO NOT add a Spans / Traces switch. DO NOT collapse Direct messages, Servers, and Channels into one segmented control. They stay three sections.
- DO NOT add Filters, Reset, Timeline, a date range, or the Environment, Status, Kind, Service, and Span groups.
- DO NOT restyle the sidebar to match the screenshots: icons, type, density, colors, spacing, or active-row chrome.
- DO NOT change the main panel. The sliver of content on the right of the second image is not part of this work.
- DO NOT add a route whose only job is the drill-in. DO NOT make Back use browser history. Opening Chat is a sidebar mode. Back returns to the root menu in place.
- DO NOT change mobile. The footer Chat action already opens the mobile roster.

## Collapse

The desktop sidebar can also collapse to a narrow rail, the way Suno does. That is separate from the Chat drill-in. Collapsing does not merge Direct messages, Servers, and Channels, and it does not restyle the rows.
