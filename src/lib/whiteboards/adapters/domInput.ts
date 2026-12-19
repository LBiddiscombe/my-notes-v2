import { RESIZE_HANDLE } from '../engine/constants';
import type { WhiteboardSession } from '../session/session';
import type { WhiteboardIntent, WhiteboardModifiers, WhiteboardScene } from '../session/intents';

export interface WhiteboardDomInputOptions {
	canvas: HTMLCanvasElement;
	session: WhiteboardSession;
}

/** Maps browser pointer/key/wheel events to session intents and owns pointer capture. */
export class WhiteboardDomInput {
	private readonly canvas: HTMLCanvasElement;
	private readonly session: WhiteboardSession;
	private capturedPointerId: number | null = null;
	private capturedButton: number | null = null;

	constructor(options: WhiteboardDomInputOptions) {
		this.canvas = options.canvas;
		this.session = options.session;
	}

	pointerDown(event: PointerEvent): void {
		const sceneBefore = this.session.getScene();
		const wasActive = sceneBefore.gesture !== null;
		const point = this.localPoint(event);

		this.session.dispatch({
			type: 'pointerDown',
			x: point.x,
			y: point.y,
			button: event.button,
			modifiers: this.modifiers(event)
		});

		if (!wasActive) {
			this.canvas.focus({ preventScroll: true });
			const panning =
				sceneBefore.spaceHeld ||
				sceneBefore.tool === 'hand' ||
				event.button === 1 ||
				event.button === 2;
			if (panning || event.button === 0) this.capture(event.pointerId, event.button);
		}
		this.syncCursor(this.session.getScene(), point);
	}

	pointerMove(event: PointerEvent): void {
		if (this.capturedPointerId !== null && event.pointerId !== this.capturedPointerId) return;
		const point = this.localPoint(event);
		this.session.dispatch({
			type: 'pointerMove',
			x: point.x,
			y: point.y,
			modifiers: this.modifiers(event)
		});
		this.syncCursor(this.session.getScene(), point);
	}

	pointerUp(event: PointerEvent): void {
		if (this.capturedPointerId !== null && event.pointerId !== this.capturedPointerId) return;
		const scene = this.session.getScene();
		if (
			scene.gesture &&
			this.capturedButton !== null &&
			event.pointerType === 'mouse' &&
			event.button !== this.capturedButton
		) {
			return;
		}
		try {
			this.canvas.releasePointerCapture(event.pointerId);
		} catch {
			// Pointer capture may already have been released by the browser.
		}
		this.capturedPointerId = null;
		this.capturedButton = null;

		const point = this.localPoint(event);
		this.session.dispatch({
			type: 'pointerUp',
			x: point.x,
			y: point.y,
			button: event.button,
			modifiers: this.modifiers(event)
		});
		this.syncCursor(this.session.getScene(), point);
	}

	pointerCancel(event: PointerEvent): void {
		if (this.capturedPointerId !== null && event.pointerId !== this.capturedPointerId) return;
		this.session.dispatch({ type: 'pointerCancel' });
		try {
			if (this.capturedPointerId !== null) {
				this.canvas.releasePointerCapture(this.capturedPointerId);
			}
		} catch {
			// Pointer capture may already have been released by the browser.
		}
		this.capturedPointerId = null;
		this.capturedButton = null;
		this.syncCursor(this.session.getScene());
	}

	doubleClick(event: MouseEvent): void {
		const point = this.localPoint(event);
		this.session.dispatch({ type: 'doubleClick', x: point.x, y: point.y });
		this.syncCursor(this.session.getScene(), point);
	}

	wheel(event: WheelEvent): void {
		event.preventDefault();
		const point = this.localPoint(event);
		this.session.dispatch({
			type: 'wheel',
			x: point.x,
			y: point.y,
			deltaX: event.deltaX,
			deltaY: event.deltaY,
			deltaMode: event.deltaMode,
			modifiers: this.modifiers(event)
		});
	}

	keyDown(event: KeyboardEvent): void {
		const scene = this.session.getScene();
		if (scene.editingId) return;
		const active = document.activeElement;
		if (
			event.code === 'Space' &&
			active &&
			(active.tagName === 'BUTTON' || active.tagName === 'INPUT')
		) {
			return;
		}
		const prevent = this.shouldPreventKeyDefault(event, scene);
		const intent: WhiteboardIntent = {
			type: 'keyDown',
			key: event.key,
			code: event.code,
			modifiers: this.modifiers(event),
			repeat: event.repeat
		};
		this.session.dispatch(intent);
		if (prevent) event.preventDefault();
	}

	keyUp(event: KeyboardEvent): void {
		const intent: WhiteboardIntent = {
			type: 'keyUp',
			key: event.key,
			code: event.code,
			modifiers: this.modifiers(event),
			repeat: event.repeat
		};
		this.session.dispatch(intent);
	}

	syncCursor(
		scene: WhiteboardScene = this.session.getScene(),
		pointer?: { x: number; y: number }
	): void {
		if (scene.gesture?.kind === 'panning') {
			this.canvas.style.cursor = 'grabbing';
			return;
		}
		if (scene.gesture?.kind === 'resizing') {
			this.canvas.style.cursor = 'nwse-resize';
			return;
		}
		if (scene.spaceHeld || scene.tool === 'hand') {
			this.canvas.style.cursor = 'grab';
			return;
		}
		if (
			scene.tool === 'note' ||
			scene.tool === 'rect' ||
			scene.tool === 'ellipse' ||
			scene.tool === 'text' ||
			scene.tool === 'arrow'
		) {
			this.canvas.style.cursor = 'crosshair';
			return;
		}
		if (scene.tool === 'select') {
			if (pointer && scene.resizeHandle) {
				const worldX = (pointer.x - scene.camera.x) / scene.camera.zoom;
				const worldY = (pointer.y - scene.camera.y) / scene.camera.zoom;
				const handleSize = (RESIZE_HANDLE + 4) / scene.camera.zoom;
				if (
					Math.abs(worldX - scene.resizeHandle.x) <= handleSize &&
					Math.abs(worldY - scene.resizeHandle.y) <= handleSize
				) {
					this.canvas.style.cursor = 'nwse-resize';
					return;
				}
			}
			this.canvas.style.cursor = '';
			return;
		}
		this.canvas.style.cursor = '';
	}

	destroy(): void {
		try {
			if (this.capturedPointerId !== null) {
				this.canvas.releasePointerCapture(this.capturedPointerId);
			}
		} catch {
			// Pointer capture may already have been released by the browser.
		}
		this.capturedPointerId = null;
		this.capturedButton = null;
	}

	private modifiers(event: {
		altKey: boolean;
		shiftKey: boolean;
		ctrlKey: boolean;
		metaKey: boolean;
	}): WhiteboardModifiers {
		return {
			altKey: event.altKey,
			shiftKey: event.shiftKey,
			ctrlKey: event.ctrlKey,
			metaKey: event.metaKey
		};
	}

	private localPoint(event: { clientX: number; clientY: number }): { x: number; y: number } {
		const rect = this.canvas.getBoundingClientRect();
		return { x: event.clientX - rect.left, y: event.clientY - rect.top };
	}

	private capture(pointerId: number, button: number): void {
		try {
			this.canvas.setPointerCapture(pointerId);
		} catch {
			// Pointer capture is best effort (for example, synthetic test events).
		}
		this.capturedPointerId = pointerId;
		this.capturedButton = button;
	}

	private shouldPreventKeyDefault(event: KeyboardEvent, scene: WhiteboardScene): boolean {
		const meta = event.metaKey || event.ctrlKey;
		const key = event.key.toLowerCase();
		if (meta && (key === 'z' || key === 'y' || key === 'a' || key === 'd')) return true;
		if (meta && (key === 'c' || key === 'x')) return scene.selection.size > 0;
		if (meta && key === 'v') return scene.hasClipboard;
		if (event.key === 'Delete' || event.key === 'Backspace') return true;
		if (event.code === 'Space' && !scene.spaceHeld) return true;
		return false;
	}
}
