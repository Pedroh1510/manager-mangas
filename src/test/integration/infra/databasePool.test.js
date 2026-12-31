import { afterEach, describe, expect, test } from 'vitest';
import { createPool } from '../../../infra/database.js';

// Needs only Postgres (npm run docker:services), not the web server.
const POOL_MAX = 3;
const APPLICATION_NAME = 'pool-limit-test';

let pool;

afterEach(async () => {
	await pool?.end();
});

describe('createPool against Postgres', () => {
	test('concurrent queries never open more than max connections', async () => {
		pool = createPool({ max: POOL_MAX, application_name: APPLICATION_NAME });

		const answers = await Promise.all(
			Array.from({ length: POOL_MAX * 5 }, () =>
				pool.query({
					text: `SELECT pg_backend_pid() AS pid, pg_sleep(0.05),
						(SELECT count(*)::int FROM pg_stat_activity WHERE application_name = $1) AS opened`,
					values: [APPLICATION_NAME],
				}),
			),
		);

		const rows = answers.map((answer) => answer.rows[0]);
		expect(new Set(rows.map((row) => row.pid)).size).toBe(POOL_MAX);
		expect(Math.max(...rows.map((row) => row.opened))).toBeLessThanOrEqual(
			POOL_MAX,
		);
	});
});
