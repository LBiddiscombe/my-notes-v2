import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from './db';
import {
	getLastBackupAt,
	getSetting,
	getThemePreference,
	recordBackup,
	saveThemePreference,
	setSetting,
	STORAGE_REQUESTED_KEY
} from './settings';
import { ensurePersistentStorageRequested } from '#lib/utils/storage';

beforeEach(async () => {
	await db.settings.clear();
});

afterEach(async () => {
	await db.settings.clear();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe('settings', () => {
	it('stores and reads typed values', async () => {
		expect(await getSetting<string>('missing')).toBeUndefined();

		await setSetting('theme', 'dark');

		expect(await getSetting<string>('theme')).toBe('dark');
	});

	it('records and reads the last backup time', async () => {
		expect(await getLastBackupAt()).toBeNull();

		const at = new Date(2026, 11, 6, 9, 30);
		await recordBackup(at);

		expect(await getLastBackupAt()).toEqual(at);
	});

	it('ignores malformed backup timestamps', async () => {
		await setSetting('lastBackupAt', 'not-a-date');

		expect(await getLastBackupAt()).toBeNull();
	});

	it('defaults to the system theme and saves a choice', async () => {
		expect(await getThemePreference()).toBe('system');

		await saveThemePreference('dark');
		expect(await getThemePreference()).toBe('dark');

		await setSetting('theme', 'not-a-theme');
		expect(await getThemePreference()).toBe('system');
	});

	it('requests persistent storage once and remembers the attempt', async () => {
		const persist = vi.fn().mockResolvedValue(true);
		vi.stubGlobal('navigator', { storage: { persist } });

		await ensurePersistentStorageRequested();
		await ensurePersistentStorageRequested();

		expect(persist).toHaveBeenCalledTimes(1);
		expect(await getSetting<boolean>(STORAGE_REQUESTED_KEY)).toBe(true);
	});
});
