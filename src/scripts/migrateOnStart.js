// First half of the container command (Dockerfile): the app starts only when
// this exits with 0.
import database from '../infra/database.js';
import { backupDatabase } from '../infra/databaseBackup.js';
import CONFIG_ENV from '../infra/env.js';
import logger from '../infra/logger.js';
import MigrationsService from '../service/migrations.js';
import { migrateOnStartup } from '../service/startupMigration.js';

const isReady = await migrateOnStartup({
	listPending: MigrationsService.listPending,
	backup: () =>
		backupDatabase({ dir: CONFIG_ENV.DB_BACKUP_DIR, connection: CONFIG_ENV }),
	migrate: MigrationsService.run,
	log: logger,
});
await database.close();
process.exitCode = isReady ? 0 : 1;
