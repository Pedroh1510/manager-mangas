import { describe, expect, test, vi } from 'vitest';
import { createDatabase, createPool } from '../../../infra/database.js';
import CONFIG_ENV from '../../../infra/env.js';
import FakeLogger from '../../fakes/FakeLogger.js';
import { FakePool, FakePoolClient } from '../../fakes/FakePool.js';

function arrange(poolOptions) {
	const pool = new FakePool(poolOptions);
	const log = new FakeLogger();
	return { pool, log, database: createDatabase({ pool, log }) };
}

describe('database.query', () => {
	test('answers the pool result without logging', async () => {
		const result = { rows: [{ id: 1 }] };
		const { database, log } = arrange({ result });

		expect(await database.query('SELECT 1')).toBe(result);
		expect(log.errors).toEqual([]);
		expect(log.debugs).toEqual([]);
	});

	test('logs a unique violation as debug and rethrows it', async () => {
		const failure = Object.assign(new Error('duplicate key'), {
			code: '23505',
			constraint: 'chapters_uniq_idManga_volume',
			table: 'chapters',
		});
		const { database, log } = arrange({ failure });

		await expect(database.query('INSERT')).rejects.toBe(failure);
		expect(log.errors).toEqual([]);
		expect(log.debugs).toEqual([
			{
				status: 'uniqueViolation',
				constraint: 'chapters_uniq_idManga_volume',
				table: 'chapters',
			},
		]);
	});

	test('logs any other failure as error and rethrows it', async () => {
		const failure = Object.assign(new Error('fk'), { code: '23503' });
		const { database, log } = arrange({ failure });

		await expect(database.query('INSERT')).rejects.toBe(failure);
		expect(log.errors).toEqual([{ message: failure, meta: undefined }]);
		expect(log.debugs).toEqual([]);
	});
});

describe('Postgres SSL', () => {
	const loadPoolSsl = async (vars) => {
		vi.resetModules();
		for (const [name, value] of Object.entries(vars)) vi.stubEnv(name, value);
		const { createPool: createFreshPool } = await import(
			'../../../infra/database.js'
		);
		vi.unstubAllEnvs();
		return createFreshPool().options.ssl;
	};

	test('is off by default, also in production', async () => {
		const unset = { POSTGRES_SSL: undefined, ENV: undefined };

		expect(await loadPoolSsl(unset)).toBe(false);
		expect(await loadPoolSsl({ ...unset, NODE_ENV: 'production' })).toBe(false);
		expect(await loadPoolSsl({ ...unset, ENV: 'production' })).toBe(false);
		expect(await loadPoolSsl({ ...unset, POSTGRES_SSL: 'false' })).toBe(false);
	});

	test('is on with POSTGRES_SSL=true in any environment', async () => {
		expect(await loadPoolSsl({ POSTGRES_SSL: 'true' })).toBe(true);
		expect(
			await loadPoolSsl({ POSTGRES_SSL: 'true', NODE_ENV: 'production' }),
		).toBe(true);
	});
});

describe('database pool lifecycle', () => {
	test('checkoutClient hands out a pooled client', async () => {
		const client = new FakePoolClient();
		const { database } = arrange({ client });

		expect(await database.checkoutClient()).toBe(client);
	});

	test('logs a dropped idle connection instead of throwing', () => {
		const { pool, log } = arrange();
		const dropped = new Error('terminating connection');

		// an EventEmitter throws on an "error" event nobody listens to
		expect(() => pool.emit('error', dropped)).not.toThrow();
		expect(log.errors).toEqual([{ message: dropped, meta: undefined }]);
	});

	test('close ends the pool once, even when called again', async () => {
		const { database, pool } = arrange();

		await database.close();
		await database.close();

		expect(pool.endCalls).toBe(1);
	});

	test('close stops waiting for a query that never finishes', async () => {
		vi.useFakeTimers();
		const { database, pool } = arrange();
		pool.end = () => new Promise(() => {});

		const closing = database.close();
		await vi.advanceTimersByTimeAsync(5_000);

		await expect(closing).resolves.toBeUndefined();
		vi.useRealTimers();
	});

	test('createPool uses POSTGRES_POOL_MAX and a 30 s idle timeout', () => {
		const pool = createPool();

		expect(pool.options.max).toBe(CONFIG_ENV.POSTGRES_POOL_MAX);
		expect(pool.options.idleTimeoutMillis).toBe(30_000);
	});
});
