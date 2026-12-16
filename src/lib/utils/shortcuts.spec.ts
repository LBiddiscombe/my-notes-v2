import { describe, expect, it } from 'vitest';
import {
	detectPlatform,
	formatKeyCombo,
	modifierLabel,
	resolveShortcut,
	shortcutSections
} from './shortcuts';

function findRow(action: string) {
	for (const section of shortcutSections) {
		const row = section.rows.find((candidate) => candidate.action === action);
		if (row) return row;
	}
	throw new Error(`Missing shortcut row: ${action}`);
}

describe('shortcuts helpers', () => {
	it('detects Mac, Windows and Linux platforms', () => {
		expect(detectPlatform('MacIntel', 'Mozilla/5.0 (Macintosh; Intel Mac OS X)')).toBe('mac');
		expect(detectPlatform('Win32', 'Mozilla/5.0 (Windows NT 10.0)')).toBe('windows');
		expect(detectPlatform('Linux x86_64', 'Mozilla/5.0 (X11; Linux x86_64)')).toBe('linux');
	});

	it('formats compact key labels for each platform', () => {
		expect(formatKeyCombo(['Mod', 'K'], 'mac')).toBe('⌘K');
		expect(formatKeyCombo(['Mod', 'K'], 'windows')).toBe('Ctrl+K');
		expect(formatKeyCombo(['Mod', 'K'], 'linux')).toBe('Ctrl+K');
		expect(modifierLabel('mac')).toBe('⌘');
		expect(modifierLabel('windows')).toBe('Ctrl');
	});

	it('resolves Mac glyphs and plain labels elsewhere', () => {
		const move = findRow('Move line or list item up / down');
		expect(resolveShortcut(move, 'mac')).toEqual({
			action: 'Move line or list item up / down',
			kind: 'keys',
			combos: [
				['⌥', '↑'],
				['⌥', '↓']
			]
		});
		expect(resolveShortcut(move, 'windows')).toEqual({
			action: 'Move line or list item up / down',
			kind: 'keys',
			combos: [
				['Alt', '↑'],
				['Alt', '↓']
			]
		});
	});

	it('shows platform-specific Redo bindings', () => {
		const redo = findRow('Redo');
		expect(resolveShortcut(redo, 'mac')).toMatchObject({ combos: [['⇧', '⌘', 'Z']] });
		expect(resolveShortcut(redo, 'windows')).toMatchObject({ combos: [['Ctrl', 'Y']] });
		expect(resolveShortcut(redo, 'linux')).toMatchObject({ combos: [['Shift', 'Ctrl', 'Z']] });
	});

	it('resolves typed triggers', () => {
		expect(resolveShortcut(findRow('Link or create a Note'), 'mac')).toEqual({
			action: 'Link or create a Note',
			kind: 'type',
			text: '[['
		});
	});

	it('groups the agreed shortcuts into three sections', () => {
		expect(shortcutSections.map((section) => section.title)).toEqual([
			'App & writing',
			'Selection & multiple cursors',
			'Lines & history'
		]);
		expect(shortcutSections.every((section) => section.rows.length > 0)).toBe(true);
	});
});
