import { readNote, type NoteSyntax } from '#lib/noteSyntax';
import type { Note } from '#lib/types';
import { perfEnd, perfStart } from './perf';

export interface TagSummary {
	tag: string;
	count: number;
}

export type SyntaxAccessor = (note: Note) => NoteSyntax;

const readSyntax: SyntaxAccessor = (note) => readNote(note.markdown);

/** Canonical form of a tag: no leading #, trimmed and lower-case. */
export function normalizeTag(tag: string): string {
	return tag.trim().replace(/^#+/, '').toLowerCase();
}

export function isValidTag(tag: string): boolean {
	return /^[\p{L}\p{N}_-]+$/u.test(tag);
}

/** Selected tags narrow results with AND. */
export function filterNotesByTags(
	notes: Note[],
	tags: string[],
	syntaxFor: SyntaxAccessor = readSyntax
): Note[] {
	const required = tags.map(normalizeTag).filter(Boolean);
	if (required.length === 0) return notes;

	return notes.filter((note) => {
		const noteTags = syntaxFor(note).tags;
		return required.every((tag) => noteTags.includes(tag));
	});
}

/** Counts Tags across Notes, using the caller's Note Syntax cache when supplied. */
export function summariseTags(notes: Note[], syntaxFor: SyntaxAccessor = readSyntax): TagSummary[] {
	if (notes.length === 0) return [];

	const summarise = perfStart('tags:summarise');

	try {
		const counts = new Map<string, number>();

		for (const note of notes) {
			for (const tag of syntaxFor(note).tags) {
				counts.set(tag, (counts.get(tag) ?? 0) + 1);
			}
		}

		return [...counts.entries()]
			.map(([tag, count]) => ({ tag, count }))
			.sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
	} finally {
		perfEnd('tags:summarise', summarise);
	}
}

export function getTagSummaries(notes: Note[]): TagSummary[] {
	return summariseTags(notes);
}

/** Tags from the current URL: a /tags/:tag route plus any ?tags=a,b selection. */
export function activeTagsFromUrl(
	pathname: string,
	search: { get(name: string): string | null }
): string[] {
	const tags: string[] = [];
	const match = pathname.match(/^\/tags\/([^/]+)/);

	if (match) {
		try {
			tags.push(normalizeTag(decodeURIComponent(match[1])));
		} catch {
			tags.push(normalizeTag(match[1]));
		}
	}

	for (const tag of (search.get('tags') ?? '').split(',')) {
		const normalized = normalizeTag(tag);
		if (normalized) tags.push(normalized);
	}

	return [...new Set(tags.filter(Boolean))];
}
