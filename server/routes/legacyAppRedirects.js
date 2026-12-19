import express from "express";
import { canonicalLegacyAppPath } from "../../shared/legacyAppPath.js";

async function isAdmin(req, users) {
	if (!req.auth?.userId) return false;
	const user = await users?.byId?.(req.auth.userId);
	return user?.role === "admin";
}

function requestTarget(req) {
	const original = String(req.originalUrl || req.url || req.path || "/");
	return original.split("#")[0] || "/";
}

function querySuffix(req) {
	const original = requestTarget(req);
	const index = original.indexOf("?");
	return index >= 0 ? original.slice(index) : "";
}

function connectBounceHtml(search) {
	const safeSearch = JSON.stringify(search);
	return `<!doctype html>
<html lang="en">
<head>
	<meta charset="utf-8">
	<title>Redirecting</title>
</head>
<body>
	<script>
		const search = ${safeSearch};
		location.replace(location.hash === "#challenges" ? "/challenges" + search : "/chat" + search);
	</script>
	<noscript><p><a href="/chat">Continue to chat</a></p></noscript>
</body>
</html>`;
}

/** Send retired consumer email URLs to routes the current app still serves. */
export default function createLegacyAppRedirects({ users } = {}) {
	const router = express.Router();

	router.get("/connect", async (req, res, next) => {
		try {
			if (await isAdmin(req, users)) return next();
			res.set("Cache-Control", "no-store");
			res.type("html").send(connectBounceHtml(querySuffix(req)));
		} catch (error) {
			next(error);
		}
	});

	router.get(["/chat/c/*", "/chat/dm/*", "/chat/notes", "/creation/:id", "/creation/:id/*", "/reset-password"], (req, res, next) => {
		const incoming = requestTarget(req);
		const nextPath = canonicalLegacyAppPath(incoming);
		if (!nextPath || nextPath === incoming) return next();
		res.redirect(302, nextPath);
	});

	return router;
}
