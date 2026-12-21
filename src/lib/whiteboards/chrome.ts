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
	activeFontSize: number | null;
	activeTextAlign: WhiteboardTextAlign | null;
	activeVerticalAlign: WhiteboardVerticalAlign | null;
	verticalAlignEnabled: boolean;
	noFillEnabled: boolean;
	canSendToBack: boolean;
	canSendBackward: boolean;
	canBringForward: boolean;
	canBringToFront: boolean;
	left: number;
	top: number;
}

/**
 * Stable world-space anchor for the selection toolbar. Kept for the lifetime of
 * a selection so property edits that change element bounds (e.g. font size)
 * do not drag the toolbar away from under the pointer. Movement/resizing and
 * selection changes refresh it.
 */
export interface WhiteboardControlsAnchor {
	selectionKey: string;
	origins: string;
	gesture: string | null;
	centerX: number;
	topY: number;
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
		activeFontSize: null,
		activeTextAlign: null,
		activeVerticalAlign: null,
		verticalAlignEnabled: false,
		noFillEnabled: false,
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

function selectionSnapshot(scene: WhiteboardScene) {
	const editable = [...scene.selection]
		.map((id) => scene.elements.find((element) => element.id === id) ?? null)
		.filter((element): element is NonNullable<typeof element> => element !== null);
	if (editable.length === 0) return null;

	let minX = Infinity;
	let minY = Infinity;
	let maxX = -Infinity;
	for (const element of editable) {
		minX = Math.min(minX, element.x);
		minY = Math.min(minY, element.y);
		maxX = Math.max(maxX, element.x + element.w);
	}

	const selectionKey = whiteboardSelectionKey(scene);
	const origins = editable.map((element) => `${element.id}:${element.x}:${element.y}`).join('|');
	return {
		editable,
		selectionKey,
		origins,
		centerX: (minX + maxX) / 2,
		topY: minY
	};
}

/** Refreshes the toolbar anchor only when its selection or placement changes. */
export function updateWhiteboardControlsAnchor(
	previous: WhiteboardControlsAnchor | null,
	scene: WhiteboardScene
): WhiteboardControlsAnchor | null {
	if (scene.selectedConnectionId) return null;
	const snapshot = selectionSnapshot(scene);
	if (!snapshot) return null;

	const gesture = scene.gesture?.kind ?? null;
	const gestureEnded = previous !== null && previous.gesture !== null && gesture === null;
	if (
		previous &&
		previous.selectionKey === snapshot.selectionKey &&
		previous.origins === snapshot.origins &&
		!gestureEnded
	) {
		return previous.gesture === gesture ? previous : { ...previous, gesture };
	}

	return {
		selectionKey: snapshot.selectionKey,
		origins: snapshot.origins,
		gesture,
		centerX: snapshot.centerX,
		topY: snapshot.topY
	};
}

/** Derives toolbar capabilities and placement from the session read model. */
export function deriveWhiteboardChrome(
	scene: WhiteboardScene | null,
	controlsSize: WhiteboardControlsSize = {
		width: DEFAULT_CONTROLS_WIDTH,
		height: DEFAULT_CONTROLS_HEIGHT
	},
	controlsAnchor: WhiteboardControlsAnchor | null = null
): WhiteboardChromeState {
	if (!scene) return INITIAL_WHITEBOARD_CHROME_STATE;

	const snapshot = selectionSnapshot(scene);
	const editable = snapshot?.editable ?? [];
	const selectionKey = whiteboardSelectionKey(scene);
	const anchor =
		!scene.selectedConnectionId && snapshot && controlsAnchor?.selectionKey === selectionKey
			? controlsAnchor
			: null;
	const selectedConnection = Boolean(scene.selectedConnectionId);
	const colorable = editable.filter((element) => element.type !== 'text');
	const shapes = editable.filter((element) => element.type !== 'text');
	const noFillEnabled =
		colorable.length > 0 &&
		colorable.every((element) => element.type === 'rect' || element.type === 'ellipse');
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
		if (!selectedConnection && snapshot) {
			const worldCenterX = anchor ? anchor.centerX : snapshot.centerX;
			const worldTopY = anchor ? anchor.topY : snapshot.topY;
			const centerX = worldCenterX * scene.camera.zoom + scene.camera.x;
			left = Math.max(
				8,
				Math.min(scene.viewport.width - controlsSize.width - 8, centerX - controlsSize.width / 2)
			);
			top = Math.max(
				8,
				worldTopY * scene.camera.zoom + scene.camera.y - controlsSize.height - CONTROLS_GAP
			);
		} else {
			left = Math.max(8, (scene.viewport.width - controlsSize.width) / 2);
			top = 8;
		}
	}

	const colors = new Set(colorable.map((element) => (element.color || '').toLowerCase()));
	const fontSizes = new Set(
		editable.map((element) => element.fontSize || (element.type === 'text' ? 24 : 16))
	);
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
		selectionKey,
		controls: {
			visible,
			showColor,
			showFont,
			activeColor: colors.size === 1 ? [...colors][0] : null,
			activeFontSize: fontSizes.size === 1 ? [...fontSizes][0] : null,
			activeTextAlign: textAligns.size === 1 ? [...textAligns][0] : null,
			activeVerticalAlign: verticalAligns.size === 1 ? [...verticalAligns][0] : null,
			verticalAlignEnabled: shapes.length > 0,
			noFillEnabled,
			canSendToBack: canMoveElementsLayer(scene.elements, selectionIds, 'toBack'),
			canSendBackward: canMoveElementsLayer(scene.elements, selectionIds, 'backward'),
			canBringForward: canMoveElementsLayer(scene.elements, selectionIds, 'forward'),
			canBringToFront: canMoveElementsLayer(scene.elements, selectionIds, 'toFront'),
			left,
			top
		}
	};
}
