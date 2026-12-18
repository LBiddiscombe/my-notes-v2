import { describe, expect, it } from 'vitest';
import {
	WHITEBOARD_SNAP_POLICY,
	isSnapping,
	snapMoveDelta,
	snapSize,
	snapToGrid,
	type WhiteboardSnapPolicy
} from './snap';

describe('whiteboard snapping', () => {
	it('rounds positions to the nearest 20-unit grid line, including negatives', () => {
		expect(WHITEBOARD_SNAP_POLICY.step).toBe(20);
		expect(snapToGrid(29)).toBe(20);
		expect(snapToGrid(31)).toBe(40);
		expect(snapToGrid(-9)).toBe(0);
		expect(snapToGrid(-11)).toBe(-20);
		expect(Object.is(snapToGrid(-1), 0)).toBe(true);
	});

	it('snaps a group by its bounding-box top-left and preserves relative offsets', () => {
		const origins = [
			{ x: 13, y: 27 },
			{ x: 53, y: 47 }
		];
		const delta = snapMoveDelta(origins, 9, -4);
		expect(delta).toEqual({ dx: 7, dy: -7 });

		const moved = origins.map((origin) => ({
			x: origin.x + delta.dx,
			y: origin.y + delta.dy
		}));
		expect(moved[0]).toEqual({ x: 20, y: 20 });
		expect(moved[1].x - moved[0].x).toBe(40);
		expect(moved[1].y - moved[0].y).toBe(20);
	});

	it('leaves an empty selection delta unchanged', () => {
		expect(snapMoveDelta([], 3, 4)).toEqual({ dx: 3, dy: 4 });
	});

	it('snaps sizes to grid multiples and respects the minimum size', () => {
		expect(snapSize(71, 40)).toBe(80);
		expect(snapSize(49, 40)).toBe(40);
		expect(snapSize(12, 40)).toBe(40);
		expect(snapSize(-30, 40)).toBe(40);
	});

	it('bypasses snapping while Alt is held by default', () => {
		expect(isSnapping({})).toBe(true);
		expect(isSnapping({ altKey: true })).toBe(false);
		expect(isSnapping({ shiftKey: true })).toBe(true);
	});

	it('allows the policy to be reversed so the modifier enables snapping', () => {
		const inverted: WhiteboardSnapPolicy = {
			...WHITEBOARD_SNAP_POLICY,
			enabledByDefault: false,
			modifierEffect: 'enable'
		};
		expect(isSnapping({}, inverted)).toBe(false);
		expect(isSnapping({ altKey: true }, inverted)).toBe(true);
		expect(isSnapping({}, { ...WHITEBOARD_SNAP_POLICY, modifier: null })).toBe(true);
	});
});
