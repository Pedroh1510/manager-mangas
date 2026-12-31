const UNIQUE_VIOLATION = '23505';

/**
 * True when Postgres refused a row that breaks a unique constraint.
 * @example isUniqueViolation({ code: '23505' }) // true
 * @param {unknown} error
 * @returns {boolean}
 */
export function isUniqueViolation(error) {
	return error?.code === UNIQUE_VIOLATION;
}
