import { resolve } from '$app/paths';
import type { ResolvedPathname } from '$app/types';
import { readNote, type NoteSyntax } from '#lib/noteSyntax';
import type { Note } from '#lib/types';
import { formatJournalDate } from './date';

export interface NoteSummary {
	title: string;
	href: string;
	excerpt: string;
	tags: string[];
	kindLabel: string;
}

export interface NoteSummaryOptions {
	syntax?: NoteSyntax;
	excerptLength?: number;
}

/** The title a Note is shown under: its Journal Date or first H1. */
export function noteTitle(note: Note, syntax?: NoteSyntax): string {
	if (note.kind === 'journal' && note.journalDate) return formatJournalDate(note.journalDate);
	return (syntax ?? readNote(note.markdown)).title ?? 'Untitled Note';
}

/** The app path that opens a Note. */
export function noteHref(note: Note): ResolvedPathname {
	if (note.kind === 'journal' && note.journalDate) {
		return resolve('/journal/[date]', { date: note.journalDate });
	}
	if (note.slug) return resolve('/notes/[slug]', { slug: note.slug });
	return resolve('/notes');
}

/** The user-facing label for a Note's kind. */
export function noteKindLabel(note: Note): string {
	return note.kind === 'journal' ? 'Journal entry' : 'Page note';
}

/** The facts a Note card, row or picker needs in one pass. */
export function summariseNote(note: Note, options: NoteSummaryOptions = {}): NoteSummary {
	const syntax = options.syntax ?? readNote(note.markdown);
	const excerptLength = options.excerptLength ?? 160;

	return {
		title: noteTitle(note, syntax),
		href: noteHref(note),
		excerpt: syntax.plainText.slice(0, excerptLength),
		tags: syntax.tags,
		kindLabel: noteKindLabel(note)
	};
}
