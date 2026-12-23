import FakeLogger from './FakeLogger.js';

/**
 * Records calls made by createChapterDownload. Knobs: `chapter` (row found by
 * id), `downloadError`, `blockError`.
 * @example const deps = new FakeChapterDownloadDeps({ chapter }); createChapterDownload(deps.asDeps())
 */
export default class FakeChapterDownloadDeps {
	downloads = [];
	blocked = [];
	log = new FakeLogger();

	constructor({ chapter = null, downloadError, blockError } = {}) {
		this.chapter = chapter;
		this.downloadError = downloadError;
		this.blockError = blockError;
	}

	asDeps() {
		return {
			downloadMangas: async (params) => {
				this.downloads.push(params);
				if (this.downloadError) throw this.downloadError;
			},
			findChapter: async () => this.chapter,
			blockChapter: async (params) => {
				if (this.blockError) throw this.blockError;
				this.blocked.push(params);
			},
			log: this.log,
		};
	}
}
