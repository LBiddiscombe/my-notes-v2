import type { Completion, CompletionContext, CompletionResult } from '@codemirror/autocomplete';
import type { EditorView } from '@codemirror/view';
import { createPageNote } from '#lib/db/notes';
import { planNoteLink } from '#lib/editor/noteLinkPlan';
import { library } from '#lib/stores/library.svelte';
import { showNotice } from '#lib/stores/notice.svelte';
import type { Note } from '#lib/types';
import { noteHref, noteTitle } from '#lib/utils/noteSummary';

/** Keep the Create option after every existing Note match. */
const CREATE_OPTION_BOOST = -1_000_000;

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

	const plan = planNoteLink(library.activeNotes, match.query, noteLinkTitle);
	const options: Completion[] = plan.candidates.map(({ note, title }) => ({
		label: title,
		detail: note.kind === 'journal' ? 'Journal' : 'Page',
		type: note.kind === 'journal' ? 'keyword' : 'text',
		apply: (view, _completion, from, to) => {
			insertNoteLink(view, from, to, match.prefixLength, noteLinkMarkdown(note));
		}
	}));

	const createTitle = plan.createTitle;
	if (createTitle) {
		options.push({
			label: match.query,
			displayLabel: `Create Page Note “${createTitle}”`,
			detail: 'New Page Note',
			boost: CREATE_OPTION_BOOST,
			apply: (view, _completion, from, to) => {
				const start = from - match.prefixLength;
				const end = linkEnd(view, to, match.prefixLength);
				const expected = view.state.sliceDoc(start, end);

				void createPageNote(createTitle)
					.then((note) => {
						insertCreatedLink(view, start, end, expected, noteLinkMarkdown(note));
					})
					.catch((error) => {
						showNotice(
							`Could not create “${createTitle}”: ${error instanceof Error ? error.message : String(error)}`
						);
					});
			}
		});
	}

	if (options.length === 0) return null;
	return { from: match.from, options, filter: plan.filter };
}

function insertNoteLink(
	view: EditorView,
	from: number,
	to: number,
	prefixLength: number,
	insert: string
) {
	const start = from - prefixLength;
	const end = linkEnd(view, to, prefixLength);
	view.dispatch({
		changes: { from: start, to: end, insert },
		selection: { anchor: start + insert.length }
	});
}

function linkEnd(view: EditorView, to: number, prefixLength: number): number {
	return prefixLength === 2 && view.state.sliceDoc(to, to + 2) === ']]' ? to + 2 : to;
}

/**
 * The Page Note is written asynchronously. If the editor is still alive,
 * replace the original `[[Title` token even if typing moved it.
 */
function insertCreatedLink(
	view: EditorView,
	start: number,
	end: number,
	expected: string,
	insert: string
) {
	if (!view.dom.isConnected) return;

	const range = locateLinkToken(view, start, end, expected);
	if (!range) {
		showNotice('Created the Page Note, but could not insert the link.');
		return;
	}

	try {
		view.dispatch({
			changes: { from: range.from, to: range.to, insert },
			selection: { anchor: range.from + insert.length }
		});
	} catch {
		// The editor closed while the Page Note was being created.
	}
}

function locateLinkToken(
	view: EditorView,
	start: number,
	end: number,
	expected: string
): { from: number; to: number } | null {
	if (view.state.sliceDoc(start, end) === expected) return { from: start, to: end };

	const index = view.state.doc.toString().lastIndexOf(expected, end + 200);
	return index >= 0 ? { from: index, to: index + expected.length } : null;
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
