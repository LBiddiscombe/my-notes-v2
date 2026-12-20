export type Platform = 'mac' | 'windows' | 'linux';

/**
 * A key label token. Modifiers use semantic names (`Mod`, `Shift`, `Alt`, `Ctrl`);
 * other named tokens include `Enter`, `Tab`, `Esc`, `Click` and `Drag`.
 * Everything else is rendered literally, e.g. `K`, `↑` or `/`.
 */
export type KeyToken = string;

export interface ShortcutSpec {
	combos?: KeyToken[][];
	typeText?: string;
}

export interface ShortcutRow {
	action: string;
	default: ShortcutSpec;
	overrides?: Partial<Record<Platform, ShortcutSpec>>;
}

export interface ShortcutSection {
	id: string;
	title: string;
	rows: ShortcutRow[];
}

export type ResolvedShortcut =
	| { action: string; kind: 'keys'; combos: string[][] }
	| { action: string; kind: 'type'; text: string };

const MAC_GLYPHS: Record<string, string> = {
	Mod: '⌘',
	Shift: '⇧',
	Alt: '⌥',
	Ctrl: '⌃',
	Enter: '↵',
	Tab: '⇥',
	Esc: 'esc',
	Click: 'click',
	Drag: 'drag'
};

const OTHER_GLYPHS: Record<string, string> = {
	Mod: 'Ctrl',
	Shift: 'Shift',
	Alt: 'Alt',
	Ctrl: 'Ctrl',
	Enter: 'Enter',
	Tab: 'Tab',
	Esc: 'Esc',
	Click: 'click',
	Drag: 'drag'
};

function keys(...combos: KeyToken[][]): ShortcutSpec {
	return { combos };
}

function typed(text: string): ShortcutSpec {
	return { typeText: text };
}

function row(
	action: string,
	defaultSpec: ShortcutSpec,
	overrides?: Partial<Record<Platform, ShortcutSpec>>
): ShortcutRow {
	return { action, default: defaultSpec, overrides };
}

/** Detects the host platform from Navigator fields, with optional inputs for tests. */
export function detectPlatform(
	platform = typeof navigator === 'undefined' ? '' : navigator.platform,
	userAgent = typeof navigator === 'undefined' ? '' : navigator.userAgent
): Platform {
	if (/win/i.test(platform) || /windows/i.test(userAgent)) return 'windows';
	if (/mac|iphone|ipad|ipod/i.test(`${platform} ${userAgent}`)) return 'mac';
	return 'linux';
}

/** Human-readable label for the primary modifier key, e.g. ⌘ or Ctrl. */
export function modifierLabel(platform: Platform): string {
	return platform === 'mac' ? '⌘' : 'Ctrl';
}

/** Maps a semantic key token to the glyph or label shown for a platform. */
export function keyLabel(token: KeyToken, platform: Platform): string {
	const glyphs = platform === 'mac' ? MAC_GLYPHS : OTHER_GLYPHS;
	return glyphs[token] ?? token;
}

/** Formats one key combo as a compact text label, e.g. ⌘K or Ctrl+K. */
export function formatKeyCombo(tokens: KeyToken[], platform: Platform): string {
	const labels = tokens.map((token) => keyLabel(token, platform));
	return platform === 'mac' ? labels.join('') : labels.join('+');
}

/** Resolves a row to platform-ready keycaps or a typed trigger. */
export function resolveShortcut(row: ShortcutRow, platform: Platform): ResolvedShortcut {
	const spec = row.overrides?.[platform] ?? row.default;
	if (spec.typeText !== undefined) {
		return { action: row.action, kind: 'type', text: spec.typeText };
	}

	const combos = (spec.combos ?? []).map((combo) =>
		combo.map((token) => keyLabel(token, platform))
	);
	return { action: row.action, kind: 'keys', combos };
}

export const shortcutSections: ShortcutSection[] = [
	{
		id: 'app-writing',
		title: 'App & writing',
		rows: [
			row('Search notes', keys(['Mod', 'K'])),
			row('New Note', keys(['Mod', 'N'])),
			row('Bold', keys(['Mod', 'B'])),
			row('Italic', keys(['Mod', 'I'])),
			row('Cycle list type (bullet → task → done → bullet)', keys(['Mod', 'Enter'])),
			row('Indent / outdent line or list item', keys(['Tab'], ['Shift', 'Tab'])),
			row('Expand selection: code → block → Note; cell → row → table → Note', keys(['Mod', 'A'])),
			row('Find in Note', keys(['Mod', 'F'])),
			row('Link or create a Note', typed('[[')),
			row('Insert heading, list, table, image, date…', typed('/')),
			row("Set a Task's Due Date", typed('@'))
		]
	},
	{
		id: 'selection',
		title: 'Selection & multiple cursors',
		rows: [
			row('Add cursor above / below', keys(['Mod', 'Alt', '↑'], ['Mod', 'Alt', '↓'])),
			row('Add cursor at click', keys(['Mod', 'Click'])),
			row('Select next occurrence of selection', keys(['Mod', 'D'])),
			row('Box / rectangular selection', keys(['Alt', 'Drag'])),
			row('Collapse back to one cursor', keys(['Esc']))
		]
	},
	{
		id: 'lines-history',
		title: 'Lines & history',
		rows: [
			row('Move line or list item up / down', keys(['Alt', '↑'], ['Alt', '↓'])),
			row('Duplicate line up / down', keys(['Shift', 'Alt', '↑'], ['Shift', 'Alt', '↓'])),
			row('Delete line', keys(['Shift', 'Mod', 'K'])),
			row('Undo', keys(['Mod', 'Z'])),
			row('Redo', keys(['Shift', 'Mod', 'Z']), {
				windows: keys(['Mod', 'Y'])
			})
		]
	}
];
