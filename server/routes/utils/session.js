import crypto from "node:crypto";
import jwt from "jsonwebtoken";

export const COOKIE_NAME = "ps_session";
export const SESSION_MS = 7 * 24 * 60 * 60 * 1000;

export function getSecret() {
	const value = String(process.env.SESSION_SECRET || "").trim();
	if (!value) throw new Error("SESSION_SECRET is required");
	return value;
}

export function hashToken(token) { return crypto.createHash("sha256").update(token).digest("hex"); }
export function issueToken(userId) { return jwt.sign({ userId: Number(userId) }, getSecret(), { expiresIn: "7d" }); }
export function readToken(token) {
	try {
		const payload = jwt.verify(token, getSecret(), { algorithms: ["HS256"] });
		const userId = Number(payload?.userId);
		return Number.isInteger(userId) && userId > 0 ? userId : null;
	} catch { return null; }
}
function cookieOptions(req, { persist = true } = {}) {
	const hostname = String(req?.hostname || req?.get?.("host") || "").split(":")[0].toLowerCase();
	const productionHost = hostname === "parascene.com" || hostname.endsWith(".parascene.com");
	const production = process.env.NODE_ENV === "production" || productionHost;
	return {
		httpOnly: true,
		secure: production,
		sameSite: production ? "none" : "lax",
		...(productionHost ? { domain: ".parascene.com" } : {}),
		...(persist ? { maxAge: SESSION_MS } : {}),
		path: "/"
	};
}
export function setSessionCookie(res, token, req) {
	res.cookie(COOKIE_NAME, token, cookieOptions(req));
}
export function clearSessionCookie(res, req) {
	// maxAge must stay off this call. Express otherwise renews the cookie for another week.
	const options = cookieOptions(req, { persist: false });
	const hostOnly = { ...options };
	delete hostOnly.domain;
	res.clearCookie(COOKIE_NAME, options);
	res.clearCookie(COOKIE_NAME, options.domain ? hostOnly : { ...hostOnly, domain: ".parascene.com" });
}
