export const BACKUP_REMINDER_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;

/** True when there has never been a backup, or the last one is older than the reminder window. */
export function isBackupStale(
	lastBackupAt: Date | null | undefined,
	now: Date = new Date()
): boolean {
	if (!lastBackupAt) return true;
	return now.getTime() - lastBackupAt.getTime() > BACKUP_REMINDER_DAYS * DAY_MS;
}
