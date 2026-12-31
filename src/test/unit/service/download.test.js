import { randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import AdmZip from 'adm-zip';
import { afterEach, describe, expect, test, vi } from 'vitest';

const tempZipPath = join(tmpdir(), `download-test-${randomUUID()}.cbz`);

vi.mock('node:fs', async (importOriginal) => {
	const actual = await importOriginal();
	return {
		...actual,
		default: {
			...actual.default,
			createWriteStream: () => actual.createWriteStream(tempZipPath),
		},
		createWriteStream: () => actual.createWriteStream(tempZipPath),
	};
});
vi.mock('node:fs/promises');
vi.mock('../../../service/imageDownloader.js', async (importOriginal) => {
	const actual = await importOriginal();
	return {
		...actual,
		downloadImage: vi.fn(async ({ url }) => Buffer.from(`bytes:${url}`)),
	};
});
vi.mock('../../../service/imageProcessor.js', () => ({
	convertImage: vi.fn(async (buffer) => ({
		imageFormatted: buffer,
		type: 'webp',
	})),
	isBlankPage: vi.fn(async (buffer) => buffer.toString().includes('blank')),
}));

const fsPromises = await import('node:fs/promises');
const Download = (await import('../../../service/download.js')).default;
const { downloadImage, PageNotFoundError } = await import(
	'../../../service/imageDownloader.js'
);
const { convertImage, isBlankPage } = await import(
	'../../../service/imageProcessor.js'
);
const { PlaceholderChapterError } = await import(
	'../../../service/placeholderChapter.js'
);

const { BlankChapterError } = await import('../../../service/blankChapter.js');

describe('Download.downloadChapter', () => {
	afterEach(async () => {
		vi.resetAllMocks();
		vi.restoreAllMocks();
		downloadImage.mockReset();
		convertImage.mockReset();
		convertImage.mockImplementation(async (buffer) => ({
			imageFormatted: buffer,
			type: 'webp',
		}));
		isBlankPage.mockImplementation(async (buffer) =>
			buffer.toString().includes('blank'),
		);
		downloadImage.mockImplementation(async ({ url }) =>
			Buffer.from(`bytes:${url}`),
		);
		rmSync(tempZipPath, { force: true });
	});

	function withFsPromisesReady() {
		fsPromises.mkdir.mockResolvedValue(undefined);
		fsPromises.rm.mockResolvedValue(undefined);
	}

	test('names each page by its position, regardless of completion order', async () => {
		withFsPromisesReady();
		const pages = [
			'https://a.example/1.jpg',
			'https://a.example/2.jpg',
			'https://a.example/3.jpg',
		];
		downloadImage.mockImplementation(async ({ url }) => {
			if (url.endsWith('/1.jpg')) {
				await new Promise((resolvePromise) => setTimeout(resolvePromise, 30));
			}
			return Buffer.from(`bytes:${url}`);
		});

		await Download.downloadChapter({ manga: 'Test Manga', chapter: 1, pages });

		const zip = new AdmZip(tempZipPath);
		const names = zip
			.getEntries()
			.map((entry) => entry.name)
			.sort();
		expect(names).toEqual(['1.webp', '2.webp', '3.webp']);
		expect(zip.getEntry('1.webp').getData().toString()).toBe(
			'bytes:https://a.example/1.jpg',
		);
		expect(zip.getEntry('3.webp').getData().toString()).toBe(
			'bytes:https://a.example/3.jpg',
		);
	});

	test('expands a bundled .zip page into its individual image entries', async () => {
		withFsPromisesReady();
		const bundle = new AdmZip();
		bundle.addFile('01.jpg', Buffer.from('page-one'));
		bundle.addFile('02.jpg', Buffer.from('page-two'));
		downloadImage.mockResolvedValue(bundle.toBuffer());

		await Download.downloadChapter({
			manga: 'Test Manga',
			chapter: 2,
			pages: ['https://a.example/bundle.zip'],
		});

		const zip = new AdmZip(tempZipPath);
		const names = zip
			.getEntries()
			.map((entry) => entry.name)
			.sort();
		expect(names).toEqual(['01.webp', '02.webp']);
		expect(convertImage).toHaveBeenCalledTimes(2);
	});

	test('converts every entry of a six-image bundle once', async () => {
		withFsPromisesReady();
		const bundle = new AdmZip();
		for (let page = 1; page <= 6; page++) {
			bundle.addFile(`0${page}.jpg`, Buffer.from(`page-${page}`));
		}
		downloadImage.mockResolvedValue(bundle.toBuffer());

		await Download.downloadChapter({
			manga: 'Test Manga',
			chapter: 7,
			pages: ['https://a.example/bundle.zip'],
		});

		expect(convertImage).toHaveBeenCalledTimes(6);
		expect(new AdmZip(tempZipPath).getEntries()).toHaveLength(6);
	});

	test('stores entries without compression', async () => {
		withFsPromisesReady();
		downloadImage.mockResolvedValue(Buffer.alloc(4096, 'a'));

		await Download.downloadChapter({
			manga: 'Test Manga',
			chapter: 5,
			pages: ['https://a.example/1.jpg', 'https://a.example/2.jpg'],
		});

		const methods = new AdmZip(tempZipPath)
			.getEntries()
			.map((entry) => entry.header.method);
		expect(methods).toEqual([0, 0]);
	});

	test('keeps at most 4 pages in flight per chapter', async () => {
		withFsPromisesReady();
		let inFlight = 0;
		let maxInFlight = 0;
		downloadImage.mockImplementation(async ({ url }) => {
			inFlight++;
			maxInFlight = Math.max(maxInFlight, inFlight);
			await new Promise((resolvePromise) => setTimeout(resolvePromise, 15));
			return Buffer.from(`bytes:${url}`);
		});
		convertImage.mockImplementation(async (buffer) => {
			await new Promise((resolvePromise) => setTimeout(resolvePromise, 5));
			inFlight--;
			return { imageFormatted: buffer, type: 'webp' };
		});
		// one domain per page so the per-domain cap does not hide the chapter cap
		const pages = Array.from(
			{ length: 12 },
			(_, index) => `https://p${index}.example/${index + 1}.jpg`,
		);

		await Download.downloadChapter({ manga: 'Test Manga', chapter: 6, pages });

		expect(maxInFlight).toBe(4);
		expect(new AdmZip(tempZipPath).getEntries()).toHaveLength(12);
	});

	test('aborts the whole chapter and deletes the partial file when a page 404s', async () => {
		withFsPromisesReady();
		const pages = [
			'https://a.example/1.jpg',
			'https://a.example/missing.jpg',
			'https://a.example/3.jpg',
		];
		downloadImage.mockImplementation(async ({ url }) => {
			if (url.endsWith('missing.jpg')) {
				throw new PageNotFoundError(url);
			}
			await new Promise((resolvePromise) => setTimeout(resolvePromise, 10));
			return Buffer.from(`bytes:${url}`);
		});

		await expect(
			Download.downloadChapter({ manga: 'Test Manga', chapter: 4, pages }),
		).rejects.toThrow(PageNotFoundError);

		expect(fsPromises.rm).toHaveBeenLastCalledWith(
			expect.stringContaining('4.cbz'),
			{ recursive: true },
		);
	});
	test('rejects a chapter whose pages are all the same image and deletes the file', async () => {
		withFsPromisesReady();
		// Mangeek served the leituramanga anti-scraping banner for every page of
		// "Start With 13 Hidden Traits" ch. 54: distinct URLs, identical bytes.
		downloadImage.mockResolvedValue(Buffer.from('placeholder-banner'));
		const pages = [1, 2, 3].map((page) => `https://a.example/${page}.webp`);

		await expect(
			Download.downloadChapter({ manga: 'Test Manga', chapter: 54, pages }),
		).rejects.toThrow(PlaceholderChapterError);

		expect(fsPromises.rm).toHaveBeenLastCalledWith(
			expect.stringContaining('54.cbz'),
			{ recursive: true },
		);
	});

	const pagesNamed = (...names) =>
		names.map((name) => `https://a.example/${name}.webp`);

	test('rejects a chapter with more than half blank pages and deletes the file', async () => {
		withFsPromisesReady();

		const error = await Download.downloadChapter({
			manga: 'Test Manga',
			chapter: 84,
			pages: pagesNamed('blank-1', 'blank-2', '3'),
		}).catch((e) => e);

		expect(error).toBeInstanceOf(BlankChapterError);
		expect(error).toMatchObject({ totalPages: 3, blankPages: 2 });
		expect(fsPromises.rm).toHaveBeenLastCalledWith(
			expect.stringContaining('84.cbz'),
			{ recursive: true },
		);
	});

	test('saves a chapter with exactly half blank pages', async () => {
		withFsPromisesReady();

		await Download.downloadChapter({
			manga: 'Test Manga',
			chapter: 85,
			pages: pagesNamed('blank-1', '2'),
		});

		expect(new AdmZip(tempZipPath).getEntries()).toHaveLength(2);
	});

	test('identical blank pages count as a blank chapter, not a placeholder', async () => {
		withFsPromisesReady();
		downloadImage.mockResolvedValue(Buffer.from('blank'));

		await expect(
			Download.downloadChapter({
				manga: 'Test Manga',
				chapter: 86,
				pages: pagesNamed('1', '2', '3'),
			}),
		).rejects.toThrow(BlankChapterError);
	});

	test('judges the pages inside a zip bundle', async () => {
		withFsPromisesReady();
		const bundle = new AdmZip();
		bundle.addFile('01.jpg', Buffer.from('blank'));
		bundle.addFile('02.jpg', Buffer.from('blank'));
		bundle.addFile('03.jpg', Buffer.from('art'));
		downloadImage.mockResolvedValue(bundle.toBuffer());

		await expect(
			Download.downloadChapter({
				manga: 'Test Manga',
				chapter: 87,
				pages: ['https://a.example/bundle.zip'],
			}),
		).rejects.toMatchObject({ totalPages: 3, blankPages: 2 });
	});

	test('download.downloadChapter writes to targetPath when given', async () => {
		withFsPromisesReady();
		const targetPath = resolve('downloads', 'Test Manga', '9.cbz.replacing');

		await Download.downloadChapter({
			manga: 'Test Manga',
			chapter: 9,
			pages: ['https://a.example/1.jpg'],
			targetPath,
		});

		expect(fsPromises.rm).toHaveBeenCalledWith(targetPath, {
			recursive: true,
		});
		const removedLive = fsPromises.rm.mock.calls.some(([target]) =>
			target.endsWith('/9.cbz'),
		);
		expect(removedLive).toBe(false);
		expect(fsPromises.mkdir).toHaveBeenCalledWith(
			resolve('downloads', 'Test Manga'),
			{
				recursive: true,
			},
		);
	});

	test('download.downloadChapter failure with targetPath removes only the temp file', async () => {
		withFsPromisesReady();
		downloadImage.mockRejectedValue(
			new PageNotFoundError('https://a.example/x.jpg'),
		);
		const targetPath = resolve('downloads', 'Test Manga', '10.cbz.replacing');

		await expect(
			Download.downloadChapter({
				manga: 'Test Manga',
				chapter: 10,
				pages: ['https://a.example/x.jpg'],
				targetPath,
			}),
		).rejects.toThrow(PageNotFoundError);

		expect(fsPromises.rm).toHaveBeenLastCalledWith(targetPath, {
			recursive: true,
		});
	});

	test('rejects a targetPath outside the downloads root', async () => {
		withFsPromisesReady();

		await expect(
			Download.downloadChapter({
				manga: 'Test Manga',
				chapter: 11,
				pages: ['https://a.example/1.jpg'],
				targetPath: '/etc/11.cbz.replacing',
			}),
		).rejects.toThrow(/escapes the downloads root/);
		expect(fsPromises.mkdir).not.toHaveBeenCalled();
	});

	test('rejects a manga title that walks out of the downloads root', async () => {
		withFsPromisesReady();

		await expect(
			Download.downloadChapter({
				manga: '../../etc',
				chapter: 12,
				pages: ['https://a.example/1.jpg'],
			}),
		).rejects.toThrow(/escapes the downloads root/);
		expect(fsPromises.rm).not.toHaveBeenCalled();
	});

	test('accepts a two-page chapter even when both pages are identical', async () => {
		withFsPromisesReady();
		downloadImage.mockResolvedValue(Buffer.from('same'));

		await Download.downloadChapter({
			manga: 'Test Manga',
			chapter: 8,
			pages: ['https://a.example/1.jpg', 'https://a.example/2.jpg'],
		});

		expect(new AdmZip(tempZipPath).getEntries()).toHaveLength(2);
	});
});

describe('Download.deleteChapterFile', () => {
	afterEach(() => {
		vi.resetAllMocks();
		vi.restoreAllMocks();
	});

	test('refuses to delete outside the downloads root', async () => {
		fsPromises.rm.mockResolvedValue(undefined);

		await expect(
			Download.deleteChapterFile({ title: '..', volume: '1.0000' }),
		).rejects.toThrow(/escapes the downloads root/);
		expect(fsPromises.rm).not.toHaveBeenCalled();
	});

	test('keeps titles with dots or slashes inside the root', () => {
		const { mangaPath, chapterPath } = Download.getPathMangaAndChapter({
			title: 'Fate/Zero... Wait',
			volume: '1.0000',
		});

		expect(mangaPath).toBe(resolve('downloads', 'Fate/Zero... Wait'));
		expect(chapterPath).toBe(join(mangaPath, '1.0000.cbz'));
	});

	test('removes both the padded and normalized filename candidates', async () => {
		fsPromises.rm.mockResolvedValue(undefined);

		await Download.deleteChapterFile({
			title: 'Black Clover',
			volume: '1.0000',
		});

		expect(fsPromises.rm).toHaveBeenCalledWith(
			expect.stringContaining('1.0000.cbz'),
			{ force: true },
		);
		expect(fsPromises.rm).toHaveBeenCalledWith(
			expect.stringContaining('/1.cbz'),
			{ force: true },
		);
		expect(fsPromises.rm).toHaveBeenCalledTimes(2);
	});

	test('only calls rm once when the padded and normalized paths are identical', async () => {
		fsPromises.rm.mockResolvedValue(undefined);

		await Download.deleteChapterFile({ title: 'Black Clover', volume: 375.5 });

		expect(fsPromises.rm).toHaveBeenCalledWith(
			expect.stringContaining('375.5.cbz'),
			{ force: true },
		);
		expect(fsPromises.rm).toHaveBeenCalledTimes(1);
	});
});
