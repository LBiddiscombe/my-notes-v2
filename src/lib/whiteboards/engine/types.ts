export type WhiteboardTheme = 'light' | 'dark';

export type WhiteboardElementType = 'note' | 'rect' | 'ellipse' | 'text';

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
}

export interface WhiteboardConnection {
	id: string;
	from: string;
	to: string;
}

/** The owned, versioned document stored as a Whiteboard Source. */
export interface WhiteboardSource {
	version: 1;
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
	left: number;
	top: number;
}

export interface WhiteboardUiState {
	tool: WhiteboardTool;
	canUndo: boolean;
	canRedo: boolean;
	zoom: number;
	controls: WhiteboardSelectionControls;
}

export const INITIAL_WHITEBOARD_UI_STATE: WhiteboardUiState = {
	tool: 'select',
	canUndo: false,
	canRedo: false,
	zoom: 1,
	controls: {
		visible: false,
		showColor: false,
		showFont: false,
		activeColor: null,
		left: 0,
		top: 0
	}
};
