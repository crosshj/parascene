import express from 'express';
import { advancedCreateCatalog as config } from '../data/advancedCreateCatalog.js';
import { catalogForPlan } from '../shared.js';

/**
 * Hard-coded stand-in for the create pane.
 * Output is the top level: image, audio, video, and upload.
 * Upload has fields and no model list. The others list models and the routes they can run.
 * A filled field role (image, ref, audio) picks the route. An empty one stays on text.
 * A route with modelField takes its model id from that field's value.
 * A select option may carry its own routes, credits, server, and fields. The chosen option replaces the model's routes, credits, and server. Its fields show only while it is chosen.
 * creditBands is a duration price table for listed models. It is not an output.
 * A model may set prices. Founder and public credits come from that table, plus a per-reference amount. The server charges that quote.
 * A model with founderOnly is omitted unless the viewer is a Founder.
 * serverShortNames maps a server name to the compact label phones show. It is not an output.
 * A model may name a section. The model list shows that label above each run of models.
 */
export function createAdvancedCreateConfigRoutes({ users } = {}) {
	const router = express.Router();
	router.get('/api/create/advanced-config', (req, res, next) => {
		Promise.resolve(catalogForViewer(req)).then((body) => res.json(body)).catch(next);
	});

	async function catalogForViewer(req) {
		const userId = req.auth?.userId;
		if (!userId || typeof users?.byId !== 'function') return catalogForPlan(config, false);
		try {
			const user = await users.byId(userId);
			const meta = typeof user?.meta === 'string' ? JSON.parse(user.meta) : user?.meta;
			return catalogForPlan(config, meta?.plan === 'founder');
		} catch {
			return catalogForPlan(config, false);
		}
	}

	return router;
}
