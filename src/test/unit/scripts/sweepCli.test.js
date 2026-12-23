import { describe, expect, test } from 'vitest';
import {
	formatSweepReport,
	parseSweepArgs,
} from '../../../scripts/sweepCli.js';

describe('parseSweepArgs', () => {
	test('reports only, unless --apply is given', () => {
		expect(parseSweepArgs([])).toEqual({ shouldApply: false });
		expect(parseSweepArgs(['--apply'])).toEqual({ shouldApply: true });
	});

	test('rejects an unknown argument instead of ignoring it', () => {
		expect(() => parseSweepArgs(['--aply'])).toThrow(/"--aply".*--apply/);
	});
});

describe('formatSweepReport', () => {
	const chapter = {
		idChapter: 1,
		idManga: 9,
		idMangaConnector: 3,
		idPlugin: 'blitztoons',
		title: 'M',
		volume: '84.0000',
	};
	const counts = { totalPages: 5, blankPages: 5 };

	test('lists manga, volume, ids, link and page counts', () => {
		const report = formatSweepReport({
			scanned: 2,
			blank: [
				{ path: '/d/M/84.0000.cbz', ...counts, chapter, status: 'found' },
			],
			unreadable: [],
		});

		expect(report).toContain(
			'[found] M | vol 84.0000 | idManga 9 | idChapter 1 | link 3 (blitztoons) | 5/5 páginas vazias',
		);
		expect(report).toContain('Arquivos lidos: 2');
		expect(report).toContain('Capítulos vazios: 1');
	});

	test('shows orphans, failures and unreadable files', () => {
		const report = formatSweepReport({
			scanned: 3,
			blank: [
				{ path: '/d/X/1.cbz', ...counts, chapter: null, status: 'orphan' },
				{
					path: '/d/M/84.cbz',
					...counts,
					chapter,
					status: 'failed',
					error: 'db gone',
				},
			],
			unreadable: [{ path: '/d/M/3.cbz', error: 'bad zip' }],
		});

		expect(report).toContain('[orphan] /d/X/1.cbz | sem registro no banco');
		expect(report).toContain('erro: db gone');
		expect(report).toContain('[unreadable] /d/M/3.cbz | bad zip');
	});
});
