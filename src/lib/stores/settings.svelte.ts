import { browser } from '$app/env';
import { liveQuery } from 'dexie';
import { getLastBackupAt, getThemePreference, saveThemePreference } from '#lib/db/settings';
import type { ThemePreference } from '#lib/types';
import { applyTheme, cacheTheme, readCachedTheme, watchSystemTheme } from '#lib/utils/theme';

export const settingsState = $state<{
	lastBackupAt: Date | null;
	theme: ThemePreference;
	loading: boolean;
}>({
	lastBackupAt: null,
	theme: readCachedTheme(),
	loading: true
});

let started = false;

export function startSettings() {
	if (started || !browser) return;
	started = true;

	liveQuery(async () => {
		const [lastBackupAt, theme] = await Promise.all([getLastBackupAt(), getThemePreference()]);
		return { lastBackupAt, theme };
	}).subscribe({
		next: ({ lastBackupAt, theme }) => {
			settingsState.lastBackupAt = lastBackupAt;
			settingsState.theme = theme;
			settingsState.loading = false;
			applyTheme(theme);
			cacheTheme(theme);
		},
		error: () => {
			settingsState.loading = false;
		}
	});

	watchSystemTheme(() => {
		if (settingsState.theme === 'system') {
			applyTheme('system');
			cacheTheme('system');
		}
	});
}

export async function setThemePreference(theme: ThemePreference): Promise<void> {
	settingsState.theme = theme;
	applyTheme(theme);
	cacheTheme(theme);
	await saveThemePreference(theme);
}
