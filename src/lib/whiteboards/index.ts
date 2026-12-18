import type { WhiteboardTheme } from './engine/types';

export * from './engine';

export function currentWhiteboardTheme(): WhiteboardTheme {
	if (typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark') {
		return 'dark';
	}
	return 'light';
}
