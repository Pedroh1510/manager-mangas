import fs from 'node:fs/promises';
import { afterEach, describe, expect, test, vi } from 'vitest';
import {
	isStale,
	loadCatalog,
	saveCatalog,
} from '../../../utils/mangaCatalog.js';

vi.mock('node:fs/promises');

describe('mangaCatalog', () => {
	afterEach(() => {
		vi.resetAllMocks();
		vi.restoreAllMocks();
	});

	describe('loadCatalog', () => {
		test('returns the parsed catalog when the cache file exists', async () => {
			fs.readFile.mockResolvedValue(
				JSON.stringify([{ id: '1', title: 'Black Clover' }]),
			);

			const result = await loadCatalog('mangeek');

			expect(result).toEqual([{ id: '1', title: 'Black Clover' }]);
			expect(fs.readFile).toHaveBeenCalledWith(
				expect.stringContaining('mangas.mangeek.json'),
				'utf8',
			);
		});

		test('returns null when the cache file does not exist', async () => {
			fs.readFile.mockRejectedValue(
				Object.assign(new Error('ENOENT'), { code: 'ENOENT' }),
			);

			expect(await loadCatalog('mangeek')).toBeNull();
		});

		test('returns null instead of throwing when the cache file has invalid JSON', async () => {
			fs.readFile.mockResolvedValue('{not valid json');

			expect(await loadCatalog('mangeek')).toBeNull();
		});
	});

	describe('saveCatalog', () => {
		test('creates the cache directory and writes the catalog as JSON', async () => {
			fs.mkdir.mockResolvedValue(undefined);
			fs.writeFile.mockResolvedValue(undefined);

			await saveCatalog('mangeek', [{ id: '1', title: 'Black Clover' }]);

			expect(fs.mkdir).toHaveBeenCalledWith(
				expect.stringContaining('appdata'),
				{
					recursive: true,
				},
			);
			expect(fs.writeFile).toHaveBeenCalledWith(
				expect.stringContaining('mangas.mangeek.json'),
				JSON.stringify({
					version: 3,
					mangas: [{ id: '1', title: 'Black Clover' }],
				}),
			);
		});

		test('writes the versioned catalog envelope', async () => {
			fs.mkdir.mockResolvedValue(undefined);
			fs.writeFile.mockResolvedValue(undefined);
			fs.rename.mockResolvedValue(undefined);
			const mangas = [{ id: '1', title: 'A', coverUrl: 'https://h/a.jpg' }];

			await saveCatalog('x', mangas);

			const [writtenPath, written] = fs.writeFile.mock.calls[0];
			expect(writtenPath).toMatch(/mangas\.x\.json\.tmp$/);
			expect(written).toBe(
				'{"version":3,"mangas":[{"id":"1","title":"A","coverUrl":"https://h/a.jpg"}]}',
			);
			fs.readFile.mockResolvedValue(written);
			expect(await loadCatalog('x')).toEqual(mangas);
		});

		test('writes the catalog to a temp file and renames it into place', async () => {
			fs.mkdir.mockResolvedValue(undefined);
			fs.writeFile.mockResolvedValue(undefined);
			fs.rename.mockResolvedValue(undefined);

			await saveCatalog('mangeek', [{ id: '1', title: 'Black Clover' }]);

			const [writtenPath] = fs.writeFile.mock.calls[0];
			expect(writtenPath).toMatch(/mangas\.mangeek\.json\.tmp$/);
			expect(fs.writeFile).toHaveBeenCalledTimes(1);
			expect(fs.rename).toHaveBeenCalledWith(
				writtenPath,
				expect.stringMatching(/mangas\.mangeek\.json$/),
			);
			expect(fs.writeFile.mock.invocationCallOrder[0]).toBeLessThan(
				fs.rename.mock.invocationCallOrder[0],
			);
		});
	});

	describe('isStale', () => {
		const versionedCatalog = JSON.stringify({ version: 3, mangas: [] });

		test('treats a catalog without version 3 as stale', async () => {
			fs.stat.mockResolvedValue({ mtimeMs: Date.now() });

			fs.readFile.mockResolvedValue('[{"id":"1","title":"A"}]');
			expect(await loadCatalog('x')).toEqual([{ id: '1', title: 'A' }]);
			expect(await isStale('x')).toBe(true);

			fs.readFile.mockResolvedValue(versionedCatalog);
			expect(await isStale('x')).toBe(false);

			fs.readFile.mockResolvedValue(JSON.stringify({ version: 1, mangas: [] }));
			expect(await isStale('x')).toBe(true);
		});

		test('saves version 3 and treats version 2 as stale', async () => {
			fs.mkdir.mockResolvedValue(undefined);
			fs.writeFile.mockResolvedValue(undefined);
			fs.rename.mockResolvedValue(undefined);
			await saveCatalog('x', []);
			expect(JSON.parse(fs.writeFile.mock.calls[0][1]).version).toBe(3);

			fs.stat.mockResolvedValue({ mtimeMs: Date.now() });
			const v2 = { version: 2, mangas: [{ id: '1', title: 'A' }] };
			fs.readFile.mockResolvedValue(JSON.stringify(v2));
			expect(await loadCatalog('x')).toEqual([{ id: '1', title: 'A' }]);
			expect(await isStale('x')).toBe(true);
		});

		test('returns true when there is no cache file yet', async () => {
			fs.stat.mockRejectedValue(
				Object.assign(new Error('ENOENT'), { code: 'ENOENT' }),
			);

			expect(await isStale('mangeek')).toBe(true);
		});

		test('returns true when the cache file is older than maxAgeMs', async () => {
			const eightDaysAgo = Date.now() - 8 * 24 * 60 * 60 * 1000;
			fs.stat.mockResolvedValue({ mtimeMs: eightDaysAgo });

			expect(await isStale('mangeek')).toBe(true);
		});

		test('returns false when the cache file is within maxAgeMs', async () => {
			const oneHourAgo = Date.now() - 60 * 60 * 1000;
			fs.stat.mockResolvedValue({ mtimeMs: oneHourAgo });
			fs.readFile.mockResolvedValue(versionedCatalog);

			expect(await isStale('mangeek')).toBe(false);
		});

		test('accepts a custom maxAgeMs', async () => {
			const twoHoursAgo = Date.now() - 2 * 60 * 60 * 1000;
			fs.stat.mockResolvedValue({ mtimeMs: twoHoursAgo });
			fs.readFile.mockResolvedValue(versionedCatalog);

			expect(await isStale('mangeek', 60 * 60 * 1000)).toBe(true);
		});
	});
});
