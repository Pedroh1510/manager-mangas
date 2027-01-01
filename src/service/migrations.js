import { readdir } from 'node:fs/promises';
import { parse, resolve } from 'node:path';
import { runner as migrationRunner } from 'node-pg-migrate';

import database from '../infra/database.js';
import CONFIG_ENV from '../infra/env.js';
import logger from '../infra/logger.js';

const pathToMigrations = resolve('src', 'infra', 'migrations');
const defaultMigrationsOptions = {
	databaseUrl: CONFIG_ENV.DATABASE_URL,
	dryRun: true,
	dir: pathToMigrations,
	direction: 'up',
	migrationsTable: 'pgmigrations',
	verbose: false,
	logger,
};

async function runMigrations({ dryRun: isDryRun }) {
	const dbClient = await database.checkoutClient();
	try {
		return await migrationRunner({
			...defaultMigrationsOptions,
			dbClient,
			dryRun: isDryRun,
			// All or nothing, as the CLI does: a failure leaves the schema the
			// running app version knows.
			singleTransaction: true,
		});
	} finally {
		// The runner takes a session advisory lock and only warns when the unlock
		// fails; dropping the connection keeps that lock out of the pool.
		dbClient.release(true);
	}
}

async function listApplied() {
	const { rows } = await database.query(
		`SELECT to_regclass('pgmigrations') IS NOT NULL AS "exists"`,
	);
	if (!rows[0].exists) return [];
	const { rows: applied } = await database.query(
		'SELECT name FROM pgmigrations',
	);
	return applied.map(({ name }) => name);
}

/**
 * Names of the migrations not applied yet. Only reads, unlike `dryRun`, which
 * creates the history table and runs any direct query a migration makes.
 * @example await MigrationsService.listPending() // ['1767200000000_add-suggestion-reference']
 * @returns {Promise<string[]>}
 */
async function listPending() {
	const applied = new Set(await listApplied());
	const files = await readdir(pathToMigrations);
	return files
		.map((file) => parse(file).name)
		.filter((name) => !applied.has(name))
		.sort();
}

async function dryRun() {
	return runMigrations({ dryRun: true });
}

async function run() {
	return runMigrations({ dryRun: false });
}

const MigrationsService = {
	dryRun,
	listPending,
	run,
};
export default MigrationsService;
