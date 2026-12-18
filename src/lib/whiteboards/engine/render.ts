/**
 * Portions of this module are adapted from offline-whiteboard by NoCodeWork.
 * Copyright (c) 2026 NoCodeWork (Mikołaj Brunka), MIT licensed.
 * See THIRD_PARTY_NOTICES.md for the full licence text.
 */
import { DEFAULT_WHITEBOARD_FILL, GRID_STEP, TEXT_PADDING, WHITEBOARD_COLORS } from './constants';
import { connectionGeometry } from './geometry';
import type {
	WhiteboardCamera,
	WhiteboardConnection,
	WhiteboardElement,
	WhiteboardTheme
} from './types';

export interface RenderPalette {
	background: string;
	grid: string;
	connector: string;
	connectorSelected: string;
	text: string;
	textInShape: string;
	selection: string;
	handleFill: string;
	handleStroke: string;
	rubberbandFill: string;
	rubberbandStroke: string;
}

export const LIGHT_PALETTE: RenderPalette = {
	background: '#FAFAFA',
	grid: '#E4E4E7',
	connector: '#52525B',
	connectorSelected: '#7C3AED',
	text: '#27272A',
	textInShape: '#27272A',
	selection: '#7C3AED',
	handleFill: '#7C3AED',
	handleStroke: '#FFFFFF',
	rubberbandFill: 'rgba(124, 58, 237, 0.08)',
	rubberbandStroke: '#7C3AED'
};

export const DARK_PALETTE: RenderPalette = {
	background: '#0C0A09',
	grid: '#292524',
	connector: '#A8A29E',
	connectorSelected: '#A78BFA',
	text: '#F5F5F4',
	textInShape: '#27272A',
	selection: '#A78BFA',
	handleFill: '#A78BFA',
	handleStroke: '#0C0A09',
	rubberbandFill: 'rgba(167, 139, 250, 0.12)',
	rubberbandStroke: '#A78BFA'
};

export function paletteFor(theme: WhiteboardTheme): RenderPalette {
	return theme === 'dark' ? DARK_PALETTE : LIGHT_PALETTE;
}

export function fontFor(element: WhiteboardElement, fontFamily: string): string {
	const size = element.fontSize || (element.type === 'text' ? 24 : 16);
	const weight = element.type === 'note' ? 500 : 400;
	return `${weight} ${size}px ${fontFamily}`;
}

export function lineHeightFor(element: WhiteboardElement): number {
	const size = element.fontSize || (element.type === 'text' ? 24 : 16);
	return Math.round(size * 1.3);
}

export function wrapText(
	context: CanvasRenderingContext2D,
	text: string,
	font: string,
	maxWidth: number
): string[] {
	context.font = font;
	const lines: string[] = [];
	for (const paragraph of String(text || '').split('\n')) {
		if (paragraph === '') {
			lines.push('');
			continue;
		}
		if (maxWidth === Infinity) {
			lines.push(paragraph);
			continue;
		}
		const words = paragraph.split(' ');
		let line = '';
		for (const word of words) {
			const candidate = line ? `${line} ${word}` : word;
			if (context.measureText(candidate).width > maxWidth && line) {
				lines.push(line);
				line = word;
			} else {
				line = candidate;
			}
		}
		lines.push(line);
	}
	return lines;
}

export function remeasureText(
	context: CanvasRenderingContext2D,
	element: WhiteboardElement,
	fontFamily: string
): void {
	context.font = fontFor(element, fontFamily);
	const lines = String(element.text || ' ').split('\n');
	let widest = 0;
	for (const line of lines) {
		widest = Math.max(widest, context.measureText(line || ' ').width);
	}
	element.w = Math.max(20, Math.ceil(widest) + 4);
	element.h = Math.max(lineHeightFor(element), lines.length * lineHeightFor(element));
}

export function roundRect(
	context: CanvasRenderingContext2D,
	x: number,
	y: number,
	w: number,
	h: number,
	radius: number
): void {
	const r = Math.min(radius, Math.abs(w) / 2, Math.abs(h) / 2);
	context.beginPath();
	context.moveTo(x + r, y);
	context.arcTo(x + w, y, x + w, y + h, r);
	context.arcTo(x + w, y + h, x, y + h, r);
	context.arcTo(x, y + h, x, y, r);
	context.arcTo(x, y, x + w, y, r);
	context.closePath();
}

export function textAnchorX(element: WhiteboardElement): number {
	const align = element.textAlign || (element.type === 'text' ? 'left' : 'center');
	if (element.type === 'text') {
		if (align === 'center') return element.x + element.w / 2;
		if (align === 'right') return element.x + element.w;
		return element.x;
	}
	if (align === 'center') return element.x + element.w / 2;
	if (align === 'right') return element.x + element.w - TEXT_PADDING;
	return element.x + TEXT_PADDING;
}

export function shapeTextTop(element: WhiteboardElement, lineCount: number): number {
	const top = element.y + TEXT_PADDING;
	const innerHeight = element.h - TEXT_PADDING * 2;
	const textHeight = lineCount * lineHeightFor(element);
	if (textHeight >= innerHeight) return top;
	if (element.verticalAlign === 'middle') return element.y + (element.h - textHeight) / 2;
	if (element.verticalAlign === 'bottom') return element.y + element.h - TEXT_PADDING - textHeight;
	return top;
}

function drawText(
	context: CanvasRenderingContext2D,
	element: WhiteboardElement,
	palette: RenderPalette,
	fontFamily: string
): void {
	const text = element.text || '';
	if (!text && element.type === 'text') return;

	const font = fontFor(element, fontFamily);
	const lineHeight = lineHeightFor(element);
	const maxWidth = element.type === 'text' ? Infinity : element.w - TEXT_PADDING * 2;
	const lines = wrapText(context, text, font, maxWidth);
	context.fillStyle = element.type === 'text' ? palette.text : palette.textInShape;
	context.font = font;
	context.textBaseline = 'top';
	context.textAlign = element.textAlign || (element.type === 'text' ? 'left' : 'center');
	const x = textAnchorX(element);

	if (element.type === 'text') {
		let y = element.y;
		for (const line of lines) {
			context.fillText(line, x, y);
			y += lineHeight;
		}
		return;
	}

	let y = shapeTextTop(element, lines.length);

	context.save();
	roundRect(context, element.x, element.y, element.w, element.h, 8);
	context.clip();
	for (const line of lines) {
		context.fillText(line, x, y);
		y += lineHeight;
	}
	context.restore();
}

function drawElement(
	context: CanvasRenderingContext2D,
	element: WhiteboardElement,
	palette: RenderPalette,
	fontFamily: string,
	hiddenTextId: string | null
): void {
	const swatch = WHITEBOARD_COLORS.find(
		(color) => color.fill.toLowerCase() === (element.color || '').toLowerCase()
	);
	const stroke = swatch ? swatch.stroke : '#D4D4D8';
	const hideText = hiddenTextId === element.id;

	if (element.type === 'note') {
		context.save();
		context.shadowColor = 'rgba(0, 0, 0, 0.12)';
		context.shadowBlur = 8;
		context.shadowOffsetY = 3;
		context.fillStyle = element.color || DEFAULT_WHITEBOARD_FILL.note;
		roundRect(context, element.x, element.y, element.w, element.h, 8);
		context.fill();
		context.restore();
		context.strokeStyle = 'rgba(0, 0, 0, 0.06)';
		context.lineWidth = 1;
		roundRect(context, element.x, element.y, element.w, element.h, 8);
		context.stroke();
		if (!hideText) drawText(context, element, palette, fontFamily);
	} else if (element.type === 'rect') {
		context.fillStyle = element.color || DEFAULT_WHITEBOARD_FILL.rect;
		roundRect(context, element.x, element.y, element.w, element.h, 10);
		context.fill();
		context.strokeStyle = stroke;
		context.lineWidth = 2;
		roundRect(context, element.x, element.y, element.w, element.h, 10);
		context.stroke();
		if (!hideText) drawText(context, element, palette, fontFamily);
	} else if (element.type === 'ellipse') {
		context.fillStyle = element.color || DEFAULT_WHITEBOARD_FILL.ellipse;
		context.beginPath();
		context.ellipse(
			element.x + element.w / 2,
			element.y + element.h / 2,
			element.w / 2,
			element.h / 2,
			0,
			0,
			Math.PI * 2
		);
		context.fill();
		context.strokeStyle = stroke;
		context.lineWidth = 2;
		context.stroke();
		if (!hideText) drawText(context, element, palette, fontFamily);
	} else if (element.type === 'text') {
		if (!hideText) drawText(context, element, palette, fontFamily);
	}
}

export function drawElements(
	context: CanvasRenderingContext2D,
	elements: readonly WhiteboardElement[],
	palette: RenderPalette,
	fontFamily: string,
	hiddenTextId: string | null = null
): void {
	for (const element of elements) {
		drawElement(context, element, palette, fontFamily, hiddenTextId);
	}
}

export function drawArrowhead(
	context: CanvasRenderingContext2D,
	fromX: number,
	fromY: number,
	x: number,
	y: number
): void {
	const angle = Math.atan2(y - fromY, x - fromX);
	const size = 11;
	context.beginPath();
	context.moveTo(x, y);
	context.lineTo(x - size * Math.cos(angle - 0.4), y - size * Math.sin(angle - 0.4));
	context.lineTo(x - size * Math.cos(angle + 0.4), y - size * Math.sin(angle + 0.4));
	context.closePath();
	context.fill();
}

export function drawConnections(
	context: CanvasRenderingContext2D,
	connections: readonly WhiteboardConnection[],
	elements: readonly WhiteboardElement[],
	selectedConnectionId: string | null,
	palette: RenderPalette
): void {
	for (const connection of connections) {
		const geometry = connectionGeometry(connection, elements);
		if (!geometry) continue;
		const selected = selectedConnectionId === connection.id;
		context.strokeStyle = selected ? palette.connectorSelected : palette.connector;
		context.fillStyle = context.strokeStyle;
		context.lineWidth = selected ? 3 : 2;
		context.beginPath();
		context.moveTo(geometry.start.x, geometry.start.y);
		context.lineTo(geometry.end.x, geometry.end.y);
		context.stroke();
		drawArrowhead(context, geometry.start.x, geometry.start.y, geometry.end.x, geometry.end.y);
	}
}

export type WhiteboardRenderEntry =
	| { kind: 'element'; element: WhiteboardElement }
	| { kind: 'connection'; connection: WhiteboardConnection };

/**
 * Draw order for a board's content. Connections sit on the same layer as their
 * origin element (immediately above it), so they stack over lower shapes and
 * below shapes that are above their origin.
 */
export function boardRenderOrder(
	elements: readonly WhiteboardElement[],
	connections: readonly WhiteboardConnection[]
): WhiteboardRenderEntry[] {
	const elementIds = new Set(elements.map((element) => element.id));
	const byOrigin = new Map<string, WhiteboardConnection[]>();
	for (const connection of connections) {
		if (!elementIds.has(connection.from)) continue;
		const attached = byOrigin.get(connection.from);
		if (attached) attached.push(connection);
		else byOrigin.set(connection.from, [connection]);
	}

	const entries: WhiteboardRenderEntry[] = [];
	for (const element of elements) {
		entries.push({ kind: 'element', element });
		for (const connection of byOrigin.get(element.id) ?? []) {
			entries.push({ kind: 'connection', connection });
		}
	}
	return entries;
}

export function drawWhiteboard(
	context: CanvasRenderingContext2D,
	elements: readonly WhiteboardElement[],
	connections: readonly WhiteboardConnection[],
	selectedConnectionId: string | null,
	palette: RenderPalette,
	fontFamily: string,
	hiddenTextId: string | null = null
): void {
	for (const entry of boardRenderOrder(elements, connections)) {
		if (entry.kind === 'element') {
			drawElement(context, entry.element, palette, fontFamily, hiddenTextId);
		} else {
			drawConnections(context, [entry.connection], elements, selectedConnectionId, palette);
		}
	}
}

export function drawGrid(
	context: CanvasRenderingContext2D,
	width: number,
	height: number,
	camera: WhiteboardCamera,
	palette: RenderPalette
): void {
	const step = GRID_STEP * camera.zoom;
	if (step < 10) return;
	const offsetX = camera.x % step;
	const offsetY = camera.y % step;
	context.fillStyle = palette.grid;
	const radius = camera.zoom < 0.6 ? 1 : 1.4;
	for (let x = offsetX; x < width; x += step) {
		for (let y = offsetY; y < height; y += step) {
			context.beginPath();
			context.arc(x, y, radius, 0, Math.PI * 2);
			context.fill();
		}
	}
}
