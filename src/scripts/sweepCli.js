const APPLY_FLAG = '--apply';

/**
 * @example parseSweepArgs(['--apply']) // { shouldApply: true }
 * @param {string[]} args
 * @returns {{ shouldApply: boolean }}
 */
export function parseSweepArgs(args) {
	const unknown = args.find((arg) => arg !== APPLY_FLAG);
	if (unknown !== undefined) {
		throw new Error(
			`Argumento desconhecido "${unknown}", esperado nenhum (só relatório) ou ${APPLY_FLAG}`,
		);
	}
	return { shouldApply: args.includes(APPLY_FLAG) };
}

function describeChapter({ path, chapter }) {
	if (!chapter) return `${path} | sem registro no banco`;
	const { title, volume, idManga, idChapter, idMangaConnector, idPlugin } =
		chapter;
	return `${title} | vol ${volume} | idManga ${idManga} | idChapter ${idChapter} | link ${idMangaConnector} (${idPlugin})`;
}

/**
 * One line per blank or unreadable file, always in the same field order.
 * Whitespace is collapsed because sharp and zip errors may span lines.
 * @example formatFinding({ path, chapter: null, status: 'orphan', totalPages: 5, blankPages: 5 })
 * @param {{ path: string, chapter: object|null, status: string, totalPages?: number, blankPages?: number, error?: string }} finding
 * @returns {string}
 */
export function formatFinding(finding) {
	const { status, blankPages = '?', totalPages = '?', error } = finding;
	const pages = `${blankPages}/${totalPages} páginas vazias`;
	const failure = error ? ` | erro: ${error}` : '';
	const line = `[${status}] ${describeChapter(finding)} | ${pages}${failure}`;
	return line.replace(/\s+/g, ' ');
}

/**
 * @example formatSweepSummary({ scanned: 1, blank: [], unreadable: [] })
 * @param {{ scanned: number, blank: object[], unreadable: object[] }} result
 * @returns {string}
 */
export function formatSweepSummary({ scanned, blank, unreadable }) {
	return [
		`Arquivos lidos: ${scanned}`,
		`Capítulos vazios: ${blank.length}`,
		`Arquivos ilegíveis: ${unreadable.length}`,
	].join('\n');
}
