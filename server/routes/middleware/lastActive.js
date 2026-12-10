export function createLastActiveMiddleware(users) {
	return function lastActiveMiddleware(req, _res, next) {
		const userId = Number(req.auth?.userId);
		if (req.auth?.apiKeyAuth || req.auth?.integrationAccess) return next();
		if (Number.isInteger(userId) && userId > 0 && typeof users?.touchLastActive === "function") {
			void users.touchLastActive(userId).catch((error) => {
				console.warn("[last-active]", error?.message || error);
			});
		}
		next();
	};
}
