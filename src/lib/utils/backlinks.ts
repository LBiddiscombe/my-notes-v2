import { readNote } from '#lib/noteSyntax';
import type { Note } from '#lib/types';

export interface InternalLink {
	label: string;
	href: string;
	path: string;
}

/** Extracts internal Markdown links, ignoring fenced and inline code. */
export function getInternalLinks(markdown: string): InternalLink[] {
	const links: InternalLink[] = [];

	for (const link of readNote(markdown).links) {
		if (link.kind === 'external' || !link.path) continue;
		links.push({ label: link.label, href: link.href, path: link.path });
	}

	return links;
}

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
			note.id !== target.id && getInternalLinks(note.markdown).some((link) => link.path === path)
	);
}
