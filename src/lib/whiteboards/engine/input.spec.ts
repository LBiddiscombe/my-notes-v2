import { describe, expect, it } from 'vitest';
import { isMouseWheel } from './input';

describe('whiteboard wheel classification', () => {
	it('treats discrete integer notches as a mouse wheel', () => {
		expect(isMouseWheel({ deltaX: 0, deltaY: 100, deltaMode: 0 })).toBe(true);
		expect(isMouseWheel({ deltaX: 0, deltaY: -120, deltaMode: 0 })).toBe(true);
	});

	it('treats line and page deltas as a mouse wheel', () => {
		expect(isMouseWheel({ deltaX: 0, deltaY: 3, deltaMode: 1 })).toBe(true);
		expect(isMouseWheel({ deltaX: 0, deltaY: 1, deltaMode: 2 })).toBe(true);
	});

	it('treats small, fractional or diagonal pixel deltas as trackpad pans', () => {
		expect(isMouseWheel({ deltaX: 0, deltaY: 12, deltaMode: 0 })).toBe(false);
		expect(isMouseWheel({ deltaX: 0, deltaY: 55.5, deltaMode: 0 })).toBe(false);
		expect(isMouseWheel({ deltaX: 8, deltaY: 100, deltaMode: 0 })).toBe(false);
	});
});
