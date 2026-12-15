# Parascene VPS deployment

The root-deployed app runs from this repository. `server/server.js` is the
process entrypoint, `server/routes/` contains
route and middleware code, and `server/db/` composes focused Supabase adapters for
users, sessions, and profile files. Each route receives only the adapter it
uses. `server/pages/` contains server-rendered HTML modules (including `pages/index/` and
`pages/auth/`). The authenticated SPA source lives in `client/`: `app.js`
composes the application, `core/` owns routing and session infrastructure,
`api/` contains browser API clients, and `pages/` contains client-side page
modules. `public/` contains static assets.
Page assets are exposed at page-relative URLs such as `/auth/auth.css`, not
through a `/pages` URL namespace.

The Files tool streams raw request bodies of up
to 50 MiB to Supabase Storage, supports owner-scoped hard deletion, and keeps
storage credentials server-side. The CDN also exposes the www-compatible
`/api/images/generic` contract, and browser generic/edited/chat uploads use it
by default. A temporary `legacyGenericUploads=1` URL flag or
`parascene:generic-upload-transport=legacy` local-storage value rolls a
browser back to the old WWW path. Remaining migration work is tracked in
[`VPS_MIGRATION_TRACKER.md`](../plans/VPS_MIGRATION_TRACKER.md).

The VPS image includes `ffmpeg`/`ffprobe`; video uploads are normalized to
browser-streamable H.264/AAC MP4 with fast-start metadata while retaining the
original filename. Chat now distinguishes files from creations while using
the creation-style media presentation: shared audio uses the same Suno-like
player, embedded artwork or a generated fallback, and a download action.

The authenticated app includes a client-side `/files` page. It calls the
owner-scoped `https://cdn.parascene.com/api/files` API to upload, enumerate,
stream, and delete objects from the signed-in user's
`prsn_misc/profile/{userId}` prefix. Both beta and prod mint media URLs on
`cdn.parascene.com`. Beta also accepts manually addressed CDN paths on
`beta-cdn.parascene.com` for testing. Beta's API and share handlers are also
available at `beta-api.parascene.com` and `beta-sh.parascene.com`. These
beta-prefixed hosts are manual test aliases only; the app always mints links to
the canonical `api`, `cdn`, and `sh` hosts.

## Local development

From the repo root, install dependencies and run:

```sh
npm install
npm run dev
```

This starts Express, Rollup and the Agent worker in watch mode. The launcher
sets `AGENT_ENV=local` for both the API and worker. Look for
`[agent] worker started local` in the terminal. Previously queued local
requests resume automatically, including requests that use paid inference. Changes
to `client/` rebuild the hashed JS/CSS assets; changes to server modules restart
the server; changes to page HTML/CSS are served on the next browser refresh.
The launcher preserves the calling shell's `NODE_ENV` (defaulting to
`development` when unset) and sets `LOCAL_REPORTS_ENABLED=1` so local reports
also work when the shell uses production mode.
Open the local app origin printed by the server (normally
`http://localhost:3000/`). The first dev loop intentionally uses a normal
browser refresh rather than runtime style injection or hot-module replacement,
so the behavior remains close to the production asset path.

The Reports account-menu item opens the HTML analytics dashboard at
`http://localhost:3000/reports/` (or `/reports/` on the configured local port).
Refresh its data from the repo root with
`node scripts/analytics/overview-refresh.js`, then reload the report. Add
`--full` to rebuild the snapshot or `--no-live` to skip Redis. The server serves
the app's JavaScript, shared CSS and `.output/overview/store.json` beneath
`/reports/`; these routes are available only in local development.
Report requests must come directly from a loopback connection. Production
deployments leave the route disabled unless `LOCAL_REPORTS_ENABLED=1` is set.

Finances works the same way. The account menu opens `/finance/` on the local
app server. The page and its ledger API live under that path, loopback only,
and stay unmounted unless the process is in development or
`LOCAL_FINANCE_ENABLED=1` is set. `npm run dev` sets the flag. The ledger is
the notes-to-self JSON document for user 219.

The Files page also provides a temporary signed URL at
`https://cdn.parascene.com/s/{signed-key}/{original-filename}`. The signed key
keeps the bucket path and storage key out of the URL, and the original filename
is retained in the URL and download disposition. A valid Parascene sign-in and
the link are both required to view the file; the private listing, upload,
delete, and owner content routes remain owner-scoped. The link is temporary
proof behavior, not the final sharing model.

The host Nginx site is rendered from `infra/nginx/parascene.conf`. A push to
`beta` installs `parascene-beta` and proxies that site's names to port 3000.
A push to `main` installs `parascene-prod` and proxies `www.parascene.com`,
`api.parascene.com`, `cdn.parascene.com`, and `sh.parascene.com` to port 3001. The production apex
`parascene.com` permanently redirects to
`https://www.parascene.com`, preserving path and query. Deployments provision
and validate a Cloudflare DNS-validated Let's Encrypt wildcard certificate for
the apex and subdomains; Certbot renews it automatically and reloads Nginx.
The Cloudflare API token is stored as a GitHub Actions secret and installed on
the VPS in a root-only Certbot credentials file; it is not passed to the app
container.
Keep the Cloudflare apex A record proxied and use Full (strict) SSL/TLS; keep
the apex redirect at the origin as a fallback and canonical signal. DNS for
`api.parascene.com` is an A record for `35.168.177.166`, DNS-only. Prod nginx
answers that name.

Keep `sh.parascene.com` and `api.parascene.com` DNS-only. Cloudflare Free has
blocked legitimate traffic on these hosts with no usable override on our plan.
Filter both hosts at nginx. Direct access also avoids proxy timeouts on long
API worker requests.

Beta and prod are the only deployed apps. Both publish creation and
provider-poll jobs through QStash to `api.parascene.com`, which prod answers.
Local development runs those jobs in process.
Each deploy validates the complete Nginx configuration, restores the prior
file on failure, and reloads Nginx before public health checks. Unless
deployments run as root, the SSH deploy user therefore needs non-interactive
sudo permission for the required Nginx backup, install, validation, reload,
and cleanup commands. Certificates and private keys remain host-owned and are
never copied into the repository.

The admin Todo list remains source-controlled in `_docs/plans/TODO.json`. CI copies
only that file into `server/data/TODO.json` in the deployment package because
the general `_docs/` tree is excluded. VPS Todo is read-only; local development
continues to read and write `_docs/plans/TODO.json`.
