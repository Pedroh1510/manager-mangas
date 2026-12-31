/**
 * @type {import('node-pg-migrate').ColumnDefinitions | undefined}
 */
exports.shorthands = undefined;

const REFERENCE_COLUMNS = {
	coverReferenceType: { type: 'varchar(10)', notNull: false },
	coverReferenceIdPlugin: { type: 'varchar(255)', notNull: false },
	coverReferenceIdMangaPlugin: { type: 'text', notNull: false },
	referenceTitle: { type: 'text', notNull: false },
	matchedTitle: { type: 'text', notNull: false },
};

/**
 * Which cover and which pair of titles won the comparison behind a
 * suggestion. Rows matched before this migration stay null: not recorded.
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 * @returns {Promise<void> | void}
 */
exports.up = (pgm) => {
	pgm.addColumns('coverSuggestions', REFERENCE_COLUMNS);
};

/**
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 * @returns {Promise<void> | void}
 */
exports.down = (pgm) => {
	pgm.dropColumns('coverSuggestions', Object.keys(REFERENCE_COLUMNS));
};
