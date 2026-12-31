import { similarity } from './hashing.js';

/** Reference fields of a suggestion that no cover opened. */
export const NO_COVER_REFERENCE = Object.freeze({
	coverReferenceType: null,
	coverReferenceIdPlugin: null,
	coverReferenceIdMangaPlugin: null,
});

const itemKey = ({ idPlugin, idMangaPlugin }) =>
	`${idPlugin.toLowerCase()}\u0000${idMangaPlugin}`;

/**
 * Hashed covers of the manga's links, in link order: the index returns its
 * rows in any order and may spell `idPlugin` with another case.
 * @example linkReferences([{ idPlugin: 'mangeek', idMangaPlugin: '1' }], [{ idPlugin: 'mangeek', idMangaPlugin: '1', dHash: 1n, pHash: 2n }])
 */
export function linkReferences(links, hashedItems) {
	const hashedByItem = new Map(
		hashedItems.map((item) => [itemKey(item), item]),
	);
	return links.flatMap((link) => {
		const hashed = hashedByItem.get(itemKey(link));
		if (!hashed) return [];
		return {
			dHash: hashed.dHash,
			pHash: hashed.pHash,
			source: {
				coverReferenceType: 'link',
				coverReferenceIdPlugin: link.idPlugin,
				coverReferenceIdMangaPlugin: link.idMangaPlugin,
			},
		};
	});
}

/**
 * The manga's own cover as the reference, used when no link cover is hashed.
 * @example mangaCoverReference({ dHash: 1n, pHash: 2n }).source.coverReferenceType // 'manga'
 */
export function mangaCoverReference({ dHash, pHash }) {
	return {
		dHash,
		pHash,
		source: { ...NO_COVER_REFERENCE, coverReferenceType: 'manga' },
	};
}

/**
 * Source of the reference most similar to `item` by the better of its two
 * hashes; the first one on a tie.
 * @example bestCoverReference(references, { dHash: 1n, pHash: 2n }) // { coverReferenceType: 'link', ... }
 */
export function bestCoverReference(references, item) {
	const scored = references.map(({ dHash, pHash, source }) => ({
		source,
		score: Math.max(
			similarity(dHash, item.dHash),
			similarity(pHash, item.pHash),
		),
	}));
	return scored.reduce((best, next) => (next.score > best.score ? next : best))
		.source;
}
