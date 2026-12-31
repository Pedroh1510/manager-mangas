import { afterEach, describe, expect, test, vi } from 'vitest';

const queueAddMock = vi.fn();
const QueueMock = vi.fn().mockImplementation(function Queue() {
	this.add = queueAddMock;
});
const WorkerMock = vi.fn();

vi.mock('bullmq', async (importOriginal) => ({
	UnrecoverableError: (await importOriginal()).UnrecoverableError,
	Queue: QueueMock,
	Worker: WorkerMock,
}));
vi.mock('../../../../service/chapterDownload.js', () => ({
	default: { downloadOrBlock: vi.fn() },
}));

const { UnrecoverableError } = await import('bullmq');
const { enqueueDownload, processDownloadJob } = await import(
	'../../../../service/queue/downloadQueue.js'
);
const { PageNotFoundError } = await import(
	'../../../../service/imageDownloader.js'
);
const { PlaceholderChapterError } = await import(
	'../../../../service/placeholderChapter.js'
);
const { BlankChapterError } = await import(
	'../../../../service/blankChapter.js'
);
const ChapterDownload = (await import('../../../../service/chapterDownload.js'))
	.default;

describe('processDownloadJob', () => {
	afterEach(() => {
		vi.resetAllMocks();
		vi.restoreAllMocks();
	});

	function fakeJob(data = {}) {
		return { data };
	}

	async function jobError(job) {
		return processDownloadJob(job).then(
			() => undefined,
			(error) => error,
		);
	}

	test('downloads the chapter using the job data', async () => {
		ChapterDownload.downloadOrBlock.mockResolvedValue(undefined);
		const job = fakeJob({
			manga: 'Test Manga',
			chapter: 1,
			pages: ['a'],
			idChapter: 'c1',
		});

		await processDownloadJob(job);

		expect(ChapterDownload.downloadOrBlock).toHaveBeenCalledWith({
			manga: 'Test Manga',
			chapter: 1,
			pages: ['a'],
			idChapter: 'c1',
		});
	});

	test('fails the job for good when a page 404s, so it is not retried', async () => {
		const error = new PageNotFoundError('https://a.example/missing.jpg');
		ChapterDownload.downloadOrBlock.mockRejectedValue(error);
		const job = fakeJob();

		const thrown = await jobError(job);
		expect(thrown).toBeInstanceOf(UnrecoverableError);
		expect(thrown.message).toBe(error.message);
		expect(thrown.cause).toBe(error);
	});

	test('fails the job for good when every page is the same placeholder image', async () => {
		const error = new PlaceholderChapterError({
			manga: 'Test Manga',
			chapter: 54,
			pageCount: 51,
		});
		ChapterDownload.downloadOrBlock.mockRejectedValue(error);
		const job = fakeJob();

		const thrown = await jobError(job);
		expect(thrown).toBeInstanceOf(UnrecoverableError);
		expect(thrown.cause).toBe(error);
	});

	test('finishes the job when the chapter was blank, since it is already blocked', async () => {
		ChapterDownload.downloadOrBlock.mockRejectedValue(
			new BlankChapterError({
				manga: 'Test Manga',
				chapter: 84,
				totalPages: 5,
				blankPages: 5,
			}),
		);

		await expect(processDownloadJob(fakeJob())).resolves.toBeUndefined();
	});

	test('fails the job for good when its connector is disabled, so it never retries against the site', async () => {
		const { ConflictError } = await import('../../../../infra/errors.js');
		ChapterDownload.downloadOrBlock.mockRejectedValue(
			new ConflictError({ message: 'Connector mangeek is disabled' }),
		);
		const job = fakeJob();

		const thrown = await jobError(job);
		expect(thrown).toBeInstanceOf(UnrecoverableError);
		expect(thrown.cause).toMatchObject({ statusCode: 409 });
	});

	test('rethrows a transient error untouched, so BullMQ retries it', async () => {
		const error = new Error('network down');
		ChapterDownload.downloadOrBlock.mockRejectedValue(error);
		const job = fakeJob();

		await expect(processDownloadJob(job)).rejects.toBe(error);
	});
});

describe('enqueueDownload', () => {
	test('enqueues downloads with exponential backoff', async () => {
		await enqueueDownload({ manga: 'Test Manga' }, 'downloadQueue-1');

		expect(queueAddMock).toHaveBeenCalledWith(
			'teste',
			{ manga: 'Test Manga' },
			{
				attempts: 10,
				backoff: { type: 'exponential', delay: 30000 },
				jobId: 'downloadQueue-1',
			},
		);
	});
});
