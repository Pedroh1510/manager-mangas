import logger from '../infra/logger.js';
import ChaptersRepository from '../repository/chapters.js';
import {
	BlankChapterError,
	blankChapterReason,
	blankChapterRejected,
} from './blankChapter.js';
import ChapterFixes from './chapterFixes.js';
import MangaService from './manga.js';

/**
 * Downloads a chapter and, when the source served a blank one, blocks it at
 * its source through the same service as the admin block.
 * @example const service = createChapterDownload({ downloadMangas, findChapter, blockChapter, log })
 * @param {{ downloadMangas: Function, findChapter: Function, blockChapter: Function, log: object }} deps
 */
export function createChapterDownload({
	downloadMangas,
	findChapter,
	blockChapter,
	log,
}) {
	async function rejectBlankChapter({ manga, chapter, idChapter }, error) {
		const row = idChapter ? await findChapter({ idChapter }) : null;
		if (!row) {
			// Ad hoc download: nothing registered, so there is no link to block.
			const origin = { title: manga, volume: chapter };
			log.warn(blankChapterRejected(origin, error));
			return;
		}
		const { idManga, title, volume, idMangaConnector, idPlugin } = row;
		const ids = { idManga, idChapter: row.idChapter };
		await blockChapter({ ...ids, reason: blankChapterReason(error) });
		const origin = { ...ids, title, volume, idMangaConnector, idPlugin };
		log.warn(blankChapterRejected(origin, error));
	}

	/**
	 * Rethrows BlankChapterError after blocking, so each caller decides how to
	 * end; a failure of the block itself is thrown instead.
	 * @example await downloadOrBlock({ manga: 'M', chapter: '84.0000', pages, idChapter: 5 })
	 * @returns {Promise<void>}
	 */
	async function downloadOrBlock(params) {
		try {
			await downloadMangas(params);
		} catch (error) {
			if (error instanceof BlankChapterError) {
				await rejectBlankChapter(params, error);
			}
			throw error;
		}
	}

	return { downloadOrBlock };
}

// Arrow wrappers: these services import each other in a cycle through the
// download queue, so they must only be read at call time.
const ChapterDownload = createChapterDownload({
	downloadMangas: (params) => MangaService.downloadMangas(params),
	findChapter: (params) => ChaptersRepository.findChapterById(params),
	blockChapter: (params) => ChapterFixes.blockChapter(params),
	log: logger,
});
export default ChapterDownload;
