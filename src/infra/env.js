import { availableParallelism } from 'node:os';
import { config } from 'dotenv';

const CONFIG_ENV = {};
export default CONFIG_ENV;
CONFIG_ENV.ENV = process.env.ENV ?? process.env.NODE_ENV;
if (!process.env.runDocker && CONFIG_ENV.ENV === 'test') {
	// config({ path: '.env.prod' });
	config({ path: '.env.development' });
}

CONFIG_ENV.DATABASE_URL = process.env.DATABASE_URL;
CONFIG_ENV.POSTGRES_HOST = process.env.POSTGRES_HOST;
CONFIG_ENV.POSTGRES_PORT = process.env.POSTGRES_PORT;
CONFIG_ENV.POSTGRES_DB = process.env.POSTGRES_DB;
CONFIG_ENV.POSTGRES_USER = process.env.POSTGRES_USER;
CONFIG_ENV.POSTGRES_PASSWORD = process.env.POSTGRES_PASSWORD;
CONFIG_ENV.POSTGRES_SSL = process.env.POSTGRES_SSL === 'true';
CONFIG_ENV.DB_BACKUP_DIR =
	process.env.DB_BACKUP_DIR ?? '/app/appdata/db-backups';
CONFIG_ENV.APPLICATION_NAME = process.env.APPLICATION_NAME;
CONFIG_ENV.REDIS_HOST = process.env.REDIS_HOST;
CONFIG_ENV.REDIS_PORT = process.env.REDIS_PORT;
CONFIG_ENV.PORT = process.env.PORT ?? 3001;
CONFIG_ENV.URL = process.env.URL ?? `http://localhost:${CONFIG_ENV.PORT}`;
CONFIG_ENV.URL_DOC =
	process.env.URL_DOC ?? `http://localhost:${CONFIG_ENV.PORT}`;

CONFIG_ENV.ENABLE_JOB = !!process.env.URL_DOC ?? false;
const concurrency = Number.parseInt(process.env.CONCURRENCY);
CONFIG_ENV.CONCURRENCY = Number.isNaN(concurrency) ? 1 : concurrency;

CONFIG_ENV.KAVITA_URL = process.env.KAVITA_URL;
CONFIG_ENV.KAVITA_API_KEY = process.env.KAVITA_API_KEY;

/**
 * Conversion stays on unless the operator writes exactly `false`.
 * @example parseImageConversionEnabled('false') // false
 * @param {string | undefined} value
 * @returns {boolean}
 */
export function parseImageConversionEnabled(value) {
	return value !== 'false';
}

/**
 * Positive integer from the env, else `fallback`.
 * @example parsePositiveInteger('0', 10) // 10
 * @param {string | undefined} value
 * @param {number} fallback
 * @returns {number}
 */
export function parsePositiveInteger(value, fallback) {
	const parsed = Number(value);
	return Number.isInteger(parsed) && parsed >= 1 ? parsed : fallback;
}

const DEFAULT_POSTGRES_POOL_MAX = 10;
CONFIG_ENV.POSTGRES_POOL_MAX = parsePositiveInteger(
	process.env.POSTGRES_POOL_MAX,
	DEFAULT_POSTGRES_POOL_MAX,
);

/**
 * Positive integer from the env, else every core but one (minimum 1), leaving
 * a core for the event loop, Redis and Postgres clients.
 * @example parseImageConversionConcurrency(undefined, 8) // 7
 * @param {string | undefined} value
 * @param {number} cores
 * @returns {number}
 */
export function parseImageConversionConcurrency(value, cores) {
	return parsePositiveInteger(value, Math.max(1, cores - 1));
}

CONFIG_ENV.IMAGE_CONVERSION_ENABLED = parseImageConversionEnabled(
	process.env.IMAGE_CONVERSION_ENABLED,
);
CONFIG_ENV.IMAGE_CONVERSION_CONCURRENCY = parseImageConversionConcurrency(
	process.env.IMAGE_CONVERSION_CONCURRENCY,
	availableParallelism(),
);

/**
 * Number from the env inside [min, max], else `fallback`.
 * @example parseBoundedNumber('0.95', 0.9, 0, 1) // 0.95
 * @param {string | undefined} value
 * @param {number} fallback
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
export function parseBoundedNumber(value, fallback, min, max) {
	const parsed = Number(value);
	if (value === undefined || Number.isNaN(parsed)) return fallback;
	return parsed >= min && parsed <= max ? parsed : fallback;
}

CONFIG_ENV.COVER_HASH_RATE_PER_SEC = parseBoundedNumber(
	process.env.COVER_HASH_RATE_PER_SEC,
	1,
	1,
	100,
);
CONFIG_ENV.COVER_MATCH_STRONG = parseBoundedNumber(
	process.env.COVER_MATCH_STRONG,
	0.9,
	0,
	1,
);
CONFIG_ENV.COVER_MATCH_POSSIBLE = parseBoundedNumber(
	process.env.COVER_MATCH_POSSIBLE,
	0.8,
	0,
	1,
);
CONFIG_ENV.COVER_MATCH_GENERIC_LIMIT = parseBoundedNumber(
	process.env.COVER_MATCH_GENERIC_LIMIT,
	10,
	1,
	1000,
);
CONFIG_ENV.COVER_MATCH_TOP_N = parseBoundedNumber(
	process.env.COVER_MATCH_TOP_N,
	3,
	1,
	100,
);
CONFIG_ENV.TITLE_MATCH_ENTRY = parseBoundedNumber(
	process.env.TITLE_MATCH_ENTRY,
	0.9,
	0,
	1,
);
CONFIG_ENV.TITLE_MATCH_PROMOTE = parseBoundedNumber(
	process.env.TITLE_MATCH_PROMOTE,
	0.8,
	0,
	1,
);
CONFIG_ENV.TITLE_MATCH_TOP_N = parseBoundedNumber(
	process.env.TITLE_MATCH_TOP_N,
	1,
	1,
	100,
);
