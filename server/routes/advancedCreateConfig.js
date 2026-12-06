import express from 'express';
import { advancedCreateCatalog as config } from '../data/advancedCreateCatalog.js';

/**
 * Hard-coded stand-in for the create pane.
 * Output is the top level: image, audio, video, and upload.
 * Upload has fields and no model list. The others list models and the routes they can run.
 * A filled field role (image, ref, audio) picks the route. An empty one stays on text.
 * A route with modelField takes its model id from that field's value.
 * A select option may carry its own routes, credits, server, and fields. The chosen option replaces the model's routes, credits, and server. Its fields show only while it is chosen.
 * creditBands is a duration price table for listed models. It is not an output.
 * A model may set prices. Founder and public credits come from that table, plus a per-reference amount. The server charges that quote.
 * serverShortNames maps a server name to the compact label phones show. It is not an output.
 * A model may name a section. The model list shows that label above each run of models.
 */
export function createAdvancedCreateConfigRoutes() {
	const router = express.Router();
	router.get('/api/create/advanced-config', (_req, res) => {
		res.json(config);
	});
	return router;
}
