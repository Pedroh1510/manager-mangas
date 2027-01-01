/**
 * Brings the schema up to date before the app starts: nothing to do without
 * pending migrations, otherwise a backup and then the migrations.
 * @example const isReady = await migrateOnStartup({ listPending, backup, migrate, log })
 * @param {{
 *   listPending: () => Promise<string[]>,
 *   backup: () => Promise<string>,
 *   migrate: () => Promise<{ name: string }[]>,
 *   log: Pick<typeof import('../infra/logger.js').default, 'info' | 'error'>,
 * }} deps
 * @returns {Promise<boolean>} false when any step failed and the app must not start
 */
export async function migrateOnStartup({ listPending, backup, migrate, log }) {
	let step = 'checking pending migrations';
	let backupPath;
	try {
		const pending = await listPending();
		if (pending.length === 0) {
			log.info('No pending migrations');
			return true;
		}
		log.info(`Pending migrations: ${pending.join(', ')}`);

		step = 'backing up the database';
		backupPath = await backup();
		log.info(`Database backup: ${backupPath}`);

		step = 'applying migrations';
		const applied = await migrate();
		log.info(
			`Migrations applied: ${applied.map(({ name }) => name).join(', ')}`,
		);
		return true;
	} catch (error) {
		// A refused connection is an AggregateError with an empty message.
		const reason = error.message || error.code;
		log.error(`Startup failed while ${step}: ${reason}`, {
			backup: backupPath,
			stack: error.stack,
		});
		return false;
	}
}
