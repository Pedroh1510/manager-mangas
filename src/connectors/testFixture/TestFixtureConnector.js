import Connector from '../Connector.js';

// Manga '3' lists 170, 171 and 177: 172-176 are missing, which the gap rule
// must hold back once 170/171 are stored.
const GAP_CHAPTERS = [170, 171, 177].map((volume) => ({
	id: `ch-${volume}`,
	title: `Capítulo ${volume}`,
	language: 'pt',
}));

// idMangaPlugin is UNIQUE per plugin, so tests needing 375/376 link a fresh id.
const BLACK_CLOVER_IDS = new Set(['1', '4', '5', '10', '15']);

// Manga '16' lists chapters whose page is an inline PNG, so a source
// replacement can download for real without any network host.
const INLINE_PAGE_MANGA_ID = '16';
const INLINE_PAGE_PREFIX = 'ok-';
// Two pixels, two colors: a one-color page would count as "Página vazia".
const INLINE_PNG =
	'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAD0lEQVQImWNgYGD4//8/AAYBAv6ATY1vAAAAAElFTkSuQmCC';
// Chapters whose only page is one color, to exercise the blank chapter block.
const BLANK_PAGE_PREFIX = 'blank-';
const BLANK_PNG =
	'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

export default class TestFixtureConnector extends Connector {
	constructor() {
		super({
			id: 'test-fixture',
			label: 'Test Fixture',
			tags: ['test'],
			url: 'http://test-fixture.invalid',
		});
	}

	async _getMangas() {
		return [{ id: '1', title: 'Black Clover' }];
	}

	async _getChapters(manga) {
		if (manga.id === '3') return GAP_CHAPTERS;
		if (manga.id === INLINE_PAGE_MANGA_ID) {
			return [{ id: 'ok-376', title: 'Capítulo 376', language: 'pt' }];
		}
		if (!BLACK_CLOVER_IDS.has(manga.id)) return [];
		return [
			{ id: 'ch-376', title: 'Capítulo 376', language: 'pt' },
			{ id: 'ch-375', title: 'Capítulo 375', language: 'pt' },
		];
	}

	async _getPages(chapter) {
		if (chapter.id.startsWith(INLINE_PAGE_PREFIX)) return [INLINE_PNG];
		if (chapter.id.startsWith(BLANK_PAGE_PREFIX)) return [BLANK_PNG];
		return [`http://test-fixture.invalid/${chapter.id}/1.jpg`];
	}
}
