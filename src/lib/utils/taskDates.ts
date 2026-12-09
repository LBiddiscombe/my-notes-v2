import { formatShortDate, isValidJournalDate } from './date';

export type TaskDateKind = 'due' | 'completed';

export interface TaskDateToken {
	kind: TaskDateKind;
	date: string;
	raw: string;
}

const TASK_DATE_TOKEN = /^@(due|completed)\((\d{4}-\d{2}-\d{2})\)/;

/** Reads a valid Due Date or Completed Date token from the start of `text`. */
export function parseTaskDateToken(text: string): TaskDateToken | null {
	const match = TASK_DATE_TOKEN.exec(text);
	if (!match || !isValidJournalDate(match[2])) return null;

	return {
		kind: match[1] as TaskDateKind,
		date: match[2],
		raw: match[0]
	};
}

/** The chip label shared by the editor and the Read-only Render. */
export function taskDateLabel(kind: TaskDateKind, date: string): string {
	return `${kind === 'due' ? 'Due' : 'Completed'} ${formatShortDate(date)}`;
}
