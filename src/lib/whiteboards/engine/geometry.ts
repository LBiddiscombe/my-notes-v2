/**
 * Portions of this module are adapted from offline-whiteboard by NoCodeWork.
 * Copyright (c) 2026 NoCodeWork (Mikołaj Brunka), MIT licensed.
 * See THIRD_PARTY_NOTICES.md for the full licence text.
 */
import type { WhiteboardConnection, WhiteboardElement } from './types';

export interface Point {
	x: number;
	y: number;
}

export interface Rect {
	x: number;
	y: number;
	w: number;
	h: number;
}

export interface ContentBounds {
	minX: number;
	minY: number;
	maxX: number;
	maxY: number;
	width: number;
	height: number;
}

export function clampZoom(zoom: number): number {
	return Math.max(0.1, Math.min(4, zoom));
}

export function elementRect(element: WhiteboardElement): Rect {
	return { x: element.x, y: element.y, w: element.w, h: element.h };
}

export function elementCenter(element: WhiteboardElement): Point {
	return { x: element.x + element.w / 2, y: element.y + element.h / 2 };
}

export function pointInRect(px: number, py: number, rect: Rect): boolean {
	return px >= rect.x && px <= rect.x + rect.w && py >= rect.y && py <= rect.y + rect.h;
}

export function pointInEllipse(px: number, py: number, element: WhiteboardElement): boolean {
	const rx = element.w / 2;
	const ry = element.h / 2;
	if (rx <= 0 || ry <= 0) return false;
	const cx = element.x + rx;
	const cy = element.y + ry;
	const dx = (px - cx) / rx;
	const dy = (py - cy) / ry;
	return dx * dx + dy * dy <= 1;
}

export function hitElement(element: WhiteboardElement, px: number, py: number): boolean {
	return element.type === 'ellipse'
		? pointInEllipse(px, py, element)
		: pointInRect(px, py, elementRect(element));
}

export function topElementAt(
	elements: readonly WhiteboardElement[],
	px: number,
	py: number
): WhiteboardElement | null {
	for (let index = elements.length - 1; index >= 0; index -= 1) {
		if (hitElement(elements[index], px, py)) return elements[index];
	}
	return null;
}

/** Closest point on an element edge toward the target point (for connections). */
export function edgePoint(element: WhiteboardElement, towardX: number, towardY: number): Point {
	const center = elementCenter(element);
	const dx = towardX - center.x;
	const dy = towardY - center.y;
	if (dx === 0 && dy === 0) return center;

	if (element.type === 'ellipse') {
		const rx = element.w / 2;
		const ry = element.h / 2;
		const t = 1 / Math.sqrt((dx * dx) / (rx * rx) + (dy * dy) / (ry * ry));
		return { x: center.x + dx * t, y: center.y + dy * t };
	}

	const hw = element.w / 2;
	const hh = element.h / 2;
	const sx = dx === 0 ? Infinity : hw / Math.abs(dx);
	const sy = dy === 0 ? Infinity : hh / Math.abs(dy);
	const t = Math.min(sx, sy);
	return { x: center.x + dx * t, y: center.y + dy * t };
}

export function distanceToSegment(
	px: number,
	py: number,
	ax: number,
	ay: number,
	bx: number,
	by: number
): number {
	const dx = bx - ax;
	const dy = by - ay;
	const lengthSquared = dx * dx + dy * dy;
	let t = lengthSquared === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / lengthSquared;
	t = Math.max(0, Math.min(1, t));
	const cx = ax + t * dx;
	const cy = ay + t * dy;
	return Math.hypot(px - cx, py - cy);
}

export interface ConnectionGeometry {
	connection: WhiteboardConnection;
	from: WhiteboardElement;
	to: WhiteboardElement;
	start: Point;
	end: Point;
}

export function connectionGeometry(
	connection: WhiteboardConnection,
	elements: readonly WhiteboardElement[]
): ConnectionGeometry | null {
	const from = elements.find((element) => element.id === connection.from);
	const to = elements.find((element) => element.id === connection.to);
	if (!from || !to) return null;
	const centerFrom = elementCenter(from);
	const centerTo = elementCenter(to);
	return {
		connection,
		from,
		to,
		start: edgePoint(from, centerTo.x, centerTo.y),
		end: edgePoint(to, centerFrom.x, centerFrom.y)
	};
}

export function connectionAt(
	connections: readonly WhiteboardConnection[],
	elements: readonly WhiteboardElement[],
	px: number,
	py: number,
	tolerance: number
): WhiteboardConnection | null {
	for (let index = connections.length - 1; index >= 0; index -= 1) {
		const geometry = connectionGeometry(connections[index], elements);
		if (!geometry) continue;
		if (
			distanceToSegment(
				px,
				py,
				geometry.start.x,
				geometry.start.y,
				geometry.end.x,
				geometry.end.y
			) <= tolerance
		) {
			return connections[index];
		}
	}
	return null;
}

export function rectsIntersect(a: Rect, b: Rect): boolean {
	return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

/** Bounding box of all elements, optionally expanded by padding. */
export function contentBounds(
	elements: readonly WhiteboardElement[],
	padding = 0
): ContentBounds | null {
	if (elements.length === 0) return null;
	let minX = Infinity;
	let minY = Infinity;
	let maxX = -Infinity;
	let maxY = -Infinity;
	for (const element of elements) {
		minX = Math.min(minX, element.x);
		minY = Math.min(minY, element.y);
		maxX = Math.max(maxX, element.x + element.w);
		maxY = Math.max(maxY, element.y + element.h);
	}
	if (
		!Number.isFinite(minX) ||
		!Number.isFinite(minY) ||
		!Number.isFinite(maxX) ||
		!Number.isFinite(maxY)
	) {
		return null;
	}
	return {
		minX: minX - padding,
		minY: minY - padding,
		maxX: maxX + padding,
		maxY: maxY + padding,
		width: maxX - minX + padding * 2,
		height: maxY - minY + padding * 2
	};
}
