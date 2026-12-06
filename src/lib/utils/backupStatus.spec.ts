import { describe, expect, it } from 'vitest';
import { BACKUP_REMINDER_DAYS, isBackupStale } from './backupStatus';

const DAY_MS = 24 * 60 * 60 * 1000;
const now = new Date(2026, 11, 6, 12);

describe('backup reminder', () => {
	it('treats a missing backup as stale', () => {
		expect(isBackupStale(null, now)).toBe(true);
		expect(isBackupStale(undefined, now)).toBe(true);
	});

	it('keeps a recent backup quiet', () => {
		expect(isBackupStale(new Date(now.getTime() - 6 * DAY_MS), now)).toBe(false);
	});

	it('does not flag a backup that is exactly the reminder window old', () => {
		expect(isBackupStale(new Date(now.getTime() - BACKUP_REMINDER_DAYS * DAY_MS), now)).toBe(false);
	});

	it('flags a backup older than the reminder window', () => {
		expect(isBackupStale(new Date(now.getTime() - (BACKUP_REMINDER_DAYS * DAY_MS + 1)), now)).toBe(
			true
		);
	});
});
