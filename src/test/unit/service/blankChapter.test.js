import { describe, expect, test } from 'vitest';
import {
	BlankChapterError,
	assertNotBlankChapter,
	isBlankChapter,
} from '../../../service/blankChapter.js';

describe('isBlankChapter', () => {
	test.each([
		[{ totalPages: 5, blankPages: 5 }, true],
		[{ totalPages: 5, blankPages: 3 }, true],
		[{ totalPages: 4, blankPages: 2 }, false],
		[{ totalPages: 5, blankPages: 2 }, false],
		[{ totalPages: 1, blankPages: 1 }, true],
		[{ totalPages: 0, blankPages: 0 }, false],
	])('%j -> %s', (counts, expected) => {
		expect(isBlankChapter(counts)).toBe(expected);
	});
});

describe('assertNotBlankChapter', () => {
	test('error carries the counts found and the limit', () => {
		const check = () =>
			assertNotBlankChapter({
				manga: 'M',
				chapter: '84.0000',
				totalPages: 5,
				blankPages: 4,
			});

		expect(check).toThrow(BlankChapterError);
		expect(check).toThrow(
			'Capítulo vazio: "M" cap. 84.0000 tem 4 de 5 páginas vazias, esperado no máximo 50%',
		);
	});

	test('accepts a chapter at the limit', () => {
		expect(() =>
			assertNotBlankChapter({
				manga: 'M',
				chapter: 1,
				totalPages: 2,
				blankPages: 1,
			}),
		).not.toThrow();
	});
});
