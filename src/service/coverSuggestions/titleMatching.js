import { NO_COVER_REFERENCE } from './coverReference.js';
import { gramSimilarity, normalizeTitle, trigrams } from './titleSimilarity.js';

// A shorter title matches too many works to open a suggestion on its own
// (alt-titles AC 29).
const MIN_ENTRY_WORDS = 2;
const MIN_ENTRY_CHARS = 6;

function isLongTitle(title) {
	const normalized = normalizeTitle(title);
	return (
		normalized.length >= MIN_ENTRY_CHARS &&
		normalized.split(' ').length >= MIN_ENTRY_WORDS
	);
}

/**
 * Title forms compared by trigram: the original text, its set once, and
 * whether the title is long enough to open a title-only suggestion.
 * @example toTitleForms(['Upando Sozinho']) // [{ title: 'Upando Sozinho', grams: Set {...}, long: true }]
 * @param {string[]} titles
 * @returns {{title: string, grams: Set<string>, long: boolean}[]}
 */
export function toTitleForms(titles) {
	return titles
		.filter(Boolean)
		.map((title) => ({
			title,
			grams: trigrams(title),
			long: isLongTitle(title),
		}));
}

/**
 * Catalog items with their title forms, built once per catalog.
 * @example buildTitleIndex([{ id: 'a', title: 'A', altTitles: ['B'] }]) // [{ idMangaPlugin: 'a', title: 'A', forms: [...] }]
 */
export function buildTitleIndex(catalog) {
	return catalog.map((item) => ({
		idMangaPlugin: String(item.id),
		title: item.title,
		forms: toTitleForms([item.title, ...(item.altTitles ?? [])]),
	}));
}

// Titles that share nothing have no winning pair.
export const NO_TITLE_MATCH = Object.freeze({
	titleSimilarity: 0,
	referenceTitle: null,
	matchedTitle: null,
});

/**
 * Best trigram similarity between any of `candidate` and `references`, with
 * the original text of the pair that gave it (the first one on a tie);
 * `longOnly` skips every pair with a short side.
 * @example bestTitleMatch(toTitleForms(['a B']), toTitleForms(['A b'])) // { titleSimilarity: 1, referenceTitle: 'A b', matchedTitle: 'a B' }
 */
export function bestTitleMatch(candidate, references, longOnly = false) {
	let best = NO_TITLE_MATCH;
	for (const item of candidate) {
		for (const reference of references) {
			if (longOnly && !(item.long && reference.long)) continue;
			const titleSimilarity = gramSimilarity(item.grams, reference.grams);
			if (titleSimilarity <= best.titleSimilarity) continue;
			best = {
				titleSimilarity,
				referenceTitle: reference.title,
				matchedTitle: item.title,
			};
		}
	}
	return best;
}

function toTitleSuggestion(idPlugin, entry, titleMatch) {
	return {
		idPlugin,
		idMangaPlugin: entry.idMangaPlugin,
		titlePlugin: entry.title,
		dSimilarity: null,
		pSimilarity: null,
		...titleMatch,
		...NO_COVER_REFERENCE,
		score: null,
		band: 'possible',
		origin: 'title',
		conflict: false,
	};
}

/**
 * The top `titleTopN` catalog items whose long titles reach `titleEntry`,
 * skipping cover candidates and items linked to any manga (alt-titles AC 28-30).
 * @example selectTitleSuggestions({ idPlugin, index, references, skipIds, config }) // [{ origin: 'title', ... }]
 */
export function selectTitleSuggestions({
	idPlugin,
	index,
	references,
	skipIds,
	config,
}) {
	return index
		.filter((entry) => !skipIds.has(entry.idMangaPlugin))
		.map((entry) => ({
			entry,
			match: bestTitleMatch(entry.forms, references, true),
		}))
		.filter(({ match }) => match.titleSimilarity >= config.titleEntry)
		.toSorted((a, b) => b.match.titleSimilarity - a.match.titleSimilarity)
		.slice(0, config.titleTopN)
		.map(({ entry, match }) => toTitleSuggestion(idPlugin, entry, match));
}
