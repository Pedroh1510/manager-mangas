import {
	mkdir,
	mkdtemp,
	readdir,
	readFile,
	rm,
	stat,
	writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import {
	backupDatabase,
	pgDumpEnvironment,
} from '../../../infra/databaseBackup.js';

const PASSWORD = 's3cret-password';
const connection = {
	POSTGRES_HOST: 'db',
	POSTGRES_PORT: '5432',
	POSTGRES_DB: 'mangas',
	POSTGRES_USER: 'user',
	POSTGRES_PASSWORD: PASSWORD,
	POSTGRES_SSL: false,
};

let root;
let dir;

// Stands in for pg_dump: a real process that gets the real arguments.
async function fakePgDump(body) {
	const command = join(root, 'pg_dump');
	const script = `#!/bin/sh
for arg in "$@"; do case "$arg" in --file=*) out="\${arg#--file=}";; esac; done
${body}
`;
	await writeFile(command, script, { mode: 0o755 });
	return command;
}

const backup = (command, now = new Date('2027-01-02T03:04:05.678Z')) =>
	backupDatabase({ dir, connection, command, now });

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), 'db-backup-'));
	dir = join(root, 'nested', 'db-backups');
});

afterEach(async () => {
	await rm(root, { recursive: true, force: true });
});

describe('backupDatabase', () => {
	test('creates the folder and answers the path of a private dump file', async () => {
		const command = await fakePgDump('echo dump > "$out"');

		const path = await backup(command);

		expect(path).toBe(join(dir, 'mangas-2027-01-02T03-04-05-678Z.dump'));
		expect(await readFile(path, 'utf8')).toBe('dump\n');
		expect((await stat(path)).mode & 0o777).toBe(0o600);
		expect(await readdir(dir)).toHaveLength(1);
	});

	test('hands the password to pg_dump by environment, never by argument', async () => {
		const command = await fakePgDump(
			'echo "args: $*" > "$out"; echo "env: $PGPASSWORD" >> "$out"',
		);

		const [args, env] = (await readFile(await backup(command), 'utf8')).split(
			'\n',
		);

		expect(args).not.toContain(PASSWORD);
		expect(env).toBe(`env: ${PASSWORD}`);
	});

	test('a failed dump leaves no file and reports pg_dump stderr without the password', async () => {
		const command = await fakePgDump(
			'echo half > "$out"; echo "connection lost" >&2; exit 1',
		);

		const failure = await backup(command).catch((error) => error);

		expect(failure.message).toContain('connection lost');
		expect(failure.message).not.toContain(PASSWORD);
		expect(await readdir(dir)).toEqual([]);
	});

	test('an empty dump is a failure even when pg_dump exits with 0', async () => {
		const command = await fakePgDump('exit 0');

		await expect(backup(command)).rejects.toThrow('empty');
		expect(await readdir(dir)).toEqual([]);
	});

	test('a missing pg_dump is a failure', async () => {
		await expect(backup(join(root, 'absent'))).rejects.toThrow('ENOENT');
		expect(await readdir(dir)).toEqual([]);
	});

	test('keeps the 10 newest dumps, drops stale partials and ignores other files', async () => {
		const command = await fakePgDump('echo dump > "$out"');
		const dumpOfDay = (day) =>
			`mangas-2026-12-${String(day).padStart(2, '0')}T00-00-00-000Z.dump`;
		const old = Array.from({ length: 12 }, (_, index) => dumpOfDay(index + 1));
		await mkdir(dir, { recursive: true });
		for (const name of [...old, `${dumpOfDay(20)}.partial`, 'manual.dump']) {
			await writeFile(join(dir, name), 'x');
		}

		await backup(command);

		expect((await readdir(dir)).sort()).toEqual([
			...old.slice(3),
			'mangas-2027-01-02T03-04-05-678Z.dump',
			'manual.dump',
		]);
	});

	test('a failed dump removes no older backup', async () => {
		const names = Array.from(
			{ length: 11 },
			(_, index) => `mangas-2026-12-${index + 10}T00-00-00-000Z.dump`,
		);
		await mkdir(dir, { recursive: true });
		for (const name of names) await writeFile(join(dir, name), 'x');

		await expect(backup(await fakePgDump('exit 1'))).rejects.toThrow();

		expect((await readdir(dir)).sort()).toEqual(names);
	});
});

describe('pgDumpEnvironment', () => {
	test('follows the SSL setting of the app pool', () => {
		expect(pgDumpEnvironment(connection)).toMatchObject({
			PGHOST: 'db',
			PGPORT: '5432',
			PGDATABASE: 'mangas',
			PGUSER: 'user',
			PGSSLMODE: 'disable',
		});
		expect(
			pgDumpEnvironment({ ...connection, POSTGRES_SSL: true }),
		).toMatchObject({ PGSSLMODE: 'verify-full', PGSSLROOTCERT: 'system' });
	});

	test('leaves unset values out instead of passing "undefined"', () => {
		const env = pgDumpEnvironment({ ...connection, POSTGRES_PORT: undefined });

		expect(env).not.toHaveProperty('PGPORT');
	});
});
