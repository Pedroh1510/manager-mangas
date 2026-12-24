import { describe, expect, test } from 'vitest';
import {
	formatFinding,
	formatSweepSummary,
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

describe('formatFinding', () => {
	const chapter = {
		idChapter: 1,
		idManga: 9,
		idMangaConnector: 3,
		idPlugin: 'blitztoons',
		title: 'M',
		volume: '84.0000',
	};
	const blank = { path: '/d/M/84.cbz', totalPages: 5, blankPages: 5 };
	const described =
		'M | vol 84.0000 | idManga 9 | idChapter 1 | link 3 (blitztoons)';

	test('lists manga, volume, ids, link and page counts', () => {
		expect(formatFinding({ ...blank, chapter, status: 'found' })).toBe(
			`[found] ${described} | 5/5 páginas vazias`,
		);
	});

	test('shows the path of an orphan', () => {
		expect(formatFinding({ ...blank, chapter: null, status: 'orphan' })).toBe(
			'[orphan] /d/M/84.cbz | sem registro no banco | 5/5 páginas vazias',
		);
	});

	test('shows why a block failed', () => {
		const failed = { ...blank, chapter, status: 'failed', error: 'db gone' };

		expect(formatFinding(failed)).toBe(
			`[failed] ${described} | 5/5 páginas vazias | erro: db gone`,
		);
	});

	test('an unreadable file has no counts, and a multiline error stays on one line', () => {
		const unreadable = {
			path: '/d/M/84.cbz',
			chapter,
			status: 'unreadable',
			error: 'bad\nzip',
		};

		expect(formatFinding(unreadable)).toBe(
			`[unreadable] ${described} | ?/? páginas vazias | erro: bad zip`,
		);
	});
});

describe('formatSweepSummary', () => {
	test('totals the files read, blank and unreadable', () => {
		expect(
			formatSweepSummary({ scanned: 3, blank: [{}, {}], unreadable: [{}] }),
		).toBe('Arquivos lidos: 3\nCapítulos vazios: 2\nArquivos ilegíveis: 1');
	});
});
