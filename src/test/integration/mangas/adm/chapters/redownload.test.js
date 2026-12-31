import retry from 'async-retry';
import { beforeAll, describe, expect, test } from 'vitest';
import api from '../../../../../infra/api.js';
import ChaptersRepository from '../../../../../repository/chapters.js';
import MangaConnectorsRepository from '../../../../../repository/mangaConnectors.js';
import orchestrator from '../../../../orchestrator.js';
import AdmUtils from '../utils.js';

const admUtils = new AdmUtils();

async function seedChapter({ title, idMangaPlugin, idChapterPlugin }) {
	const { data } = await admUtils.createManga({ title });
	const { idManga } = data;
	await admUtils.linkConnector({ idManga, idMangaPlugin, titlePlugin: title });
	const [link] = await MangaConnectorsRepository.listConnectorsByManga({
		idManga,
	});
	const { idChapter } = await ChaptersRepository.insertChapter({
		idManga,
		idMangaConnector: link.idMangaConnector,
		idChapterPlugin,
		name: 'Capítulo 376',
		volume: 376,
	});
	return { idManga, idChapter };
}

// The download runs in the server's queue worker.
function eventually(check) {
	return retry(check, { retries: 50, minTimeout: 100, maxTimeout: 200 });
}

beforeAll(async () => {
	await orchestrator.waitForAllServices();
	await orchestrator.clearDatabase();
	await orchestrator.runMigrations();
});

describe('POST /mangas/adm/:idManga/chapters/:idChapter/redownload', () => {
	test('enqueues the chapter and downloads it', async () => {
		const { idManga, idChapter } = await seedChapter({
			title: 'Redownload Good',
			idMangaPlugin: 'redownload-good',
			idChapterPlugin: 'ok-redownload',
		});

		const response = await api.post(
			`/mangas/adm/${idManga}/chapters/${idChapter}/redownload`,
		);

		expect(response.status).toBe(200);
		await eventually(async () => {
			const chapter = await ChaptersRepository.findChapterById({ idChapter });
			expect(chapter.downloadedAt).not.toBeNull();
		});
	});

	test('a blank chapter ends blocked, with its row gone', async () => {
		const { idManga, idChapter } = await seedChapter({
			title: 'Redownload Blank',
			idMangaPlugin: 'redownload-blank',
			idChapterPlugin: 'blank-redownload',
		});

		await api.post(`/mangas/adm/${idManga}/chapters/${idChapter}/redownload`);

		await eventually(async () => {
			const chapter = await ChaptersRepository.findChapterById({ idChapter });
			expect(chapter).toBeNull();
		});
		const { data } = await api.get(`/mangas/adm/${idManga}/blocked-chapters`);
		expect(data).toEqual([
			expect.objectContaining({
				idChapterPlugin: 'blank-redownload',
				reason: 'capítulo vazio: 1 de 1 páginas vazias',
			}),
		]);
	});

	test('the old GET route that downloaded silently is gone', async () => {
		await expect(
			api.get('/mangas/adm/1/chapters/1/pages'),
		).rejects.toMatchObject({ status: 404 });
	});
});
