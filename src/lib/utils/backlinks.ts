import type { Note } from '#lib/types';

export interface InternalLink {
	label: string;
	href: string;
	path: string;
}

const LINK_PATTERN =
	/\[([^\]]*)\]\((\/notes\/[^)\s]+|\/journal\/\d{4}-\d{2}-\d{2})(?:\s+"[^"]*")?\)/g;

/** Extracts internal Markdown links, ignoring fenced and inline code. */
export function getInternalLinks(markdown: string): InternalLink[] {
	const source = markdown.replace(/```[\s\S]*?```/g, ' ').replace(/`[^`\n]*`/g, ' ');

	const links: InternalLink[] = [];
	for (const match of source.matchAll(LINK_PATTERN)) {
		const href = match[2];
		links.push({
			label: match[1],
			href,
			path: href.split(/[?#]/)[0]
		});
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
