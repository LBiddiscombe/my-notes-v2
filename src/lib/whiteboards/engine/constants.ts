import type { WhiteboardElementType, WhiteboardTextAlign, WhiteboardVerticalAlign } from './types';

export interface WhiteboardColor {
	name: string;
	fill: string;
	stroke: string;
}

export const WHITEBOARD_COLORS: readonly WhiteboardColor[] = [
	{ name: 'yellow', fill: '#FEF08A', stroke: '#EAB308' },
	{ name: 'pink', fill: '#FBCFE8', stroke: '#EC4899' },
	{ name: 'blue', fill: '#BFDBFE', stroke: '#3B82F6' },
	{ name: 'green', fill: '#BBF7D0', stroke: '#22C55E' },
	{ name: 'purple', fill: '#DDD6FE', stroke: '#8B5CF6' },
	{ name: 'orange', fill: '#FED7AA', stroke: '#F97316' },
	{ name: 'gray', fill: '#E5E7EB', stroke: '#9CA3AF' },
	{ name: 'white', fill: '#FFFFFF', stroke: '#D4D4D8' },
	{ name: 'none', fill: 'transparent', stroke: '#71717A' }
];

export function isTransparentWhiteboardFill(color: string | null | undefined): boolean {
	return (color || '').trim().toLowerCase() === 'transparent';
}

export const DEFAULT_WHITEBOARD_FILL = {
	note: '#FEF08A',
	rect: '#BFDBFE',
	ellipse: '#DDD6FE',
	text: '#FFFFFF'
} as const;

export const DEFAULT_WHITEBOARD_TEXT_ALIGN: Record<WhiteboardElementType, WhiteboardTextAlign> = {
	note: 'center',
	rect: 'center',
	ellipse: 'center',
	text: 'left'
};

export const DEFAULT_WHITEBOARD_VERTICAL_ALIGN: Record<
	WhiteboardElementType,
	WhiteboardVerticalAlign
> = {
	note: 'middle',
	rect: 'middle',
	ellipse: 'middle',
	text: 'top'
};

export const GRID_STEP = 20;
export const MIN_WIDTH = 40;
export const MIN_HEIGHT = 40;
export const RESIZE_HANDLE = 9;
export const TEXT_PADDING = 14;
export const EXPORT_PADDING = 48;
export const MAX_EXPORT_SIDE = 16384;
export const HISTORY_LIMIT = 80;
export const DEFAULT_WHITEBOARD_FONT =
	"'Atkinson Hyperlegible Next Variable', ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
