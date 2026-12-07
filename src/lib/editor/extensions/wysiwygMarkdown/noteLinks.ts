import type { Completion, CompletionContext, CompletionResult } from '@codemirror/autocomplete';
import { createPageNote } from '#lib/db/notes';
import { readNote } from '#lib/noteSyntax';
import { notesState } from '#lib/stores/notes.svelte';
import type { Note } from '#lib/types';
import { formatJournalDate } from '#lib/utils/date';

interface LinkMatch {
	from: number;
	query: string;
	prefixLength: number;
}

export function noteLinkCompletions(context: CompletionContext): CompletionResult | null {
	const match = findMatch(context);
	if (!match) return null;

	const query = match.query.toLowerCase();
	const candidates = notesState.notes
		.filter((note) => noteLinkTitle(note).toLowerCase().includes(query))
		.slice(0, 40);

	const options: Completion[] = candidates.map((note) => ({
		label: noteLinkTitle(note),
		detail: note.kind === 'journal' ? 'Journal' : 'Page',
		type: note.kind === 'journal' ? 'keyword' : 'text',
		apply: (view, _completion, from, to) => {
			const start = from - match.prefixLength;
			const end =
				match.prefixLength === 2 && view.state.sliceDoc(to, to + 2) === ']]' ? to + 2 : to;
			const insert = noteLinkMarkdown(note);
			view.dispatch({
				changes: { from: start, to: end, insert },
				selection: { anchor: start + insert.length }
			});
		}
	}));

	const trimmed = match.query.trim();
	if (options.length === 0 && trimmed) {
		options.push({
			label: match.query,
			displayLabel: `Create note “${trimmed}”`,
			detail: 'New Page Note',
			apply: (view, _completion, from, to) => {
				const start = from - match.prefixLength;
				const end =
					match.prefixLength === 2 && view.state.sliceDoc(to, to + 2) === ']]' ? to + 2 : to;
				void createPageNote(trimmed).then((note) => {
					const insert = noteLinkMarkdown(note);
					view.dispatch({
						changes: { from: start, to: end, insert },
						selection: { anchor: start + insert.length }
					});
				});
			}
		});
	}

	if (options.length === 0) return null;
	return { from: match.from, options };
}

function findMatch(context: CompletionContext): LinkMatch | null {
	if (isInsideFence(context)) return null;

	const bracket = context.matchBefore(/\[\[[^\]\n]*$/);
	if (bracket) {
		return {
			from: bracket.from + 2,
			query: bracket.text.slice(2),
			prefixLength: 2
		};
	}

	return null;
}

function isInsideFence(context: CompletionContext): boolean {
	const before = context.state.sliceDoc(0, context.pos);
	return (before.match(/```/g)?.length ?? 0) % 2 === 1;
}

function noteLinkTitle(note: Note): string {
	if (note.kind === 'journal' && note.journalDate) return formatJournalDate(note.journalDate);
	return readNote(note.markdown).title ?? 'Untitled Note';
}

function noteLinkMarkdown(note: Note): string {
	if (note.kind === 'journal' && note.journalDate) {
		return `[${formatJournalDate(note.journalDate)}](/journal/${note.journalDate})`;
	}
	return `[${noteLinkTitle(note)}](/notes/${note.slug ?? ''})`;
}
