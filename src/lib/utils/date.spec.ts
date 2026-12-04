import { describe, expect, it } from 'vitest';
import { eachISODate, shiftISODate } from './date';

describe('journal dates', () => {
	it('shifts ISO dates across months', () => {
		expect(shiftISODate('2026-12-31', 1)).toBe('2027-01-01');
		expect(shiftISODate('2026-03-01', -1)).toBe('2026-02-28');
	});

	it('builds inclusive date ranges', () => {
		expect(eachISODate('2026-12-03', '2026-12-05')).toEqual([
			'2026-12-03',
			'2026-12-04',
			'2026-12-05'
		]);
	});
});
