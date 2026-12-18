import { GRID_STEP } from './constants';

export interface WhiteboardSnapPolicy {
	step: number;
	enabledByDefault: boolean;
	modifier: 'alt' | 'shift' | 'ctrl' | 'meta' | null;
	modifierEffect: 'disable' | 'enable';
}

/**
 * Single place to change the snapping default or bypass modifier.
 * Flipping `enabledByDefault` to false with `modifierEffect: 'enable'` makes free
 * movement the default and the modifier opt into snapping.
 */
export const WHITEBOARD_SNAP_POLICY: WhiteboardSnapPolicy = {
	step: GRID_STEP,
	enabledByDefault: true,
	modifier: 'alt',
	modifierEffect: 'disable'
};

export interface SnapModifierState {
	altKey?: boolean;
	shiftKey?: boolean;
	ctrlKey?: boolean;
	metaKey?: boolean;
}

export function isSnapping(
	event: SnapModifierState,
	policy: WhiteboardSnapPolicy = WHITEBOARD_SNAP_POLICY
): boolean {
	if (!policy.modifier) return policy.enabledByDefault;
	const pressed = Boolean(event[`${policy.modifier}Key` as keyof SnapModifierState]);
	if (!pressed) return policy.enabledByDefault;
	return policy.modifierEffect === 'enable';
}

export function snapToGrid(value: number, step = WHITEBOARD_SNAP_POLICY.step): number {
	const snapped = Math.round(value / step) * step;
	return Object.is(snapped, -0) ? 0 : snapped;
}

/** Adjusted move delta that snaps the selection's bounding-box top-left to the grid. */
export function snapMoveDelta(
	origins: readonly { x: number; y: number }[],
	dx: number,
	dy: number,
	step = WHITEBOARD_SNAP_POLICY.step
): { dx: number; dy: number } {
	if (origins.length === 0) return { dx, dy };
	let minX = Infinity;
	let minY = Infinity;
	for (const origin of origins) {
		minX = Math.min(minX, origin.x);
		minY = Math.min(minY, origin.y);
	}
	return {
		dx: snapToGrid(minX + dx, step) - minX,
		dy: snapToGrid(minY + dy, step) - minY
	};
}

/** Snap a resized width/height to a grid multiple while respecting the minimum size. */
export function snapSize(value: number, min: number, step = WHITEBOARD_SNAP_POLICY.step): number {
	return Math.max(min, snapToGrid(value, step));
}
