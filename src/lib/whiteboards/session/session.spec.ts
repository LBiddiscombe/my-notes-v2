import { describe, expect, it } from 'vitest';
import { createEmptySource, parseWhiteboardSource } from '../engine/source';
import type { WhiteboardSource } from '../engine/types';
import { deriveWhiteboardChrome } from '../chrome';
import { createTestSession, type SessionHarness } from './testUtils';

function placeRect(
	h: SessionHarness,
	fromX: number,
	fromY: number,
	toX: number,
	toY: number,
	options?: Parameters<SessionHarness['drag']>[4]
) {
	h.command({ type: 'setTool', tool: 'rect' });
	h.drag(fromX, fromY, toX, toY, options);
}

function placeTwoRects(h: SessionHarness) {
	placeRect(h, 20, 20, 120, 100);
	placeRect(h, 200, 20, 300, 100);
}

function firstElement(h: SessionHarness) {
	return h.scene().elements[0];
}

describe('WhiteboardSession source and read model', () => {
	it('clones the initial Whiteboard Source and reports content', () => {
		const source: WhiteboardSource = {
			version: 2,
			elements: [
				{
					id: 'a',
					type: 'rect',
					x: 20,
					y: 40,
					w: 180,
					h: 100,
					text: 'A',
					color: '#BFDBFE',
					textAlign: 'center',
					verticalAlign: 'middle'
				}
			],
			connections: []
		};
		const h = createTestSession({ source });
		expect(h.session.hasContent()).toBe(true);
		expect(h.events.documentCommits).toBe(0);
		expect(h.events.viewChanges).toBe(0);
		expect(h.scene().elements).toEqual(source.elements);

		source.elements[0].x = 999;
		expect(firstElement(h).x).toBe(20);

		const snapshot = h.source();
		snapshot.elements[0].x = 777;
		expect(firstElement(h).x).toBe(20);
		expect(parseWhiteboardSource(h.source())).toEqual({
			version: 2,
			elements: [
				{
					id: 'a',
					type: 'rect',
					x: 20,
					y: 40,
					w: 180,
					h: 100,
					text: 'A',
					color: '#BFDBFE',
					textAlign: 'center',
					verticalAlign: 'middle'
				}
			],
			connections: []
		});
	});

	it('stops notifying an unsubscribed listener', () => {
		const h = createTestSession();
		const events: string[] = [];
		const unsubscribe = h.session.subscribe({
			onDocumentCommit: () => events.push('doc'),
			onViewChange: () => events.push('view')
		});
		placeRect(h, 20, 20, 120, 100);
		expect(events).toContain('doc');
		events.length = 0;
		unsubscribe();
		h.command({ type: 'setTool', tool: 'hand' });
		expect(events).toEqual([]);
	});

	it('exposes an empty source and no content for a new board', () => {
		const h = createTestSession();
		expect(h.session.hasContent()).toBe(false);
		expect(h.source()).toEqual(createEmptySource());
		expect(h.scene()).toMatchObject({
			elements: [],
			connections: [],
			tool: 'select',
			editingId: null,
			editingText: '',
			canUndo: false,
			canRedo: false,
			spaceHeld: false,
			hasClipboard: false,
			camera: { x: 0, y: 0, zoom: 1 },
			viewport: { width: 1, height: 1 }
		});
	});
});

describe('WhiteboardSession tools and placement', () => {
	it('selects tools by keyboard shortcut and command without dirtying the document', () => {
		const h = createTestSession();
		const expected: Array<[string, string]> = [
			['r', 'rect'],
			['o', 'ellipse'],
			['n', 'note'],
			['t', 'text'],
			['a', 'arrow'],
			['h', 'hand'],
			['v', 'select']
		];
		for (const [key, tool] of expected) {
			h.keyDown(key);
			expect(h.scene().tool).toBe(tool);
		}
		h.command({ type: 'setTool', tool: 'hand' });
		expect(h.scene().tool).toBe('hand');
		expect(h.events.documentCommits).toBe(0);
		expect(h.events.viewChanges).toBeGreaterThan(0);

		h.keyDown('r', { modifiers: { metaKey: true } });
		expect(h.scene().tool).toBe('hand');
		h.keyDown('r', { modifiers: { altKey: true } });
		expect(h.scene().tool).toBe('hand');
	});

	it('places a dragged rectangle snapped to the grid and commits once', () => {
		const h = createTestSession();
		placeRect(h, 13, 27, 147, 93);
		const scene = h.scene();
		expect(scene.elements).toHaveLength(1);
		const element = scene.elements[0];
		expect(element.type).toBe('rect');
		expect([element.x, element.y, element.w, element.h]).toEqual([20, 20, 120, 80]);
		expect(scene.selection.has(element.id)).toBe(true);
		expect(scene.tool).toBe('select');
		expect(scene.gesture).toBeNull();
		expect(h.events.documentCommits).toBe(1);
		expect(h.events.viewChanges).toBeGreaterThan(0);
	});

	it('bypasses snapping while Alt is held during placement', () => {
		const h = createTestSession();
		placeRect(h, 13, 27, 147, 93, { modifiers: { altKey: true } });
		const element = firstElement(h);
		expect([element.x, element.y, element.w, element.h]).toEqual([13, 27, 134, 66]);
		expect(h.events.documentCommits).toBe(1);
	});

	it('places a default-sized note on a click, snaps its centre, and opens its editor', () => {
		const h = createTestSession();
		h.command({ type: 'setTool', tool: 'note' });
		h.click(101, 97);
		const element = firstElement(h);
		expect(element.type).toBe('note');
		expect([element.x, element.y, element.w, element.h]).toEqual([80, 60, 60, 60]);
		const scene = h.scene();
		expect(scene.editingId).toBe(element.id);
		expect(scene.selection.has(element.id)).toBe(true);
		expect(scene.tool).toBe('select');
		expect(h.events.documentCommits).toBe(1);
	});

	it('bypasses centre snapping for a default-sized click with Alt', () => {
		const h = createTestSession();
		h.command({ type: 'setTool', tool: 'note' });
		h.click(101, 97, { modifiers: { altKey: true } });
		const element = firstElement(h);
		expect([element.x, element.y]).toEqual([71, 67]);
	});

	it('creates an ellipse with its default fill and alignment', () => {
		const h = createTestSession();
		h.command({ type: 'setTool', tool: 'ellipse' });
		h.drag(20, 20, 120, 100);
		expect(firstElement(h)).toMatchObject({
			type: 'ellipse',
			color: '#DDD6FE',
			textAlign: 'center',
			verticalAlign: 'middle',
			x: 20,
			y: 20,
			w: 100,
			h: 80
		});
	});

	it('opens the text tool editor on click and removes an empty standalone text without committing', () => {
		const h = createTestSession();
		h.command({ type: 'setTool', tool: 'text' });
		h.click(100, 100);
		let scene = h.scene();
		expect(scene.elements).toHaveLength(1);
		expect(scene.elements[0]).toMatchObject({ type: 'text', x: 100, y: 100, fontSize: 24 });
		expect(scene.editingId).toBe(scene.elements[0].id);
		expect(scene.editingText).toBe('');
		expect(scene.tool).toBe('select');
		expect(h.events.documentCommits).toBe(0);

		h.textCancel();
		scene = h.scene();
		expect(scene.elements).toHaveLength(0);
		expect(scene.selection.size).toBe(0);
		expect(scene.editingId).toBeNull();
		expect(h.events.documentCommits).toBe(0);
		expect(h.session.hasContent()).toBe(false);
	});

	it('remeasures standalone text as it is typed and commits on close', () => {
		const h = createTestSession();
		h.command({ type: 'setTool', tool: 'text' });
		h.click(100, 100);
		h.resetCounts();

		h.textInput('Hello');
		let scene = h.scene();
		expect(scene.editingText).toBe('Hello');
		expect(scene.elements[0].text).toBe('Hello');
		expect(scene.elements[0].w).toBe(64);
		expect(scene.elements[0].h).toBe(31);
		expect(h.events.documentCommits).toBe(0);
		expect(h.events.viewChanges).toBeGreaterThan(0);

		h.textInput('Hello world');
		scene = h.scene();
		expect(scene.elements[0].w).toBe(136);
		expect(h.events.documentCommits).toBe(0);

		h.textInput('a\nb');
		scene = h.scene();
		expect(scene.elements[0].w).toBe(20);
		expect(scene.elements[0].h).toBe(62);
		expect(h.events.documentCommits).toBe(0);

		h.resetCounts();
		h.textCancel();
		scene = h.scene();
		expect(scene.editingId).toBeNull();
		expect(scene.elements[0].text).toBe('a\nb');
		expect(h.events.documentCommits).toBe(1);
		expect(h.source().elements[0].text).toBe('a\nb');
	});

	it('commits a placed note editor on blur without changing its geometry', () => {
		const h = createTestSession();
		h.command({ type: 'setTool', tool: 'note' });
		h.drag(100, 100, 220, 200);
		const noteId = firstElement(h).id;
		expect(h.scene().editingId).toBe(noteId);
		h.resetCounts();
		h.textInput('First idea');
		expect(h.scene().elements[0]).toMatchObject({
			type: 'note',
			text: 'First idea',
			w: 120,
			h: 100
		});
		expect(h.events.documentCommits).toBe(0);
		h.textCommit();
		expect(h.scene().editingId).toBeNull();
		expect(h.events.documentCommits).toBe(1);
	});

	it('ignores window shortcuts while inline text editing is open', () => {
		const h = createTestSession();
		h.command({ type: 'setTool', tool: 'text' });
		h.click(100, 100);
		h.resetCounts();
		h.keyDown('r');
		expect(h.scene().tool).toBe('select');
		h.keyDown('Delete');
		expect(h.scene().elements).toHaveLength(1);
		h.keyDown('Escape');
		expect(h.scene().editingId).not.toBeNull();
		expect(h.events.documentCommits).toBe(0);
		h.textCancel();
	});

	it('does not emit a view change for pointer movement that only changes hover', () => {
		const h = createTestSession();
		h.resetCounts();
		h.pointerMove(50, 50);
		expect(h.events.viewChanges).toBe(0);
		expect(h.events.documentCommits).toBe(0);
	});
});

describe('WhiteboardSession selection, moving and resizing', () => {
	it('selects an element on click and moves it snapped, committing once on release', () => {
		const h = createTestSession();
		placeRect(h, 20, 20, 120, 100);
		const id = firstElement(h).id;
		h.resetCounts();

		h.pointerDown(70, 60);
		expect(h.scene().gesture).toEqual({ kind: 'moving' });
		h.pointerMove(93, 74);
		expect(h.scene().elements[0]).toMatchObject({ x: 40, y: 40 });
		expect(h.events.documentCommits).toBe(0);
		h.pointerUp(93, 74);
		const scene = h.scene();
		expect(scene.elements[0]).toMatchObject({ id, x: 40, y: 40 });
		expect(scene.gesture).toBeNull();
		expect(h.events.documentCommits).toBe(1);
	});

	it('moves without grid snap while Alt is held', () => {
		const h = createTestSession();
		placeRect(h, 20, 20, 120, 100);
		const id = firstElement(h).id;
		h.pointerDown(70, 60); // 70,60 inside rect
		h.pointerMove(83, 74, { modifiers: { altKey: true } });
		h.pointerUp(83, 74, { modifiers: { altKey: true } });
		expect(h.scene().elements[0]).toMatchObject({ id, x: 33, y: 34 });
	});

	it('does not commit when a pointer gesture does not actually move', () => {
		const h = createTestSession();
		placeRect(h, 20, 20, 120, 100);
		h.resetCounts();
		h.pointerDown(70, 60);
		h.pointerUp(70, 60);
		expect(h.events.documentCommits).toBe(0);
		expect(firstElement(h)).toMatchObject({ x: 20, y: 20 });
	});

	it('snaps a multi-selection by its bounding-box top-left', () => {
		const h = createTestSession();
		placeTwoRects(h);
		h.pointerDown(50, 50); // select and start moving first rect
		h.pointerUp(50, 50);
		h.pointerDown(250, 50, { modifiers: { shiftKey: true } }); // shift-select second
		h.pointerUp(250, 50, { modifiers: { shiftKey: true } });
		expect(h.scene().selection.size).toBe(2);
		expect(h.scene().resizeHandle).toBeNull();
		h.resetCounts();
		h.pointerDown(50, 50);
		h.pointerMove(73, 64); // dx 23, dy 14 -> snap top-left (20,20) to (40,40)
		h.pointerUp(73, 64);
		const elements = h.scene().elements;
		expect(elements.map(({ x, y }) => [x, y])).toEqual([
			[40, 40],
			[220, 40]
		]);
		expect(h.events.documentCommits).toBe(1);
	});

	it('toggles selection with shift-click and clears selection on Escape', () => {
		const h = createTestSession();
		placeTwoRects(h);
		const [first, second] = h.scene().elements;
		h.pointerDown(50, 50);
		h.pointerUp(50, 50);
		expect(h.scene().selection.has(first.id)).toBe(true);
		h.pointerDown(250, 50, { modifiers: { shiftKey: true } });
		h.pointerUp(250, 50, { modifiers: { shiftKey: true } });
		expect([...h.scene().selection].sort()).toEqual([first.id, second.id].sort());
		h.pointerDown(250, 50, { modifiers: { shiftKey: true } });
		h.pointerUp(250, 50, { modifiers: { shiftKey: true } });
		expect([...h.scene().selection]).toEqual([first.id]);
		h.resetCounts();
		h.keyDown('Escape');
		expect(h.scene().selection.size).toBe(0);
		expect(h.events.documentCommits).toBe(0);
	});

	it('cancels a move with Escape or pointer cancel and restores the original position', () => {
		const h = createTestSession();
		placeRect(h, 20, 20, 120, 100);
		h.resetCounts();
		h.pointerDown(70, 60);
		h.pointerMove(100, 100);
		expect(firstElement(h).x).not.toBe(20);
		h.keyDown('Escape');
		expect(h.scene().gesture).toBeNull();
		expect(firstElement(h)).toMatchObject({ x: 20, y: 20 });
		expect(h.events.documentCommits).toBe(0);

		h.pointerDown(70, 60);
		h.pointerMove(100, 100);
		h.pointerCancel();
		expect(h.scene().gesture).toBeNull();
		expect(firstElement(h)).toMatchObject({ x: 20, y: 20 });
		expect(h.events.documentCommits).toBe(0);
	});

	it('cancels placement by removing the uncommitted element', () => {
		const h = createTestSession();
		h.command({ type: 'setTool', tool: 'rect' });
		h.resetCounts();
		h.pointerDown(20, 20);
		h.pointerMove(120, 100);
		expect(h.scene().elements).toHaveLength(1);
		expect(h.scene().gesture).toEqual({ kind: 'placing', elementId: h.scene().elements[0].id });
		h.pointerCancel();
		expect(h.scene().elements).toHaveLength(0);
		expect(h.scene().selection.size).toBe(0);
		expect(h.scene().gesture).toBeNull();
		expect(h.events.documentCommits).toBe(0);
	});

	it('resizes the selected shape from its corner handle with snapping', () => {
		const h = createTestSession();
		placeRect(h, 20, 20, 120, 100);
		const id = firstElement(h).id;
		expect(h.scene().resizeHandle).toEqual({ elementId: id, x: 120, y: 100 });
		h.resetCounts();

		h.pointerDown(120, 100);
		expect(h.scene().gesture).toEqual({ kind: 'resizing', elementId: id });
		h.pointerMove(143, 114);
		expect(h.scene().elements[0]).toMatchObject({ x: 20, y: 20, w: 120, h: 100 });
		expect(h.events.documentCommits).toBe(0);
		h.pointerUp(143, 114);
		expect(h.events.documentCommits).toBe(1);
	});

	it('resizes freely with Alt and restores the size on cancel', () => {
		const h = createTestSession();
		placeRect(h, 20, 20, 120, 100);
		h.resetCounts();
		h.pointerDown(120, 100);
		h.pointerMove(143, 114, { modifiers: { altKey: true } });
		expect(h.scene().elements[0]).toMatchObject({ w: 123, h: 94 });
		h.keyDown('Escape');
		expect(h.scene().elements[0]).toMatchObject({ x: 20, y: 20, w: 100, h: 80 });
		expect(h.scene().gesture).toBeNull();
		expect(h.events.documentCommits).toBe(0);
	});

	it('enforces minimum size when resizing below the threshold', () => {
		const h = createTestSession();
		placeRect(h, 20, 20, 120, 100);
		h.pointerDown(120, 100);
		h.pointerMove(-100, -100);
		h.pointerUp(-100, -100);
		expect(h.scene().elements[0]).toMatchObject({ w: 40, h: 40 });
	});
});

describe('WhiteboardSession rubberband and connections', () => {
	it('rubberband selects intersecting elements and can extend an existing selection with Shift', () => {
		const h = createTestSession();
		placeTwoRects(h);
		const [first, second] = h.scene().elements;
		h.resetCounts();

		h.pointerDown(0, 0);
		expect(h.scene().gesture).toMatchObject({ kind: 'rubberband', startX: 0, startY: 0 });
		h.pointerMove(150, 120);
		expect([...h.scene().selection]).toEqual([first.id]);
		expect(h.scene().gesture).toMatchObject({
			kind: 'rubberband',
			startX: 0,
			startY: 0,
			endX: 150,
			endY: 120
		});
		expect(h.events.documentCommits).toBe(0);
		h.pointerUp(150, 120);
		expect(h.scene().gesture).toBeNull();
		expect([...h.scene().selection]).toEqual([first.id]);

		h.pointerDown(250, 50);
		h.pointerUp(250, 50);
		expect([...h.scene().selection]).toEqual([second.id]);

		h.pointerDown(0, 0, { modifiers: { shiftKey: true } });
		h.pointerMove(150, 120, { modifiers: { shiftKey: true } });
		h.pointerUp(150, 120, { modifiers: { shiftKey: true } });
		expect([...h.scene().selection].sort()).toEqual([first.id, second.id].sort());
		expect(h.events.documentCommits).toBe(0);
	});

	it('creates a connection by dragging with the arrow tool and ignores duplicates', () => {
		const h = createTestSession();
		placeTwoRects(h);
		const [first, second] = h.scene().elements;
		h.command({ type: 'setTool', tool: 'arrow' });
		h.resetCounts();

		h.pointerDown(70, 60);
		h.pointerMove(250, 60);
		expect(h.scene().gesture).toMatchObject({
			kind: 'connecting',
			fromId: first.id,
			hoverTargetId: second.id
		});
		expect(h.scene().hoverConnectTargetId).toBe(second.id);
		expect(h.events.documentCommits).toBe(0);
		h.pointerUp(250, 60);

		let scene = h.scene();
		expect(scene.connections).toHaveLength(1);
		expect(scene.connections[0]).toMatchObject({ from: first.id, to: second.id });
		expect(scene.gesture).toBeNull();
		expect(scene.hoverConnectTargetId).toBeNull();
		expect(scene.tool).toBe('arrow');
		expect(h.events.documentCommits).toBe(1);

		h.resetCounts();
		h.drag(250, 60, 70, 60); // reverse duplicate
		scene = h.scene();
		expect(scene.connections).toHaveLength(1);
		expect(h.events.documentCommits).toBe(0);
	});

	it('cancels a connection gesture without adding a connection', () => {
		const h = createTestSession();
		placeTwoRects(h);
		h.command({ type: 'setTool', tool: 'arrow' });
		h.resetCounts();
		h.pointerDown(70, 60);
		h.pointerMove(250, 60);
		expect(h.scene().hoverConnectTargetId).not.toBeNull();
		h.pointerCancel();
		expect(h.scene().connections).toHaveLength(0);
		expect(h.scene().gesture).toBeNull();
		expect(h.scene().hoverConnectTargetId).toBeNull();
		expect(h.events.documentCommits).toBe(0);
	});

	it('selects a connection by clicking it and deletes it with the selection command', () => {
		const h = createTestSession();
		placeTwoRects(h);
		h.command({ type: 'setTool', tool: 'arrow' });
		h.drag(70, 60, 250, 60);
		const connectionId = h.scene().connections[0].id;
		const elementCount = h.scene().elements.length;
		h.command({ type: 'setTool', tool: 'select' });
		h.resetCounts();

		h.click(170, 60);
		let scene = h.scene();
		expect(scene.selectedConnectionId).toBe(connectionId);
		expect(scene.selection.size).toBe(0);
		expect(h.events.documentCommits).toBe(0);
		expect(deriveWhiteboardChrome(scene).controls).toMatchObject({
			visible: true,
			showColor: false,
			showFont: false
		});

		h.command({ type: 'deleteSelection' });
		scene = h.scene();
		expect(scene.connections).toHaveLength(0);
		expect(scene.elements).toHaveLength(elementCount);
		expect(scene.selectedConnectionId).toBeNull();
		expect(h.events.documentCommits).toBe(1);
	});
});

describe('WhiteboardSession clipboard, duplicate and commands', () => {
	it('copies, cuts and pastes elements with their connections', () => {
		const h = createTestSession();
		placeTwoRects(h);
		const [first, second] = h.scene().elements;
		h.command({ type: 'setTool', tool: 'arrow' });
		h.drag(70, 60, 250, 60);
		h.command({ type: 'setTool', tool: 'select' });
		h.keyDown('a', { modifiers: { metaKey: true } });
		expect(h.scene().selection.size).toBe(2);
		h.resetCounts();

		h.keyDown('c', { modifiers: { metaKey: true } });
		expect(h.events.documentCommits).toBe(0);
		expect(h.scene().hasClipboard).toBe(true);

		h.keyDown('v', { modifiers: { metaKey: true } });
		let scene = h.scene();
		expect(scene.elements).toHaveLength(4);
		expect(scene.connections).toHaveLength(2);
		const clones = scene.elements.slice(2);
		expect(clones.map((element) => element.id)).not.toContain(first.id);
		expect(clones.map((element) => element.id)).not.toContain(second.id);
		expect(clones.map(({ x, y }) => [x, y])).toEqual([
			[40, 40],
			[220, 40]
		]);
		expect(scene.connections[1]).toMatchObject({ from: clones[0].id, to: clones[1].id });
		expect([...scene.selection].sort()).toEqual(clones.map((element) => element.id).sort());
		expect(h.events.documentCommits).toBe(1);

		h.resetCounts();
		h.keyDown('v', { modifiers: { metaKey: true } });
		scene = h.scene();
		expect(scene.elements).toHaveLength(6);
		expect(scene.elements.slice(4).map(({ x, y }) => [x, y])).toEqual([
			[60, 60],
			[240, 60]
		]);
		expect(h.events.documentCommits).toBe(1);

		h.resetCounts();
		h.keyDown('Escape');
		h.click(70, 60);
		expect(h.scene().selection.size).toBe(1);
		h.keyDown('x', { modifiers: { metaKey: true } });
		expect(h.scene().elements).toHaveLength(5);
		expect(h.scene().connections.length).toBeLessThan(4);
		expect(h.events.documentCommits).toBe(1);
		expect(h.scene().hasClipboard).toBe(true);
	});

	it('duplicates the selected elements and connections with new ids', () => {
		const h = createTestSession();
		placeTwoRects(h);
		h.command({ type: 'setTool', tool: 'arrow' });
		h.drag(70, 60, 250, 60);
		h.command({ type: 'setTool', tool: 'select' });
		h.keyDown('a', { modifiers: { metaKey: true } });
		h.resetCounts();
		h.keyDown('d', { modifiers: { metaKey: true } });
		const scene = h.scene();
		expect(scene.elements).toHaveLength(4);
		expect(scene.connections).toHaveLength(2);
		expect(scene.elements.slice(2).map(({ x, y }) => [x, y])).toEqual([
			[40, 40],
			[220, 40]
		]);
		expect([...scene.selection].sort()).toEqual(
			scene.elements
				.slice(2)
				.map((element) => element.id)
				.sort()
		);
		expect(h.events.documentCommits).toBe(1);
	});

	it('does not duplicate or copy without a selected element', () => {
		const h = createTestSession();
		h.resetCounts();
		h.keyDown('d', { modifiers: { metaKey: true } });
		h.keyDown('c', { modifiers: { metaKey: true } });
		expect(h.events.documentCommits).toBe(0);
		expect(h.events.viewChanges).toBe(0);
		expect(h.scene().hasClipboard).toBe(false);
	});

	it('changes colour, font size, text alignment and vertical alignment for the selection', () => {
		const h = createTestSession();
		placeRect(h, 20, 20, 120, 100);
		const rectId = firstElement(h).id;
		h.command({ type: 'setTool', tool: 'text' });
		h.click(260, 20);
		h.textInput('Hi');
		h.textCancel();
		const textId = h.scene().elements[1].id;
		h.keyDown('a', { modifiers: { metaKey: true } });
		expect(h.scene().selection.size).toBe(2);
		h.resetCounts();

		h.command({ type: 'setColor', color: '#FBCFE8' });
		expect(h.scene().elements[0].color).toBe('#FBCFE8');
		expect(h.scene().elements[1].color).toBe('#FFFFFF');
		expect(h.events.documentCommits).toBe(1);

		h.resetCounts();
		h.command({ type: 'setColor', color: '#FBCFE8' });
		expect(h.events.documentCommits).toBe(0);

		h.resetCounts();
		h.command({ type: 'adjustFontSize', delta: 2 });
		expect(h.scene().elements[0].fontSize).toBe(18);
		expect(h.scene().elements[1]).toMatchObject({ fontSize: 26, w: 30, h: 34 });
		expect(h.events.documentCommits).toBe(1);

		h.resetCounts();
		h.command({ type: 'setFontSize', size: 40 });
		expect(h.scene().elements[0].fontSize).toBe(40);
		expect(h.scene().elements[1]).toMatchObject({ fontSize: 40, w: 44, h: 52 });
		expect(h.events.documentCommits).toBe(1);

		h.resetCounts();
		h.command({ type: 'setFontSize', size: 40 });
		expect(h.events.documentCommits).toBe(0);

		h.resetCounts();
		h.command({ type: 'setVerticalAlign', align: 'bottom' });
		expect(h.scene().elements[0].verticalAlign).toBe('bottom');
		expect(h.scene().elements[1].verticalAlign).toBe('top');
		expect(h.events.documentCommits).toBe(1);

		h.resetCounts();
		h.command({ type: 'setTextAlign', align: 'right' });
		expect(h.scene().elements.map((element) => element.textAlign)).toEqual(['right', 'right']);
		expect(h.events.documentCommits).toBe(1);

		h.resetCounts();
		h.command({ type: 'setTextAlign', align: 'right' });
		expect(h.events.documentCommits).toBe(0);

		expect(h.scene().elements[0].id).toBe(rectId);
		expect(h.scene().elements[1].id).toBe(textId);
	});

	it('reorders layers and reports the same capabilities through the chrome read model', () => {
		const h = createTestSession();
		placeRect(h, 20, 20, 120, 100);
		placeRect(h, 200, 20, 300, 100);
		placeRect(h, 380, 20, 480, 100);
		const ids = h.scene().elements.map((element) => element.id);
		h.click(430, 60); // select third element
		expect([...h.scene().selection]).toEqual([ids[2]]);
		h.resetCounts();
		expect(deriveWhiteboardChrome(h.scene()).controls).toMatchObject({
			canSendToBack: true,
			canSendBackward: true,
			canBringForward: false,
			canBringToFront: false
		});

		h.command({ type: 'moveLayer', command: 'backward' });
		expect(h.scene().elements.map((element) => element.id)).toEqual([ids[0], ids[2], ids[1]]);
		expect(h.events.documentCommits).toBe(1);

		h.command({ type: 'moveLayer', command: 'toBack' });
		expect(h.scene().elements.map((element) => element.id)).toEqual([ids[2], ids[0], ids[1]]);
		expect(h.events.documentCommits).toBe(2);

		h.command({ type: 'moveLayer', command: 'toBack' });
		expect(h.events.documentCommits).toBe(2);
		h.command({ type: 'moveLayer', command: 'forward' });
		expect(h.scene().elements.map((element) => element.id)).toEqual([ids[0], ids[2], ids[1]]);
		h.command({ type: 'moveLayer', command: 'toFront' });
		expect(h.scene().elements.map((element) => element.id)).toEqual([ids[0], ids[1], ids[2]]);
	});

	it('deletes selection and clears the board, with undo and redo history', () => {
		const h = createTestSession();
		placeTwoRects(h);
		const [first, second] = h.scene().elements;
		h.resetCounts();
		h.click(70, 60);
		expect([...h.scene().selection]).toEqual([first.id]);
		h.keyDown('Delete');
		expect(h.scene().elements).toHaveLength(1);
		expect(h.scene().elements[0].id).toBe(second.id);
		expect(h.events.documentCommits).toBe(1);
		expect(h.scene().canUndo).toBe(true);

		h.resetCounts();
		h.command({ type: 'undo' });
		expect(h.scene().elements).toHaveLength(2);
		expect(h.scene().selection.size).toBe(0);
		expect(h.scene().canRedo).toBe(true);
		expect(h.events.documentCommits).toBe(1);

		h.resetCounts();
		h.command({ type: 'redo' });
		expect(h.scene().elements).toHaveLength(1);
		expect(h.events.documentCommits).toBe(1);

		h.resetCounts();
		h.command({ type: 'clearBoard' });
		expect(h.scene().elements).toHaveLength(0);
		expect(h.scene().connections).toHaveLength(0);
		expect(h.events.documentCommits).toBe(1);

		h.resetCounts();
		h.command({ type: 'clearBoard' });
		expect(h.events.documentCommits).toBe(0);
		expect(h.events.viewChanges).toBe(0);

		h.command({ type: 'undo' });
		expect(h.scene().elements).toHaveLength(1);
		h.command({ type: 'undo' });
		expect(h.scene().elements).toHaveLength(2);
		h.command({ type: 'redo' });
		expect(h.scene().elements).toHaveLength(1);
	});

	it('clears the redo stack when a new change commits after undo', () => {
		const h = createTestSession();
		placeRect(h, 20, 20, 120, 100);
		h.command({ type: 'clearBoard' });
		h.command({ type: 'undo' });
		expect(h.scene().elements).toHaveLength(1);
		expect(h.scene().canRedo).toBe(true);
		h.click(70, 60);
		h.command({ type: 'setColor', color: '#FBCFE8' });
		expect(h.scene().canRedo).toBe(false);
		expect(h.scene().elements[0].color).toBe('#FBCFE8');
	});

	it('does not notify when undo or redo has nothing to restore', () => {
		const h = createTestSession();
		h.resetCounts();
		h.command({ type: 'undo' });
		h.command({ type: 'redo' });
		h.resetCounts();
		h.command({ type: 'clearBoard' });
		expect(h.events.documentCommits).toBe(0);
		expect(h.events.viewChanges).toBe(0);
	});

	it('deletes a selected connection with Backspace', () => {
		const h = createTestSession();
		placeTwoRects(h);
		h.command({ type: 'setTool', tool: 'arrow' });
		h.drag(70, 60, 250, 60);
		h.command({ type: 'setTool', tool: 'select' });
		h.click(170, 60);
		h.resetCounts();
		h.keyDown('Backspace');
		expect(h.scene().connections).toHaveLength(0);
		expect(h.scene().selectedConnectionId).toBeNull();
		expect(h.events.documentCommits).toBe(1);
	});
});

describe('WhiteboardSession camera, viewport and wheel', () => {
	it('resizes the viewport without committing and fits content with padding and zoom cap', () => {
		const h = createTestSession();
		h.resetCounts();
		h.command({ type: 'resizeViewport', width: 800.9, height: 600.2 });
		expect(h.scene().viewport).toEqual({ width: 800, height: 600 });
		expect(h.events.documentCommits).toBe(0);
		expect(h.events.viewChanges).toBeGreaterThan(0);

		h.resetCounts();
		h.command({ type: 'fit' });
		expect(h.scene().camera).toEqual({ x: 0, y: 0, zoom: 1 });
		expect(h.events.documentCommits).toBe(0);

		placeRect(h, 0, 0, 100, 100);
		h.resetCounts();
		h.command({ type: 'fit' });
		expect(h.scene().camera).toEqual({ x: 325, y: 225, zoom: 1.5 });
		expect(h.events.documentCommits).toBe(0);
	});

	it('zooms at the viewport centre and clamps zoom', () => {
		const h = createTestSession();
		h.command({ type: 'resizeViewport', width: 800, height: 600 });
		h.resetCounts();
		h.command({ type: 'zoom', factor: 1.2 });
		expect(h.scene().camera.zoom).toBeCloseTo(1.2);
		expect(h.scene().camera.x).toBeCloseTo(-80);
		expect(h.scene().camera.y).toBeCloseTo(-60);
		expect(h.events.documentCommits).toBe(0);

		h.command({ type: 'zoom', factor: 100 });
		expect(h.scene().camera.zoom).toBe(4);
		h.command({ type: 'zoom', factor: 0.001 });
		expect(h.scene().camera.zoom).toBe(0.1);
		expect(h.events.documentCommits).toBe(0);
	});

	it('zooms on a discrete mouse wheel at the pointer and pans on trackpad deltas', () => {
		const h = createTestSession();
		h.command({ type: 'resizeViewport', width: 800, height: 600 });
		h.resetCounts();

		h.wheel(200, 100, 0, -100);
		let camera = h.scene().camera;
		expect(camera.zoom).toBeCloseTo(Math.exp(0.15));
		expect((200 - camera.x) / camera.zoom).toBeCloseTo(200);
		expect((100 - camera.y) / camera.zoom).toBeCloseTo(100);
		expect(h.events.documentCommits).toBe(0);

		const zoomBefore = camera.zoom;
		const panBefore = { ...camera };
		h.wheel(300, 200, 8, 20);
		camera = h.scene().camera;
		expect(camera.zoom).toBeCloseTo(zoomBefore);
		expect(camera.x).toBeCloseTo(panBefore.x - 8);
		expect(camera.y).toBeCloseTo(panBefore.y - 20);
		expect(h.events.documentCommits).toBe(0);

		h.resetCounts();
		h.wheel(200, 100, 0, -100, { modifiers: { ctrlKey: true } });
		expect(h.scene().camera.zoom).toBeGreaterThan(zoomBefore);
		expect(h.events.documentCommits).toBe(0);

		h.resetCounts();
		h.wheel(200, 100, 0, 3, { deltaMode: 1 });
		expect(h.scene().camera.zoom).toBeGreaterThan(zoomBefore);
		expect(h.events.documentCommits).toBe(0);
	});

	it('pans by hand tool, middle/right button drag, and space-held drag without committing', () => {
		const h = createTestSession();
		h.command({ type: 'resizeViewport', width: 800, height: 600 });
		h.command({ type: 'setTool', tool: 'hand' });
		h.resetCounts();

		h.pointerDown(100, 100);
		expect(h.scene().gesture).toEqual({ kind: 'panning' });
		h.pointerMove(140, 125);
		expect(h.scene().camera).toMatchObject({ x: 40, y: 25 });
		h.pointerUp(140, 125);
		expect(h.scene().gesture).toBeNull();
		expect(h.events.documentCommits).toBe(0);

		h.command({ type: 'setTool', tool: 'select' });
		h.resetCounts();
		h.drag(100, 100, 120, 110, { button: 1 });
		expect(h.scene().camera).toMatchObject({ x: 60, y: 35 });
		h.drag(120, 110, 100, 100, { button: 2 });
		expect(h.scene().camera).toMatchObject({ x: 40, y: 25 });
		expect(h.events.documentCommits).toBe(0);

		h.resetCounts();
		h.keyDown('Space');
		expect(h.scene().spaceHeld).toBe(true);
		h.drag(100, 100, 130, 120);
		expect(h.scene().camera).toMatchObject({ x: 70, y: 45 });
		h.keyUp('Space');
		expect(h.scene().spaceHeld).toBe(false);
		expect(h.events.documentCommits).toBe(0);
		expect(h.events.viewChanges).toBeGreaterThan(0);
	});

	it('converts pointer coordinates through the camera when selecting and placing', () => {
		const h = createTestSession();
		h.command({ type: 'resizeViewport', width: 800, height: 600 });
		placeRect(h, 0, 0, 100, 100); // world 0..100
		h.command({ type: 'fit' });
		const camera = h.scene().camera;
		expect(camera.zoom).toBe(1.5);
		const screenX = 60 * camera.zoom + camera.x;
		const screenY = 60 * camera.zoom + camera.y;
		h.resetCounts();
		h.click(screenX, screenY);
		expect(h.scene().selection.size).toBe(1);
		expect(h.events.documentCommits).toBe(0);

		h.command({ type: 'setTool', tool: 'text' });
		h.click(screenX, screenY);
		const text = h.scene().elements.find((element) => element.type === 'text');
		expect(text).toBeDefined();
		expect(text!.x).toBeCloseTo(60);
		expect(text!.y).toBeCloseTo(60);
	});
});

describe('WhiteboardSession inline text editing', () => {
	it('creates a note on double-click in empty space and commits it before editing', () => {
		const h = createTestSession();
		h.resetCounts();
		h.doubleClick(200, 150);
		const scene = h.scene();
		expect(scene.elements).toHaveLength(1);
		expect(scene.elements[0]).toMatchObject({
			type: 'note',
			x: 110,
			y: 85,
			w: 60,
			h: 60,
			text: ''
		});
		const noteId = scene.elements[0].id;
		expect(scene.editingId).toBe(noteId);
		expect(scene.selection.has(noteId)).toBe(true);
		expect(h.events.documentCommits).toBe(1);

		h.textInput('Note text');
		expect(h.scene().editingText).toBe('Note text');
		expect(h.scene().elements[0].text).toBe('Note text');
		expect(h.events.documentCommits).toBe(1);
		h.textCommit();
		expect(h.events.documentCommits).toBe(2);
		expect(h.scene().editingId).toBeNull();
		expect(h.scene().elements[0].text).toBe('Note text');
	});

	it('edits existing shape text without remeasuring the shape, committing only on change', () => {
		const h = createTestSession();
		placeRect(h, 20, 20, 120, 100);
		const id = firstElement(h).id;
		h.resetCounts();
		h.doubleClick(70, 60);
		expect(h.scene().editingId).toBe(id);
		expect(h.scene().selection.has(id)).toBe(true);
		expect(h.events.documentCommits).toBe(0);
		expect(h.events.viewChanges).toBeGreaterThan(0);

		h.textInput('Shape text');
		expect(h.scene().elements[0]).toMatchObject({
			id,
			text: 'Shape text',
			x: 20,
			y: 20,
			w: 100,
			h: 80
		});
		expect(h.events.documentCommits).toBe(0);
		h.textCommit();
		expect(h.events.documentCommits).toBe(1);
	});

	it('closes without committing when editing text is unchanged', () => {
		const h = createTestSession();
		placeRect(h, 20, 20, 120, 100);
		h.doubleClick(70, 60);
		h.resetCounts();
		h.textCommit();
		expect(h.scene().elements[0].text).toBe('');
		expect(h.scene().editingId).toBeNull();
		expect(h.events.documentCommits).toBe(0);
	});

	it('keeps typed standalone text on Escape and removes an existing standalone text emptied by editing', () => {
		const source: WhiteboardSource = {
			version: 2,
			elements: [
				{
					id: 't',
					type: 'text',
					x: 40,
					y: 40,
					w: 80,
					h: 31,
					text: 'Original',
					color: '#FFFFFF',
					fontSize: 24,
					textAlign: 'left',
					verticalAlign: 'top'
				}
			],
			connections: []
		};
		const h = createTestSession({ source });
		h.doubleClick(50, 50);
		expect(h.scene().editingId).toBe('t');
		h.resetCounts();
		h.textInput('Changed');
		h.textCancel();
		expect(h.scene().elements[0]).toMatchObject({ id: 't', text: 'Changed' });
		expect(h.events.documentCommits).toBe(1);

		h.resetCounts();
		h.doubleClick(50, 50);
		h.textInput('   ');
		h.textCommit();
		expect(h.scene().elements).toHaveLength(0);
		expect(h.scene().selection.size).toBe(0);
		expect(h.session.hasContent()).toBe(false);
		expect(h.events.documentCommits).toBe(1);
	});

	it('removes a newly created standalone text when it is left empty on close', () => {
		const h = createTestSession();
		h.command({ type: 'setTool', tool: 'text' });
		h.click(100, 100);
		h.textInput('');
		h.resetCounts();
		h.textCommit();
		expect(h.scene().elements).toHaveLength(0);
		expect(h.events.documentCommits).toBe(0);
	});

	it('closes the previous editor before opening another and on pointer down', () => {
		const h = createTestSession();
		placeTwoRects(h);
		const [first, second] = h.scene().elements;
		h.doubleClick(70, 60);
		expect(h.scene().editingId).toBe(first.id);
		h.textInput('edited');
		h.resetCounts();
		h.doubleClick(250, 60);
		let scene = h.scene();
		expect(scene.elements.find((element) => element.id === first.id)?.text).toBe('edited');
		expect(scene.editingId).toBe(second.id);
		expect(h.events.documentCommits).toBe(1);

		h.textInput('second');
		h.resetCounts();
		h.pointerDown(700, 500);
		scene = h.scene();
		expect(scene.editingId).toBeNull();
		expect(scene.elements.find((element) => element.id === second.id)?.text).toBe('second');
		expect(h.events.documentCommits).toBe(1);
		h.pointerCancel();
	});

	it('does not emit document commits for camera, selection or text-input view changes', () => {
		const h = createTestSession();
		placeRect(h, 20, 20, 120, 100);
		h.command({ type: 'setTool', tool: 'text' });
		h.click(260, 100);
		h.resetCounts();
		h.textInput('typing');
		expect(h.events.documentCommits).toBe(0);
		h.textCancel();
		expect(h.events.documentCommits).toBe(1);

		h.resetCounts();
		h.command({ type: 'setTool', tool: 'select' });
		h.command({ type: 'resizeViewport', width: 800, height: 600 });
		h.wheel(400, 300, 0, 100);
		h.command({ type: 'fit' });
		h.pointerDown(100, 100);
		h.pointerMove(130, 120);
		h.pointerUp(130, 120);
		expect(h.events.documentCommits).toBe(0);
		expect(h.events.viewChanges).toBeGreaterThan(0);
	});
});
