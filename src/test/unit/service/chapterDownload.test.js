import { describe, expect, test } from 'vitest';
import { BlankChapterError } from '../../../service/blankChapter.js';
import { createChapterDownload } from '../../../service/chapterDownload.js';
import FakeChapterDownloadDeps from '../../fakes/FakeChapterDownloadDeps.js';

const chapter = {
	idChapter: 5,
	idManga: 9,
	idMangaConnector: 3,
	idChapterPlugin: 'x/84',
	idPlugin: 'blitztoons',
	title: 'M',
	volume: '84.0000',
};
const params = { manga: 'M', chapter: '84.0000', pages: ['a'], idChapter: 5 };
const blankError = new BlankChapterError({
	manga: 'M',
	chapter: '84.0000',
	totalPages: 5,
	blankPages: 5,
});

function build(options) {
	const deps = new FakeChapterDownloadDeps({ chapter, ...options });
	return { deps, service: createChapterDownload(deps.asDeps()) };
}

describe('ChapterDownload.downloadOrBlock', () => {
	test('a good chapter is downloaded and not blocked', async () => {
		const { deps, service } = build();

		await service.downloadOrBlock(params);

		expect(deps.downloads).toEqual([params]);
		expect(deps.blocked).toEqual([]);
		expect(deps.log.warnings).toEqual([]);
	});

	test('a blank chapter is blocked at its source and logged', async () => {
		const { deps, service } = build({ downloadError: blankError });

		await expect(service.downloadOrBlock(params)).rejects.toBe(blankError);

		expect(deps.blocked).toEqual([
			{
				idManga: 9,
				idChapter: 5,
				reason: 'capítulo vazio: 5 de 5 páginas vazias',
			},
		]);
		expect(deps.log.warnings).toEqual([
			{
				event: 'chapter_blank_rejected',
				idManga: 9,
				idChapter: 5,
				title: 'M',
				volume: '84.0000',
				idMangaConnector: 3,
				idPlugin: 'blitztoons',
				totalPages: 5,
				blankPages: 5,
			},
		]);
	});

	test('a blank chapter without a row is only logged', async () => {
		const { deps, service } = build({
			chapter: null,
			downloadError: blankError,
		});

		await expect(
			service.downloadOrBlock({ ...params, idChapter: undefined }),
		).rejects.toBe(blankError);

		expect(deps.blocked).toEqual([]);
		expect(deps.log.warnings).toEqual([
			{
				event: 'chapter_blank_rejected',
				title: 'M',
				volume: '84.0000',
				totalPages: 5,
				blankPages: 5,
			},
		]);
	});

	test('a failed block surfaces its own error, so the job is retried', async () => {
		const { service } = build({
			downloadError: blankError,
			blockError: new Error('db gone'),
		});

		await expect(service.downloadOrBlock(params)).rejects.toThrow('db gone');
	});

	test('other download errors pass through without blocking', async () => {
		const { deps, service } = build({ downloadError: new Error('timeout') });

		await expect(service.downloadOrBlock(params)).rejects.toThrow('timeout');
		expect(deps.blocked).toEqual([]);
	});
});
