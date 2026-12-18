import { describe, expect, it } from 'vitest';
import { createEmptySource, parseWhiteboardSource } from './source';

describe('whiteboard source', () => {
	it('creates an empty versioned document', () => {
		expect(createEmptySource()).toEqual({ version: 2, elements: [], connections: [] });
	});

	it('sanitizes elements and drops invalid or dangling connections', () => {
		const source = parseWhiteboardSource({
			version: 1,
			elements: [
				{
					id: 'note-1',
					type: 'note',
					x: 10,
					y: 20,
					w: 120,
					h: 80,
					text: 'Hello',
					color: '#FEF08A'
				},
				{ id: 'note-1', type: 'rect', x: 'bad', y: 5, w: -10, h: 0 },
				{ type: 'text', x: 0, y: 0, w: 40, h: 20, text: 'Label', fontSize: 500 },
				{ id: 'bad', type: 'video', x: 0, y: 0, w: 10, h: 10 },
				null
			],
			connections: [
				{ id: 'c1', from: 'note-1', to: 'note-1' },
				{ id: 'c2', from: 'note-1', to: 'missing' },
				{ id: 'c3', from: 'note-1', to: 'note-1' }
			]
		});

		expect(source.version).toBe(2);
		expect(source.elements).toHaveLength(3);
		expect(source.elements[0]).toMatchObject({
			id: 'note-1',
			type: 'note',
			text: 'Hello',
			textAlign: 'center',
			verticalAlign: 'middle'
		});
		expect(source.elements[1]).toMatchObject({ type: 'rect', x: 0, y: 5, w: 1, h: 1 });
		expect(source.elements[1].id).not.toBe('note-1');
		expect(source.elements[2].fontSize).toBe(96);
		expect(source.elements[2]).toMatchObject({
			type: 'text',
			textAlign: 'left',
			verticalAlign: 'top'
		});
		expect(source.connections).toEqual([]);

		const valid = parseWhiteboardSource({
			version: 1,
			elements: [
				{ id: 'a', type: 'note', x: 0, y: 0, w: 10, h: 10, text: '', color: '#FEF08A' },
				{ id: 'b', type: 'rect', x: 20, y: 0, w: 10, h: 10, text: '', color: '#BFDBFE' }
			],
			connections: [
				{ id: 'c1', from: 'a', to: 'b' },
				{ id: 'c1', from: 'a', to: 'b' },
				{ from: 'b', to: 'a' }
			]
		});
		expect(valid.connections).toHaveLength(2);
		expect(new Set(valid.connections.map((connection) => connection.id)).size).toBe(2);
	});

	it('keeps valid alignment and falls back for invalid values', () => {
		const source = parseWhiteboardSource({
			version: 2,
			elements: [
				{
					id: 'shape',
					type: 'rect',
					x: 0,
					y: 0,
					w: 100,
					h: 60,
					text: '',
					color: '#BFDBFE',
					textAlign: 'right',
					verticalAlign: 'bottom'
				},
				{
					id: 'invalid',
					type: 'ellipse',
					x: 0,
					y: 0,
					w: 100,
					h: 60,
					text: '',
					color: '#DDD6FE',
					textAlign: 'justify',
					verticalAlign: 'sideways'
				}
			],
			connections: []
		});

		expect(source.elements[0]).toMatchObject({ textAlign: 'right', verticalAlign: 'bottom' });
		expect(source.elements[1]).toMatchObject({ textAlign: 'center', verticalAlign: 'middle' });
	});

	it('rejects legacy provider snapshots and unsupported versions', () => {
		expect(() => parseWhiteboardSource({ document: { store: {} } })).toThrow(
			'not compatible with this editor'
		);
		expect(() => parseWhiteboardSource({ version: 3, elements: [], connections: [] })).toThrow(
			'version 3 is not supported'
		);
		expect(() => parseWhiteboardSource([])).toThrow('not valid');
	});
});
