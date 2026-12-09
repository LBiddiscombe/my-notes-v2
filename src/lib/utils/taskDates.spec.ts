import { describe, expect, it } from 'vitest';
import { parseTaskDateToken, taskDateLabel } from './taskDates';

describe('task date tokens', () => {
	it('reads valid due and completed tokens', () => {
		expect(parseTaskDateToken('@due(2026-12-12)')).toEqual({
			kind: 'due',
			date: '2026-12-12',
			raw: '@due(2026-12-12)'
		});
		expect(parseTaskDateToken('@completed(2026-12-05) trailing')).toMatchObject({
			kind: 'completed',
			date: '2026-12-05'
		});
	});

	it('rejects invalid dates and non-token text', () => {
		expect(parseTaskDateToken('@due(2026-02-30)')).toBeNull();
		expect(parseTaskDateToken('@due(bad)')).toBeNull();
		expect(parseTaskDateToken('text @due(2026-12-12)')).toBeNull();
		expect(parseTaskDateToken('@other(2026-12-12)')).toBeNull();
	});

	it('labels chips by kind', () => {
		expect(taskDateLabel('due', '2026-12-12')).toMatch(/^Due /);
		expect(taskDateLabel('completed', '2026-12-05')).toMatch(/^Completed /);
	});
});
