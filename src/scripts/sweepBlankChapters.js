// Usage (inside the container, from /app):
//   node src/scripts/sweepBlankChapters.js           report only
//   node src/scripts/sweepBlankChapters.js --apply   block each blank chapter
import sweepBlankChapters from '../service/blankChapterSweep.js';
import { formatSweepReport, parseSweepArgs } from './sweepCli.js';

const PROGRESS_EVERY = 100;

// stderr, so redirecting stdout keeps only the report.
function printProgress(done, total) {
	if (done % PROGRESS_EVERY !== 0 && done !== total) return;
	process.stderr.write(`${done}/${total} arquivos\n`);
}

async function main() {
	const { shouldApply } = parseSweepArgs(process.argv.slice(2));
	const mode = shouldApply ? 'APLICAR' : 'RELATÓRIO (nada é alterado)';
	process.stdout.write(`Varredura de capítulos vazios: ${mode}\n\n`);
	const result = await sweepBlankChapters({
		shouldApply,
		onProgress: printProgress,
	});
	process.stdout.write(`${formatSweepReport(result)}\n`);
	return result.blank.some(({ status }) => status === 'failed') ? 1 : 0;
}

// The block service opens BullMQ connections on import, which would keep the
// process alive after the sweep.
main()
	.then((code) => process.exit(code))
	.catch((error) => {
		process.stderr.write(`${error.message}\n`);
		process.exit(1);
	});
