import { resolve } from '$app/paths';
import type { Note } from '#lib/types';
import { formatJournalDate } from './date';
import { getTags, getTitle } from './markdown';
import { normalizeTag } from './tags';

export interface NoteSearchResult {
	note: Note;
	title: string;
	href: string;
	snippet: string;
	tags: string[];
	matchedTags: string[];
	score: number;
}

export function getNoteTitle(note: Note): string {
	if (note.kind === 'journal' && note.journalDate) return formatJournalDate(note.journalDate);
	return getTitle(note.markdown);
}

export function getNoteHref(note: Note): string {
	if (note.kind === 'journal' && note.journalDate) {
		return resolve('/journal/[date]', { date: note.journalDate });
	}
	if (note.slug) return resolve('/notes/[slug]', { slug: note.slug });
	return resolve('/notes');
}

export function getNoteSnippet(note: Note, maxLength = 180): string {
	return plainText(note.markdown).slice(0, maxLength);
}

/**
 * Ranks title and date matches above tag and body matches. Selected tags narrow
 * the result set with AND before matching the query.
 */
export function searchNotes(
	notes: Note[],
	query: string,
	selectedTags: string[] = []
): NoteSearchResult[] {
	const term = query.trim().replace(/^#/, '').toLowerCase();
	if (!term) return [];

	const required = selectedTags.map(normalizeTag).filter(Boolean);
	const results: NoteSearchResult[] = [];

	for (const note of notes) {
		const tags = getTags(note.markdown);
		if (required.length > 0 && !required.every((tag) => tags.includes(tag))) continue;

		const title = getNoteTitle(note);
		const titleLower = title.toLowerCase();
		const dateText =
			note.kind === 'journal' && note.journalDate
				? `${note.journalDate} ${formatJournalDate(note.journalDate)}`.toLowerCase()
				: '';
		const bodyLower = note.markdown.toLowerCase();
		const matchedTags = tags.filter((tag) => tag.includes(term));

		let score = 0;

		if (titleLower === term) score += 220;
		else if (titleLower.startsWith(term)) score += 140;
		else if (titleLower.includes(term)) score += 90;

		if (dateText.includes(term)) score += term.match(/^\d{4}-/) ? 180 : 110;

		if (matchedTags.length > 0) score += 60 + matchedTags.length * 4;

		const occurrences = countOccurrences(bodyLower, term);
		if (occurrences > 0) score += 12 + Math.min(occurrences, 8) * 2;

		if (score === 0) continue;

		const bodyText = plainText(note.markdown);
		results.push({
			note,
			title,
			href: getNoteHref(note),
			snippet: makeSnippet(bodyText, term),
			tags,
			matchedTags,
			score
		});
	}

	return results.sort(
		(a, b) => b.score - a.score || b.note.updatedAt.getTime() - a.note.updatedAt.getTime()
	);
}

function countOccurrences(text: string, term: string): number {
	if (!term) return 0;
	let count = 0;
	let index = text.indexOf(term);
	while (index !== -1) {
		count += 1;
		index = text.indexOf(term, index + term.length);
	}
	return count;
}

function plainText(markdown: string): string {
	return markdown
		.replace(/^#\s+.*$/m, '')
		.replace(/```[\s\S]*?```/g, ' ')
		.replace(/`[^`\n]*`/g, ' ')
		.replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
		.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
		.replace(/[#>*_~|]/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();
}

function makeSnippet(text: string, term: string, maxLength = 180): string {
	if (!text) return '';

	const index = text.toLowerCase().indexOf(term);
	if (index === -1) {
		return text.length > maxLength ? `${text.slice(0, maxLength).trimEnd()}…` : text;
	}

	const start = Math.max(0, index - 55);
	const end = Math.min(text.length, start + maxLength);
	const snippet = text.slice(start, end).trim();

	return `${start > 0 ? '…' : ''}${snippet}${end < text.length ? '…' : ''}`;
}
