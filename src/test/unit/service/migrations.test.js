import { runner as migrationRunner } from 'node-pg-migrate';
import { afterEach, describe, expect, test, vi } from 'vitest';
import database from '../../../infra/database.js';
import MigrationsService from '../../../service/migrations.js';
import { FakePoolClient } from '../../fakes/FakePool.js';

vi.mock('node-pg-migrate', () => ({
	runner: vi.fn().mockResolvedValue(['20260101000000_init']),
}));
vi.mock('../../../infra/database.js', () => ({
	default: { checkoutClient: vi.fn(), query: vi.fn() },
}));

// release(true) drops the connection instead of returning it to the pool
const DESTROY = true;

describe('MigrationsService', () => {
	afterEach(() => {
		vi.clearAllMocks();
	});

	describe('dryRun', () => {
		test('runs the migrations with dryRun true and discards the client', async () => {
			const dbClient = new FakePoolClient();
			database.checkoutClient.mockResolvedValue(dbClient);

			const result = await MigrationsService.dryRun();

			expect(migrationRunner).toHaveBeenCalledWith(
				expect.objectContaining({ dbClient, dryRun: true, direction: 'up' }),
			);
			expect(dbClient.releases).toEqual([DESTROY]);
			expect(result).toEqual(['20260101000000_init']);
		});

		test('discards the client and rethrows when the runner fails', async () => {
			const dbClient = new FakePoolClient();
			database.checkoutClient.mockResolvedValue(dbClient);
			migrationRunner.mockRejectedValueOnce(new Error('boom'));

			await expect(MigrationsService.dryRun()).rejects.toThrow('boom');
			expect(dbClient.releases).toEqual([DESTROY]);
		});
	});

	describe('listPending', () => {
		const FIRST_MIGRATION = '1736552040944_add-mangas';

		test('lists every migration file when the history table is missing', async () => {
			database.query.mockResolvedValueOnce({ rows: [{ exists: false }] });

			const pending = await MigrationsService.listPending();

			expect(pending[0]).toBe(FIRST_MIGRATION);
			expect(pending.length).toBeGreaterThanOrEqual(16);
			expect(migrationRunner).not.toHaveBeenCalled();
		});

		test('leaves out the migrations already in the history', async () => {
			database.query.mockResolvedValueOnce({ rows: [{ exists: false }] });
			const all = await MigrationsService.listPending();
			const applied = all.slice(0, -1).map((name) => ({ name }));
			database.query
				.mockResolvedValueOnce({ rows: [{ exists: true }] })
				.mockResolvedValueOnce({ rows: applied });

			expect(await MigrationsService.listPending()).toEqual(all.slice(-1));
		});
	});

	describe('run', () => {
		test('applies all pending migrations in one transaction', async () => {
			database.checkoutClient.mockResolvedValue(new FakePoolClient());

			await MigrationsService.run();

			expect(migrationRunner).toHaveBeenCalledWith(
				expect.objectContaining({ singleTransaction: true }),
			);
		});

		test('runs the migrations with dryRun false and discards the client', async () => {
			const dbClient = new FakePoolClient();
			database.checkoutClient.mockResolvedValue(dbClient);

			const result = await MigrationsService.run();

			expect(migrationRunner).toHaveBeenCalledWith(
				expect.objectContaining({ dbClient, dryRun: false, direction: 'up' }),
			);
			expect(dbClient.releases).toEqual([DESTROY]);
			expect(result).toEqual(['20260101000000_init']);
		});
	});
});
