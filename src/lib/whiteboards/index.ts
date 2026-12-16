import type { WhiteboardAdapter, WhiteboardEditorHandle, WhiteboardTheme } from './types';

export { type WhiteboardAdapter, type WhiteboardEditorHandle, type WhiteboardTheme };

export const DEFAULT_WHITEBOARD_PROVIDER = 'quickdraw';

export function currentWhiteboardTheme(): WhiteboardTheme {
	if (typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark') {
		return 'dark';
	}
	return 'light';
}

export async function loadWhiteboardAdapter(provider: string): Promise<WhiteboardAdapter> {
	if (provider === 'quickdraw') {
		const { quickdrawAdapter } = await import('./quickdraw');
		return quickdrawAdapter;
	}
	throw new Error(`No Whiteboard editor is installed for provider "${provider}".`);
}
