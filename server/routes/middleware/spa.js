import fs from "node:fs/promises";
import { getAppAssetNames } from "../utils/appAssets.js";
import { filesOriginForRequest } from "../utils/origins.js";
import { buildMetaTags } from "../utils/buildMetaTags.js";
import { originStoryState } from "../../services/account/originStory.js";

function serializeBootstrap(value) {
	return JSON.stringify(value)
		.replaceAll("<", "\\u003c")
		.replaceAll(">", "\\u003e")
		.replaceAll("&", "\\u0026")
		.replaceAll("/", "\\u002f");
}

async function bootstrapForRequest(req, users) {
	const userId = req.auth?.userId;
	let user = null;
	let profile = null;
	if (userId) {
		const cached = users?.getCachedBootstrap?.(userId);
		if (cached) {
			user = cached.user;
			profile = cached.profile;
		} else {
			[user, profile] = await Promise.all([
				users?.byId(userId) ?? null,
				users?.profileByUserId(userId) ?? null
			]);
		}
	}
	return {
		user: user ? { ...user, profile: profile || null, origin_story: originStoryState(user, profile) } : null,
		clientRoute: req.originalUrl || req.path || "/",
		filesOrigin: filesOriginForRequest(req)
	};
}

function isDocumentRequest(req) {
	if (req.method !== "GET") return false;
	if (!String(req.headers.accept || "").includes("text/html")) return false;
	const pathname = String(req.path || "");
	if (pathname.startsWith("/api/") || pathname.startsWith("/assets/")) return false;
	return !/\/[^/]*\.[^/]+$/.test(pathname);
}

function loginUrlFor(req) {
	const returnUrl = req.originalUrl || req.path || "/";
	return `/auth?returnUrl=${encodeURIComponent(returnUrl)}#login`;
}

/** Fall back authenticated document navigations to the client-side app shell. */
export function createSpaFallback({ appPagePath, users, buildDir }) {
	return async function spaFallback(req, res, next) {
		if (!isDocumentRequest(req)) return next();
		if (!req.auth?.userId) return res.redirect(loginUrlFor(req));
		try {
			let html = await fs.readFile(appPagePath, "utf8");
			const assets = await getAppAssetNames(buildDir);
			html = html.replace("</head>", `${buildMetaTags(assets.appBuild)}\n\t</head>`);
			if (html.includes("{{APP_BOOTSTRAP}}")) {
				html = html.replace("{{APP_BOOTSTRAP}}", `<script>window.__PARASCENE_BOOTSTRAP__=${serializeBootstrap(await bootstrapForRequest(req, users))};</script>`);
			}
			if (html.includes("{{APP_JS}}") || html.includes("{{APP_CSS}}")) {
				html = html.replaceAll("{{APP_JS}}", assets.js).replaceAll("{{APP_CSS}}", assets.css);
			}
			res.type("html").send(html);
			return;
		} catch (error) {
			return next(error);
		}
	};
}
