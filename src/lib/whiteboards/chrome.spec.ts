import { describe, expect, it } from 'vitest';
import {
	deriveWhiteboardChrome,
	updateWhiteboardControlsAnchor,
	whiteboardSelectionKey
} from './chrome';
import { createTestSession } from './session/testUtils';

function firstElementColor(h: ReturnType<typeof createTestSession>): string {
	return h.scene().elements[0].color;
}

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
			activeFontSize: 16,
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

	it('offers a no-fill colour for shapes but not notes', () => {
		const h = createTestSession();
		h.command({ type: 'resizeViewport', width: 800, height: 600 });
		placeRect(h, 20, 20, 120, 100);
		expect(deriveWhiteboardChrome(h.scene()).controls).toMatchObject({
			noFillEnabled: true,
			activeColor: '#bfdbfe'
		});

		h.command({ type: 'setColor', color: 'transparent' });
		expect(firstElementColor(h)).toBe('transparent');
		expect(deriveWhiteboardChrome(h.scene()).controls).toMatchObject({
			noFillEnabled: true,
			activeColor: 'transparent'
		});

		h.command({ type: 'setTool', tool: 'note' });
		h.drag(300, 300, 360, 360);
		expect(deriveWhiteboardChrome(h.scene()).controls.noFillEnabled).toBe(false);
	});

	it('keeps controls anchored while font size changes shift the selection bounds', () => {
		const h = createTestSession();
		h.command({ type: 'resizeViewport', width: 800, height: 600 });
		h.command({ type: 'setTool', tool: 'text' });
		h.click(264, 20);
		h.textInput('Hi');
		h.textCancel();

		const size = { width: 200, height: 40 };
		const initialScene = h.scene();
		let anchor = updateWhiteboardControlsAnchor(null, initialScene);
		const before = deriveWhiteboardChrome(initialScene, size, anchor).controls;
		expect(before.activeFontSize).toBe(24);

		h.command({ type: 'setFontSize', size: 48 });
		const resizedScene = h.scene();
		anchor = updateWhiteboardControlsAnchor(anchor, resizedScene);
		const after = deriveWhiteboardChrome(resizedScene, size, anchor).controls;

		expect(after.activeFontSize).toBe(48);
		expect(after.left).toBe(before.left);
		expect(after.top).toBe(before.top);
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
