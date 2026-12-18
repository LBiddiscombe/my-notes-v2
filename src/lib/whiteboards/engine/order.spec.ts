import { describe, expect, it } from 'vitest';
import { canMoveElementsLayer, moveElementsLayer } from './order';
import type { WhiteboardElement } from './types';

function element(id: string): WhiteboardElement {
	return {
		id,
		type: 'rect',
		x: 0,
		y: 0,
		w: 100,
		h: 60,
		text: '',
		color: '#BFDBFE',
		textAlign: 'center',
		verticalAlign: 'middle'
	};
}

const ids = (elements: readonly WhiteboardElement[]) => elements.map((item) => item.id);

describe('whiteboard layer ordering', () => {
	const elements = ['a', 'b', 'c', 'd', 'e'].map(element);

	it('moves selected elements to the front and back as a block', () => {
		const selection = new Set(['b', 'd']);
		expect(ids(moveElementsLayer(elements, selection, 'toFront').elements)).toEqual([
			'a',
			'c',
			'e',
			'b',
			'd'
		]);
		expect(ids(moveElementsLayer(elements, selection, 'toBack').elements)).toEqual([
			'b',
			'd',
			'a',
			'c',
			'e'
		]);
	});

	it('steps each selected element past at most one unselected element', () => {
		const selection = new Set(['b', 'd']);
		const forward = moveElementsLayer(elements, selection, 'forward');
		expect(ids(forward.elements)).toEqual(['a', 'c', 'b', 'e', 'd']);
		expect(forward.changed).toBe(true);

		const backward = moveElementsLayer(elements, selection, 'backward');
		expect(ids(backward.elements)).toEqual(['b', 'a', 'd', 'c', 'e']);
		expect(backward.changed).toBe(true);
	});

	it('moves a contiguous selected block as one layer per step', () => {
		const selection = new Set(['b', 'c']);
		expect(ids(moveElementsLayer(elements, selection, 'forward').elements)).toEqual([
			'a',
			'd',
			'b',
			'c',
			'e'
		]);
		expect(ids(moveElementsLayer(elements, selection, 'backward').elements)).toEqual([
			'b',
			'c',
			'a',
			'd',
			'e'
		]);
	});

	it('reports unavailable moves at the stack limits', () => {
		expect(canMoveElementsLayer(elements, new Set(['e']), 'forward')).toBe(false);
		expect(canMoveElementsLayer(elements, new Set(['e']), 'toFront')).toBe(false);
		expect(canMoveElementsLayer(elements, new Set(['a']), 'backward')).toBe(false);
		expect(canMoveElementsLayer(elements, new Set(['a']), 'toBack')).toBe(false);
		expect(canMoveElementsLayer(elements, new Set(), 'forward')).toBe(false);
		expect(canMoveElementsLayer(elements, new Set(['b']), 'forward')).toBe(true);
	});
});
