import { browser } from '$app/env';
import { liveQuery } from 'dexie';
import { getLastBackupAt } from '#lib/db/settings';

export const settingsState = $state<{
	lastBackupAt: Date | null;
	loading: boolean;
}>({
	lastBackupAt: null,
	loading: true
});

let started = false;

export function startSettings() {
	if (started || !browser) return;
	started = true;

	liveQuery(async () => {
		return getLastBackupAt();
	}).subscribe({
		next: (lastBackupAt) => {
			settingsState.lastBackupAt = lastBackupAt;
			settingsState.loading = false;
		},
		error: () => {
			settingsState.loading = false;
		}
	});
}
