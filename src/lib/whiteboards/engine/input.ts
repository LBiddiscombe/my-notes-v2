export interface WheelLike {
	deltaX: number;
	deltaY: number;
	deltaMode: number;
}

/**
 * Heuristic for telling a discrete mouse wheel from a trackpad pan.
 * Browsers report both as wheel events. Pinch gestures set ctrl/meta and are
 * handled separately. Line/page deltas are always a mouse wheel; pixel-mode
 * wheel notches arrive as large integer steps, while trackpad pans are small
 * and/or fractional and usually carry an X delta too.
 */
export function isMouseWheel(event: WheelLike): boolean {
	if (event.deltaMode !== 0) return true;
	const horizontal = Math.abs(event.deltaX);
	const vertical = Math.abs(event.deltaY);
	return horizontal === 0 && vertical >= 40 && Number.isInteger(event.deltaY);
}
