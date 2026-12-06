export const STARTING_CREDITS = 25;

export const ORIGIN_STEPS = [
	{ key: "account", credits: STARTING_CREDITS },
	{ key: "username", credits: 25 },
	{ key: "avatar", credits: 50 }
];

const PAID_STEPS = ORIGIN_STEPS.filter((step) => step.key !== "account");

function objectValue(value) {
	if (typeof value === "string") {
		try { value = JSON.parse(value); } catch { return {}; }
	}
	return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

function text(value) {
	return typeof value === "string" ? value.trim() : "";
}

function originRecord(user) {
	const record = objectValue(user?.meta)?.origin_story;
	return record && typeof record === "object" && !Array.isArray(record) ? record : null;
}

function stepDone(key, profile) {
	if (key === "account") return true;
	if (key === "username") return Boolean(text(profile?.user_name));
	if (key === "avatar") return Boolean(text(profile?.avatar_url));
	return false;
}

// Accounts from before the origin story that already have a username keep their old access.
function enrolled(user, profile) {
	return Boolean(originRecord(user)) || !text(profile?.user_name);
}

export function originStoryState(user, profile) {
	if (!user || !enrolled(user, profile)) return null;
	const steps = ORIGIN_STEPS.map((step) => ({ ...step, done: stepDone(step.key, profile) }));
	const done = steps.filter((step) => step.done);
	const next = steps.find((step) => !step.done) || null;
	return {
		steps,
		done: done.length,
		total: steps.length,
		earned: done.reduce((sum, step) => sum + step.credits, 0),
		possible: steps.reduce((sum, step) => sum + step.credits, 0),
		next: next ? { key: next.key, credits: next.credits } : null,
		complete: !next
	};
}

// Chatting, commenting, publishing, and entering challenges need both a username and an avatar.
export function requiredOriginStep(user, profile) {
	if (!user || !enrolled(user, profile)) return null;
	if (!stepDone("username", profile)) return "username";
	if (!stepDone("avatar", profile)) return "avatar";
	return null;
}

export function newAccountMeta() {
	return { origin_story: { account: new Date().toISOString() } };
}

// The meta filter makes each write a claim, so concurrent session reads cannot
// both record or pay the same step. A null result means another request won.
async function claimMeta(client, user, nextRecord, filterPath) {
	const meta = { ...objectValue(user.meta), origin_story: nextRecord };
	const { data, error } = await client.from("prsn_users").update({ meta }).eq("id", user.id).is(filterPath, null).select("id, meta");
	if (error) throw error;
	if (data?.length) return { ...user, meta: data[0].meta };
	const { data: latest, error: readError } = await client.from("prsn_users").select("id, meta").eq("id", user.id).maybeSingle();
	if (readError) throw readError;
	return latest ? { ...user, meta: latest.meta, claimLost: true } : null;
}

// Pays each finished step once. Accounts from before the origin story get their
// existing steps recorded as done without a payout.
export async function settleOriginStory({ client, credits, adjust, user, profile }) {
	if (!user || !enrolled(user, profile)) return user;
	let current = user;
	if (!originRecord(current)) {
		const existing = { account: "existing" };
		for (const step of PAID_STEPS) if (stepDone(step.key, profile)) existing[step.key] = "existing";
		current = await claimMeta(client, current, existing, "meta->origin_story") || current;
		delete current.claimLost;
	}
	for (const step of PAID_STEPS) {
		if (!stepDone(step.key, profile) || originRecord(current)?.[step.key]) continue;
		const next = await claimMeta(client, current, { ...originRecord(current), [step.key]: new Date().toISOString() }, `meta->origin_story->>${step.key}`);
		if (!next) break;
		const won = !next.claimLost;
		delete next.claimLost;
		current = next;
		if (!won) continue;
		await credits.get(current.id);
		await adjust(current.id, step.credits);
	}
	return current;
}

const GATED_REQUESTS = [
	{ method: "POST", path: /^\/api\/created-images\/\d+\/comments$/ },
	{ method: "POST", path: /^\/api\/chat\/threads\/\d+\/messages$/ },
	{ method: "POST", path: /^\/api\/chat\/dm$/ },
	{ method: "POST", path: /^\/api\/chat\/invites(\/accept|\/dm)?$/ },
	{ method: "POST", path: /^\/api\/servers\/\d+\/join$/ },
	{ method: "POST", path: /^\/api\/create\/images\/\d+\/publish$/ },
	{ method: "POST", path: /^\/api\/create\/images\/\d+\/challenge-submit$/ }
];

const STEP_MESSAGES = {
	username: "Choose a username first.",
	avatar: "Choose an avatar first."
};

function isSelfDm(req) {
	return req.path === "/api/chat/dm" && Number(req.body?.other_user_id) === Number(req.auth?.userId);
}

export function createOriginStoryGate({ users }) {
	return async (req, res, next) => {
		const rule = req.auth?.userId && GATED_REQUESTS.find((entry) => entry.method === req.method && entry.path.test(req.path));
		if (!rule || isSelfDm(req)) return next();
		try {
			const cached = users.getCachedBootstrap?.(req.auth.userId);
			const [user, profile] = cached
				? [cached.user, cached.profile]
				: await Promise.all([users.byId(req.auth.userId), users.profileByUserId(req.auth.userId)]);
			const step = requiredOriginStep(user, profile);
			if (!step) return next();
			res.set("X-Origin-Step", step);
			return res.status(403).json({ error: STEP_MESSAGES[step], message: STEP_MESSAGES[step], code: "ORIGIN_STEP_REQUIRED", step });
		} catch (error) {
			return next(error);
		}
	};
}
