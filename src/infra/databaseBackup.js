import { execFile } from 'node:child_process';
import { mkdir, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

const BACKUPS_TO_KEEP = 10;
const DUMP_NAME = /^mangas-[\dTZ-]+\.dump$/;
const PARTIAL_NAME = /^mangas-[\dTZ-]+\.dump\.partial$/;
// Dumps hold connector cookies and credentials.
const PRIVATE_DIR = 0o700;
const PRIVATE_FILE = 0o600;

/**
 * libpq variables for the same connection the app pool uses. The password goes
 * here because process arguments are visible to every user of the host.
 * @example pgDumpEnvironment(CONFIG_ENV).PGSSLMODE // 'disable'
 * @param {Record<string, unknown>} connection
 * @returns {Record<string, string>}
 */
export function pgDumpEnvironment(connection) {
	const ssl = connection.POSTGRES_SSL
		? { PGSSLMODE: 'verify-full', PGSSLROOTCERT: 'system' }
		: { PGSSLMODE: 'disable' };
	const env = {
		PATH: process.env.PATH,
		PGHOST: connection.POSTGRES_HOST,
		PGPORT: connection.POSTGRES_PORT,
		PGDATABASE: connection.POSTGRES_DB,
		PGUSER: connection.POSTGRES_USER,
		PGPASSWORD: connection.POSTGRES_PASSWORD,
		...ssl,
	};
	return Object.fromEntries(
		Object.entries(env).filter(([, value]) => value !== undefined),
	);
}

// The timestamp in the name sorts by age. A partial here was left by a process
// killed mid-dump.
async function pruneBackups(dir) {
	const names = await readdir(dir);
	const expired = names
		.filter((name) => DUMP_NAME.test(name))
		.sort()
		.slice(0, -BACKUPS_TO_KEEP);
	const partials = names.filter((name) => PARTIAL_NAME.test(name));
	for (const name of [...expired, ...partials]) {
		await rm(join(dir, name), { force: true });
	}
}

async function dumpTo(path, { connection, command }) {
	// Created first so pg_dump writes into a file that is already private.
	await writeFile(path, '', { mode: PRIVATE_FILE });
	await run(
		command,
		['--format=custom', '--schema=public', '--no-password', `--file=${path}`],
		{ env: pgDumpEnvironment(connection) },
	);
	const { size } = await stat(path);
	if (size === 0) throw new Error('pg_dump wrote an empty backup');
}

/**
 * Dumps the app's tables into `dir` and keeps the 10 newest dumps. The file
 * gets its final name only once complete, so every `.dump` is a whole backup.
 * @example await backupDatabase({ dir: '/app/appdata/db-backups', connection: CONFIG_ENV })
 * @param {{ dir: string, connection: Record<string, unknown>, command?: string, now?: Date }} options
 * @returns {Promise<string>} path of the backup
 */
export async function backupDatabase({
	dir,
	connection,
	command = 'pg_dump',
	now = new Date(),
}) {
	await mkdir(dir, { recursive: true, mode: PRIVATE_DIR });
	const timestamp = now.toISOString().replace(/[:.]/g, '-');
	const path = join(dir, `mangas-${timestamp}.dump`);
	const partialPath = `${path}.partial`;
	try {
		await dumpTo(partialPath, { connection, command });
		await rename(partialPath, path);
	} catch (error) {
		await rm(partialPath, { force: true });
		throw error;
	}
	await pruneBackups(dir);
	return path;
}
