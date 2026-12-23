/**
 * Deps of createBlankChapterSweep. `files` maps a .cbz path to its counts, or
 * to an Error when it cannot be read; `chapters` are the database rows.
 * @example new FakeSweepDeps({ files: { '/d/M/84.0000.cbz': { totalPages: 5, blankPages: 5 } }, chapters })
 */
export default class FakeSweepDeps {
	blocked = [];

	constructor({ files = {}, chapters = [], blockErrors = {} } = {}) {
		this.files = files;
		this.chapters = chapters;
		this.blockErrors = blockErrors;
	}

	asDeps() {
		return {
			listCbzFiles: async () => Object.keys(this.files),
			listChapters: async () => this.chapters,
			chapterPath: ({ title, volume }) => {
				if (title.includes('..')) throw new Error(`Path "${title}" escapes`);
				return `/d/${title}/${volume}.cbz`;
			},
			countPages: async (path) => {
				if (this.files[path] instanceof Error) throw this.files[path];
				return this.files[path];
			},
			blockChapter: async (params) => {
				const error = this.blockErrors[params.idChapter];
				if (error) throw error;
				this.blocked.push(params);
			},
		};
	}
}
