import type { ThemePreference } from '#lib/types';

/** Mirrors the setting into localStorage so the correct theme applies before first paint. */
export const THEME_CACHE_KEY = 'my-notes-theme';

export const THEME_OPTIONS: Array<{
	value: ThemePreference;
	label: string;
	description: string;
}> = [
	{ value: 'system', label: 'System', description: 'Follow the device appearance' },
	{ value: 'light', label: 'Light', description: 'Always use the light theme' },
	{ value: 'dark', label: 'Dark', description: 'Always use the dark theme' }
];

export function isThemePreference(value: unknown): value is ThemePreference {
	return value === 'system' || value === 'light' || value === 'dark';
}

export function systemPrefersDark(): boolean {
	if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
	return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function resolveTheme(
	preference: ThemePreference,
	prefersDark: boolean = systemPrefersDark()
): 'light' | 'dark' {
	if (preference === 'system') return prefersDark ? 'dark' : 'light';
	return preference;
}

export function readCachedTheme(): ThemePreference {
	if (typeof localStorage === 'undefined') return 'system';

	try {
		const value = localStorage.getItem(THEME_CACHE_KEY);
		return isThemePreference(value) ? value : 'system';
	} catch {
		return 'system';
	}
}

export function cacheTheme(preference: ThemePreference): void {
	if (typeof localStorage === 'undefined') return;

	try {
		localStorage.setItem(THEME_CACHE_KEY, preference);
	} catch {
		// Private browsing or a full quota should not break theming.
	}
}

export function applyTheme(preference: ThemePreference): void {
	if (typeof document === 'undefined') return;

	const resolved = resolveTheme(preference);
	const root = document.documentElement;
	root.dataset.theme = resolved;
	root.dataset.themePreference = preference;

	const meta = document.querySelector('meta[name="theme-color"]');
	if (meta) meta.setAttribute('content', resolved === 'dark' ? '#0c0a09' : '#fafaf9');
}

/** Calls back when the system appearance changes. Returns a cleanup function. */
export function watchSystemTheme(listener: (prefersDark: boolean) => void): () => void {
	if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
		return () => {};
	}

	const media = window.matchMedia('(prefers-color-scheme: dark)');
	const handler = (event: MediaQueryListEvent) => listener(event.matches);
	media.addEventListener('change', handler);
	return () => media.removeEventListener('change', handler);
}
