// Usage (inside the container, from /app):
//   node src/scripts/sweepBlankChapters.js           report only
//   node src/scripts/sweepBlankChapters.js --apply   block each blank chapter
// stdout gets one "[status] ..." line per blank or unreadable file as soon as
// it is found, then the totals. Structured JSON logs share stdout; keep only
// the findings with: grep '^\['
import sweepBlankChapters from '../service/blankChapterSweep.js';
import {
	formatFinding,
	formatSweepSummary,
	parseSweepArgs,
} from './sweepCli.js';

const PROGRESS_EVERY = 100;

// stderr, so redirecting stdout keeps only the findings.
function printProgress(done, total) {
	if (done % PROGRESS_EVERY !== 0 && done !== total) return;
	process.stderr.write(`${done}/${total} arquivos\n`);
}

function printFinding(finding) {
	process.stdout.write(`${formatFinding(finding)}\n`);
}

async function main() {
	const { shouldApply } = parseSweepArgs(process.argv.slice(2));
	const mode = shouldApply ? 'APLICAR' : 'RELATÓRIO (nada é alterado)';
	process.stdout.write(`Varredura de capítulos vazios: ${mode}\n\n`);
	const result = await sweepBlankChapters({
		shouldApply,
		onFinding: printFinding,
		onProgress: printProgress,
	});
	process.stdout.write(`\n${formatSweepSummary(result)}\n`);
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
