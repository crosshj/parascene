import assert from "node:assert/strict";
import test from "node:test";
import { healProviderPollOnRead } from "../server/services/create/creationJob.js";

function fakeQueries() {
	const failed = [];
	const refunds = [];
	return {
		failed,
		refunds,
		updateCreatedImageJobFailed: { run: async (id, userId, { meta }) => failed.push({ id, userId, meta }) },
		updateUserCreditsBalance: { run: async (userId, amount) => refunds.push({ userId, amount }) },
	};
}

const fiveHoursAgo = () => new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString();

test("an in-flight async job past the poll hard cap is failed as a timeout and refunded once", async () => {
	const queries = fakeQueries();
	const out = await healProviderPollOnRead({
		queries,
		storage: {},
		userId: 43,
		image: {
			id: 37738,
			user_id: 43,
			status: "processing",
			meta: {
				provider_async: true,
				provider_job_id: "job_x",
				started_at: fiveHoursAgo(),
				credit_cost: 20,
				provider_poll_lock_until_ms: 0,
			},
		},
	});
	assert.equal(out.failed, true);
	assert.equal(queries.failed[0].meta.error_code, "timeout");
	assert.deepEqual(queries.refunds, [{ userId: 43, amount: 20 }]);
});

test("a hard-capped legacy creating row is not auto-refunded", async () => {
	const queries = fakeQueries();
	const out = await healProviderPollOnRead({
		queries,
		storage: {},
		userId: 43,
		image: {
			id: 22241,
			user_id: 43,
			status: "creating",
			meta: { provider_async: true, provider_job_id: "job_x", started_at: fiveHoursAgo(), credit_cost: 1 },
		},
	});
	assert.equal(out.failed, undefined);
	assert.equal(queries.refunds.length, 0);
});

test("a hard-capped row that is already failed is left alone", async () => {
	const queries = fakeQueries();
	const out = await healProviderPollOnRead({
		queries,
		storage: {},
		userId: 43,
		image: {
			id: 1,
			user_id: 43,
			status: "failed",
			meta: { provider_async: true, provider_job_id: "job_x", started_at: fiveHoursAgo(), error_code: "provider_error" },
		},
	});
	assert.equal(out.failed, undefined);
	assert.equal(queries.failed.length, 0);
});
