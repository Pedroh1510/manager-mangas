// One-off cleanup of blank chapters saved before the download refused them:
// same rule (isBlankChapter) and same block service as a new download.
import { resolve } from 'node:path';
import ChaptersRepository from '../repository/chapters.js';
import { blankChapterReason, isBlankChapter } from './blankChapter.js';
import { countCbzPages, listCbzFiles } from './cbzPages.js';
import ChapterFixes from './chapterFixes.js';
import Download from './download.js';
import { runWithFileDeadline } from './fileDeadline.js';

// A long manhwa chapter takes a few seconds. On timeout its queued pages are
// dropped, but pages already inside sharp run to the end. They keep their slots
// in the image limiter, so abandoned work never exceeds that cap; the next file
// waits for a free slot, and that wait (about one page) counts in its own limit.
const FILE_TIMEOUT_MS = 60_000;

/**
 * @example const sweep = createBlankChapterSweep(deps); await sweep({ shouldApply: false })
 * @param {{ listCbzFiles: Function, listChapters: Function, chapterPath: Function, countPages: Function, blockChapter: Function, fileTimeoutMs?: number }} deps
 */
export function createBlankChapterSweep(deps) {
	const { fileTimeoutMs = FILE_TIMEOUT_MS } = deps;

	// A title the API would refuse has no file inside downloads/ to match.
	function pathOrNull(chapter, volume) {
		try {
			return deps.chapterPath({ title: chapter.title, volume });
		} catch {
			return null;
		}
	}

	// Older downloads are named "<Number(volume)>.cbz" (Download.deleteChapterFile).
	// They stand for the chapter only when the current name is absent: blocking
	// deletes both files, so a stale copy must not take the live one with it.
	function findLiveFile(chapter, files) {
		const current = pathOrNull(chapter, chapter.volume);
		if (files.has(current)) return current;
		return pathOrNull(chapter, Number(chapter.volume));
	}

	async function indexChaptersByFile(files) {
		const known = new Set(files);
		const chapters = await deps.listChapters();
		return new Map(
			chapters.map((chapter) => [findLiveFile(chapter, known), chapter]),
		);
	}

	async function inspect(path) {
		try {
			const counts = await runWithFileDeadline({
				path,
				timeoutMs: fileTimeoutMs,
				readFile: (signal) => deps.countPages(path, { signal }),
			});
			return { path, ...counts };
		} catch (error) {
			return { path, error: error.message };
		}
	}

	async function settle(file, chapter, shouldApply) {
		if (!chapter) return { ...file, chapter: null, status: 'orphan' };
		if (!shouldApply) return { ...file, chapter, status: 'found' };
		const { idManga, idChapter } = chapter;
		try {
			const reason = blankChapterReason(file);
			await deps.blockChapter({ idManga, idChapter, reason });
			return { ...file, chapter, status: 'blocked' };
		} catch (error) {
			return { ...file, chapter, status: 'failed', error: error.message };
		}
	}

	// null for a good file: only blank and unreadable ones are findings.
	async function findProblem(path, chapter, shouldApply) {
		const file = await inspect(path);
		if (file.error) return { ...file, chapter, status: 'unreadable' };
		if (!isBlankChapter(file)) return null;
		return settle(file, chapter, shouldApply);
	}

	/**
	 * Checks every .cbz on disk. Without `shouldApply` nothing changes; with it
	 * each blank chapter that has a row is blocked at its source. `onFinding`
	 * gets each blank or unreadable file right away, so an interrupted sweep
	 * still leaves its partial result.
	 * @example await sweep({ shouldApply: true, onFinding: (finding) => {}, onProgress: (done, total) => {} })
	 * @returns {Promise<{ scanned: number, blank: object[], unreadable: object[] }>}
	 */
	return async function sweep({
		shouldApply,
		onFinding = () => {},
		onProgress = () => {},
	}) {
		const files = await deps.listCbzFiles();
		const chapterByFile = await indexChaptersByFile(files);
		const findings = [];
		for (const [index, path] of files.entries()) {
			const chapter = chapterByFile.get(path) ?? null;
			const finding = await findProblem(path, chapter, shouldApply);
			if (finding) {
				findings.push(finding);
				onFinding(finding);
			}
			onProgress(index + 1, files.length);
		}
		const isUnreadable = ({ status }) => status === 'unreadable';
		return {
			scanned: files.length,
			blank: findings.filter((finding) => !isUnreadable(finding)),
			unreadable: findings.filter(isUnreadable),
		};
	};
}

const sweepBlankChapters = createBlankChapterSweep({
	listCbzFiles: () => listCbzFiles(resolve('downloads')),
	listChapters: () => ChaptersRepository.listAllChapters(),
	chapterPath: (params) => Download.getPathMangaAndChapter(params).chapterPath,
	countPages: countCbzPages,
	blockChapter: (params) => ChapterFixes.blockChapter(params),
});
export default sweepBlankChapters;
