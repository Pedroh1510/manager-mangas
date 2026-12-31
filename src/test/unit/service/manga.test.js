import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import Connector from '../../../connectors/Connector.js';
import * as registry from '../../../connectors/registry.js';
import database from '../../../infra/database.js';
import { ConflictError } from '../../../infra/errors.js';
import logger from '../../../infra/logger.js';
import ConnectorSwitch from '../../../service/connectorSwitch.js';
import MangaService from '../../../service/manga.js';
import * as connectorQueue from '../../../service/queue/connectorQueue.js';
import * as mangaCatalog from '../../../utils/mangaCatalog.js';

vi.mock('../../../infra/database.js', () => ({
	default: { query: vi.fn() },
}));
vi.mock('../../../infra/logger.js', () => ({
	default: { error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('../../../service/download.js', () => ({
	default: { downloadChapter: vi.fn() },
}));

class FakeConnector extends Connector {
	constructor() {
		super({ id: 'fake', label: 'Fake', tags: [], url: 'http://fake.invalid' });
	}

	async _getMangas() {
		return [{ id: '1', title: 'Black Clover' }];
	}

	async _getChapters(manga) {
		return [{ id: `${manga.id}-1`, title: 'Capítulo 01', language: 'pt' }];
	}
}

describe('MangaService', () => {
	afterEach(() => {
		vi.resetAllMocks();
		vi.restoreAllMocks();
	});

	describe('listMangas', () => {
		function arrangeFakePlugin() {
			vi.spyOn(registry, 'hasConnector').mockReturnValue(true);
			vi.spyOn(registry, 'getConnectorClass').mockReturnValue(FakeConnector);
			database.query.mockResolvedValue({ rows: [] });
		}

		test('listMangas strips coverUrl from catalog items', async () => {
			arrangeFakePlugin();
			vi.spyOn(mangaCatalog, 'isStale').mockResolvedValue(false);
			vi.spyOn(mangaCatalog, 'loadCatalog').mockResolvedValue([
				{ id: '1', title: 'A', coverUrl: 'https://h/a.jpg' },
			]);

			const result = await MangaService.listMangas({ pluginId: 'fake' });

			expect(result).toEqual([{ id: '1', title: 'A', altTitles: [] }]);
		});

		test('returns the fresh cached catalog without enqueueing a refresh', async () => {
			arrangeFakePlugin();
			vi.spyOn(mangaCatalog, 'isStale').mockResolvedValue(false);
			vi.spyOn(mangaCatalog, 'loadCatalog').mockResolvedValue([
				{ id: '9', title: 'Cached Manga' },
			]);
			const enqueueSpy = vi
				.spyOn(connectorQueue, 'enqueueCatalogRefresh')
				.mockResolvedValue({});
			const enqueueAndWaitSpy = vi.spyOn(connectorQueue, 'enqueueAndWait');

			const result = await MangaService.listMangas({ pluginId: 'fake' });

			expect(result).toEqual([
				{ id: '9', title: 'Cached Manga', altTitles: [] },
			]);
			expect(enqueueSpy).not.toHaveBeenCalled();
			expect(enqueueAndWaitSpy).not.toHaveBeenCalled();
		});

		test('returns the stale catalog without waiting for the refresh job', async () => {
			arrangeFakePlugin();
			vi.spyOn(mangaCatalog, 'isStale').mockResolvedValue(true);
			vi.spyOn(mangaCatalog, 'loadCatalog').mockResolvedValue([
				{ id: '9', title: 'Old Manga' },
			]);
			vi.spyOn(connectorQueue, 'enqueueCatalogRefresh').mockReturnValue(
				new Promise(() => {}),
			);

			const result = await MangaService.listMangas({ pluginId: 'fake' });

			expect(result).toEqual([{ id: '9', title: 'Old Manga', altTitles: [] }]);
		});

		test('filters the stale catalog by title', async () => {
			arrangeFakePlugin();
			vi.spyOn(mangaCatalog, 'isStale').mockResolvedValue(true);
			vi.spyOn(mangaCatalog, 'loadCatalog').mockResolvedValue([
				{ id: '1', title: 'Black Clover' },
				{ id: '2', title: 'One Piece' },
			]);
			vi.spyOn(connectorQueue, 'enqueueCatalogRefresh').mockResolvedValue({});

			const result = await MangaService.listMangas({
				pluginId: 'fake',
				title: 'black',
			});

			expect(result).toEqual([
				{ id: '1', title: 'Black Clover', altTitles: [] },
			]);
		});

		test('enqueues exactly one refreshCatalog job when the cache is stale', async () => {
			arrangeFakePlugin();
			vi.spyOn(mangaCatalog, 'isStale').mockResolvedValue(true);
			vi.spyOn(mangaCatalog, 'loadCatalog').mockResolvedValue([
				{ id: '9', title: 'Old Manga' },
			]);
			const enqueueSpy = vi
				.spyOn(connectorQueue, 'enqueueCatalogRefresh')
				.mockResolvedValue({});

			await MangaService.listMangas({ pluginId: 'fake' });

			expect(enqueueSpy).toHaveBeenCalledTimes(1);
			expect(enqueueSpy).toHaveBeenCalledWith('fake');
		});

		test('serves the stale catalog and logs when enqueueing the refresh fails', async () => {
			arrangeFakePlugin();
			vi.spyOn(mangaCatalog, 'isStale').mockResolvedValue(true);
			vi.spyOn(mangaCatalog, 'loadCatalog').mockResolvedValue([
				{ id: '9', title: 'Old Manga' },
			]);
			vi.spyOn(connectorQueue, 'enqueueCatalogRefresh').mockRejectedValue(
				new Error('redis down'),
			);

			const result = await MangaService.listMangas({ pluginId: 'fake' });

			expect(result).toEqual([{ id: '9', title: 'Old Manga', altTitles: [] }]);
			await vi.waitFor(() =>
				expect(logger.error).toHaveBeenCalledWith(
					'catalog refresh enqueue failed',
					{ connectorId: 'fake', error: 'redis down' },
				),
			);
		});

		test('enqueues a refresh and reports pending when there is no cached catalog', async () => {
			arrangeFakePlugin();
			vi.spyOn(mangaCatalog, 'isStale').mockResolvedValue(true);
			vi.spyOn(mangaCatalog, 'loadCatalog').mockResolvedValue(null);
			const enqueueSpy = vi
				.spyOn(connectorQueue, 'enqueueCatalogRefresh')
				.mockResolvedValue({});

			const result = await MangaService.listMangas({ pluginId: 'fake' });

			expect(result).toBeNull();
			expect(enqueueSpy).toHaveBeenCalledTimes(1);
			expect(enqueueSpy).toHaveBeenCalledWith('fake');
		});

		test('treats an unparseable cache file as missing', async () => {
			arrangeFakePlugin();
			vi.spyOn(mangaCatalog, 'isStale').mockResolvedValue(false);
			vi.spyOn(mangaCatalog, 'loadCatalog').mockResolvedValue(null);
			const enqueueSpy = vi
				.spyOn(connectorQueue, 'enqueueCatalogRefresh')
				.mockResolvedValue({});

			const result = await MangaService.listMangas({ pluginId: 'fake' });

			expect(result).toBeNull();
			expect(enqueueSpy).toHaveBeenCalledTimes(1);
		});

		test('rejects when there is no cached catalog and enqueueing fails', async () => {
			arrangeFakePlugin();
			vi.spyOn(mangaCatalog, 'isStale').mockResolvedValue(true);
			vi.spyOn(mangaCatalog, 'loadCatalog').mockResolvedValue(null);
			vi.spyOn(connectorQueue, 'enqueueCatalogRefresh').mockRejectedValue(
				new Error('redis down'),
			);

			await expect(
				MangaService.listMangas({ pluginId: 'fake' }),
			).rejects.toThrow('redis down');
		});

		test('rejects when enqueueing the refresh does not answer within 5000ms', async () => {
			vi.useFakeTimers();
			try {
				arrangeFakePlugin();
				vi.spyOn(mangaCatalog, 'isStale').mockResolvedValue(true);
				vi.spyOn(mangaCatalog, 'loadCatalog').mockResolvedValue(null);
				let rejectLateEnqueue;
				vi.spyOn(connectorQueue, 'enqueueCatalogRefresh').mockReturnValue(
					new Promise((_resolve, reject) => {
						rejectLateEnqueue = reject;
					}),
				);
				const unhandled = vi.fn();
				process.on('unhandledRejection', unhandled);

				const pending = MangaService.listMangas({ pluginId: 'fake' });
				let settled = false;
				pending.then(
					() => {
						settled = true;
					},
					() => {
						settled = true;
					},
				);
				const assertion = expect(pending).rejects.toThrow(
					'catalog refresh enqueue timed out after 5000ms for fake',
				);
				await vi.advanceTimersByTimeAsync(4999);
				expect(settled).toBe(false);
				await vi.advanceTimersByTimeAsync(1);
				await assertion;

				rejectLateEnqueue(new Error('redis gave up'));
				await vi.advanceTimersByTimeAsync(0);
				process.off('unhandledRejection', unhandled);
				expect(unhandled).not.toHaveBeenCalled();
			} finally {
				vi.useRealTimers();
			}
		});

		test('filters the catalog by title, case-insensitively, substring match', async () => {
			vi.spyOn(registry, 'hasConnector').mockReturnValue(true);
			vi.spyOn(registry, 'getConnectorClass').mockReturnValue(FakeConnector);
			vi.spyOn(mangaCatalog, 'isStale').mockResolvedValue(false);
			vi.spyOn(mangaCatalog, 'loadCatalog').mockResolvedValue([
				{ id: '1', title: 'Black Clover' },
				{ id: '2', title: 'One Piece' },
			]);
			database.query.mockResolvedValue({ rows: [] });

			const result = await MangaService.listMangas({
				pluginId: 'fake',
				title: 'black',
			});

			expect(result).toEqual([
				{ id: '1', title: 'Black Clover', altTitles: [] },
			]);
		});

		test('catalog search normalizes the term and matches alternative titles', async () => {
			arrangeFakePlugin();
			vi.spyOn(mangaCatalog, 'isStale').mockResolvedValue(false);
			vi.spyOn(mangaCatalog, 'loadCatalog').mockResolvedValue([
				{ id: '1', title: 'Caçador Suicida' },
				{ id: '2', title: 'Solo Leveling', altTitles: ['Upando Sozinho'] },
			]);

			const search = (title) =>
				MangaService.listMangas({ pluginId: 'fake', title });

			expect(await search('cacador')).toEqual([
				{ id: '1', title: 'Caçador Suicida', altTitles: [] },
			]);
			expect(await search('upando')).toEqual([
				{ id: '2', title: 'Solo Leveling', altTitles: ['Upando Sozinho'] },
			]);
			expect(await search('zzz')).toEqual([]);
		});

		test('catalog list exposes altTitles as an empty list when missing', async () => {
			arrangeFakePlugin();
			vi.spyOn(mangaCatalog, 'isStale').mockResolvedValue(false);
			vi.spyOn(mangaCatalog, 'loadCatalog').mockResolvedValue([
				{ id: '1', title: 'A', coverUrl: 'https://h/a.jpg' },
				{ id: '2', title: 'B', altTitles: ['C'] },
			]);

			expect(await MangaService.listMangas({ pluginId: 'fake' })).toEqual([
				{ id: '1', title: 'A', altTitles: [] },
				{ id: '2', title: 'B', altTitles: ['C'] },
			]);
		});

		test('throws when the plugin id is not registered', async () => {
			vi.spyOn(registry, 'hasConnector').mockReturnValue(false);

			await expect(
				MangaService.listMangas({ pluginId: 'unknown' }),
			).rejects.toThrow('Plugin with id unknown not found');
		});
	});

	describe('listChapters', () => {
		test('resolves the connector and routes the fetch through enqueueAndWait', async () => {
			vi.spyOn(registry, 'hasConnector').mockReturnValue(true);
			vi.spyOn(registry, 'getConnectorClass').mockReturnValue(FakeConnector);
			const enqueueAndWaitSpy = vi
				.spyOn(connectorQueue, 'enqueueAndWait')
				.mockResolvedValue([
					{ id: '7-1', title: 'Capítulo 01', language: 'pt' },
				]);
			database.query.mockResolvedValue({ rows: [] });

			const result = await MangaService.listChapters({
				pluginId: 'fake',
				mangaId: '7',
			});

			expect(enqueueAndWaitSpy).toHaveBeenCalledWith('fake', 'listChapters', {
				manga: { id: '7' },
			});
			expect(result).toEqual([
				{ id: '7-1', title: 'Capítulo 01', language: 'pt' },
			]);
		});
	});

	describe('downloadMangas', () => {
		beforeEach(() => {
			vi.spyOn(ConnectorSwitch, 'assertConnectorEnabled').mockResolvedValue();
		});

		test('refuses to download pages of a disabled connector', async () => {
			database.query.mockResolvedValueOnce({
				rows: [{ cookie: null, userAgent: null, idPlugin: 'mangeek' }],
			});
			const assertSpy = vi
				.spyOn(ConnectorSwitch, 'assertConnectorEnabled')
				.mockRejectedValue(new ConflictError({ message: 'disabled' }));

			await expect(
				MangaService.downloadMangas({
					manga: 'Black Clover',
					chapter: '1',
					pages: ['https://img/1.jpg'],
					idChapter: 42,
				}),
			).rejects.toMatchObject({ statusCode: 409 });
			expect(assertSpy).toHaveBeenCalledWith('mangeek');
			expect(database.query).toHaveBeenCalledTimes(1);
		});

		test('looks up cookie/userAgent through mangaConnectors, not a chapters.pluginId column', async () => {
			database.query
				.mockResolvedValueOnce({
					rows: [{ cookie: 'abc', userAgent: 'ua' }],
				}) // cookie/userAgent lookup
				.mockResolvedValueOnce({ rows: [] }); // downloadedAt update

			await MangaService.downloadMangas({
				manga: 'Black Clover',
				chapter: '1',
				pages: [],
				idChapter: 42,
			});

			const [lookupCall, updateCall] = database.query.mock.calls;
			expect(lookupCall[0].text).toContain('"mangaConnectors"');
			expect(lookupCall[0].text).toContain('"pluginConfig"');
			expect(lookupCall[0].text).not.toContain('"pluginId"');
			expect(updateCall[0].text).toContain('"downloadedAt"');
		});
	});

	describe('hasConnector', () => {
		test('passes through to the registry', () => {
			vi.spyOn(registry, 'hasConnector').mockReturnValue(true);

			expect(MangaService.hasConnector('fake')).toBe(true);
		});
	});
});
