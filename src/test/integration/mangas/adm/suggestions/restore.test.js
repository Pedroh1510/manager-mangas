import { beforeAll, describe, expect, test } from 'vitest';
import orchestrator from '../../../../orchestrator.js';
import {
	seedLink,
	seedManga,
	seedSuggestion,
	suggestionRows,
} from '../../../coverSuggestions/seed.js';
import { call } from './http.js';

beforeAll(async () => {
	await orchestrator.waitForAllServices();
	await orchestrator.clearDatabase();
	await orchestrator.runMigrations();
});

const restore = (idSuggestion) =>
	call('POST', `/mangas/adm/suggestions/${idSuggestion}/restore`);

describe('POST /mangas/adm/suggestions/:idSuggestion/restore', () => {
	test('returns a dismissed suggestion to the pending list', async () => {
		const idManga = await seedManga('Restore manga');
		const idSuggestion = await seedSuggestion(idManga, 'mangeek', 'r1');
		await call('POST', `/mangas/adm/suggestions/${idSuggestion}/dismiss`);

		const { status, body } = await restore(idSuggestion);

		expect(status).toBe(200);
		expect(body).toEqual({ idSuggestion, status: 'pending' });
		const [row] = await suggestionRows(idManga);
		expect(row).toMatchObject({ status: 'pending', decidedAt: null });
		const pending = await call('GET', '/mangas/adm/suggestions');
		expect(pending.body.suggestions.map((s) => s.idSuggestion)).toContain(
			idSuggestion,
		);
	});

	test('lists the restored suggestion as a conflict when its item is linked to another manga', async () => {
		const idManga = await seedManga('Conflict manga');
		const owner = await seedManga('Owner manga');
		await seedLink(owner, 'mangeek', 'taken');
		const idSuggestion = await seedSuggestion(idManga, 'mangeek', 'taken', {
			status: 'dismissed',
		});

		const { status } = await restore(idSuggestion);

		expect(status).toBe(200);
		const pending = await call('GET', '/mangas/adm/suggestions');
		expect(pending.body.conflicts).toEqual([
			expect.objectContaining({ idSuggestion, conflictIdManga: owner }),
		]);
	});

	test.each(['pending', 'accepted'])(
		'responds 409 and keeps a suggestion that is %s',
		async (current) => {
			const idManga = await seedManga(`Manga ${current}`);
			const idSuggestion = await seedSuggestion(idManga, 'mangeek', current, {
				status: current,
			});

			const { status, body } = await restore(idSuggestion);

			expect(status).toBe(409);
			expect(body.name).toBe('ConflictError');
			expect(body.message).toBe(
				`Suggestion ${idSuggestion} is no longer dismissed`,
			);
			const [row] = await suggestionRows(idManga);
			expect(row.status).toBe(current);
		},
	);

	test('responds 404 for an unknown suggestion', async () => {
		const { status, body } = await restore(999999);

		expect(status).toBe(404);
		expect(body.name).toBe('NotFoundError');
	});

	test.each(['abc', '0', '-1'])('responds 400 for the id %s', async (id) => {
		const { status, body } = await restore(id);

		expect(status).toBe(400);
		expect(body.name).toBe('ValidationError');
	});
});
