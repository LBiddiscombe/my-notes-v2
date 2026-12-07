import type { Completion, CompletionContext, CompletionResult } from '@codemirror/autocomplete';
import { createPageNote } from '#lib/db/notes';
import { library } from '#lib/stores/library.svelte';
import type { Note } from '#lib/types';
import { noteHref, noteTitle } from '#lib/utils/noteSummary';

interface LinkMatch {
	from: number;
	query: string;
	prefixLength: number;
}

export function noteLinkCompletions(context: CompletionContext): CompletionResult | null {
	const result = buildNoteLinkResult(context);
	return result ? withLiveUpdate(result) : null;
}

/**
 * Rebuild the options inside the same transaction that changes the query.
 * Without this, every keystroke starts an async re-query that disables the
 * open picker, so an immediate Enter falls through to the newline keymap.
 */
function withLiveUpdate(result: CompletionResult): CompletionResult {
	return {
		...result,
		update: (_current, from, _to, context) => {
			const updated = buildNoteLinkResult(context);
			return updated ? withLiveUpdate(updated) : { from, options: [] };
		}
	};
}

function buildNoteLinkResult(context: CompletionContext): CompletionResult | null {
	const match = findMatch(context);
	if (!match) return null;

	const query = match.query.toLowerCase();
	const candidates = library.activeNotes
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
	return noteTitle(note, library.syntaxFor(note));
}

function noteLinkMarkdown(note: Note): string {
	return `[${noteLinkTitle(note)}](${noteHref(note)})`;
}
