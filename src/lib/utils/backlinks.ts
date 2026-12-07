import { readNote } from '#lib/noteSyntax';
import type { Note } from '#lib/types';

/** Notes that link to the given Page Note or Journal Entry. */
export function getBacklinks(notes: Note[], target: Note): Note[] {
	const path =
		target.kind === 'journal' && target.journalDate
			? `/journal/${target.journalDate}`
			: target.slug
				? `/notes/${target.slug}`
				: '';

	if (!path) return [];

	return notes.filter(
		(note) =>
			note.id !== target.id &&
			readNote(note.markdown).links.some((link) => link.kind !== 'external' && link.path === path)
	);
}
