/**
 * Runs `readFile(signal)` and rejects once `timeoutMs` passes, so one stuck file
 * cannot hold a whole sweep. The rejection does not kill work already running:
 * the signal only tells `readFile` to start nothing new.
 * @example await runWithFileDeadline({ path, timeoutMs: 60_000, readFile: (signal) => countCbzPages(path, { signal }) })
 * @template T
 * @param {{ path: string, timeoutMs: number, readFile: (signal: AbortSignal) => Promise<T> }} options
 * @returns {Promise<T>}
 */
export async function runWithFileDeadline({ path, timeoutMs, readFile }) {
	const controller = new AbortController();
	const { promise: expired, reject } = Promise.withResolvers();
	const timer = setTimeout(() => {
		const error = new Error(
			`Tempo esgotado em "${path}": esperado terminar em até ${timeoutMs} ms`,
		);
		controller.abort(error);
		reject(error);
	}, timeoutMs);
	try {
		return await Promise.race([readFile(controller.signal), expired]);
	} finally {
		clearTimeout(timer);
	}
}
