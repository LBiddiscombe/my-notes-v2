import type { WhiteboardTheme } from './engine/types';

export * from './engine';
export * from './session';
export * from './adapters';
export * from './chrome';

export function currentWhiteboardTheme(): WhiteboardTheme {
	if (typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark') {
		return 'dark';
	}
	return 'light';
}
