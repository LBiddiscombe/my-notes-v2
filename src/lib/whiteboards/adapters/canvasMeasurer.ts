import type { WhiteboardTextMeasurer } from '../session/intents';

/** Canvas-backed text measurer for the browser editor. */
export class CanvasWhiteboardMeasurer implements WhiteboardTextMeasurer {
	private readonly context: CanvasRenderingContext2D;

	constructor() {
		const canvas = document.createElement('canvas');
		const context = canvas.getContext('2d');
		if (!context) throw new Error('Could not measure whiteboard text.');
		this.context = context;
	}

	measureText(text: string, font: string): number {
		this.context.font = font;
		return this.context.measureText(text).width;
	}
}
