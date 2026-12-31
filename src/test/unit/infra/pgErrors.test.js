import { describe, expect, test } from 'vitest';
import { isUniqueViolation } from '../../../infra/pgErrors.js';

describe('isUniqueViolation', () => {
	test('is true only for SQLSTATE 23505', () => {
		const withCode = (code) => Object.assign(new Error('x'), { code });

		expect(isUniqueViolation(withCode('23505'))).toBe(true);
		expect(isUniqueViolation(withCode('23503'))).toBe(false);
		expect(isUniqueViolation(new Error('duplicate key'))).toBe(false);
		expect(isUniqueViolation(undefined)).toBe(false);
	});
});
