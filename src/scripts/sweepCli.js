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

function formatBlank(item) {
	const pages = `${item.blankPages}/${item.totalPages} páginas vazias`;
	const failure = item.error ? ` | erro: ${item.error}` : '';
	return `[${item.status}] ${describeChapter(item)} | ${pages}${failure}`;
}

/**
 * Human-readable sweep result, one line per blank or unreadable file.
 * @example formatSweepReport({ scanned: 1, blank: [], unreadable: [] })
 * @param {{ scanned: number, blank: object[], unreadable: object[] }} result
 * @returns {string}
 */
export function formatSweepReport({ scanned, blank, unreadable }) {
	return [
		...blank.map(formatBlank),
		...unreadable.map(({ path, error }) => `[unreadable] ${path} | ${error}`),
		'',
		`Arquivos lidos: ${scanned}`,
		`Capítulos vazios: ${blank.length}`,
		`Arquivos ilegíveis: ${unreadable.length}`,
	].join('\n');
}
