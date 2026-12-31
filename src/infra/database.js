import { setTimeout as wait } from 'node:timers/promises';
import pg from 'pg';
import CONFIG_ENV from './env.js';
import logger from './logger.js';
import { isUniqueViolation } from './pgErrors.js';

const IDLE_TIMEOUT_MS = 30_000;
// Under the 10 s Docker waits before SIGKILL, so a stuck query cannot keep a
// process that is shutting down alive.
const CLOSE_TIMEOUT_MS = 5_000;

/**
 * Connection pool for the app's Postgres; connects only on the first query.
 * @example const pool = createPool({ max: 3 })
 * @param {import('pg').PoolConfig} [overrides]
 * @returns {import('pg').Pool}
 */
export function createPool(overrides = {}) {
	return new pg.Pool({
		host: CONFIG_ENV.POSTGRES_HOST,
		port: CONFIG_ENV.POSTGRES_PORT,
		database: CONFIG_ENV.POSTGRES_DB,
		user: CONFIG_ENV.POSTGRES_USER,
		password: CONFIG_ENV.POSTGRES_PASSWORD,
		application_name: CONFIG_ENV.APPLICATION_NAME,
		ssl: CONFIG_ENV.ENV === 'production',
		max: CONFIG_ENV.POSTGRES_POOL_MAX,
		idleTimeoutMillis: IDLE_TIMEOUT_MS,
		...overrides,
	});
}

// Callers expect and handle unique violations, so they are not errors here.
function logQueryFailure(log, error) {
	if (!isUniqueViolation(error)) {
		log.error(error);
		return;
	}
	const { constraint, table } = error;
	log.debug({ status: 'uniqueViolation', constraint, table });
}

/**
 * Query, transaction-client and shutdown access over one pool.
 * @example const database = createDatabase({ pool: createPool(), log: logger })
 * @param {{ pool: import('pg').Pool, log: Pick<typeof logger, 'error' | 'debug'> }} deps
 */
export function createDatabase({ pool, log }) {
	// Without a listener, an idle connection that drops kills the process.
	pool.on('error', (error) => log.error(error));
	let closing;

	async function query(queryObject) {
		try {
			return await pool.query(queryObject);
		} catch (error) {
			logQueryFailure(log, error);
			throw error;
		}
	}

	/** Client for a transaction; the caller must `release()` it in a `finally`. */
	function checkoutClient() {
		return pool.connect();
	}

	/** Ends the pool; safe to call again, as pg rejects a second `end()`. */
	function close() {
		closing ??= Promise.race([
			pool.end(),
			wait(CLOSE_TIMEOUT_MS, undefined, { ref: false }),
		]);
		return closing;
	}

	return { query, checkoutClient, close };
}

const database = createDatabase({ pool: createPool(), log: logger });

export default database;
