import { describe, expect, it } from 'vitest';
import { SnapshotHistory } from './history';

describe('whiteboard snapshot history', () => {
	it('suppresses duplicate snapshots and supports undo and redo', () => {
		const history = new SnapshotHistory('a');
		expect(history.canUndo).toBe(false);
		expect(history.canRedo).toBe(false);

		expect(history.push('a')).toBe(false);
		expect(history.push('b')).toBe(true);
		expect(history.canUndo).toBe(true);
		expect(history.undo()).toBe('a');
		expect(history.canRedo).toBe(true);
		expect(history.redo()).toBe('b');
		expect(history.redo()).toBeUndefined();
	});

	it('drops redo entries after a new push and bounds history length', () => {
		const history = new SnapshotHistory('0', 3);
		history.push('1');
		history.push('2');
		history.undo();
		history.push('3');
		expect(history.canRedo).toBe(false);

		history.push('4');
		expect(history.undo()).toBe('3');
		expect(history.undo()).toBe('1');
		expect(history.undo()).toBeUndefined();
	});
});
