import { readdir } from 'node:fs/promises';
import { extname, join } from 'node:path';
import AdmZip from 'adm-zip';
import { isBlankPage } from './imageProcessor.js';

const PAGE_EXTENSIONS = new Set([
	'.webp',
	'.avif',
	'.png',
	'.jpg',
	'.jpeg',
	'.gif',
]);

async function countBlank(entries, signal) {
	const verdicts = await Promise.all(
		entries.map((entry) => isBlankPage(entry.getData(), { signal })),
	);
	return verdicts.filter(Boolean).length;
}

/**
 * Counts the pages of a saved chapter. Reads the first half first: when none
 * of it is blank the chapter cannot be a blank one, so the rest is skipped and
 * `blankPages` is 0. That halves the cost of a sweep over good files.
 * Aborting `signal` rejects and drops the pages not started yet.
 * @example await countCbzPages('/app/downloads/M/84.0000.cbz') // { totalPages: 5, blankPages: 5 }
 * @param {string} path
 * @param {{ signal?: AbortSignal }} [options]
 * @returns {Promise<{ totalPages: number, blankPages: number }>}
 */
export async function countCbzPages(path, { signal } = {}) {
	const pages = new AdmZip(path)
		.getEntries()
		.filter((entry) => PAGE_EXTENSIONS.has(extname(entry.name).toLowerCase()));
	const half = Math.ceil(pages.length / 2);
	const totalPages = pages.length;
	const blankInFirstHalf = await countBlank(pages.slice(0, half), signal);
	if (blankInFirstHalf === 0) return { totalPages, blankPages: 0 };
	const blankInRest = await countBlank(pages.slice(half), signal);
	return { totalPages, blankPages: blankInFirstHalf + blankInRest };
}

/**
 * Every .cbz below `root`, at any depth (a manga title may contain "/").
 * @example await listCbzFiles('/app/downloads') // ['/app/downloads/M/84.0000.cbz']
 * @param {string} root
 * @returns {Promise<string[]>}
 */
export async function listCbzFiles(root) {
	const entries = await readdir(root, { recursive: true });
	return entries
		.filter((entry) => entry.endsWith('.cbz'))
		.map((entry) => join(root, entry))
		.sort();
}
