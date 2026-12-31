import { afterEach, describe, expect, test, vi } from 'vitest';

const queueAddMock = vi.fn();
const QueueMock = vi.fn().mockImplementation(function Queue() {
	this.add = queueAddMock;
});
const WorkerMock = vi.fn();

vi.mock('bullmq', () => ({
	Queue: QueueMock,
	Worker: WorkerMock,
}));
vi.mock('../../../../service/chapterDownload.js', () => ({
	default: { downloadOrBlock: vi.fn() },
}));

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
		return { data, discard: vi.fn() };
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
		expect(job.discard).not.toHaveBeenCalled();
	});

	test('discards the job and rethrows when a page 404s, so it is not retried', async () => {
		const error = new PageNotFoundError('https://a.example/missing.jpg');
		ChapterDownload.downloadOrBlock.mockRejectedValue(error);
		const job = fakeJob();

		await expect(processDownloadJob(job)).rejects.toThrow(PageNotFoundError);
		expect(job.discard).toHaveBeenCalledTimes(1);
	});

	test('discards the job when every page is the same placeholder image', async () => {
		const error = new PlaceholderChapterError({
			manga: 'Test Manga',
			chapter: 54,
			pageCount: 51,
		});
		ChapterDownload.downloadOrBlock.mockRejectedValue(error);
		const job = fakeJob();

		await expect(processDownloadJob(job)).rejects.toThrow(
			PlaceholderChapterError,
		);
		expect(job.discard).toHaveBeenCalledTimes(1);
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

	test('discards the job when its connector is disabled, so it never retries against the site', async () => {
		const { ConflictError } = await import('../../../../infra/errors.js');
		ChapterDownload.downloadOrBlock.mockRejectedValue(
			new ConflictError({ message: 'Connector mangeek is disabled' }),
		);
		const job = fakeJob();

		await expect(processDownloadJob(job)).rejects.toMatchObject({
			statusCode: 409,
		});
		expect(job.discard).toHaveBeenCalledTimes(1);
	});

	test('does not discard the job for a transient error, so BullMQ retries it', async () => {
		const error = new Error('network down');
		ChapterDownload.downloadOrBlock.mockRejectedValue(error);
		const job = fakeJob();

		await expect(processDownloadJob(job)).rejects.toThrow('network down');
		expect(job.discard).not.toHaveBeenCalled();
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
