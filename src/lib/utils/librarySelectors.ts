import type { NoteSyntax } from '#lib/noteSyntax';
import type { Note } from '#lib/types';
import { summariseTags, type TagSummary } from './tags';
import { collectTasks, type Task } from './tasks';

export type SyntaxAccessor = (note: Note) => NoteSyntax;

export function activeNotesOf(notes: Note[]): Note[] {
	return notes.filter((note) => !note.deletedAt);
}

export function pageNotesOf(notes: Note[]): Note[] {
	return activeNotesOf(notes).filter((note) => note.kind === 'page');
}

export function journalNotesOf(notes: Note[]): Note[] {
	return activeNotesOf(notes).filter((note) => note.kind === 'journal' && note.journalDate);
}

export function bookmarksOf(notes: Note[]): Note[] {
	return activeNotesOf(notes).filter((note) => note.bookmarked);
}

export function trashedNotesOf(notes: Note[]): Note[] {
	return notes
		.filter((note) => note.deletedAt)
		.sort((a, b) => (b.deletedAt?.getTime() ?? 0) - (a.deletedAt?.getTime() ?? 0));
}

export function journalByDateOf(notes: Note[]): ReadonlyMap<string, Note> {
	const byDate = new Map<string, Note>();

	for (const note of notes) {
		if (!note.deletedAt && note.kind === 'journal' && note.journalDate) {
			byDate.set(note.journalDate, note);
		}
	}

	return byDate;
}

export function tagSummariesOf(notes: Note[], syntaxFor: SyntaxAccessor): TagSummary[] {
	return summariseTags(activeNotesOf(notes), syntaxFor);
}

export function tasksOf(notes: Note[], syntaxFor: SyntaxAccessor): Task[] {
	return collectTasks(activeNotesOf(notes), syntaxFor);
}
