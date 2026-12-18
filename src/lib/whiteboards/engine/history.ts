import { HISTORY_LIMIT } from './constants';

/** JSON snapshot undo/redo stack with duplicate suppression and a bounded size. */
export class SnapshotHistory {
	private snapshots: string[];
	private index = 0;

	constructor(
		initial: string,
		private readonly limit = HISTORY_LIMIT
	) {
		this.snapshots = [initial];
	}

	get canUndo(): boolean {
		return this.index > 0;
	}

	get canRedo(): boolean {
		return this.index < this.snapshots.length - 1;
	}

	/** Returns true when the snapshot was appended as a new entry. */
	push(snapshot: string): boolean {
		if (this.snapshots[this.index] === snapshot) return false;
		this.snapshots = this.snapshots.slice(0, this.index + 1);
		this.snapshots.push(snapshot);
		if (this.snapshots.length > this.limit) this.snapshots.shift();
		this.index = this.snapshots.length - 1;
		return true;
	}

	undo(): string | undefined {
		if (!this.canUndo) return undefined;
		this.index -= 1;
		return this.snapshots[this.index];
	}

	redo(): string | undefined {
		if (!this.canRedo) return undefined;
		this.index += 1;
		return this.snapshots[this.index];
	}
}
