import {
	DEFAULT_WHITEBOARD_FILL,
	DEFAULT_WHITEBOARD_TEXT_ALIGN,
	DEFAULT_WHITEBOARD_VERTICAL_ALIGN,
	GRID_STEP,
	MIN_HEIGHT,
	MIN_WIDTH,
	RESIZE_HANDLE
} from '../engine/constants';
import {
	clampZoom,
	connectionAt,
	contentBounds,
	elementRect,
	rectsIntersect,
	topElementAt,
	type Point
} from '../engine/geometry';
import { SnapshotHistory } from '../engine/history';
import { isMouseWheel } from '../engine/input';
import { moveElementsLayer } from '../engine/order';
import { isSnapping, snapMoveDelta, snapSize, snapToGrid } from '../engine/snap';
import {
	cloneWhiteboardSource,
	createWhiteboardId,
	WHITEBOARD_SOURCE_VERSION
} from '../engine/source';
import { measureElementText } from '../engine/text';
import type {
	WhiteboardCamera,
	WhiteboardConnection,
	WhiteboardElement,
	WhiteboardElementType,
	WhiteboardLayerCommand,
	WhiteboardSource,
	WhiteboardTextAlign,
	WhiteboardTool,
	WhiteboardVerticalAlign
} from '../engine/types';
import type {
	WhiteboardCommand,
	WhiteboardGesturePreview,
	WhiteboardIntent,
	WhiteboardModifiers,
	WhiteboardResizeHandlePreview,
	WhiteboardScene,
	WhiteboardSessionSubscriber,
	WhiteboardTextMeasurer
} from './intents';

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

export interface WhiteboardSessionOptions {
	source: WhiteboardSource;
	fontFamily: string;
	textMeasurer: WhiteboardTextMeasurer;
}

// Shape sizes are 20 mod 40, so their half-sizes are 10 mod 20 and centres of
// grid-aligned shapes share the same offset on both axes and can line up.
const DEFAULT_ELEMENT_SIZE: Record<WhiteboardElementType, { w: number; h: number }> = {
	note: { w: 60, h: 60 },
	rect: { w: 180, h: 100 },
	ellipse: { w: 180, h: 100 },
	text: { w: 120, h: 32 }
};

export class WhiteboardSession {
	private readonly fontFamily: string;
	private readonly textMeasurer: WhiteboardTextMeasurer;
	private readonly subscribers = new Set<WhiteboardSessionSubscriber>();

	private elements: WhiteboardElement[];
	private connections: WhiteboardConnection[];
	private camera: WhiteboardCamera = { x: 0, y: 0, zoom: 1 };
	private readonly history: SnapshotHistory;

	private tool: WhiteboardTool = 'select';
	private selection = new Set<string>();
	private selectedConnectionId: string | null = null;
	private spaceHeld = false;
	private action: Action = null;
	private drag: DragState | null = null;
	private hoverConnectTarget: string | null = null;
	private clipboard: ClipboardState | null = null;
	private editingId: string | null = null;
	private editingText = '';
	private editingInitialText = '';

	private width = 1;
	private height = 1;

	constructor(options: WhiteboardSessionOptions) {
		this.fontFamily = options.fontFamily;
		this.textMeasurer = options.textMeasurer;

		const source = cloneWhiteboardSource(options.source);
		this.elements = source.elements;
		this.connections = source.connections;
		this.history = new SnapshotHistory(this.snapshot());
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

	getScene(): WhiteboardScene {
		return {
			elements: this.elements.map((element) => ({ ...element })),
			connections: this.connections.map((connection) => ({ ...connection })),
			selection: new Set(this.selection),
			selectedConnectionId: this.selectedConnectionId,
			editingId: this.editingId,
			editingText: this.editingId ? this.editingText : '',
			hoverConnectTargetId: this.hoverConnectTarget,
			resizeHandle: this.getResizeHandle(),
			gesture: this.getGesturePreview(),
			camera: { ...this.camera },
			viewport: { width: this.width, height: this.height },
			tool: this.tool,
			canUndo: this.history.canUndo,
			canRedo: this.history.canRedo,
			spaceHeld: this.spaceHeld,
			hasClipboard: this.clipboard !== null
		};
	}

	subscribe(subscriber: WhiteboardSessionSubscriber): () => void {
		this.subscribers.add(subscriber);
		return () => {
			this.subscribers.delete(subscriber);
		};
	}

	dispatch(intent: WhiteboardIntent): void {
		switch (intent.type) {
			case 'pointerDown':
				this.pointerDown(intent);
				return;
			case 'pointerMove':
				this.pointerMove(intent);
				return;
			case 'pointerUp':
				this.pointerUp(intent);
				return;
			case 'pointerCancel':
				this.cancelAction();
				this.emitViewChange();
				return;
			case 'doubleClick':
				this.doubleClick(intent);
				return;
			case 'wheel':
				this.wheel(intent);
				return;
			case 'keyDown':
				this.keyDown(intent);
				return;
			case 'keyUp':
				this.keyUp(intent);
				return;
			case 'command':
				this.runCommand(intent.command);
				return;
			case 'textInput':
				this.textInput(intent.value);
				return;
			case 'textCommit':
			case 'textCancel':
				this.closeEditorWith(intent.value);
				return;
		}
	}

	private runCommand(command: WhiteboardCommand): void {
		switch (command.type) {
			case 'setTool':
				this.setTool(command.tool);
				return;
			case 'undo':
				this.undo();
				return;
			case 'redo':
				this.redo();
				return;
			case 'clearBoard':
				this.clearBoard();
				return;
			case 'setColor':
				this.setColor(command.color);
				return;
			case 'adjustFontSize':
				this.adjustFontSize(command.delta);
				return;
			case 'setFontSize':
				this.setFontSize(command.size);
				return;
			case 'setTextAlign':
				this.setTextAlign(command.align);
				return;
			case 'setVerticalAlign':
				this.setVerticalAlign(command.align);
				return;
			case 'moveLayer':
				this.moveLayer(command.command);
				return;
			case 'deleteSelection':
				this.deleteSelected();
				return;
			case 'zoom':
				this.zoomBy(command.factor);
				return;
			case 'fit':
				this.fitToContent();
				return;
			case 'resizeViewport':
				this.resizeViewport(command.width, command.height);
				return;
		}
	}

	private setTool(tool: WhiteboardTool): void {
		this.tool = tool;
		this.emitViewChange();
	}

	private undo(): void {
		const snapshot = this.history.undo();
		if (snapshot === undefined) return;
		this.restoreSnapshot(snapshot);
		this.emitDocumentCommit();
		this.emitViewChange();
	}

	private redo(): void {
		const snapshot = this.history.redo();
		if (snapshot === undefined) return;
		this.restoreSnapshot(snapshot);
		this.emitDocumentCommit();
		this.emitViewChange();
	}

	private clearBoard(): void {
		if (this.elements.length === 0 && this.connections.length === 0) return;
		this.elements = [];
		this.connections = [];
		this.selection = new Set();
		this.selectedConnectionId = null;
		this.commit();
	}

	private setColor(fill: string): void {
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

	private adjustFontSize(delta: number): void {
		this.applyFontSize((current) => current + delta);
	}

	private setFontSize(size: number): void {
		this.applyFontSize(() => Math.round(size));
	}

	private applyFontSize(next: (current: number) => number): void {
		let changed = false;
		for (const id of this.selection) {
			const element = this.elById(id);
			if (!element) continue;
			const current = element.fontSize || (element.type === 'text' ? 24 : 16);
			const resolved = Math.max(8, Math.min(96, next(current)));
			if (resolved !== current) {
				element.fontSize = resolved;
				if (element.type === 'text') this.remeasure(element);
				changed = true;
			}
		}
		if (changed) this.commit();
	}

	private setTextAlign(align: WhiteboardTextAlign): void {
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

	private setVerticalAlign(align: WhiteboardVerticalAlign): void {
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

	private moveLayer(command: WhiteboardLayerCommand): void {
		const result = moveElementsLayer(this.elements, this.selection, command);
		if (!result.changed) return;
		this.elements = result.elements;
		this.commit();
	}

	private deleteSelected(): void {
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

	private zoomBy(factor: number): void {
		this.zoomAt(this.width / 2, this.height / 2, factor);
	}

	private fitToContent(): void {
		const bounds = contentBounds(this.elements);
		if (!bounds) {
			this.camera = { x: 0, y: 0, zoom: 1 };
			this.emitViewChange();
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
		this.emitViewChange();
	}

	private resizeViewport(width: number, height: number): void {
		this.width = Math.max(1, Math.floor(width));
		this.height = Math.max(1, Math.floor(height));
		this.emitViewChange();
	}

	private pointerDown(intent: Extract<WhiteboardIntent, { type: 'pointerDown' }>): void {
		if (this.editingId) this.closeEditor();
		if (this.action) return;

		const point = { x: intent.x, y: intent.y };
		const world = this.toWorld(point.x, point.y);

		if (this.spaceHeld || this.tool === 'hand' || intent.button === 1 || intent.button === 2) {
			this.action = 'panning';
			this.drag = { sx: point.x, sy: point.y, camX: this.camera.x, camY: this.camera.y };
			this.emitViewChange();
			return;
		}
		if (intent.button !== 0) return;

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
					this.emitViewChange();
					return;
				}
			}

			const hit = topElementAt(this.elements, world.x, world.y);
			if (hit) {
				this.selectedConnectionId = null;
				if (intent.modifiers.shiftKey) {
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
				this.emitViewChange();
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
				this.emitViewChange();
				return;
			}

			if (!intent.modifiers.shiftKey) {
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
			this.emitViewChange();
			return;
		}

		if (this.tool === 'arrow') {
			const hit = topElementAt(this.elements, world.x, world.y);
			if (hit) {
				this.action = 'connecting';
				this.drag = { fromId: hit.id, curX: world.x, curY: world.y };
				this.emitViewChange();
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
			this.emitViewChange();
		}
	}

	private pointerMove(intent: Extract<WhiteboardIntent, { type: 'pointerMove' }>): void {
		const point = { x: intent.x, y: intent.y };
		const world = this.toWorld(point.x, point.y);
		if (this.drag) {
			this.drag.worldX = world.x;
			this.drag.worldY = world.y;
		}

		if (this.action === 'panning' && this.drag) {
			this.camera.x = (this.drag.camX ?? 0) + (point.x - (this.drag.sx ?? 0));
			this.camera.y = (this.drag.camY ?? 0) + (point.y - (this.drag.sy ?? 0));
			this.emitViewChange();
			return;
		}
		if (
			(this.action === 'moving' || this.action === 'resizing' || this.action === 'placing') &&
			this.drag
		) {
			this.applySnapDrag(world, isSnapping(intent.modifiers));
			this.emitViewChange();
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
				if (rectsIntersect(rect, elementRect(element))) {
					nextSelection.add(element.id);
				}
			}
			this.selection = nextSelection;
			this.emitViewChange();
			return;
		}
		if (this.action === 'connecting' && this.drag) {
			this.drag.curX = world.x;
			this.drag.curY = world.y;
			const target = topElementAt(this.elements, world.x, world.y);
			this.hoverConnectTarget = target && target.id !== this.drag.fromId ? target.id : null;
			this.emitViewChange();
		}
	}

	private pointerUp(intent: Extract<WhiteboardIntent, { type: 'pointerUp' }>): void {
		if (this.action === 'panning') {
			this.action = null;
			this.drag = null;
			this.emitViewChange();
			return;
		}
		if (this.action === 'moving') {
			const moved = this.drag?.moved;
			this.action = null;
			this.drag = null;
			if (moved) this.commit();
			else this.emitViewChange();
			return;
		}
		if (this.action === 'resizing') {
			this.action = null;
			this.drag = null;
			this.commit();
			return;
		}
		if (this.action === 'placing' && this.drag?.id) {
			const drag = this.drag;
			this.action = null;
			this.drag = null;
			const element = drag.id ? this.elById(drag.id) : null;
			if (element) {
				if (element.w < MIN_WIDTH || element.h < MIN_HEIGHT) {
					const size = DEFAULT_ELEMENT_SIZE[element.type];
					element.w = size.w;
					element.h = size.h;
					const sx = drag.sx ?? 0;
					const sy = drag.sy ?? 0;
					element.x = isSnapping(intent.modifiers) ? snapToGrid(sx - size.w / 2) : sx - size.w / 2;
					element.y = isSnapping(intent.modifiers) ? snapToGrid(sy - size.h / 2) : sy - size.h / 2;
				}
				this.setTool('select');
				this.selection = new Set([element.id]);
				this.commit();
				if (element.type === 'note') this.openEditor(element);
			} else {
				this.emitViewChange();
			}
			return;
		}
		if (this.action === 'text' && this.drag) {
			const sx = this.drag.sx ?? 0;
			const sy = this.drag.sy ?? 0;
			this.action = null;
			this.drag = null;
			const element = this.makeElement(
				'text',
				isSnapping(intent.modifiers) ? snapToGrid(sx) : sx,
				isSnapping(intent.modifiers) ? snapToGrid(sy) : sy
			);
			this.elements.push(element);
			this.selection = new Set([element.id]);
			this.selectedConnectionId = null;
			this.setTool('select');
			this.openEditor(element);
			return;
		}
		if (this.action === 'rubberband') {
			this.action = null;
			this.drag = null;
			this.emitViewChange();
			return;
		}
		if (this.action === 'connecting' && this.drag) {
			const fromId = this.drag.fromId;
			const targetId = this.hoverConnectTarget;
			let added = false;
			if (fromId && targetId && targetId !== fromId) {
				const exists = this.connections.some(
					(connection) =>
						(connection.from === fromId && connection.to === targetId) ||
						(connection.from === targetId && connection.to === fromId)
				);
				if (!exists) {
					this.connections.push({
						id: createWhiteboardId('c'),
						from: fromId,
						to: targetId
					});
					added = true;
				}
			}
			this.hoverConnectTarget = null;
			this.action = null;
			this.drag = null;
			if (added) this.commit();
			else this.emitViewChange();
		}
	}

	private doubleClick(intent: Extract<WhiteboardIntent, { type: 'doubleClick' }>): void {
		const world = this.toWorld(intent.x, intent.y);
		const hit = topElementAt(this.elements, world.x, world.y);
		if (hit) {
			this.selection = new Set([hit.id]);
			this.selectedConnectionId = null;
			this.openEditor(hit);
		} else if (this.tool === 'select') {
			const element = this.makeElement('note', world.x - 90, world.y - 65);
			this.elements.push(element);
			this.selection = new Set([element.id]);
			this.commit();
			this.openEditor(element);
		}
	}

	private wheel(intent: Extract<WhiteboardIntent, { type: 'wheel' }>): void {
		const modifiers = intent.modifiers;
		if (
			modifiers.ctrlKey ||
			modifiers.metaKey ||
			isMouseWheel({ deltaX: intent.deltaX, deltaY: intent.deltaY, deltaMode: intent.deltaMode })
		) {
			this.zoomAt(intent.x, intent.y, Math.exp(-intent.deltaY * 0.0015));
		} else {
			this.camera.x -= intent.deltaX;
			this.camera.y -= intent.deltaY;
			this.emitViewChange();
		}
	}

	private keyDown(intent: Extract<WhiteboardIntent, { type: 'keyDown' }>): void {
		if (this.editingId) return;
		this.refreshDragSnapping(intent.modifiers);
		const meta = Boolean(intent.modifiers.metaKey || intent.modifiers.ctrlKey);
		const key = intent.key.toLowerCase();

		if (meta && key === 'z') {
			if (intent.modifiers.shiftKey) this.redo();
			else this.undo();
			return;
		}
		if (meta && key === 'y') {
			this.redo();
			return;
		}
		if (meta && key === 'a') {
			this.selection = new Set(this.elements.map((element) => element.id));
			this.selectedConnectionId = null;
			this.emitViewChange();
			return;
		}
		if (meta && key === 'd') {
			this.duplicateSelected();
			return;
		}
		if (meta && key === 'c') {
			if (this.selection.size > 0) this.copySelection();
			return;
		}
		if (meta && key === 'x') {
			if (this.selection.size > 0) {
				this.copySelection();
				this.deleteSelected();
			}
			return;
		}
		if (meta && key === 'v') {
			if (this.clipboard) this.pasteClipboard();
			return;
		}

		if (intent.key === 'Delete' || intent.key === 'Backspace') {
			this.deleteSelected();
			return;
		}
		if (intent.key === 'Escape') {
			if (this.action) this.cancelAction();
			else {
				this.selection = new Set();
				this.selectedConnectionId = null;
			}
			this.emitViewChange();
			return;
		}
		if (intent.code === 'Space' && !this.spaceHeld) {
			this.spaceHeld = true;
			this.emitViewChange();
			return;
		}
		if (meta || intent.modifiers.altKey) return;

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

	private keyUp(intent: Extract<WhiteboardIntent, { type: 'keyUp' }>): void {
		this.refreshDragSnapping(intent.modifiers);
		if (intent.code === 'Space' && this.spaceHeld) {
			this.spaceHeld = false;
			this.emitViewChange();
		}
	}

	private textInput(value: string): void {
		if (!this.editingId) return;
		this.editingText = value;
		const element = this.elById(this.editingId);
		if (!element) return;
		element.text = value;
		if (element.type === 'text') this.remeasure(element);
		this.emitViewChange();
	}

	private closeEditorWith(value: string | undefined): void {
		if (!this.editingId) return;
		if (value !== undefined) {
			this.editingText = value;
			const element = this.elById(this.editingId);
			if (element) element.text = value;
		}
		this.closeEditor();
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
		if (changed) this.emitDocumentCommit();
		this.emitViewChange();
	}

	private emitDocumentCommit(): void {
		for (const subscriber of [...this.subscribers]) {
			subscriber.onDocumentCommit?.();
		}
	}

	private emitViewChange(): void {
		const scene = this.getScene();
		for (const subscriber of [...this.subscribers]) {
			subscriber.onViewChange?.(scene);
		}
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

	private refreshDragSnapping(event: WhiteboardModifiers): void {
		if (!this.drag || this.drag.worldX === undefined || this.drag.worldY === undefined) return;
		if (this.action !== 'moving' && this.action !== 'resizing' && this.action !== 'placing') return;
		this.applySnapDrag({ x: this.drag.worldX, y: this.drag.worldY }, isSnapping(event));
		this.emitViewChange();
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
		measureElementText(
			(text, font) => this.textMeasurer.measureText(text, font),
			element,
			this.fontFamily
		);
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
	}

	private zoomAt(screenX: number, screenY: number, factor: number): void {
		const before = this.toWorld(screenX, screenY);
		this.camera.zoom = clampZoom(this.camera.zoom * factor);
		this.camera.x = screenX - before.x * this.camera.zoom;
		this.camera.y = screenY - before.y * this.camera.zoom;
		this.emitViewChange();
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
		this.editingText = element.text || '';
		this.emitViewChange();
	}

	private closeEditor(): void {
		if (!this.editingId) return;
		const element = this.elById(this.editingId);
		const nextText = this.editingText;
		const changed = nextText !== this.editingInitialText;
		const removed = element?.type === 'text' && nextText.trim() === '';
		if (element) element.text = nextText;
		this.editingId = null;
		this.editingText = '';
		this.editingInitialText = '';

		if (element) {
			if (removed) {
				this.elements = this.elements.filter((item) => item.id !== element.id);
				this.selection.delete(element.id);
			} else if (element.type === 'text') {
				this.remeasure(element);
			}
		}
		if (changed || removed) this.commit();
		else this.emitViewChange();
	}

	private getResizeHandle(): WhiteboardResizeHandlePreview | null {
		if (this.selection.size !== 1) return null;
		const element = this.elById([...this.selection][0]);
		if (!element || element.type === 'text') return null;
		return { elementId: element.id, x: element.x + element.w, y: element.y + element.h };
	}

	private getGesturePreview(): WhiteboardGesturePreview | null {
		switch (this.action) {
			case null:
				return null;
			case 'panning':
				return { kind: 'panning' };
			case 'moving':
				return { kind: 'moving' };
			case 'resizing':
				return { kind: 'resizing', elementId: this.drag?.id ?? '' };
			case 'placing':
				return { kind: 'placing', elementId: this.drag?.id ?? '' };
			case 'rubberband':
				return {
					kind: 'rubberband',
					startX: this.drag?.sx ?? 0,
					startY: this.drag?.sy ?? 0,
					endX: this.drag?.cx ?? 0,
					endY: this.drag?.cy ?? 0
				};
			case 'connecting':
				return {
					kind: 'connecting',
					fromId: this.drag?.fromId ?? '',
					targetX: this.drag?.curX ?? 0,
					targetY: this.drag?.curY ?? 0,
					hoverTargetId: this.hoverConnectTarget
				};
			case 'text':
				return { kind: 'text' };
		}
	}
}
