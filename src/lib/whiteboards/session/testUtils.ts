import { createEmptySource } from '../engine/source';
import type { WhiteboardSource } from '../engine/types';
import type {
	WhiteboardCommand,
	WhiteboardModifiers,
	WhiteboardScene,
	WhiteboardTextMeasurer
} from './intents';
import { WhiteboardSession } from './session';

export interface PointerOptions {
	button?: number;
	modifiers?: WhiteboardModifiers;
}

export interface KeyOptions {
	code?: string;
	modifiers?: WhiteboardModifiers;
	repeat?: boolean;
}

export interface WheelOptions {
	deltaMode?: number;
	modifiers?: WhiteboardModifiers;
}

export interface SessionEvents {
	documentCommits: number;
	viewChanges: number;
	lastScene: WhiteboardScene | null;
}

export interface SessionHarness {
	session: WhiteboardSession;
	events: SessionEvents;
	scene(): WhiteboardScene;
	source(): WhiteboardSource;
	resetCounts(): void;
	pointerDown(x: number, y: number, options?: PointerOptions): void;
	pointerMove(x: number, y: number, options?: PointerOptions): void;
	pointerUp(x: number, y: number, options?: PointerOptions): void;
	pointerCancel(): void;
	click(x: number, y: number, options?: PointerOptions): void;
	drag(fromX: number, fromY: number, toX: number, toY: number, options?: PointerOptions): void;
	doubleClick(x: number, y: number): void;
	wheel(x: number, y: number, deltaX: number, deltaY: number, options?: WheelOptions): void;
	keyDown(key: string, options?: KeyOptions): void;
	keyUp(key: string, options?: KeyOptions): void;
	command(command: WhiteboardCommand): void;
	textInput(value: string): void;
	textCommit(value?: string): void;
	textCancel(value?: string): void;
}

export function testModifiers(overrides: WhiteboardModifiers = {}): WhiteboardModifiers {
	return {
		altKey: false,
		shiftKey: false,
		ctrlKey: false,
		metaKey: false,
		...overrides
	};
}

/** Deterministic measurer: half the font size per character. */
export function createDeterministicMeasurer(): WhiteboardTextMeasurer {
	return {
		measureText(text, font) {
			const size = Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? 16);
			return text.length * size * 0.5;
		}
	};
}

function defaultCode(key: string): string {
	if (key === ' ' || key === 'Space') return 'Space';
	if (key.length === 1 && /[a-z]/i.test(key)) return `Key${key.toUpperCase()}`;
	return key;
}

export function createTestSession(
	options: { source?: WhiteboardSource; fontFamily?: string } = {}
): SessionHarness {
	const session = new WhiteboardSession({
		source: options.source ?? createEmptySource(),
		fontFamily: options.fontFamily ?? 'sans-serif',
		textMeasurer: createDeterministicMeasurer()
	});
	const events: SessionEvents = { documentCommits: 0, viewChanges: 0, lastScene: null };
	session.subscribe({
		onDocumentCommit: () => {
			events.documentCommits += 1;
		},
		onViewChange: (scene) => {
			events.viewChanges += 1;
			events.lastScene = scene;
		}
	});

	const pointerModifiers = (options?: PointerOptions) => testModifiers(options?.modifiers);
	const keyIntent = (type: 'keyDown' | 'keyUp', key: string, options?: KeyOptions) => ({
		type,
		key,
		code: options?.code ?? defaultCode(key),
		modifiers: testModifiers(options?.modifiers),
		repeat: options?.repeat ?? false
	});

	return {
		session,
		events,
		scene: () => session.getScene(),
		source: () => session.getSource(),
		resetCounts() {
			events.documentCommits = 0;
			events.viewChanges = 0;
			events.lastScene = null;
		},
		pointerDown(x, y, options) {
			session.dispatch({
				type: 'pointerDown',
				x,
				y,
				button: options?.button ?? 0,
				modifiers: pointerModifiers(options)
			});
		},
		pointerMove(x, y, options) {
			session.dispatch({
				type: 'pointerMove',
				x,
				y,
				modifiers: pointerModifiers(options)
			});
		},
		pointerUp(x, y, options) {
			session.dispatch({
				type: 'pointerUp',
				x,
				y,
				button: options?.button ?? 0,
				modifiers: pointerModifiers(options)
			});
		},
		pointerCancel() {
			session.dispatch({ type: 'pointerCancel' });
		},
		click(x, y, options) {
			this.pointerDown(x, y, options);
			this.pointerUp(x, y, options);
		},
		drag(fromX, fromY, toX, toY, options) {
			this.pointerDown(fromX, fromY, options);
			this.pointerMove(toX, toY, options);
			this.pointerUp(toX, toY, options);
		},
		doubleClick(x, y) {
			session.dispatch({ type: 'doubleClick', x, y });
		},
		wheel(x, y, deltaX, deltaY, options) {
			session.dispatch({
				type: 'wheel',
				x,
				y,
				deltaX,
				deltaY,
				deltaMode: options?.deltaMode ?? 0,
				modifiers: testModifiers(options?.modifiers)
			});
		},
		keyDown(key, options) {
			session.dispatch(keyIntent('keyDown', key, options));
		},
		keyUp(key, options) {
			session.dispatch(keyIntent('keyUp', key, options));
		},
		command(command) {
			session.dispatch({ type: 'command', command });
		},
		textInput(value) {
			session.dispatch({ type: 'textInput', value });
		},
		textCommit(value) {
			session.dispatch(
				value === undefined ? { type: 'textCommit' } : { type: 'textCommit', value }
			);
		},
		textCancel(value) {
			session.dispatch(
				value === undefined ? { type: 'textCancel' } : { type: 'textCancel', value }
			);
		}
	};
}
