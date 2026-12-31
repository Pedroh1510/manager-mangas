import { Queue, UnrecoverableError, Worker } from 'bullmq';
import { jobTelemetry, withJobMetrics } from '../../infra/telemetry/jobs.js';
import { BlankChapterError } from '../blankChapter.js';
import ChapterDownload from '../chapterDownload.js';
import { PageNotFoundError } from '../imageDownloader.js';
import { PlaceholderChapterError } from '../placeholderChapter.js';
import connection from './connection.js';
import { RETRY_WITH_BACKOFF } from './retryPolicy.js';

const QUEUE_NAME = 'download';

const queue = new Queue(QUEUE_NAME, {
	connection,
	telemetry: jobTelemetry,
	defaultJobOptions: { removeOnComplete: true, removeOnFail: { age: 10 } },
});

export async function enqueueDownload(data, jobId) {
	await queue.add('teste', data, { ...RETRY_WITH_BACKOFF, jobId });
}

// HTTP 409 = connector disabled (GLOSSARY: Conector desligado): retrying
// would hit the site it was turned off for; the chapter stays pending.
const CONNECTOR_DISABLED_STATUS = 409;

function isPermanentChapterError(error) {
	return (
		error instanceof PageNotFoundError ||
		error instanceof PlaceholderChapterError ||
		error?.statusCode === CONNECTOR_DISABLED_STATUS
	);
}

export async function processDownloadJob(job) {
	const { manga, chapter, pages, idChapter } = job.data;
	try {
		await ChapterDownload.downloadOrBlock({ manga, chapter, pages, idChapter });
	} catch (error) {
		// Already blocked at its source and logged: nothing left to retry.
		if (error instanceof BlankChapterError) return;
		// Retrying re-fetches the same pages; only a source fix can change them.
		if (isPermanentChapterError(error)) {
			// UnrecoverableError only takes a message, so the cause is set by hand.
			throw Object.assign(new UnrecoverableError(error.message), {
				cause: error,
			});
		}
		throw error;
	}
}

export function startDownloadWorker(concurrency) {
	return new Worker(
		QUEUE_NAME,
		withJobMetrics(QUEUE_NAME, processDownloadJob),
		{
			connection,
			telemetry: jobTelemetry,
			concurrency,
			useWorkerThreads: false,
		},
	);
}

export function getDownloadQueue() {
	return queue;
}
