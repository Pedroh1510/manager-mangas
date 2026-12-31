import { resolve } from 'node:path';
import { runner as migrationRunner } from 'node-pg-migrate';

import database from '../infra/database.js';
import CONFIG_ENV from '../infra/env.js';

const pathToMigrations = resolve('src', 'infra', 'migrations');
const defaultMigrationsOptions = {
	databaseUrl: CONFIG_ENV.DATABASE_URL,
	dryRun: true,
	dir: pathToMigrations,
	direction: 'up',
	migrationsTable: 'pgmigrations',
	verbose: false,
};

async function runMigrations({ dryRun: isDryRun }) {
	const dbClient = await database.checkoutClient();
	try {
		return await migrationRunner({
			...defaultMigrationsOptions,
			dbClient,
			dryRun: isDryRun,
		});
	} finally {
		// The runner takes a session advisory lock and only warns when the unlock
		// fails; dropping the connection keeps that lock out of the pool.
		dbClient.release(true);
	}
}

async function dryRun() {
	return runMigrations({ dryRun: true });
}

async function run() {
	return runMigrations({ dryRun: false });
}

const MigrationsService = {
	dryRun,
	run,
};
export default MigrationsService;
