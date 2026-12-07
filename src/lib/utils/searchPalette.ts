export const SEARCH_PALETTE_OPEN_EVENT = 'notes:open-search';

/** Opens the command palette from anywhere in the app. */
export function openSearchPalette(): void {
	if (typeof window === 'undefined') return;
	window.dispatchEvent(new CustomEvent(SEARCH_PALETTE_OPEN_EVENT));
}
