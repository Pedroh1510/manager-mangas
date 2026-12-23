import { readFileSync } from 'node:fs';
import AdmZip from 'adm-zip';
import sharp from 'sharp';
import { describe, expect, test } from 'vitest';
import { isBlankPage } from '../../../service/imageProcessor.js';

const CBZ = new URL(
	'../../fixtures/blankChapter/all-transparent.cbz',
	import.meta.url,
);

function solid(background, channels = 3) {
	return sharp({ create: { width: 40, height: 60, channels, background } });
}

const dot = {
	create: { width: 1, height: 1, channels: 3, background: '#fff' },
};

describe('isBlankPage', () => {
	test('every transparent page BlitzToons produced is blank', async () => {
		const pages = new AdmZip(readFileSync(CBZ)).getEntries();

		const verdicts = await Promise.all(
			pages.map((page) => isBlankPage(page.getData())),
		);

		expect(verdicts).toEqual([true, true, true, true, true]);
	});

	test.each(['jpeg', 'png', 'webp', 'avif'])(
		'a one-color %s page is blank',
		async (format) => {
			const page = await solid('#c83214').toFormat(format).toBuffer();

			expect(await isBlankPage(page)).toBe(true);
		},
	);

	test('a transparent page is blank even when hidden pixels vary', async () => {
		const raw = Buffer.alloc(4 * 4 * 4);
		for (let pixel = 0; pixel < 16; pixel++) raw[pixel * 4] = pixel * 10;
		const page = await sharp(raw, { raw: { width: 4, height: 4, channels: 4 } })
			.png()
			.toBuffer();

		expect(await isBlankPage(page)).toBe(true);
	});

	test('a single different pixel makes the page not blank', async () => {
		const page = await solid('#000')
			.composite([{ input: dot, left: 5, top: 5 }])
			.png()
			.toBuffer();

		expect(await isBlankPage(page)).toBe(false);
	});

	test('bytes that cannot be decoded are not judged blank', async () => {
		expect(await isBlankPage(Buffer.from('not an image'))).toBe(false);
	});
});
