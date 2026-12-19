import { TEXT_PADDING } from '../engine/constants';
import { paletteFor, shapeTextTop } from '../engine/render';
import { fontFor, lineHeightFor, wrapTextLines } from '../engine/text';
import type { WhiteboardTheme } from '../engine/types';
import type { WhiteboardSession } from '../session/session';
import type { WhiteboardScene, WhiteboardTextMeasurer } from '../session/intents';

export interface WhiteboardTextOverlayOptions {
	textarea: HTMLTextAreaElement;
	canvas: HTMLCanvasElement;
	session: WhiteboardSession;
	theme: WhiteboardTheme;
	fontFamily: string;
	textMeasurer: WhiteboardTextMeasurer;
}

/** Positions/focuses the DOM textarea from session facts and forwards edits. */
export class WhiteboardTextOverlay {
	private readonly textarea: HTMLTextAreaElement;
	private readonly canvas: HTMLCanvasElement;
	private readonly session: WhiteboardSession;
	private readonly theme: WhiteboardTheme;
	private readonly fontFamily: string;
	private readonly textMeasurer: WhiteboardTextMeasurer;
	private editingId: string | null = null;

	constructor(options: WhiteboardTextOverlayOptions) {
		this.textarea = options.textarea;
		this.canvas = options.canvas;
		this.session = options.session;
		this.theme = options.theme;
		this.fontFamily = options.fontFamily;
		this.textMeasurer = options.textMeasurer;
		this.textarea.style.display = 'none';
	}

	sync(scene: WhiteboardScene): void {
		const nextId = scene.editingId;
		const element = nextId ? (scene.elements.find((item) => item.id === nextId) ?? null) : null;
		if (!nextId || !element) {
			if (this.editingId !== null) {
				this.textarea.style.display = 'none';
				this.textarea.value = '';
			}
			this.editingId = null;
			return;
		}

		const isNew = this.editingId !== nextId;
		if (isNew) {
			this.editingId = nextId;
			this.textarea.value = scene.editingText;
			this.textarea.style.display = 'block';
		}

		const palette = paletteFor(this.theme);
		const zoom = scene.camera.zoom;
		const screenX = element.x * zoom + scene.camera.x;
		const screenY = element.y * zoom + scene.camera.y;
		const size = (element.fontSize || (element.type === 'text' ? 24 : 16)) * zoom;
		const align = element.textAlign || (element.type === 'text' ? 'left' : 'center');

		this.textarea.style.top = `${screenY}px`;
		this.textarea.style.font = `${element.type === 'note' ? '500' : '400'} ${size}px ${this.fontFamily}`;
		this.textarea.style.lineHeight = `${lineHeightFor(element) * zoom}px`;
		this.textarea.style.color = element.type === 'text' ? palette.text : palette.textInShape;
		this.textarea.style.boxShadow = `0 0 0 2px ${palette.selection}`;
		this.textarea.style.textAlign = align;

		if (element.type === 'text') {
			const extra = 6;
			let left = screenX;
			if (align === 'center') left -= extra / 2;
			else if (align === 'right') left -= extra;
			this.textarea.style.left = `${left}px`;
			this.textarea.style.width = `${Math.max(40, element.w * zoom + extra)}px`;
			this.textarea.style.padding = '0';
			this.textarea.style.height = `${Math.max(lineHeightFor(element) * zoom, element.h * zoom)}px`;
		} else {
			const padding = TEXT_PADDING * zoom;
			const font = fontFor(element, this.fontFamily);
			const lines = wrapTextLines(
				(text, measureFont) => this.textMeasurer.measureText(text, measureFont),
				element.text || '',
				font,
				Math.max(1, element.w - TEXT_PADDING * 2)
			);
			const textTop = shapeTextTop(element, lines.length);
			this.textarea.style.left = `${screenX}px`;
			this.textarea.style.width = `${element.w * zoom}px`;
			this.textarea.style.height = `${element.h * zoom}px`;
			this.textarea.style.padding = `${Math.max(0, textTop - element.y) * zoom}px ${padding}px ${padding}px`;
		}

		if (isNew) {
			this.textarea.focus();
			const end = this.textarea.value.length;
			this.textarea.setSelectionRange(end, end);
			if (element.type === 'text') this.autoGrow();
		}
	}

	handleInput(): void {
		this.session.dispatch({ type: 'textInput', value: this.textarea.value });
	}

	handleBlur(): void {
		if (!this.session.getScene().editingId) return;
		this.session.dispatch({ type: 'textCommit', value: this.textarea.value });
	}

	handleKeydown(event: KeyboardEvent): void {
		event.stopPropagation();
		if (event.key === 'Escape') {
			event.preventDefault();
			if (this.session.getScene().editingId) {
				this.session.dispatch({ type: 'textCancel', value: this.textarea.value });
			}
			this.canvas.focus({ preventScroll: true });
			return;
		}
		if (event.key === 'Enter' && !event.shiftKey) {
			const scene = this.session.getScene();
			const element = scene.editingId
				? (scene.elements.find((item) => item.id === scene.editingId) ?? null)
				: null;
			if (element?.type === 'text') {
				event.preventDefault();
				this.session.dispatch({ type: 'textCommit', value: this.textarea.value });
			}
		}
	}

	destroy(): void {
		this.textarea.style.display = 'none';
		this.textarea.value = '';
		this.editingId = null;
	}

	private autoGrow(): void {
		this.textarea.style.height = 'auto';
		this.textarea.style.height = `${this.textarea.scrollHeight}px`;
	}
}
