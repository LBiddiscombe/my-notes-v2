/**
 * Whiteboard canvas engine adapted from offline-whiteboard by NoCodeWork.
 * Copyright (c) 2026 NoCodeWork (Mikołaj Brunka), MIT licensed.
 * Original: https://github.com/nocodework/offline-whiteboard
 * See THIRD_PARTY_NOTICES.md for the full licence text.
 */
import {
	DEFAULT_WHITEBOARD_FILL,
	DEFAULT_WHITEBOARD_TEXT_ALIGN,
	DEFAULT_WHITEBOARD_VERTICAL_ALIGN,
	EXPORT_PADDING,
	GRID_STEP,
	MAX_EXPORT_SIDE,
	MIN_HEIGHT,
	MIN_WIDTH,
	RESIZE_HANDLE,
	TEXT_PADDING
} from './constants';
import {
	clampZoom,
	connectionAt,
	contentBounds,
	edgePoint,
	elementCenter,
	rectsIntersect,
	topElementAt,
	type Point
} from './geometry';
import { SnapshotHistory } from './history';
import { isMouseWheel } from './input';
import { canMoveElementsLayer, moveElementsLayer } from './order';
import {
	drawArrowhead,
	drawGrid,
	drawWhiteboard,
	fontFor,
	lineHeightFor,
	paletteFor,
	remeasureText,
	roundRect,
	shapeTextTop,
	wrapText,
	type RenderPalette
} from './render';
import { isSnapping, snapMoveDelta, snapSize, snapToGrid } from './snap';
import { cloneWhiteboardSource, createWhiteboardId, WHITEBOARD_SOURCE_VERSION } from './source';
import type {
	WhiteboardCamera,
	WhiteboardConnection,
	WhiteboardElement,
	WhiteboardElementType,
	WhiteboardLayerCommand,
	WhiteboardSource,
	WhiteboardTextAlign,
	WhiteboardTheme,
	WhiteboardTool,
	WhiteboardUiState,
	WhiteboardVerticalAlign
} from './types';

type Action =
	'panning' | 'moving' | 'resizing' | 'rubberband' | 'connecting' | 'placing' | 'text' | null;

interface DragState {
	sx?: number;
	sy?: number;
	cx?: number;
	cy?: number;
	camX?: number;
	camY?: number;
	id?: string;
	orig?: Record<string, { x: number; y: number }>;
	moved?: boolean;
	ox?: number;
	oy?: number;
	ow?: number;
	oh?: number;
	fromId?: string;
	curX?: number;
	curY?: number;
	worldX?: number;
	worldY?: number;
	base?: Set<string>;
}

interface ClipboardState {
	elements: WhiteboardElement[];
	connections: Array<{ from: string; to: string }>;
}

export interface WhiteboardEngineOptions {
	canvas: HTMLCanvasElement;
	textarea: HTMLTextAreaElement;
	source: WhiteboardSource;
	theme: WhiteboardTheme;
	fontFamily: string;
	onChange: () => void;
	onUiState: (state: WhiteboardUiState) => void;
}

// Shape sizes are 20 mod 40, so their half-sizes are 10 mod 20 and centres of
// grid-aligned shapes share the same offset on both axes and can line up.
const DEFAULT_ELEMENT_SIZE: Record<WhiteboardElementType, { w: number; h: number }> = {
	note: { w: 60, h: 60 },
	rect: { w: 180, h: 100 },
	ellipse: { w: 180, h: 100 },
	text: { w: 120, h: 32 }
};

const DEFAULT_CONTROLS_WIDTH = 334;
const DEFAULT_CONTROLS_HEIGHT = 38;
const CONTROLS_GAP = 18;

export class WhiteboardEngine {
	private readonly canvas: HTMLCanvasElement;
	private readonly textarea: HTMLTextAreaElement;
	private readonly context: CanvasRenderingContext2D;
	private readonly measureContext: CanvasRenderingContext2D;
	private readonly fontFamily: string;
	private readonly onChange: () => void;
	private readonly onUiState: (state: WhiteboardUiState) => void;
	private readonly resizeObserver: ResizeObserver | undefined;

	private elements: WhiteboardElement[];
	private connections: WhiteboardConnection[];
	private camera: WhiteboardCamera = { x: 0, y: 0, zoom: 1 };
	private theme: WhiteboardTheme;
	private history: SnapshotHistory;

	private tool: WhiteboardTool = 'select';
	private selection = new Set<string>();
	private selectedConnectionId: string | null = null;
	private spaceHeld = false;
	private capturedPointerId: number | null = null;
	private capturedButton: number | null = null;
	private action: Action = null;
	private drag: DragState | null = null;
	private hoverConnectTarget: string | null = null;
	private clipboard: ClipboardState | null = null;
	private editingId: string | null = null;
	private editingInitialText = '';

	private width = 1;
	private height = 1;
	private dpr = 1;
	private controlsWidth = DEFAULT_CONTROLS_WIDTH;
	private controlsHeight = DEFAULT_CONTROLS_HEIGHT;
	private destroyed = false;

	constructor(options: WhiteboardEngineOptions) {
		this.canvas = options.canvas;
		this.textarea = options.textarea;
		this.fontFamily = options.fontFamily;
		this.theme = options.theme;
		this.onChange = options.onChange;
		this.onUiState = options.onUiState;

		const source = cloneWhiteboardSource(options.source);
		this.elements = source.elements;
		this.connections = source.connections;
		this.history = new SnapshotHistory(this.snapshot());

		const context = this.canvas.getContext('2d');
		if (!context) throw new Error('Could not start the whiteboard canvas.');
		this.context = context;

		const measureContext = document.createElement('canvas').getContext('2d');
		if (!measureContext) throw new Error('Could not measure whiteboard text.');
		this.measureContext = measureContext;

		this.textarea.style.display = 'none';
		this.resizeObserver =
			typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(() => this.resize());
	}

	start(): void {
		this.resizeObserver?.observe(this.canvas);
		this.resize();
		this.fitToContent();
		this.updateCursor();
		if (typeof document !== 'undefined' && document.fonts) {
			const fonts = document.fonts;
			void fonts.ready.then(() => {
				if (!this.destroyed) this.draw();
			});
		}
	}

	destroy(): void {
		this.destroyed = true;
		this.resizeObserver?.disconnect();
		this.editingId = null;
		this.textarea.style.display = 'none';
	}

	getSource(): WhiteboardSource {
		return {
			version: WHITEBOARD_SOURCE_VERSION,
			elements: this.elements.map((element) => ({ ...element })),
			connections: this.connections.map((connection) => ({ ...connection }))
		};
	}

	hasContent(): boolean {
		return this.elements.length > 0;
	}

	getUiState(): WhiteboardUiState {
		const editable = [...this.selection]
			.map((id) => this.elById(id))
			.filter((element): element is WhiteboardElement => element !== null);
		const selectedConnection = Boolean(this.selectedConnectionId);
		const colorable = editable.filter((element) => element.type !== 'text');
		const shapes = editable.filter((element) => element.type !== 'text');
		const showColor = !selectedConnection && colorable.length > 0;
		const showFont = !selectedConnection && editable.length > 0;
		const hiddenGesture =
			this.action === 'placing' ||
			this.action === 'rubberband' ||
			this.action === 'connecting' ||
			this.action === 'resizing' ||
			this.action === 'text';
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
				const centerX = ((minX + maxX) / 2) * this.camera.zoom + this.camera.x;
				left = Math.max(
					8,
					Math.min(this.width - this.controlsWidth - 8, centerX - this.controlsWidth / 2)
				);
				top = Math.max(
					8,
					minY * this.camera.zoom + this.camera.y - this.controlsHeight - CONTROLS_GAP
				);
			} else {
				left = Math.max(8, (this.width - this.controlsWidth) / 2);
				top = 8;
			}
		}

		const colors = new Set(colorable.map((element) => (element.color || '').toLowerCase()));
		const textAligns = new Set(
			editable.map((element) => element.textAlign || (element.type === 'text' ? 'left' : 'center'))
		);
		const verticalAligns = new Set(shapes.map((element) => element.verticalAlign || 'middle'));
		const selectionIds = new Set(editable.map((element) => element.id));
		const selectionKey = `${[...this.selection].sort().join(',')}|${this.selectedConnectionId ?? ''}`;
		return {
			tool: this.tool,
			canUndo: this.history.canUndo,
			canRedo: this.history.canRedo,
			zoom: this.camera.zoom,
			selectionKey,
			controls: {
				visible,
				showColor,
				showFont,
				activeColor: colors.size === 1 ? [...colors][0] : null,
				activeTextAlign: textAligns.size === 1 ? [...textAligns][0] : null,
				activeVerticalAlign: verticalAligns.size === 1 ? [...verticalAligns][0] : null,
				verticalAlignEnabled: shapes.length > 0,
				canSendToBack: canMoveElementsLayer(this.elements, selectionIds, 'toBack'),
				canSendBackward: canMoveElementsLayer(this.elements, selectionIds, 'backward'),
				canBringForward: canMoveElementsLayer(this.elements, selectionIds, 'forward'),
				canBringToFront: canMoveElementsLayer(this.elements, selectionIds, 'toFront'),
				left,
				top
			}
		};
	}

	setTheme(theme: WhiteboardTheme): void {
		this.theme = theme;
		this.draw();
	}

	focus(): void {
		this.canvas.focus({ preventScroll: true });
	}

	setTool(tool: WhiteboardTool): void {
		this.tool = tool;
		this.updateCursor();
		this.draw();
	}

	undo(): void {
		const snapshot = this.history.undo();
		if (snapshot === undefined) return;
		this.restoreSnapshot(snapshot);
		this.onChange();
		this.draw();
	}

	redo(): void {
		const snapshot = this.history.redo();
		if (snapshot === undefined) return;
		this.restoreSnapshot(snapshot);
		this.onChange();
		this.draw();
	}

	clearBoard(): void {
		if (this.elements.length === 0 && this.connections.length === 0) return;
		this.elements = [];
		this.connections = [];
		this.selection = new Set();
		this.selectedConnectionId = null;
		this.commit();
	}

	setColor(fill: string): void {
		let changed = false;
		for (const id of this.selection) {
			const element = this.elById(id);
			if (element && element.type !== 'text') {
				element.color = fill;
				changed = true;
			}
		}
		if (changed) this.commit();
	}

	adjustFontSize(delta: number): void {
		let changed = false;
		for (const id of this.selection) {
			const element = this.elById(id);
			if (!element) continue;
			const current = element.fontSize || (element.type === 'text' ? 24 : 16);
			const next = Math.max(8, Math.min(96, current + delta));
			if (next !== current) {
				element.fontSize = next;
				if (element.type === 'text') this.remeasure(element);
				changed = true;
			}
		}
		if (changed) this.commit();
	}

	setTextAlign(align: WhiteboardTextAlign): void {
		let changed = false;
		for (const id of this.selection) {
			const element = this.elById(id);
			if (!element) continue;
			if (element.textAlign !== align) {
				element.textAlign = align;
				changed = true;
			}
		}
		if (changed) this.commit();
	}

	setVerticalAlign(align: WhiteboardVerticalAlign): void {
		let changed = false;
		for (const id of this.selection) {
			const element = this.elById(id);
			if (!element || element.type === 'text') continue;
			if (element.verticalAlign !== align) {
				element.verticalAlign = align;
				changed = true;
			}
		}
		if (changed) this.commit();
	}

	moveLayer(command: WhiteboardLayerCommand): void {
		const result = moveElementsLayer(this.elements, this.selection, command);
		if (!result.changed) return;
		this.elements = result.elements;
		this.commit();
	}

	setControlsSize(width: number, height: number): void {
		const nextWidth = Math.max(1, Math.round(width));
		const nextHeight = Math.max(1, Math.round(height));
		if (nextWidth === this.controlsWidth && nextHeight === this.controlsHeight) return;
		this.controlsWidth = nextWidth;
		this.controlsHeight = nextHeight;
		this.draw();
	}

	deleteSelected(): void {
		if (this.selectedConnectionId) {
			this.connections = this.connections.filter(
				(connection) => connection.id !== this.selectedConnectionId
			);
			this.selectedConnectionId = null;
			this.commit();
			return;
		}
		if (this.selection.size === 0) return;
		const ids = this.selection;
		this.elements = this.elements.filter((element) => !ids.has(element.id));
		this.connections = this.connections.filter(
			(connection) => !ids.has(connection.from) && !ids.has(connection.to)
		);
		this.selection = new Set();
		this.commit();
	}

	zoomBy(factor: number): void {
		this.zoomAt(this.width / 2, this.height / 2, factor);
	}

	fitToContent(): void {
		const bounds = contentBounds(this.elements);
		if (!bounds) {
			this.camera = { x: 0, y: 0, zoom: 1 };
			this.draw();
			return;
		}
		const padding = 80;
		const zoom = clampZoom(
			Math.min(
				(this.width - padding * 2) / (bounds.width || 1),
				(this.height - padding * 2) / (bounds.height || 1)
			)
		);
		this.camera.zoom = Math.min(zoom, 1.5);
		this.camera.x =
			(this.width - bounds.width * this.camera.zoom) / 2 - bounds.minX * this.camera.zoom;
		this.camera.y =
			(this.height - bounds.height * this.camera.zoom) / 2 - bounds.minY * this.camera.zoom;
		this.draw();
	}

	async exportPreview(): Promise<Blob | null> {
		const bounds = contentBounds(this.elements, EXPORT_PADDING);
		if (!bounds) return null;

		const width = bounds.width;
		const height = bounds.height;
		const maxArea = MAX_EXPORT_SIDE * MAX_EXPORT_SIDE;
		let scale = 1;
		while (
			scale > 0.25 &&
			(width * scale > MAX_EXPORT_SIDE ||
				height * scale > MAX_EXPORT_SIDE ||
				width * scale * (height * scale) > maxArea)
		) {
			scale -= 0.25;
		}
		if (width * scale > MAX_EXPORT_SIDE || height * scale > MAX_EXPORT_SIDE) {
			throw new Error('The board is too large to export as a preview. Move items closer together.');
		}

		const offscreen = document.createElement('canvas');
		offscreen.width = Math.max(1, Math.ceil(width * scale));
		offscreen.height = Math.max(1, Math.ceil(height * scale));
		const context = offscreen.getContext('2d');
		if (!context) throw new Error('Could not render the whiteboard preview.');

		const palette = paletteFor('light');
		context.fillStyle = '#FFFFFF';
		context.fillRect(0, 0, offscreen.width, offscreen.height);
		context.setTransform(scale, 0, 0, scale, -bounds.minX * scale, -bounds.minY * scale);
		drawWhiteboard(context, this.elements, this.connections, null, palette, this.fontFamily);

		return await new Promise<Blob | null>((resolve) => {
			offscreen.toBlob((blob) => resolve(blob ?? null), 'image/png');
		});
	}

	resize(): void {
		this.dpr = Math.max(1, window.devicePixelRatio || 1);
		this.width = Math.max(1, Math.floor(this.canvas.clientWidth));
		this.height = Math.max(1, Math.floor(this.canvas.clientHeight));
		this.canvas.width = Math.floor(this.width * this.dpr);
		this.canvas.height = Math.floor(this.height * this.dpr);
		this.draw();
	}

	handlePointerDown(event: PointerEvent): void {
		if (this.editingId) this.closeEditor();
		if (this.action) return;

		this.canvas.focus({ preventScroll: true });
		const point = this.eventPoint(event);
		const world = this.toWorld(point.x, point.y);

		if (this.spaceHeld || this.tool === 'hand' || event.button === 1 || event.button === 2) {
			this.action = 'panning';
			this.drag = { sx: point.x, sy: point.y, camX: this.camera.x, camY: this.camera.y };
			this.capturePointer(event.pointerId, event.button);
			this.updateCursor();
			return;
		}
		if (event.button !== 0) return;
		this.capturePointer(event.pointerId, 0);

		if (this.tool === 'select') {
			if (this.selection.size === 1) {
				const selected = this.elById([...this.selection][0]);
				if (
					selected &&
					selected.type !== 'text' &&
					this.onResizeHandle(selected, world.x, world.y)
				) {
					this.action = 'resizing';
					this.drag = {
						id: selected.id,
						sx: world.x,
						sy: world.y,
						ox: selected.x,
						oy: selected.y,
						ow: selected.w,
						oh: selected.h
					};
					return;
				}
			}

			const hit = topElementAt(this.elements, world.x, world.y);
			if (hit) {
				this.selectedConnectionId = null;
				if (event.shiftKey) {
					if (this.selection.has(hit.id)) this.selection.delete(hit.id);
					else this.selection.add(hit.id);
				} else if (!this.selection.has(hit.id)) {
					this.selection = new Set([hit.id]);
				}
				this.action = 'moving';
				this.drag = { sx: world.x, sy: world.y, moved: false, orig: {} };
				for (const id of this.selection) {
					const element = this.elById(id);
					if (element) this.drag.orig![id] = { x: element.x, y: element.y };
				}
				this.draw();
				return;
			}

			const connection = connectionAt(
				this.connections,
				this.elements,
				world.x,
				world.y,
				6 / this.camera.zoom
			);
			if (connection) {
				this.selectedConnectionId = connection.id;
				this.selection = new Set();
				this.action = null;
				this.drag = null;
				this.draw();
				return;
			}

			if (!event.shiftKey) {
				this.selection = new Set();
				this.selectedConnectionId = null;
			}
			this.action = 'rubberband';
			this.drag = {
				sx: point.x,
				sy: point.y,
				cx: point.x,
				cy: point.y,
				base: new Set(this.selection)
			};
			this.draw();
			return;
		}

		if (this.tool === 'arrow') {
			const hit = topElementAt(this.elements, world.x, world.y);
			if (hit) {
				this.action = 'connecting';
				this.drag = { fromId: hit.id, curX: world.x, curY: world.y };
				this.draw();
			}
			return;
		}

		if (
			this.tool === 'note' ||
			this.tool === 'rect' ||
			this.tool === 'ellipse' ||
			this.tool === 'text'
		) {
			if (this.tool === 'text') {
				// Wait for pointerup before focusing the inline editor; the browser's
				// default pointerdown focus would otherwise blur the textarea again.
				this.action = 'text';
				this.drag = { sx: world.x, sy: world.y };
				return;
			}
			const element = this.makeElement(this.tool, world.x, world.y);
			element.w = 1;
			element.h = 1;
			this.elements.push(element);
			this.selection = new Set([element.id]);
			this.selectedConnectionId = null;
			this.action = 'placing';
			this.drag = { id: element.id, sx: world.x, sy: world.y };
			this.draw();
		}
	}

	handlePointerMove(event: PointerEvent): void {
		if (this.capturedPointerId !== null && event.pointerId !== this.capturedPointerId) return;
		const point = this.eventPoint(event);
		const world = this.toWorld(point.x, point.y);
		if (this.drag) {
			this.drag.worldX = world.x;
			this.drag.worldY = world.y;
		}

		if (this.action === 'panning' && this.drag) {
			this.camera.x = (this.drag.camX ?? 0) + (point.x - (this.drag.sx ?? 0));
			this.camera.y = (this.drag.camY ?? 0) + (point.y - (this.drag.sy ?? 0));
			this.draw();
			return;
		}
		if (
			(this.action === 'moving' || this.action === 'resizing' || this.action === 'placing') &&
			this.drag
		) {
			this.applySnapDrag(world, isSnapping(event));
			this.draw();
			return;
		}
		if (this.action === 'text') return;
		if (this.action === 'rubberband' && this.drag) {
			this.drag.cx = point.x;
			this.drag.cy = point.y;
			const first = this.toWorld(
				Math.min(this.drag.sx ?? 0, point.x),
				Math.min(this.drag.sy ?? 0, point.y)
			);
			const second = this.toWorld(
				Math.max(this.drag.sx ?? 0, point.x),
				Math.max(this.drag.sy ?? 0, point.y)
			);
			const rect = {
				x: first.x,
				y: first.y,
				w: second.x - first.x,
				h: second.y - first.y
			};
			const nextSelection = new Set(this.drag.base ?? []);
			for (const element of this.elements) {
				if (
					rectsIntersect(rect, {
						x: element.x,
						y: element.y,
						w: element.w,
						h: element.h
					})
				) {
					nextSelection.add(element.id);
				}
			}
			this.selection = nextSelection;
			this.draw();
			return;
		}
		if (this.action === 'connecting' && this.drag) {
			this.drag.curX = world.x;
			this.drag.curY = world.y;
			const target = topElementAt(this.elements, world.x, world.y);
			this.hoverConnectTarget = target && target.id !== this.drag.fromId ? target.id : null;
			this.draw();
			return;
		}

		if (this.tool === 'select' && this.selection.size === 1) {
			const selected = this.elById([...this.selection][0]);
			this.canvas.style.cursor =
				selected && selected.type !== 'text' && this.onResizeHandle(selected, world.x, world.y)
					? 'nwse-resize'
					: '';
		} else if (this.canvas.style.cursor === 'nwse-resize') {
			this.canvas.style.cursor = '';
		}
	}

	handlePointerUp(event: PointerEvent): void {
		if (this.capturedPointerId !== null && event.pointerId !== this.capturedPointerId) return;
		if (
			this.action &&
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
		this.updateCursor();

		if (this.action === 'panning') {
			this.action = null;
			this.drag = null;
			return;
		}
		if (this.action === 'moving') {
			if (this.drag?.moved) this.commit();
			else this.draw();
			this.action = null;
			this.drag = null;
			return;
		}
		if (this.action === 'resizing') {
			this.commit();
			this.action = null;
			this.drag = null;
			return;
		}
		if (this.action === 'placing' && this.drag?.id) {
			const element = this.elById(this.drag.id);
			if (element) {
				if (element.w < MIN_WIDTH || element.h < MIN_HEIGHT) {
					const size = DEFAULT_ELEMENT_SIZE[element.type];
					element.w = size.w;
					element.h = size.h;
					const sx = this.drag.sx ?? 0;
					const sy = this.drag.sy ?? 0;
					element.x = isSnapping(event) ? snapToGrid(sx - size.w / 2) : sx - size.w / 2;
					element.y = isSnapping(event) ? snapToGrid(sy - size.h / 2) : sy - size.h / 2;
				}
				this.setTool('select');
				this.selection = new Set([element.id]);
				this.commit();
				if (element.type === 'note') this.openEditor(element);
			}
			this.action = null;
			this.drag = null;
			return;
		}
		if (this.action === 'text' && this.drag) {
			const sx = this.drag.sx ?? 0;
			const sy = this.drag.sy ?? 0;
			const element = this.makeElement(
				'text',
				isSnapping(event) ? snapToGrid(sx) : sx,
				isSnapping(event) ? snapToGrid(sy) : sy
			);
			this.elements.push(element);
			this.selection = new Set([element.id]);
			this.selectedConnectionId = null;
			this.action = null;
			this.drag = null;
			this.setTool('select');
			this.openEditor(element);
			return;
		}
		if (this.action === 'rubberband') {
			this.action = null;
			this.drag = null;
			this.draw();
			return;
		}
		if (this.action === 'connecting' && this.drag) {
			if (this.hoverConnectTarget && this.hoverConnectTarget !== this.drag.fromId) {
				const exists = this.connections.some(
					(connection) =>
						(connection.from === this.drag!.fromId && connection.to === this.hoverConnectTarget) ||
						(connection.from === this.hoverConnectTarget && connection.to === this.drag!.fromId)
				);
				if (!exists) {
					this.connections.push({
						id: createWhiteboardId('c'),
						from: this.drag.fromId!,
						to: this.hoverConnectTarget
					});
					this.commit();
				}
			}
			this.hoverConnectTarget = null;
			this.action = null;
			this.drag = null;
			this.draw();
		}
	}

	handlePointerCancel(event: PointerEvent): void {
		if (this.capturedPointerId !== null && event.pointerId !== this.capturedPointerId) return;
		this.cancelAction();
		this.draw();
	}

	handleDoubleClick(event: MouseEvent): void {
		const point = this.eventPoint(event);
		const world = this.toWorld(point.x, point.y);
		const hit = topElementAt(this.elements, world.x, world.y);
		if (hit) {
			this.selection = new Set([hit.id]);
			this.selectedConnectionId = null;
			this.draw();
			this.openEditor(hit);
		} else if (this.tool === 'select') {
			const element = this.makeElement('note', world.x - 90, world.y - 65);
			this.elements.push(element);
			this.selection = new Set([element.id]);
			this.commit();
			this.openEditor(element);
		}
	}

	handleWheel(event: WheelEvent): void {
		event.preventDefault();
		if (event.ctrlKey || event.metaKey || isMouseWheel(event)) {
			const point = this.eventPoint(event);
			this.zoomAt(point.x, point.y, Math.exp(-event.deltaY * 0.0015));
		} else {
			this.camera.x -= event.deltaX;
			this.camera.y -= event.deltaY;
			this.draw();
		}
	}

	handleKeydown(event: KeyboardEvent): void {
		if (this.editingId) return;
		this.refreshDragSnapping(event);
		const meta = event.metaKey || event.ctrlKey;
		const key = event.key.toLowerCase();

		if (meta && key === 'z') {
			event.preventDefault();
			if (event.shiftKey) this.redo();
			else this.undo();
			return;
		}
		if (meta && key === 'y') {
			event.preventDefault();
			this.redo();
			return;
		}
		if (meta && key === 'a') {
			event.preventDefault();
			this.selection = new Set(this.elements.map((element) => element.id));
			this.selectedConnectionId = null;
			this.draw();
			return;
		}
		if (meta && key === 'd') {
			event.preventDefault();
			this.duplicateSelected();
			return;
		}
		if (meta && key === 'c') {
			if (this.selection.size > 0) {
				event.preventDefault();
				this.copySelection();
			}
			return;
		}
		if (meta && key === 'x') {
			if (this.selection.size > 0) {
				event.preventDefault();
				this.copySelection();
				this.deleteSelected();
			}
			return;
		}
		if (meta && key === 'v') {
			if (this.clipboard) {
				event.preventDefault();
				this.pasteClipboard();
			}
			return;
		}

		if (event.key === 'Delete' || event.key === 'Backspace') {
			event.preventDefault();
			this.deleteSelected();
			return;
		}
		if (event.key === 'Escape') {
			if (this.action) this.cancelAction();
			else {
				this.selection = new Set();
				this.selectedConnectionId = null;
			}
			this.draw();
			return;
		}
		if (event.code === 'Space' && !this.spaceHeld) {
			const active = document.activeElement;
			if (active && (active.tagName === 'BUTTON' || active.tagName === 'INPUT')) return;
			this.spaceHeld = true;
			this.updateCursor();
			event.preventDefault();
			return;
		}
		if (meta || event.altKey) return;

		const tools: Record<string, WhiteboardTool> = {
			v: 'select',
			h: 'hand',
			n: 'note',
			r: 'rect',
			o: 'ellipse',
			t: 'text',
			a: 'arrow'
		};
		const tool = tools[key];
		if (tool) this.setTool(tool);
	}

	handleKeyup(event: KeyboardEvent): void {
		this.refreshDragSnapping(event);
		if (event.code === 'Space' && this.spaceHeld) {
			this.spaceHeld = false;
			this.updateCursor();
		}
	}

	handleEditorInput(): void {
		if (!this.editingId) return;
		const element = this.elById(this.editingId);
		if (!element) return;
		element.text = this.textarea.value;
		if (element.type === 'text') {
			this.remeasure(element);
			this.autoGrowEditor();
		}
		this.draw();
	}

	handleEditorBlur(): void {
		this.closeEditor();
	}

	handleEditorKeydown(event: KeyboardEvent): void {
		event.stopPropagation();
		if (event.key === 'Escape') {
			event.preventDefault();
			this.closeEditor();
			this.focus();
			return;
		}
		if (event.key === 'Enter' && !event.shiftKey && this.editingId) {
			const element = this.elById(this.editingId);
			if (element?.type === 'text') {
				event.preventDefault();
				this.closeEditor();
			}
		}
	}

	private snapshot(): string {
		return JSON.stringify({ elements: this.elements, connections: this.connections });
	}

	private restoreSnapshot(snapshot: string): void {
		const parsed = JSON.parse(snapshot) as {
			elements?: WhiteboardElement[];
			connections?: WhiteboardConnection[];
		};
		this.elements = parsed.elements ?? [];
		this.connections = parsed.connections ?? [];
		this.selection = new Set();
		this.selectedConnectionId = null;
	}

	private pushHistory(): boolean {
		return this.history.push(this.snapshot());
	}

	private commit(): void {
		const changed = this.pushHistory();
		if (changed) this.onChange();
		this.draw();
	}

	private elById(id: string): WhiteboardElement | null {
		return this.elements.find((element) => element.id === id) ?? null;
	}

	private toWorld(screenX: number, screenY: number): Point {
		return {
			x: (screenX - this.camera.x) / this.camera.zoom,
			y: (screenY - this.camera.y) / this.camera.zoom
		};
	}

	private eventPoint(event: { clientX: number; clientY: number }): Point {
		const rect = this.canvas.getBoundingClientRect();
		return { x: event.clientX - rect.left, y: event.clientY - rect.top };
	}

	private applySnapDrag(world: Point, snapping: boolean): void {
		if (!this.drag) return;
		if (this.action === 'moving') {
			const dx = world.x - (this.drag.sx ?? 0);
			const dy = world.y - (this.drag.sy ?? 0);
			if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) this.drag.moved = true;
			let adjustedDx = dx;
			let adjustedDy = dy;
			if (snapping && this.drag.orig) {
				const snapped = snapMoveDelta(Object.values(this.drag.orig), dx, dy);
				adjustedDx = snapped.dx;
				adjustedDy = snapped.dy;
			}
			for (const id of this.selection) {
				const element = this.elById(id);
				const origin = this.drag.orig?.[id];
				if (element && origin) {
					element.x = origin.x + adjustedDx;
					element.y = origin.y + adjustedDy;
				}
			}
			return;
		}
		if (this.action === 'resizing' && this.drag.id) {
			const element = this.elById(this.drag.id);
			if (!element) return;
			const width = (this.drag.ow ?? 0) + (world.x - (this.drag.sx ?? 0));
			const height = (this.drag.oh ?? 0) + (world.y - (this.drag.sy ?? 0));
			element.w = snapping ? snapSize(width, MIN_WIDTH) : Math.max(MIN_WIDTH, width);
			element.h = snapping ? snapSize(height, MIN_HEIGHT) : Math.max(MIN_HEIGHT, height);
			this.syncEditor();
			return;
		}
		if (this.action === 'placing' && this.drag.id) {
			const element = this.elById(this.drag.id);
			if (!element) return;
			const sx = this.drag.sx ?? 0;
			const sy = this.drag.sy ?? 0;
			const startX = snapping ? snapToGrid(sx) : sx;
			const startY = snapping ? snapToGrid(sy) : sy;
			const endX = snapping ? snapToGrid(world.x) : world.x;
			const endY = snapping ? snapToGrid(world.y) : world.y;
			element.x = Math.min(startX, endX);
			element.y = Math.min(startY, endY);
			element.w = Math.abs(endX - startX);
			element.h = Math.abs(endY - startY);
		}
	}

	private refreshDragSnapping(event: {
		altKey: boolean;
		shiftKey: boolean;
		ctrlKey: boolean;
		metaKey: boolean;
	}): void {
		if (!this.drag || this.drag.worldX === undefined || this.drag.worldY === undefined) return;
		if (this.action !== 'moving' && this.action !== 'resizing' && this.action !== 'placing') return;
		this.applySnapDrag({ x: this.drag.worldX, y: this.drag.worldY }, isSnapping(event));
		this.draw();
	}

	private makeElement(type: WhiteboardElementType, x: number, y: number): WhiteboardElement {
		const size = DEFAULT_ELEMENT_SIZE[type];
		const element: WhiteboardElement = {
			id: createWhiteboardId(type),
			type,
			x,
			y,
			w: size.w,
			h: size.h,
			text: '',
			color: DEFAULT_WHITEBOARD_FILL[type],
			textAlign: DEFAULT_WHITEBOARD_TEXT_ALIGN[type],
			verticalAlign: DEFAULT_WHITEBOARD_VERTICAL_ALIGN[type]
		};
		if (type === 'text') element.fontSize = 24;
		return element;
	}

	private remeasure(element: WhiteboardElement): void {
		remeasureText(this.measureContext, element, this.fontFamily);
	}

	private onResizeHandle(element: WhiteboardElement, px: number, py: number): boolean {
		const handleSize = (RESIZE_HANDLE + 4) / this.camera.zoom;
		return (
			Math.abs(px - (element.x + element.w)) <= handleSize &&
			Math.abs(py - (element.y + element.h)) <= handleSize
		);
	}

	private cancelAction(): void {
		if (this.drag) {
			if (this.action === 'placing' && this.drag.id) {
				this.elements = this.elements.filter((element) => element.id !== this.drag!.id);
				this.selection.delete(this.drag.id);
			} else if (this.action === 'moving' && this.drag.orig) {
				for (const id of Object.keys(this.drag.orig)) {
					const element = this.elById(id);
					const origin = this.drag.orig[id];
					if (element && origin) {
						element.x = origin.x;
						element.y = origin.y;
					}
				}
			} else if (this.action === 'resizing' && this.drag.id) {
				const element = this.elById(this.drag.id);
				if (element) {
					element.x = this.drag.ox ?? element.x;
					element.y = this.drag.oy ?? element.y;
					element.w = this.drag.ow ?? element.w;
					element.h = this.drag.oh ?? element.h;
				}
			}
		}
		this.action = null;
		this.drag = null;
		this.hoverConnectTarget = null;
		try {
			if (this.capturedPointerId !== null) {
				this.canvas.releasePointerCapture(this.capturedPointerId);
			}
		} catch {
			// Pointer capture may already have been released by the browser.
		}
		this.capturedPointerId = null;
		this.capturedButton = null;
		this.updateCursor();
	}

	private capturePointer(pointerId: number, button: number): void {
		try {
			this.canvas.setPointerCapture(pointerId);
		} catch {
			// Pointer capture is best effort (for example, synthetic test events).
		}
		this.capturedPointerId = pointerId;
		this.capturedButton = button;
	}

	private updateCursor(): void {
		if (this.action === 'panning') {
			this.canvas.style.cursor = 'grabbing';
		} else if (this.spaceHeld || this.tool === 'hand') {
			this.canvas.style.cursor = 'grab';
		} else if (
			this.tool === 'note' ||
			this.tool === 'rect' ||
			this.tool === 'ellipse' ||
			this.tool === 'text' ||
			this.tool === 'arrow'
		) {
			this.canvas.style.cursor = 'crosshair';
		} else {
			this.canvas.style.cursor = '';
		}
	}

	private zoomAt(screenX: number, screenY: number, factor: number): void {
		const before = this.toWorld(screenX, screenY);
		this.camera.zoom = clampZoom(this.camera.zoom * factor);
		this.camera.x = screenX - before.x * this.camera.zoom;
		this.camera.y = screenY - before.y * this.camera.zoom;
		this.draw();
	}

	private copySelection(): void {
		if (this.selection.size === 0) return;
		const elements = this.elements
			.filter((element) => this.selection.has(element.id))
			.map((element) => ({ ...element }));
		const ids = new Set(elements.map((element) => element.id));
		const connections = this.connections
			.filter((connection) => ids.has(connection.from) && ids.has(connection.to))
			.map((connection) => ({ from: connection.from, to: connection.to }));
		this.clipboard = { elements, connections };
	}

	private pasteClipboard(): void {
		if (!this.clipboard || this.clipboard.elements.length === 0) return;
		const idMap: Record<string, string> = {};
		const clones: WhiteboardElement[] = [];
		for (const element of this.clipboard.elements) {
			const clone = { ...element };
			clone.id = createWhiteboardId(element.type);
			clone.x += GRID_STEP;
			clone.y += GRID_STEP;
			idMap[element.id] = clone.id;
			clones.push(clone);
		}
		this.elements.push(...clones);
		for (const connection of this.clipboard.connections) {
			if (idMap[connection.from] && idMap[connection.to]) {
				this.connections.push({
					id: createWhiteboardId('c'),
					from: idMap[connection.from],
					to: idMap[connection.to]
				});
			}
		}
		for (const element of this.clipboard.elements) {
			element.x += GRID_STEP;
			element.y += GRID_STEP;
		}
		this.selection = new Set(clones.map((element) => element.id));
		this.selectedConnectionId = null;
		this.commit();
	}

	private duplicateSelected(): void {
		if (this.selection.size === 0) return;
		const idMap: Record<string, string> = {};
		const clones: WhiteboardElement[] = [];
		for (const element of this.elements) {
			if (!this.selection.has(element.id)) continue;
			const clone = { ...element };
			clone.id = createWhiteboardId(element.type);
			clone.x += GRID_STEP;
			clone.y += GRID_STEP;
			idMap[element.id] = clone.id;
			clones.push(clone);
		}
		this.elements.push(...clones);
		for (const connection of this.connections.slice()) {
			if (idMap[connection.from] && idMap[connection.to]) {
				this.connections.push({
					id: createWhiteboardId('c'),
					from: idMap[connection.from],
					to: idMap[connection.to]
				});
			}
		}
		this.selection = new Set(clones.map((element) => element.id));
		this.selectedConnectionId = null;
		this.commit();
	}

	private openEditor(element: WhiteboardElement): void {
		this.closeEditor();
		this.editingId = element.id;
		this.editingInitialText = element.text || '';
		this.textarea.value = element.text || '';
		this.textarea.style.display = 'block';
		this.textarea.style.textAlign =
			element.textAlign || (element.type === 'text' ? 'left' : 'center');
		this.syncEditor();
		this.draw();
		this.textarea.focus();
		this.textarea.setSelectionRange(this.textarea.value.length, this.textarea.value.length);
		if (element.type === 'text') this.autoGrowEditor();
	}

	private closeEditor(): void {
		if (!this.editingId) return;
		const element = this.elById(this.editingId);
		const nextText = this.textarea.value;
		const changed = nextText !== this.editingInitialText;
		const removed = element?.type === 'text' && nextText.trim() === '';
		if (element) element.text = nextText;
		this.editingId = null;
		this.textarea.style.display = 'none';
		this.textarea.value = '';

		if (element) {
			if (removed) {
				this.elements = this.elements.filter((item) => item.id !== element.id);
				this.selection.delete(element.id);
			} else if (element.type === 'text') {
				this.remeasure(element);
			}
		}
		if (changed || removed) this.commit();
		else this.draw();
	}

	private autoGrowEditor(): void {
		if (!this.editingId) return;
		const element = this.elById(this.editingId);
		if (!element || element.type !== 'text') return;
		this.textarea.style.height = 'auto';
		this.textarea.style.height = `${this.textarea.scrollHeight}px`;
	}

	private syncEditor(): void {
		if (!this.editingId) return;
		const element = this.elById(this.editingId);
		if (!element) return;
		const palette = paletteFor(this.theme);
		const zoom = this.camera.zoom;
		const screenX = element.x * zoom + this.camera.x;
		const screenY = element.y * zoom + this.camera.y;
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
			const lines = wrapText(
				this.measureContext,
				element.text || '',
				fontFor(element, this.fontFamily),
				Math.max(1, element.w - TEXT_PADDING * 2)
			);
			const textTop = shapeTextTop(element, lines.length);
			this.textarea.style.left = `${screenX}px`;
			this.textarea.style.width = `${element.w * zoom}px`;
			this.textarea.style.height = `${element.h * zoom}px`;
			this.textarea.style.padding = `${Math.max(0, textTop - element.y) * zoom}px ${padding}px ${padding}px`;
		}
	}

	private draw(): void {
		const context = this.context;
		const palette = paletteFor(this.theme);
		const dpr = this.dpr;

		context.setTransform(dpr, 0, 0, dpr, 0, 0);
		context.clearRect(0, 0, this.width, this.height);
		context.fillStyle = palette.background;
		context.fillRect(0, 0, this.width, this.height);

		drawGrid(context, this.width, this.height, this.camera, palette);

		context.setTransform(
			this.camera.zoom * dpr,
			0,
			0,
			this.camera.zoom * dpr,
			this.camera.x * dpr,
			this.camera.y * dpr
		);
		drawWhiteboard(
			context,
			this.elements,
			this.connections,
			this.selectedConnectionId,
			palette,
			this.fontFamily,
			this.editingId
		);
		this.drawConnectingPreview(context, palette);
		this.drawSelection(context, palette);

		context.setTransform(dpr, 0, 0, dpr, 0, 0);
		this.drawRubberband(context, palette);

		this.syncEditor();
		this.onUiState(this.getUiState());
	}

	private drawConnectingPreview(context: CanvasRenderingContext2D, palette: RenderPalette): void {
		if (this.action !== 'connecting' || !this.drag) return;
		const from = this.drag.fromId ? this.elById(this.drag.fromId) : null;
		if (!from) return;
		const targetX = this.drag.curX ?? 0;
		const targetY = this.drag.curY ?? 0;
		const start = edgePoint(from, targetX, targetY);
		let end: Point = { x: targetX, y: targetY };
		if (this.hoverConnectTarget && this.hoverConnectTarget !== from.id) {
			const target = this.elById(this.hoverConnectTarget);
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

	private drawSelection(context: CanvasRenderingContext2D, palette: RenderPalette): void {
		if (this.hoverConnectTarget && this.action === 'connecting') {
			const target = this.elById(this.hoverConnectTarget);
			if (target) this.outline(context, target, palette.selection, 2.5);
		}
		for (const id of this.selection) {
			const element = this.elById(id);
			if (element) this.outline(context, element, palette.selection, 1.5);
		}
		if (this.selection.size === 1) {
			const element = this.elById([...this.selection][0]);
			if (element && element.type !== 'text') {
				const handleSize = RESIZE_HANDLE / this.camera.zoom;
				const handleX = element.x + element.w;
				const handleY = element.y + element.h;
				context.fillStyle = palette.handleFill;
				context.strokeStyle = palette.handleStroke;
				context.lineWidth = 1.5 / this.camera.zoom;
				context.beginPath();
				context.arc(handleX, handleY, handleSize / 1.6, 0, Math.PI * 2);
				context.fill();
				context.stroke();
			}
		}
	}

	private outline(
		context: CanvasRenderingContext2D,
		element: WhiteboardElement,
		color: string,
		width: number
	): void {
		context.strokeStyle = color;
		context.lineWidth = width / this.camera.zoom;
		const margin = 4 / this.camera.zoom;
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

	private drawRubberband(context: CanvasRenderingContext2D, palette: RenderPalette): void {
		if (this.action !== 'rubberband' || !this.drag) return;
		const x = Math.min(this.drag.sx ?? 0, this.drag.cx ?? 0);
		const y = Math.min(this.drag.sy ?? 0, this.drag.cy ?? 0);
		const width = Math.abs((this.drag.cx ?? 0) - (this.drag.sx ?? 0));
		const height = Math.abs((this.drag.cy ?? 0) - (this.drag.sy ?? 0));
		context.fillStyle = palette.rubberbandFill;
		context.strokeStyle = palette.rubberbandStroke;
		context.lineWidth = 1;
		context.fillRect(x, y, width, height);
		context.strokeRect(x + 0.5, y + 0.5, width, height);
	}
}
