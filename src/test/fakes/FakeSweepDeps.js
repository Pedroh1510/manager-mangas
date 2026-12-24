/**
 * Deps of createBlankChapterSweep. `files` maps a .cbz path to its counts, or
 * to an Error when it cannot be read, or to 'hang' for a read that never ends
 * (its abort signal lands in `signals`); `chapters` are the database rows.
 * @example new FakeSweepDeps({ files: { '/d/M/84.0000.cbz': { totalPages: 5, blankPages: 5 } }, chapters })
 */
export default class FakeSweepDeps {
	blocked = [];
	signals = {};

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
			countPages: async (path, { signal }) => {
				this.signals[path] = signal;
				if (this.files[path] === 'hang') return new Promise(() => {});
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
