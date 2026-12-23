import { describe, expect, test } from 'vitest';
import { createBlankChapterSweep } from '../../../service/blankChapterSweep.js';
import FakeSweepDeps from '../../fakes/FakeSweepDeps.js';

const row = (idChapter, volume, title = 'M') => ({
	idChapter,
	idManga: 9,
	idMangaConnector: 3,
	idPlugin: 'blitztoons',
	title,
	volume,
});
const BLANK = { totalPages: 5, blankPages: 5 };
const GOOD = { totalPages: 5, blankPages: 0 };

function build(options) {
	const deps = new FakeSweepDeps(options);
	return { deps, sweep: createBlankChapterSweep(deps.asDeps()) };
}

describe('blankChapterSweep', () => {
	test('report lists blank chapters with their row and changes nothing', async () => {
		const { deps, sweep } = build({
			files: { '/d/M/84.0000.cbz': BLANK, '/d/M/85.0000.cbz': GOOD },
			chapters: [row(1, '84.0000'), row(2, '85.0000')],
		});

		const result = await sweep({ shouldApply: false });

		expect(result).toEqual({
			scanned: 2,
			blank: [
				{
					path: '/d/M/84.0000.cbz',
					...BLANK,
					chapter: row(1, '84.0000'),
					status: 'found',
				},
			],
			unreadable: [],
		});
		expect(deps.blocked).toEqual([]);
	});

	test('apply blocks each blank chapter with the reason', async () => {
		const { deps, sweep } = build({
			files: { '/d/M/84.0000.cbz': BLANK, '/d/M/85.0000.cbz': GOOD },
			chapters: [row(1, '84.0000'), row(2, '85.0000')],
		});

		const { blank } = await sweep({ shouldApply: true });

		expect(deps.blocked).toEqual([
			{
				idManga: 9,
				idChapter: 1,
				reason: 'capítulo vazio: 5 de 5 páginas vazias',
			},
		]);
		expect(blank[0].status).toBe('blocked');
	});

	test('a failed block is reported and does not stop the others', async () => {
		const { deps, sweep } = build({
			files: { '/d/M/1.0000.cbz': BLANK, '/d/M/2.0000.cbz': BLANK },
			chapters: [row(1, '1.0000'), row(2, '2.0000')],
			blockErrors: { 1: new Error('db gone') },
		});

		const { blank } = await sweep({ shouldApply: true });

		expect(blank.map(({ status }) => status)).toEqual(['failed', 'blocked']);
		expect(blank[0].error).toBe('db gone');
		expect(deps.blocked).toHaveLength(1);
	});

	test('a blank file without a row is reported as orphan and never blocked', async () => {
		const { deps, sweep } = build({ files: { '/d/M/84.0000.cbz': BLANK } });

		const { blank } = await sweep({ shouldApply: true });

		expect(blank[0]).toMatchObject({ chapter: null, status: 'orphan' });
		expect(deps.blocked).toEqual([]);
	});

	test('an unreadable file is listed and the sweep goes on', async () => {
		const { sweep } = build({
			files: {
				'/d/M/1.0000.cbz': new Error('Invalid END header'),
				'/d/M/2.0000.cbz': BLANK,
			},
			chapters: [row(2, '2.0000')],
		});

		const result = await sweep({ shouldApply: false });

		expect(result.unreadable).toEqual([
			{ path: '/d/M/1.0000.cbz', error: 'Invalid END header' },
		]);
		expect(result.blank).toHaveLength(1);
	});

	test('matches the legacy unpadded file name', async () => {
		const { sweep } = build({
			files: { '/d/M/84.cbz': BLANK },
			chapters: [row(1, '84.0000')],
		});

		const { blank } = await sweep({ shouldApply: false });

		expect(blank[0].chapter.idChapter).toBe(1);
	});

	// Blocking deletes both files, so a stale blank copy must not take the
	// good live one with it.
	test('a legacy copy beside the live file is an orphan', async () => {
		const { deps, sweep } = build({
			files: { '/d/M/84.cbz': BLANK, '/d/M/84.0000.cbz': GOOD },
			chapters: [row(1, '84.0000')],
		});

		const { blank } = await sweep({ shouldApply: true });

		expect(blank[0].status).toBe('orphan');
		expect(deps.blocked).toEqual([]);
	});

	test('a title that escapes downloads does not break the sweep', async () => {
		const { sweep } = build({
			files: { '/d/M/84.0000.cbz': BLANK },
			chapters: [row(1, '1.0000', '../x'), row(2, '84.0000')],
		});

		const { blank } = await sweep({ shouldApply: false });

		expect(blank[0].chapter.idChapter).toBe(2);
	});
});
