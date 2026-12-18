/**
 * Portions of this module are adapted from offline-whiteboard by NoCodeWork.
 * Copyright (c) 2026 NoCodeWork (Mikołaj Brunka), MIT licensed.
 * See THIRD_PARTY_NOTICES.md for the full licence text.
 */
import {
	DEFAULT_WHITEBOARD_FILL,
	DEFAULT_WHITEBOARD_TEXT_ALIGN,
	DEFAULT_WHITEBOARD_VERTICAL_ALIGN,
	MIN_HEIGHT,
	MIN_WIDTH
} from './constants';
import type {
	WhiteboardConnection,
	WhiteboardElement,
	WhiteboardElementType,
	WhiteboardSource,
	WhiteboardTextAlign,
	WhiteboardVerticalAlign
} from './types';

export const WHITEBOARD_SOURCE_VERSION = 2 as const;

const SUPPORTED_SOURCE_VERSIONS = new Set([1, WHITEBOARD_SOURCE_VERSION]);
const ALLOWED_TYPES = new Set<WhiteboardElementType>(['note', 'rect', 'ellipse', 'text']);
const ALLOWED_TEXT_ALIGNS = new Set<WhiteboardTextAlign>(['left', 'center', 'right']);
const ALLOWED_VERTICAL_ALIGNS = new Set<WhiteboardVerticalAlign>(['top', 'middle', 'bottom']);

export function createWhiteboardId(prefix: string): string {
	const random =
		typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
			? crypto.randomUUID()
			: Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
	return `${prefix}_${random}`;
}

export function createEmptySource(): WhiteboardSource {
	return { version: WHITEBOARD_SOURCE_VERSION, elements: [], connections: [] };
}

export function cloneWhiteboardSource(source: WhiteboardSource): WhiteboardSource {
	return {
		version: WHITEBOARD_SOURCE_VERSION,
		elements: source.elements.map((element) => ({ ...element })),
		connections: source.connections.map((connection) => ({ ...connection }))
	};
}

function sanitizeElements(input: unknown[]): WhiteboardElement[] {
	const seen = new Set<string>();
	const elements: WhiteboardElement[] = [];

	for (const value of input) {
		if (!value || typeof value !== 'object') continue;
		const raw = value as Record<string, unknown>;
		const type = raw.type;
		if (typeof type !== 'string' || !ALLOWED_TYPES.has(type as WhiteboardElementType)) continue;

		let id = typeof raw.id === 'string' && raw.id ? raw.id : createWhiteboardId(type);
		while (seen.has(id)) id = createWhiteboardId(type);
		seen.add(id);

		const elementType = type as WhiteboardElementType;
		const textAlign = ALLOWED_TEXT_ALIGNS.has(raw.textAlign as WhiteboardTextAlign)
			? (raw.textAlign as WhiteboardTextAlign)
			: DEFAULT_WHITEBOARD_TEXT_ALIGN[elementType];
		const verticalAlign = ALLOWED_VERTICAL_ALIGNS.has(raw.verticalAlign as WhiteboardVerticalAlign)
			? (raw.verticalAlign as WhiteboardVerticalAlign)
			: DEFAULT_WHITEBOARD_VERTICAL_ALIGN[elementType];

		const element: WhiteboardElement = {
			id,
			type: elementType,
			x: Number.isFinite(Number(raw.x)) ? Number(raw.x) : 0,
			y: Number.isFinite(Number(raw.y)) ? Number(raw.y) : 0,
			w: Number.isFinite(Number(raw.w)) ? Math.max(1, Number(raw.w)) : MIN_WIDTH,
			h: Number.isFinite(Number(raw.h)) ? Math.max(1, Number(raw.h)) : MIN_HEIGHT,
			text: typeof raw.text === 'string' ? raw.text : '',
			color: typeof raw.color === 'string' ? raw.color : DEFAULT_WHITEBOARD_FILL[elementType],
			textAlign,
			verticalAlign
		};

		if (Number.isFinite(Number(raw.fontSize))) {
			element.fontSize = Math.max(8, Math.min(96, Number(raw.fontSize)));
		} else if (element.type === 'text') {
			element.fontSize = 24;
		}

		elements.push(element);
	}

	return elements;
}

function sanitizeConnections(
	input: unknown[],
	elements: WhiteboardElement[]
): WhiteboardConnection[] {
	const elementIds = new Set(elements.map((element) => element.id));
	const seen = new Set<string>();
	const connections: WhiteboardConnection[] = [];

	for (const value of input) {
		if (!value || typeof value !== 'object') continue;
		const raw = value as Record<string, unknown>;
		if (
			typeof raw.from !== 'string' ||
			typeof raw.to !== 'string' ||
			!elementIds.has(raw.from) ||
			!elementIds.has(raw.to) ||
			raw.from === raw.to
		) {
			continue;
		}

		const id = typeof raw.id === 'string' && raw.id ? raw.id : createWhiteboardId('c');
		if (seen.has(id)) continue;
		seen.add(id);

		connections.push({ id, from: raw.from, to: raw.to });
	}

	return connections;
}

/**
 * Validates and normalizes a stored Whiteboard Source against the current,
 * app-owned schema. Legacy provider snapshots and future versions fail here
 * instead of silently rendering an empty board.
 */
export function parseWhiteboardSource(input: unknown): WhiteboardSource {
	if (!input || typeof input !== 'object' || Array.isArray(input)) {
		throw new Error('This Whiteboard Source is not valid.');
	}

	const record = input as Record<string, unknown>;
	if (typeof record.version !== 'number' || !SUPPORTED_SOURCE_VERSIONS.has(record.version)) {
		if (typeof record.version === 'number') {
			throw new Error(`Whiteboard Source version ${record.version} is not supported.`);
		}
		throw new Error('This Whiteboard Source is not compatible with this editor.');
	}

	if (!Array.isArray(record.elements) || !Array.isArray(record.connections)) {
		throw new Error('This Whiteboard Source is malformed.');
	}

	const elements = sanitizeElements(record.elements);
	const connections = sanitizeConnections(record.connections, elements);
	return { version: WHITEBOARD_SOURCE_VERSION, elements, connections };
}
