import { describe, expect, test } from 'vitest';
import { migrateOnStartup } from '../../../service/startupMigration.js';
import FakeLogger from '../../fakes/FakeLogger.js';

const BACKUP = '/backups/mangas-1.dump';

function arrange(overrides = {}) {
	const calls = [];
	const log = new FakeLogger();
	const step = (name, result) => async () => {
		calls.push(name);
		return result;
	};
	const deps = {
		listPending: step('listPending', ['1_a', '2_b']),
		backup: step('backup', BACKUP),
		migrate: step('migrate', [{ name: '1_a' }, { name: '2_b' }]),
		log,
		...overrides,
	};
	return { calls, log, start: () => migrateOnStartup(deps) };
}

const failing = (message) => async () => {
	throw new Error(message);
};

describe('migrateOnStartup', () => {
	test('without pending migrations it neither backs up nor migrates', async () => {
		const { calls, start } = arrange({ listPending: async () => [] });

		expect(await start()).toBe(true);
		expect(calls).toEqual([]);
	});

	test('with pending migrations it backs up before migrating', async () => {
		const { calls, log, start } = arrange();

		expect(await start()).toBe(true);
		expect(calls).toEqual(['listPending', 'backup', 'migrate']);
		expect(log.infos.join('\n')).toContain(BACKUP);
	});

	test('a failed check stops everything', async () => {
		const { calls, log, start } = arrange({ listPending: failing('db down') });

		expect(await start()).toBe(false);
		expect(calls).toEqual([]);
		expect(log.errors[0].message).toContain('db down');
	});

	test('a failed backup stops the migration', async () => {
		const { calls, log, start } = arrange({ backup: failing('disk full') });

		expect(await start()).toBe(false);
		expect(calls).toEqual(['listPending']);
		expect(log.errors[0].message).toContain('disk full');
		expect(log.errors[0].meta.backup).toBeUndefined();
	});

	test('a failed migration reports the error and the backup path', async () => {
		const { log, start } = arrange({ migrate: failing('bad column') });

		expect(await start()).toBe(false);
		expect(log.errors[0].message).toContain('bad column');
		expect(log.errors[0].meta.backup).toBe(BACKUP);
	});

	test('an error without message is reported by its code', async () => {
		const refused = Object.assign(new AggregateError([]), {
			code: 'ECONNREFUSED',
		});
		const { log, start } = arrange({
			listPending: async () => {
				throw refused;
			},
		});

		expect(await start()).toBe(false);
		expect(log.errors[0].message).toContain('ECONNREFUSED');
	});
});
