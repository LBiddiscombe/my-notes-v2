import type { Note } from '#lib/types';
import { getTags } from './markdown';

const TAG_PATTERN = /(^|[\s(])#([\p{L}\p{N}_-]+)/gu;
const PROTECTED_PATTERN = /\uE000(\d+)\uE000/g;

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

/**
 * Renames a tag in Markdown without touching tags inside code blocks, inline code,
 * link destinations or bare URLs.
 */
export function renameTagInMarkdown(markdown: string, from: string, to: string): string {
	return rewriteTagInMarkdown(markdown, from, normalizeTag(to));
}

/** Removes a tag from Markdown, leaving the surrounding text intact. */
export function removeTagFromMarkdown(markdown: string, tag: string): string {
	return rewriteTagInMarkdown(markdown, tag, null);
}

function rewriteTagInMarkdown(markdown: string, from: string, to: string | null): string {
	const source = normalizeTag(from);
	const target = to === null ? null : normalizeTag(to);
	if (!source || (target !== null && (!target || !isValidTag(target)))) return markdown;

	const segments: string[] = [];
	const stash = (value: string) => {
		const index = segments.push(value) - 1;
		return `\uE000${index}\uE000`;
	};

	let text = markdown
		.replace(/```[\s\S]*?```/g, stash)
		.replace(/`[^`\n]*`/g, stash)
		.replace(/\]\([^)]*\)/g, (match) => `]${stash(match.slice(1))}`)
		.replace(/\bhttps?:\/\/[^\s)]+/g, stash);

	text = text.replace(TAG_PATTERN, (match, prefix: string, tag: string) => {
		if (tag.toLowerCase() !== source) return match;

		if (to === null) {
			return prefix === '(' ? '(' : '';
		}

		return `${prefix}#${to}`;
	});

	return text.replace(PROTECTED_PATTERN, (_match, index: string) => segments[Number(index)] ?? '');
}
