import { readNote } from '#lib/noteSyntax';
import type { Note } from '#lib/types';
import type { SyntaxAccessor } from './librarySelectors';
import { perfEnd, perfStart } from './perf';

const readSyntax: SyntaxAccessor = (note) => readNote(note.markdown);

/** Notes that link to the given Page Note or Journal Entry. */
export function getBacklinks(
	notes: Note[],
	target: Note,
	syntaxFor: SyntaxAccessor = readSyntax
): Note[] {
	const path =
		target.kind === 'journal' && target.journalDate
			? `/journal/${target.journalDate}`
			: target.slug
				? `/notes/${target.slug}`
				: '';

	if (!path) return [];

	const scan = perfStart('backlinks:scan');

	try {
		const backlinks: Note[] = [];

		for (const note of notes) {
			if (note.id === target.id) continue;

			// A link can only resolve to `path` when the Markdown contains that
			// path, so skip the parse for the vast majority of Notes. This keeps
			// Backlinks cheap on every open and save.
			if (!note.markdown.includes(path)) continue;

			const links = syntaxFor(note).links;
			if (links.some((link) => link.kind !== 'external' && link.path === path)) {
				backlinks.push(note);
			}
		}

		return backlinks;
	} finally {
		perfEnd('backlinks:scan', scan);
	}
}
