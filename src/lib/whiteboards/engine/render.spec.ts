import { describe, expect, it } from 'vitest';
import { boardRenderOrder, shapeTextTop, textAnchorX } from './render';
import type { WhiteboardConnection, WhiteboardElement } from './types';

function element(id: string, overrides: Partial<WhiteboardElement> = {}): WhiteboardElement {
	return {
		id,
		type: 'rect',
		x: 0,
		y: 0,
		w: 180,
		h: 100,
		text: '',
		color: '#BFDBFE',
		textAlign: 'center',
		verticalAlign: 'middle',
		...overrides
	};
}

function connection(id: string, from: string, to: string): WhiteboardConnection {
	return { id, from, to };
}

describe('whiteboard render order', () => {
	it('places each connection on the same layer as its origin element', () => {
		const elements = [element('a'), element('b'), element('c')];
		const connections = [connection('from-a', 'a', 'c'), connection('from-c', 'c', 'b')];

		const order = boardRenderOrder(elements, connections);
		expect(
			order.map((entry) => (entry.kind === 'element' ? entry.element.id : entry.connection.id))
		).toEqual(['a', 'from-a', 'b', 'c', 'from-c']);
	});

	it('skips connections whose origin element is missing', () => {
		const elements = [element('a')];
		const connections = [connection('orphan', 'missing', 'a')];
		expect(boardRenderOrder(elements, connections)).toEqual([
			{ kind: 'element', element: elements[0] }
		]);
	});
});

describe('whiteboard text alignment', () => {
	it('anchors shaped text inside its horizontal padding', () => {
		const left = element('a', { textAlign: 'left' });
		const center = element('a', { textAlign: 'center' });
		const right = element('a', { textAlign: 'right' });
		expect(textAnchorX(left)).toBe(14);
		expect(textAnchorX(center)).toBe(90);
		expect(textAnchorX(right)).toBe(166);
	});

	it('anchors standalone text within its measured width', () => {
		const start = element('t', { type: 'text', x: 10, w: 60, textAlign: 'left' });
		const center = element('t', { type: 'text', x: 10, w: 60, textAlign: 'center' });
		const end = element('t', { type: 'text', x: 10, w: 60, textAlign: 'right' });
		expect(textAnchorX(start)).toBe(10);
		expect(textAnchorX(center)).toBe(40);
		expect(textAnchorX(end)).toBe(70);
	});

	it('positions shaped text vertically and clamps overflow to the top padding', () => {
		const top = element('a', { verticalAlign: 'top' });
		const middle = element('a', { verticalAlign: 'middle' });
		const bottom = element('a', { verticalAlign: 'bottom' });
		// One 16px line has a 21px line-height; inner height is 72px.
		expect(shapeTextTop(top, 1)).toBe(14);
		expect(shapeTextTop(middle, 1)).toBe(39.5);
		expect(shapeTextTop(bottom, 1)).toBe(65);
		expect(shapeTextTop(middle, 5)).toBe(14);
		expect(shapeTextTop(bottom, 5)).toBe(14);
	});
});
