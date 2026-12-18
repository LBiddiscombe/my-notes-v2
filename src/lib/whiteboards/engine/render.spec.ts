import { describe, expect, it } from 'vitest';
import { boardRenderOrder } from './render';
import type { WhiteboardConnection, WhiteboardElement } from './types';

function element(id: string): WhiteboardElement {
	return {
		id,
		type: 'rect',
		x: 0,
		y: 0,
		w: 180,
		h: 100,
		text: '',
		color: '#BFDBFE'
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
