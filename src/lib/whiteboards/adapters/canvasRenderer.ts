import { RESIZE_HANDLE } from '../engine/constants';
import { edgePoint, elementCenter, type Point } from '../engine/geometry';
import {
	drawArrowhead,
	drawGrid,
	drawWhiteboard,
	paletteFor,
	roundRect,
	type RenderPalette
} from '../engine/render';
import type { WhiteboardElement, WhiteboardTheme } from '../engine/types';
import type { WhiteboardSession } from '../session/session';
import type { WhiteboardScene } from '../session/intents';

export interface WhiteboardCanvasRendererOptions {
	canvas: HTMLCanvasElement;
	session: WhiteboardSession;
	theme: WhiteboardTheme;
	fontFamily: string;
}

/** Draws the session read model to a browser canvas and owns DPR/sizing. */
export class WhiteboardCanvasRenderer {
	private readonly canvas: HTMLCanvasElement;
	private readonly context: CanvasRenderingContext2D;
	private readonly session: WhiteboardSession;
	private readonly fontFamily: string;
	private readonly resizeObserver: ResizeObserver | undefined;
	private theme: WhiteboardTheme;
	private width = 1;
	private height = 1;
	private dpr = 1;

	constructor(options: WhiteboardCanvasRendererOptions) {
		this.canvas = options.canvas;
		this.session = options.session;
		this.fontFamily = options.fontFamily;
		this.theme = options.theme;

		const context = this.canvas.getContext('2d');
		if (!context) throw new Error('Could not start the whiteboard canvas.');
		this.context = context;

		this.resizeObserver =
			typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(() => this.resize());
	}

	start(): void {
		this.resizeObserver?.observe(this.canvas);
		this.resize();
	}

	destroy(): void {
		this.resizeObserver?.disconnect();
	}

	setTheme(theme: WhiteboardTheme): void {
		this.theme = theme;
	}

	resize(): void {
		this.dpr = Math.max(1, window.devicePixelRatio || 1);
		this.width = Math.max(1, Math.floor(this.canvas.clientWidth));
		this.height = Math.max(1, Math.floor(this.canvas.clientHeight));
		this.canvas.width = Math.floor(this.width * this.dpr);
		this.canvas.height = Math.floor(this.height * this.dpr);
		this.session.dispatch({
			type: 'command',
			command: { type: 'resizeViewport', width: this.width, height: this.height }
		});
	}

	render(scene: WhiteboardScene): void {
		const context = this.context;
		const palette = paletteFor(this.theme);
		const dpr = this.dpr;
		const width = scene.viewport.width;
		const height = scene.viewport.height;

		context.setTransform(dpr, 0, 0, dpr, 0, 0);
		context.clearRect(0, 0, width, height);
		context.fillStyle = palette.background;
		context.fillRect(0, 0, width, height);

		drawGrid(context, width, height, scene.camera, palette);

		context.setTransform(
			scene.camera.zoom * dpr,
			0,
			0,
			scene.camera.zoom * dpr,
			scene.camera.x * dpr,
			scene.camera.y * dpr
		);
		drawWhiteboard(
			context,
			scene.elements,
			scene.connections,
			scene.selectedConnectionId,
			palette,
			this.fontFamily,
			scene.editingId
		);
		this.drawConnectingPreview(context, palette, scene);
		this.drawSelection(context, palette, scene);

		context.setTransform(dpr, 0, 0, dpr, 0, 0);
		this.drawRubberband(context, palette, scene);
	}

	private elementById(scene: WhiteboardScene, id: string): WhiteboardElement | null {
		return scene.elements.find((element) => element.id === id) ?? null;
	}

	private drawConnectingPreview(
		context: CanvasRenderingContext2D,
		palette: RenderPalette,
		scene: WhiteboardScene
	): void {
		const gesture = scene.gesture;
		if (!gesture || gesture.kind !== 'connecting') return;
		const from = this.elementById(scene, gesture.fromId);
		if (!from) return;
		const targetX = gesture.targetX;
		const targetY = gesture.targetY;
		const start = edgePoint(from, targetX, targetY);
		let end: Point = { x: targetX, y: targetY };
		const hoverTargetId = gesture.hoverTargetId ?? scene.hoverConnectTargetId;
		if (hoverTargetId && hoverTargetId !== from.id) {
			const target = this.elementById(scene, hoverTargetId);
			if (target) {
				const fromCenter = elementCenter(from);
				end = edgePoint(target, fromCenter.x, fromCenter.y);
			}
		}
		context.strokeStyle = palette.connectorSelected;
		context.fillStyle = palette.connectorSelected;
		context.lineWidth = 2;
		context.setLineDash([6, 5]);
		context.beginPath();
		context.moveTo(start.x, start.y);
		context.lineTo(end.x, end.y);
		context.stroke();
		context.setLineDash([]);
		drawArrowhead(context, start.x, start.y, end.x, end.y);
	}

	private drawSelection(
		context: CanvasRenderingContext2D,
		palette: RenderPalette,
		scene: WhiteboardScene
	): void {
		if (scene.hoverConnectTargetId && scene.gesture?.kind === 'connecting') {
			const target = this.elementById(scene, scene.hoverConnectTargetId);
			if (target) this.outline(context, target, palette.selection, 2.5, scene.camera.zoom);
		}
		for (const id of scene.selection) {
			if (id === scene.editingId) continue;
			const element = this.elementById(scene, id);
			if (element) this.outline(context, element, palette.selection, 1.5, scene.camera.zoom);
		}
		if (scene.resizeHandle) {
			const handleSize = RESIZE_HANDLE / scene.camera.zoom;
			context.fillStyle = palette.handleFill;
			context.strokeStyle = palette.handleStroke;
			context.lineWidth = 1.5 / scene.camera.zoom;
			context.beginPath();
			context.arc(scene.resizeHandle.x, scene.resizeHandle.y, handleSize / 1.6, 0, Math.PI * 2);
			context.fill();
			context.stroke();
		}
	}

	private outline(
		context: CanvasRenderingContext2D,
		element: WhiteboardElement,
		color: string,
		width: number,
		zoom: number
	): void {
		context.strokeStyle = color;
		context.lineWidth = width / zoom;
		const margin = 4 / zoom;
		if (element.type === 'ellipse') {
			context.beginPath();
			context.ellipse(
				element.x + element.w / 2,
				element.y + element.h / 2,
				element.w / 2 + margin,
				element.h / 2 + margin,
				0,
				0,
				Math.PI * 2
			);
			context.stroke();
		} else {
			roundRect(
				context,
				element.x - margin,
				element.y - margin,
				element.w + 2 * margin,
				element.h + 2 * margin,
				8
			);
			context.stroke();
		}
	}

	private drawRubberband(
		context: CanvasRenderingContext2D,
		palette: RenderPalette,
		scene: WhiteboardScene
	): void {
		const gesture = scene.gesture;
		if (!gesture || gesture.kind !== 'rubberband') return;
		const x = Math.min(gesture.startX, gesture.endX);
		const y = Math.min(gesture.startY, gesture.endY);
		const width = Math.abs(gesture.endX - gesture.startX);
		const height = Math.abs(gesture.endY - gesture.startY);
		context.fillStyle = palette.rubberbandFill;
		context.strokeStyle = palette.rubberbandStroke;
		context.lineWidth = 1;
		context.fillRect(x, y, width, height);
		context.strokeRect(x + 0.5, y + 0.5, width, height);
	}
}
