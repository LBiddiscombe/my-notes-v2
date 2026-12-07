import {
	closeCompletion,
	type Completion,
	type CompletionContext,
	type CompletionResult
} from '@codemirror/autocomplete';
import type { EditorView } from '@codemirror/view';
import { readNote } from '#lib/noteSyntax';
import { shiftISODate, todayISO } from '#lib/utils/date';

/**
 * Typing `@` on a task line offers common Due Dates and a custom date picker.
 * The custom option hands its replacement range to the Editor via an event.
 */
export function dueDateCompletions(context: CompletionContext): CompletionResult | null {
	const match = context.matchBefore(/(?:^|\s)@([^\s]*)$/);
	if (!match) return null;

	const line = context.state.doc.lineAt(context.pos).number - 1;
	const isTaskLine = readNote(context.state.doc.toString()).tasks.some(
		(task) => task.line === line
	);
	if (!isTaskLine) return null;

	const atIndex = match.text.lastIndexOf('@');
	if (atIndex === -1) return null;

	const query = match.text.slice(atIndex + 1);
	if (/^(due|completed)\(/i.test(query)) return null;

	const today = todayISO();
	const options: Completion[] = [
		dueOption('Today', today, 100),
		dueOption('Tomorrow', shiftISODate(today, 1), 90),
		dueOption('In 3 days', shiftISODate(today, 3), 80),
		dueOption('In a week', shiftISODate(today, 7), 70),
		{
			label: 'Choose date…',
			type: 'keyword',
			detail: 'Custom Due Date',
			boost: 60,
			apply: (view, _completion, from, to) => {
				closeCompletion(view);
				view.dom.dispatchEvent(
					new CustomEvent('my-notes:due-date', {
						bubbles: true,
						detail: { from: from - 1, to }
					})
				);
			}
		}
	];

	return { from: match.from + atIndex + 1, options };
}

function dueOption(label: string, date: string, boost: number): Completion {
	return {
		label,
		type: 'keyword',
		detail: date,
		boost,
		apply: (view, _completion, from, to) => insertDueDate(view, from - 1, to, date)
	};
}

function insertDueDate(view: EditorView, from: number, to: number, date: string): void {
	const token = `@due(${date})`;
	view.dispatch({
		changes: { from, to, insert: token },
		selection: { anchor: from + token.length }
	});
}
