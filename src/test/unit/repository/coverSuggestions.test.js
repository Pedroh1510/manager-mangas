import { beforeEach, describe, expect, test, vi } from 'vitest';
import database from '../../../infra/database.js';
import CoverSuggestionsRepository from '../../../repository/coverSuggestions.js';
import { FakePoolClient } from '../../fakes/FakePool.js';

vi.mock('../../../infra/database.js', () => ({
	default: { checkoutClient: vi.fn() },
}));

const suggestions = [{ idPlugin: 'mangeek', idMangaPlugin: '3' }];

function replaceWith(client) {
	database.checkoutClient.mockResolvedValue(client);
	return CoverSuggestionsRepository.replacePending({ idManga: 7, suggestions });
}

describe('CoverSuggestionsRepository.replacePending', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	test('commits and returns the client to the pool', async () => {
		const client = new FakePoolClient();

		await replaceWith(client);

		expect(client.queries.at(-1)).toBe('COMMIT');
		expect(client.releases).toEqual([undefined]);
	});

	test('rolls back and releases the client when a query fails', async () => {
		const failure = new Error('insert failed');
		const client = new FakePoolClient({ failOn: /INSERT/, failure });

		await expect(replaceWith(client)).rejects.toBe(failure);

		expect(client.queries.at(-1)).toBe('ROLLBACK');
		expect(client.releases).toEqual([failure]);
	});

	test('releases the client as broken when ROLLBACK fails too', async () => {
		const failure = new Error('connection lost');
		const client = new FakePoolClient({ failOn: /INSERT|ROLLBACK/, failure });

		await expect(replaceWith(client)).rejects.toBe(failure);

		expect(client.releases).toEqual([failure]);
	});
});
