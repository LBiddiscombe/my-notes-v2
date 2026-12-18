import { describe, expect, it } from 'vitest';
import {
	clampZoom,
	connectionAt,
	connectionGeometry,
	contentBounds,
	edgePoint,
	rectsIntersect,
	topElementAt
} from './geometry';
import type { WhiteboardElement } from './types';

function element(overrides: Partial<WhiteboardElement> = {}): WhiteboardElement {
	return {
		id: 'a',
		type: 'rect',
		x: 0,
		y: 0,
		w: 100,
		h: 60,
		text: '',
		color: '#BFDBFE',
		textAlign: 'center',
		verticalAlign: 'middle',
		...overrides
	};
}

describe('whiteboard geometry', () => {
	it('hits rectangles and ellipses and respects z-order', () => {
		const ellipse = element({ id: 'ellipse', type: 'ellipse', x: 0, y: 0, w: 100, h: 60 });
		const top = element({ id: 'top', x: 40, y: 10, w: 30, h: 30 });

		expect(topElementAt([ellipse, top], 45, 15)?.id).toBe('top');
		expect(topElementAt([ellipse, top], 5, 5)).toBeNull();
		expect(topElementAt([ellipse], 50, 30)?.id).toBe('ellipse');
		expect(topElementAt([ellipse], 2, 2)).toBeNull();
	});

	it('computes edge points on rectangles and ellipses', () => {
		const rect = element();
		expect(edgePoint(rect, 200, 30)).toEqual({ x: 100, y: 30 });

		const ellipse = element({ type: 'ellipse', x: 0, y: 0, w: 100, h: 60 });
		const point = edgePoint(ellipse, 200, 30);
		expect(point.x).toBeCloseTo(100);
		expect(point.y).toBeCloseTo(30);
	});

	it('finds connections near a segment and ignores dangling ones', () => {
		const a = element({ id: 'a', x: 0, y: 0, w: 100, h: 60 });
		const b = element({ id: 'b', x: 300, y: 0, w: 100, h: 60 });
		const connection = { id: 'c', from: 'a', to: 'b' };

		expect(connectionGeometry(connection, [a, b])?.start).toEqual({ x: 100, y: 30 });
		expect(connectionAt([connection], [a, b], 200, 32, 6)?.id).toBe('c');
		expect(connectionAt([connection], [a, b], 200, 50, 6)).toBeNull();
		expect(connectionAt([connection], [a], 200, 30, 6)).toBeNull();
	});

	it('computes padded content bounds and intersection', () => {
		expect(contentBounds([], 10)).toBeNull();
		expect(
			contentBounds(
				[element({ x: 0, y: 0, w: 100, h: 60 }), element({ id: 'b', x: 50, y: 20, w: 100, h: 80 })],
				10
			)
		).toEqual({ minX: -10, minY: -10, maxX: 160, maxY: 110, width: 170, height: 120 });
		expect(rectsIntersect({ x: 0, y: 0, w: 10, h: 10 }, { x: 5, y: 5, w: 10, h: 10 })).toBe(true);
		expect(rectsIntersect({ x: 0, y: 0, w: 10, h: 10 }, { x: 20, y: 0, w: 10, h: 10 })).toBe(false);
		expect(clampZoom(100)).toBe(4);
		expect(clampZoom(0)).toBe(0.1);
	});
});
