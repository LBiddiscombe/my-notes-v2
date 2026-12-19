import { canMoveElementsLayer } from './engine/order';
import type { WhiteboardTextAlign, WhiteboardTool, WhiteboardVerticalAlign } from './engine/types';
import type { WhiteboardScene } from './session/intents';

export const DEFAULT_CONTROLS_WIDTH = 334;
export const DEFAULT_CONTROLS_HEIGHT = 38;
export const CONTROLS_GAP = 18;

export interface WhiteboardControlsSize {
	width: number;
	height: number;
}

export interface WhiteboardSelectionControls {
	visible: boolean;
	showColor: boolean;
	showFont: boolean;
	activeColor: string | null;
	activeTextAlign: WhiteboardTextAlign | null;
	activeVerticalAlign: WhiteboardVerticalAlign | null;
	verticalAlignEnabled: boolean;
	canSendToBack: boolean;
	canSendBackward: boolean;
	canBringForward: boolean;
	canBringToFront: boolean;
	left: number;
	top: number;
}

export interface WhiteboardChromeState {
	tool: WhiteboardTool;
	canUndo: boolean;
	canRedo: boolean;
	zoom: number;
	selectionKey: string;
	controls: WhiteboardSelectionControls;
}

export const INITIAL_WHITEBOARD_CHROME_STATE: WhiteboardChromeState = {
	tool: 'select',
	canUndo: false,
	canRedo: false,
	zoom: 1,
	selectionKey: '',
	controls: {
		visible: false,
		showColor: false,
		showFont: false,
		activeColor: null,
		activeTextAlign: null,
		activeVerticalAlign: null,
		verticalAlignEnabled: false,
		canSendToBack: false,
		canSendBackward: false,
		canBringForward: false,
		canBringToFront: false,
		left: 0,
		top: 0
	}
};

export function whiteboardSelectionKey(scene: WhiteboardScene): string {
	return `${[...scene.selection].sort().join(',')}|${scene.selectedConnectionId ?? ''}`;
}

/** Derives toolbar capabilities and placement from the session read model. */
export function deriveWhiteboardChrome(
	scene: WhiteboardScene | null,
	controlsSize: WhiteboardControlsSize = {
		width: DEFAULT_CONTROLS_WIDTH,
		height: DEFAULT_CONTROLS_HEIGHT
	}
): WhiteboardChromeState {
	if (!scene) return INITIAL_WHITEBOARD_CHROME_STATE;

	const editable = [...scene.selection]
		.map((id) => scene.elements.find((element) => element.id === id) ?? null)
		.filter((element): element is NonNullable<typeof element> => element !== null);
	const selectedConnection = Boolean(scene.selectedConnectionId);
	const colorable = editable.filter((element) => element.type !== 'text');
	const shapes = editable.filter((element) => element.type !== 'text');
	const showColor = !selectedConnection && colorable.length > 0;
	const showFont = !selectedConnection && editable.length > 0;
	const gesture = scene.gesture?.kind;
	const hiddenGesture =
		gesture === 'placing' ||
		gesture === 'rubberband' ||
		gesture === 'connecting' ||
		gesture === 'resizing' ||
		gesture === 'text';
	const visible = !hiddenGesture && (showFont || selectedConnection);

	let left = 0;
	let top = 0;
	if (visible) {
		if (!selectedConnection && editable.length > 0) {
			let minX = Infinity;
			let minY = Infinity;
			let maxX = -Infinity;
			for (const element of editable) {
				minX = Math.min(minX, element.x);
				minY = Math.min(minY, element.y);
				maxX = Math.max(maxX, element.x + element.w);
			}
			const centerX = ((minX + maxX) / 2) * scene.camera.zoom + scene.camera.x;
			left = Math.max(
				8,
				Math.min(scene.viewport.width - controlsSize.width - 8, centerX - controlsSize.width / 2)
			);
			top = Math.max(
				8,
				minY * scene.camera.zoom + scene.camera.y - controlsSize.height - CONTROLS_GAP
			);
		} else {
			left = Math.max(8, (scene.viewport.width - controlsSize.width) / 2);
			top = 8;
		}
	}

	const colors = new Set(colorable.map((element) => (element.color || '').toLowerCase()));
	const textAligns = new Set(
		editable.map((element) => element.textAlign || (element.type === 'text' ? 'left' : 'center'))
	);
	const verticalAligns = new Set(shapes.map((element) => element.verticalAlign || 'middle'));
	const selectionIds = new Set(editable.map((element) => element.id));

	return {
		tool: scene.tool,
		canUndo: scene.canUndo,
		canRedo: scene.canRedo,
		zoom: scene.camera.zoom,
		selectionKey: whiteboardSelectionKey(scene),
		controls: {
			visible,
			showColor,
			showFont,
			activeColor: colors.size === 1 ? [...colors][0] : null,
			activeTextAlign: textAligns.size === 1 ? [...textAligns][0] : null,
			activeVerticalAlign: verticalAligns.size === 1 ? [...verticalAligns][0] : null,
			verticalAlignEnabled: shapes.length > 0,
			canSendToBack: canMoveElementsLayer(scene.elements, selectionIds, 'toBack'),
			canSendBackward: canMoveElementsLayer(scene.elements, selectionIds, 'backward'),
			canBringForward: canMoveElementsLayer(scene.elements, selectionIds, 'forward'),
			canBringToFront: canMoveElementsLayer(scene.elements, selectionIds, 'toFront'),
			left,
			top
		}
	};
}
