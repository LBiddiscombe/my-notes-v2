import { getSetting, setSetting, STORAGE_REQUESTED_KEY } from '#lib/db/settings';

export interface StorageStatus {
	supported: boolean;
	persisted: boolean;
	usage?: number;
	quota?: number;
}

function storageManager(): StorageManager | undefined {
	if (typeof navigator === 'undefined') return undefined;
	return navigator.storage;
}

export async function getStorageStatus(): Promise<StorageStatus> {
	const storage = storageManager();
	if (!storage) return { supported: false, persisted: false };

	let persisted = false;
	try {
		persisted = (await storage.persisted?.()) ?? false;
	} catch {
		// Keep the safe default.
	}

	let usage: number | undefined;
	let quota: number | undefined;
	try {
		const estimate = await storage.estimate?.();
		usage = estimate?.usage;
		quota = estimate?.quota;
	} catch {
		// Estimation is best effort.
	}

	return { supported: true, persisted, usage, quota };
}

export async function requestPersistentStorage(): Promise<boolean> {
	const storage = storageManager();
	if (!storage?.persist) return false;

	try {
		return await storage.persist();
	} catch {
		return false;
	}
}

/**
 * Asks the browser to keep IndexedDB data once, then remembers the attempt so the app
 * does not request it again on every launch.
 */
export async function ensurePersistentStorageRequested(): Promise<void> {
	if (!storageManager()) return;

	try {
		const requested = await getSetting<boolean>(STORAGE_REQUESTED_KEY);
		if (requested) return;

		await requestPersistentStorage();
		await setSetting(STORAGE_REQUESTED_KEY, true);
	} catch (error) {
		console.error('Unable to request persistent storage', error);
	}
}

export function formatBytes(bytes?: number): string {
	if (bytes === undefined || Number.isNaN(bytes)) return 'unknown';
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${Math.round(bytes / 102.4) / 10} KB`;
	if (bytes < 1024 * 1024 * 1024) return `${Math.round((bytes / (1024 * 1024)) * 10) / 10} MB`;
	return `${Math.round((bytes / (1024 * 1024 * 1024)) * 10) / 10} GB`;
}
