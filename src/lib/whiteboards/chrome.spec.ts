import { describe, expect, it } from 'vitest';
import { deriveWhiteboardChrome, whiteboardSelectionKey } from './chrome';
import { createTestSession } from './session/testUtils';

function placeRect(
	h: ReturnType<typeof createTestSession>,
	fromX: number,
	fromY: number,
	toX: number,
	toY: number
) {
	h.command({ type: 'setTool', tool: 'rect' });
	h.drag(fromX, fromY, toX, toY);
}

describe('whiteboard chrome derivation', () => {
	it('derives selection capabilities and places controls from the selection bounds', () => {
		const h = createTestSession();
		h.command({ type: 'resizeViewport', width: 800, height: 600 });
		placeRect(h, 100, 100, 200, 160);
		const scene = h.scene();
		const chrome = deriveWhiteboardChrome(scene, { width: 200, height: 40 });
		expect(chrome.tool).toBe('select');
		expect(chrome.selectionKey).toBe(whiteboardSelectionKey(scene));
		expect(chrome.controls).toMatchObject({
			visible: true,
			showColor: true,
			showFont: true,
			activeColor: '#bfdbfe',
			activeTextAlign: 'center',
			activeVerticalAlign: 'middle',
			verticalAlignEnabled: true,
			canSendToBack: false,
			canSendBackward: false,
			canBringForward: false,
			canBringToFront: false,
			left: 50,
			top: 42
		});
	});

	it('hides the selection toolbar during placing and shows only delete for a selected connection', () => {
		const h = createTestSession();
		h.command({ type: 'resizeViewport', width: 800, height: 600 });
		h.command({ type: 'setTool', tool: 'rect' });
		h.pointerDown(100, 100);
		h.pointerMove(200, 160);
		const placing = deriveWhiteboardChrome(h.scene(), { width: 200, height: 40 });
		expect(placing.controls.visible).toBe(false);
		h.pointerCancel();

		placeRect(h, 20, 20, 120, 100);
		placeRect(h, 200, 20, 300, 100);
		h.command({ type: 'setTool', tool: 'arrow' });
		h.drag(70, 60, 250, 60);
		h.command({ type: 'setTool', tool: 'select' });
		h.click(170, 60);
		const connection = deriveWhiteboardChrome(h.scene(), { width: 200, height: 40 });
		expect(connection.controls).toMatchObject({
			visible: true,
			showColor: false,
			showFont: false,
			verticalAlignEnabled: false,
			left: 300,
			top: 8
		});
	});

	it('returns the initial chrome state without a scene', () => {
		expect(deriveWhiteboardChrome(null)).toMatchObject({
			tool: 'select',
			canUndo: false,
			canRedo: false,
			zoom: 1,
			selectionKey: '',
			controls: { visible: false }
		});
	});
});
