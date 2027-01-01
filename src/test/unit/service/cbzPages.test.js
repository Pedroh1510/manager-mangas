import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import AdmZip from 'adm-zip';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { countCbzPages, listCbzFiles } from '../../../service/cbzPages.js';

const TRANSPARENT_CBZ = fileURLToPath(
	new URL('../../fixtures/blankChapter/all-transparent.cbz', import.meta.url),
);

const blankPage = () =>
	sharp({ create: { width: 8, height: 8, channels: 3, background: '#000' } })
		.webp()
		.toBuffer();
const artPage = () =>
	sharp(Buffer.from([0, 255, 128, 9]), {
		raw: { width: 2, height: 2, channels: 1 },
	})
		.png()
		.toBuffer();

let root;
beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), 'cbz-pages-'));
});
afterEach(() => rm(root, { recursive: true, force: true }));

async function writeCbz(name, pages) {
	const zip = new AdmZip();
	pages.forEach((page, index) => {
		zip.addFile(`${index + 1}.webp`, page);
	});
	const path = join(root, name);
	await writeFile(path, zip.toBuffer());
	return path;
}

describe('countCbzPages', () => {
	test('counts every transparent page of the real BlitzToons chapter', async () => {
		expect(await countCbzPages(TRANSPARENT_CBZ)).toEqual({
			totalPages: 5,
			blankPages: 5,
		});
	});

	test('counts mixed pages exactly when the chapter is blank', async () => {
		const [blank, art] = [await blankPage(), await artPage()];
		const path = await writeCbz('1.cbz', [art, blank, blank, blank]);

		expect(await countCbzPages(path)).toEqual({ totalPages: 4, blankPages: 3 });
	});

	test('ignores entries that are not images', async () => {
		const zip = new AdmZip();
		zip.addFile('ComicInfo.xml', Buffer.from('<x/>'));
		zip.addFile('1.webp', await blankPage());
		const path = join(root, '2.cbz');
		await writeFile(path, zip.toBuffer());

		expect(await countCbzPages(path)).toEqual({ totalPages: 1, blankPages: 1 });
	});

	test('counts saved HTML error pages as blank pages', async () => {
		const html = Buffer.from('<!DOCTYPE html><html></html>');
		const path = await writeCbz('4.cbz', [html, html, await artPage()]);

		expect(await countCbzPages(path)).toEqual({ totalPages: 3, blankPages: 2 });
	});

	test('stops when the signal is aborted', async () => {
		const path = await writeCbz('5.cbz', [await artPage()]);
		const signal = AbortSignal.abort(new Error('tempo esgotado'));

		await expect(countCbzPages(path, { signal })).rejects.toThrow(
			'tempo esgotado',
		);
	});

	test('rejects a file that is not a zip', async () => {
		const path = join(root, '3.cbz');
		await writeFile(path, '');

		await expect(countCbzPages(path)).rejects.toThrow();
	});
});

describe('listCbzFiles', () => {
	test('walks nested folders and keeps only .cbz, sorted', async () => {
		await mkdir(join(root, 'Fate', 'Zero'), { recursive: true });
		await writeFile(join(root, 'Fate', 'Zero', '2.0000.cbz'), '');
		await writeFile(join(root, 'Fate', '1.0000.cbz'), '');
		await writeFile(join(root, 'Fate', '1.0000.cbz.replacing-u1'), '');

		expect(await listCbzFiles(root)).toEqual([
			join(root, 'Fate', '1.0000.cbz'),
			join(root, 'Fate', 'Zero', '2.0000.cbz'),
		]);
	});
});
