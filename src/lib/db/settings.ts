import { db } from './db';
import type { ThemePreference } from '#lib/types';

export const LAST_BACKUP_KEY = 'lastBackupAt';
export const STORAGE_REQUESTED_KEY = 'storagePersistRequested';
export const THEME_KEY = 'theme';

/** Settings that describe this browser's state and should not be restored from a backup. */
export const LOCAL_ONLY_SETTING_KEYS = new Set([LAST_BACKUP_KEY, STORAGE_REQUESTED_KEY]);

export async function getSetting<T>(key: string): Promise<T | undefined> {
	const row = await db.settings.get(key);
	return row?.value as T | undefined;
}

export async function setSetting<T>(key: string, value: T): Promise<void> {
	await db.settings.put({ key, value });
}

export async function getLastBackupAt(): Promise<Date | null> {
	const value = await getSetting<string>(LAST_BACKUP_KEY);
	if (typeof value !== 'string') return null;

	const date = new Date(value);
	return Number.isNaN(date.getTime()) ? null : date;
}

/** Records the time of a successful full backup. */
export async function recordBackup(at = new Date()): Promise<void> {
	await setSetting(LAST_BACKUP_KEY, at.toISOString());
}

export async function getThemePreference(): Promise<ThemePreference> {
	const value = await getSetting<string>(THEME_KEY);
	return value === 'light' || value === 'dark' || value === 'system' ? value : 'system';
}

export async function saveThemePreference(theme: ThemePreference): Promise<void> {
	await setSetting(THEME_KEY, theme);
}
