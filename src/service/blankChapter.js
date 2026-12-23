// "Capítulo vazio" (GLOSSARY): more than half of the downloaded pages are
// blank. Up to half is fine: manhwa use one-color pages on purpose.
import { BadGatewayError } from '../infra/errors.js';

const BLANK_CHAPTER_THRESHOLD = 0.5;

/**
 * @example isBlankChapter({ totalPages: 5, blankPages: 3 }) // true
 * @param {{ totalPages: number, blankPages: number }} counts
 * @returns {boolean}
 */
export function isBlankChapter({ totalPages, blankPages }) {
	return blankPages > totalPages * BLANK_CHAPTER_THRESHOLD;
}

/**
 * Raised when a source served a blank chapter (BlitzToons swapped its pages
 * for empty SVG placeholders in 2026-11). Retrying cannot help, so callers
 * block the chapter at its source.
 */
export class BlankChapterError extends BadGatewayError {
	constructor({ manga, chapter, totalPages, blankPages }) {
		super({
			message: `Capítulo vazio: "${manga}" cap. ${chapter} tem ${blankPages} de ${totalPages} páginas vazias, esperado no máximo ${BLANK_CHAPTER_THRESHOLD * 100}%`,
			action: 'Escolha outra fonte',
		});
		this.name = 'BlankChapterError';
		this.totalPages = totalPages;
		this.blankPages = blankPages;
	}
}

/**
 * @example assertNotBlankChapter({ manga: 'M', chapter: 1, totalPages: 5, blankPages: 0 })
 * @param {{ manga: string, chapter: string|number, totalPages: number, blankPages: number }} input
 * @returns {void}
 */
export function assertNotBlankChapter(input) {
	if (isBlankChapter(input)) throw new BlankChapterError(input);
}

/**
 * Reason stored with the block, shown in the admin list.
 * @example blankChapterReason({ totalPages: 5, blankPages: 5 }) // 'capítulo vazio: 5 de 5 páginas vazias'
 * @param {{ totalPages: number, blankPages: number }} counts
 * @returns {string}
 */
export function blankChapterReason({ totalPages, blankPages }) {
	return `capítulo vazio: ${blankPages} de ${totalPages} páginas vazias`;
}

/**
 * Structured warning for a chapter refused as blank. `origin` identifies the
 * chapter and the link it came from.
 * @example log.warn(blankChapterRejected({ idManga: 9, title: 'M', volume: '84' }, error))
 * @param {object} origin
 * @param {{ totalPages: number, blankPages: number }} counts
 * @returns {object}
 */
export function blankChapterRejected(origin, { totalPages, blankPages }) {
	return { event: 'chapter_blank_rejected', ...origin, totalPages, blankPages };
}
