import { readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { runner as migrationRunner } from 'node-pg-migrate';
import { beforeAll, describe, expect, test } from 'vitest';
import database from '../../../infra/database.js';
import orchestrator from '../../orchestrator.js';
import { seedManga } from '../coverSuggestions/seed.js';

const MIGRATIONS_DIR = resolve('src', 'infra', 'migrations');
const MIGRATION = '1767200000000_add-suggestion-reference';
const NEW_COLUMNS = [
	'coverReferenceIdMangaPlugin',
	'coverReferenceIdPlugin',
	'coverReferenceType',
	'matchedTitle',
	'referenceTitle',
];

async function migrate(direction, count) {
	const dbClient = await database.checkoutClient();
	try {
		await migrationRunner({
			dbClient,
			dir: MIGRATIONS_DIR,
			direction,
			count,
			migrationsTable: 'pgmigrations',
			verbose: false,
		});
	} finally {
		dbClient.release(true);
	}
}

async function columnsOfSuggestions() {
	const { rows } = await database.query(
		`SELECT column_name, is_nullable FROM information_schema.columns
			WHERE table_name = 'coverSuggestions' ORDER BY column_name`,
	);
	return rows;
}

async function storedSuggestions() {
	const { rows } = await database.query('SELECT * FROM "coverSuggestions"');
	return rows;
}

beforeAll(async () => {
	await orchestrator.waitForAllServices();
	await orchestrator.clearDatabase();
	await orchestrator.runMigrations();
});

describe('suggestion reference migration', () => {
	test('only adds nullable columns, and down removes only them', async () => {
		const files = await readdir(MIGRATIONS_DIR);
		const count = files.filter((file) => file >= MIGRATION).length;
		await migrate('down', count);
		const columnsBefore = await columnsOfSuggestions();
		const idManga = await seedManga('Reference migration');
		await database.query({
			text: `INSERT INTO "coverSuggestions" ("idManga", "idPlugin", "idMangaPlugin", "titlePlugin", "dSimilarity", "pSimilarity", "titleSimilarity", "band")
				VALUES ($1, 'mangeek', 'old', 't', 0.9, 0.9, 0, 'strong')`,
			values: [idManga],
		});
		const [rowBefore] = await storedSuggestions();

		await migrate('up', count);

		const names = new Set(columnsBefore.map((column) => column.column_name));
		const columnsAfter = await columnsOfSuggestions();
		expect(
			columnsAfter.filter((column) => !names.has(column.column_name)),
		).toEqual(
			NEW_COLUMNS.map((column_name) => ({ column_name, is_nullable: 'YES' })),
		);
		expect(await storedSuggestions()).toEqual([
			{
				...rowBefore,
				...Object.fromEntries(NEW_COLUMNS.map((name) => [name, null])),
			},
		]);

		await migrate('down', count);
		expect(await columnsOfSuggestions()).toEqual(columnsBefore);
		expect(await storedSuggestions()).toEqual([rowBefore]);

		await migrate('up', count);
		expect(await columnsOfSuggestions()).toEqual(columnsAfter);
	});
});
