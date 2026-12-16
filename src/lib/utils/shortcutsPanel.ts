export const SHORTCUTS_PANEL_OPEN_EVENT = 'notes:open-shortcuts';

/** Opens the pinned Keyboard shortcuts panel from anywhere in the app. */
export function openShortcutsPanel(): void {
	if (typeof window === 'undefined') return;
	window.dispatchEvent(new CustomEvent(SHORTCUTS_PANEL_OPEN_EVENT));
}
