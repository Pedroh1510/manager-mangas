import { readFileSync } from 'node:fs';
import AdmZip from 'adm-zip';
import sharp from 'sharp';
import { afterEach, describe, expect, test, vi } from 'vitest';
import logger from '../../../infra/logger.js';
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

// Same shape as a long manhwa strip, where the thumbnail shrinks the most.
function tallStrip(overlay) {
	return sharp({
		create: { width: 800, height: 6000, channels: 3, background: '#fff' },
	})
		.composite([{ input: overlay, left: 300, top: 3001 }])
		.png()
		.toBuffer();
}

describe('isBlankPage', () => {
	afterEach(() => vi.restoreAllMocks());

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

	test('a page with content is settled by its thumbnail, without full stats', async () => {
		const fullStats = vi.spyOn(sharp.prototype, 'stats');
		const panel = { ...dot.create, width: 200, height: 200 };
		const page = await tallStrip({ create: { ...panel, background: '#000' } });

		expect(await isBlankPage(page)).toBe(false);
		expect(fullStats).not.toHaveBeenCalled();
	});

	test('a short credit line on a tall page is content', async () => {
		const credit = Buffer.from(
			'<svg width="120" height="16"><text y="12" font-size="12" fill="#999">scan: grupo</text></svg>',
		);

		expect(await isBlankPage(await tallStrip(credit))).toBe(false);
	});

	// Limit of the thumbnail: one near-white pixel averages away in it. A
	// uniform thumbnail is therefore only a suspicion, confirmed at full size.
	test('a detail that vanishes in the thumbnail still counts as content', async () => {
		const faintDot = { create: { ...dot.create, background: '#fefefe' } };

		expect(await isBlankPage(await tallStrip(faintDot))).toBe(false);
	});

	test.each([
		['doctype', '<!DOCTYPE html><html><body>502</body></html>'],
		['html tag', '<html><head></html>'],
		['leading spaces', ' \r\n\t<html>'],
		['BOM', '\uFEFF<!doctype html>'],
	])('an HTML error page (%s) is an invalid page', async (_, html) => {
		const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});

		expect(await isBlankPage(Buffer.from(html))).toBe(true);
		expect(warn).toHaveBeenCalledExactlyOnceWith({
			event: 'page_not_image',
			bytes: Buffer.byteLength(html),
			startsWith: html.trim().slice(0, 40),
		});
	});

	test('an aborted check rejects with the abort reason', async () => {
		const page = await solid('#000').png().toBuffer();
		const signal = AbortSignal.abort(new Error('tempo esgotado'));

		await expect(isBlankPage(page, { signal })).rejects.toThrow(
			'tempo esgotado',
		);
	});
});
