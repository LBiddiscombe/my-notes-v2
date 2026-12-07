import { removeTag as removeTagEdit, renameTag as renameTagEdit } from '#lib/noteSyntax';
import type { Note } from '#lib/types';
import { getTags } from './markdown';

export interface TagSummary {
	tag: string;
	count: number;
}

/** Canonical form of a tag: no leading #, trimmed and lower-case. */
export function normalizeTag(tag: string): string {
	return tag.trim().replace(/^#+/, '').toLowerCase();
}

export function isValidTag(tag: string): boolean {
	return /^[\p{L}\p{N}_-]+$/u.test(tag);
}

/** Selected tags narrow results with AND. */
export function filterNotesByTags(notes: Note[], tags: string[]): Note[] {
	const required = tags.map(normalizeTag).filter(Boolean);
	if (required.length === 0) return notes;

	return notes.filter((note) => {
		const noteTags = getTags(note.markdown);
		return required.every((tag) => noteTags.includes(tag));
	});
}

export function getTagSummaries(notes: Note[]): TagSummary[] {
	const counts = new Map<string, number>();

	for (const note of notes) {
		for (const tag of getTags(note.markdown)) {
			counts.set(tag, (counts.get(tag) ?? 0) + 1);
		}
	}

	return [...counts.entries()]
		.map(([tag, count]) => ({ tag, count }))
		.sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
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

/** Renames a tag in Markdown without touching tags inside code blocks, inline code, link destinations or bare URLs. */
export function renameTagInMarkdown(markdown: string, from: string, to: string): string {
	return renameTagEdit(markdown, from, to).markdown;
}

/** Removes a tag from Markdown, leaving the surrounding text intact. */
export function removeTagFromMarkdown(markdown: string, tag: string): string {
	return removeTagEdit(markdown, tag).markdown;
}
