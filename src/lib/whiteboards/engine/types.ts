export type WhiteboardTheme = 'light' | 'dark';

export type WhiteboardElementType = 'note' | 'rect' | 'ellipse' | 'text';

export type WhiteboardTextAlign = 'left' | 'center' | 'right';

export type WhiteboardVerticalAlign = 'top' | 'middle' | 'bottom';

export type WhiteboardLayerCommand = 'toBack' | 'backward' | 'forward' | 'toFront';

export interface WhiteboardElement {
	id: string;
	type: WhiteboardElementType;
	x: number;
	y: number;
	w: number;
	h: number;
	text: string;
	color: string;
	fontSize?: number;
	textAlign: WhiteboardTextAlign;
	verticalAlign: WhiteboardVerticalAlign;
}

export interface WhiteboardConnection {
	id: string;
	from: string;
	to: string;
}

/** The owned, versioned document stored as a Whiteboard Source. */
export interface WhiteboardSource {
	version: 2;
	elements: WhiteboardElement[];
	connections: WhiteboardConnection[];
}

export interface WhiteboardCamera {
	x: number;
	y: number;
	zoom: number;
}

export type WhiteboardTool = 'select' | 'hand' | 'note' | 'rect' | 'ellipse' | 'text' | 'arrow';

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

export interface WhiteboardUiState {
	tool: WhiteboardTool;
	canUndo: boolean;
	canRedo: boolean;
	zoom: number;
	selectionKey: string;
	controls: WhiteboardSelectionControls;
}

export const INITIAL_WHITEBOARD_UI_STATE: WhiteboardUiState = {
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
