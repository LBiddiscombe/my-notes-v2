import type {
	WhiteboardCamera,
	WhiteboardConnection,
	WhiteboardElement,
	WhiteboardLayerCommand,
	WhiteboardTextAlign,
	WhiteboardTool,
	WhiteboardVerticalAlign
} from '../engine/types';

export interface WhiteboardModifiers {
	altKey?: boolean;
	shiftKey?: boolean;
	ctrlKey?: boolean;
	metaKey?: boolean;
}

export interface WhiteboardViewport {
	width: number;
	height: number;
}

export interface WhiteboardTextMeasurer {
	measureText(text: string, font: string): number;
}

export interface WhiteboardResizeHandlePreview {
	elementId: string;
	x: number;
	y: number;
}

/**
 * Active interaction preview for the canvas adapter. Coordinates are in world
 * units, except for rubberband start/end points which are canvas-local screen
 * coordinates so the band ignores camera transforms while being dragged.
 */
export type WhiteboardGesturePreview =
	| { kind: 'panning' }
	| { kind: 'moving' }
	| { kind: 'resizing'; elementId: string }
	| { kind: 'placing'; elementId: string }
	| {
			kind: 'rubberband';
			startX: number;
			startY: number;
			endX: number;
			endY: number;
	  }
	| {
			kind: 'connecting';
			fromId: string;
			targetX: number;
			targetY: number;
			hoverTargetId: string | null;
	  }
	| { kind: 'text' };

export interface WhiteboardScene {
	elements: readonly WhiteboardElement[];
	connections: readonly WhiteboardConnection[];
	selection: ReadonlySet<string>;
	selectedConnectionId: string | null;
	editingId: string | null;
	editingText: string;
	hoverConnectTargetId: string | null;
	resizeHandle: WhiteboardResizeHandlePreview | null;
	gesture: WhiteboardGesturePreview | null;
	camera: WhiteboardCamera;
	viewport: WhiteboardViewport;
	tool: WhiteboardTool;
	canUndo: boolean;
	canRedo: boolean;
	spaceHeld: boolean;
	hasClipboard: boolean;
}

export type WhiteboardCommand =
	| { type: 'setTool'; tool: WhiteboardTool }
	| { type: 'undo' }
	| { type: 'redo' }
	| { type: 'clearBoard' }
	| { type: 'setColor'; color: string }
	| { type: 'adjustFontSize'; delta: number }
	| { type: 'setFontSize'; size: number }
	| { type: 'setTextAlign'; align: WhiteboardTextAlign }
	| { type: 'setVerticalAlign'; align: WhiteboardVerticalAlign }
	| { type: 'moveLayer'; command: WhiteboardLayerCommand }
	| { type: 'deleteSelection' }
	| { type: 'zoom'; factor: number }
	| { type: 'fit' }
	| { type: 'resizeViewport'; width: number; height: number };

export type WhiteboardIntent =
	| {
			type: 'pointerDown';
			x: number;
			y: number;
			button: number;
			modifiers: WhiteboardModifiers;
	  }
	| { type: 'pointerMove'; x: number; y: number; modifiers: WhiteboardModifiers }
	| {
			type: 'pointerUp';
			x: number;
			y: number;
			button: number;
			modifiers: WhiteboardModifiers;
	  }
	| { type: 'pointerCancel' }
	| { type: 'doubleClick'; x: number; y: number }
	| {
			type: 'wheel';
			x: number;
			y: number;
			deltaX: number;
			deltaY: number;
			deltaMode: number;
			modifiers: WhiteboardModifiers;
	  }
	| {
			type: 'keyDown';
			key: string;
			code: string;
			modifiers: WhiteboardModifiers;
			repeat: boolean;
	  }
	| {
			type: 'keyUp';
			key: string;
			code: string;
			modifiers: WhiteboardModifiers;
			repeat: boolean;
	  }
	| { type: 'command'; command: WhiteboardCommand }
	| { type: 'textInput'; value: string }
	| { type: 'textCommit'; value?: string }
	| { type: 'textCancel'; value?: string };

export interface WhiteboardSessionSubscriber {
	/** Fired only when a change is appended to command history. */
	onDocumentCommit?: () => void;
	/** Fired when the read model changes (redraw/toolbar/cursor refresh). */
	onViewChange?: (scene: WhiteboardScene) => void;
}
