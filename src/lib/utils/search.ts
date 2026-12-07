import { resolve } from '$app/paths';
import { readNote, type NoteSyntax } from '#lib/noteSyntax';
import type { Note } from '#lib/types';
import { formatJournalDate } from './date';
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

function noteTitle(note: Note, syntax: NoteSyntax): string {
	if (note.kind === 'journal' && note.journalDate) return formatJournalDate(note.journalDate);
	return syntax.title ?? 'Untitled Note';
}

export function getNoteTitle(note: Note): string {
	return noteTitle(note, readNote(note.markdown));
}

export function getNoteHref(note: Note): string {
	if (note.kind === 'journal' && note.journalDate) {
		return resolve('/journal/[date]', { date: note.journalDate });
	}
	if (note.slug) return resolve('/notes/[slug]', { slug: note.slug });
	return resolve('/notes');
}

export function getNoteSnippet(note: Note, maxLength = 180): string {
	return readNote(note.markdown).plainText.slice(0, maxLength);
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
		const syntax = readNote(note.markdown);
		const tags = syntax.tags;
		if (required.length > 0 && !required.every((tag) => tags.includes(tag))) continue;

		const title = noteTitle(note, syntax);
		const titleLower = title.toLowerCase();
		const dateText =
			note.kind === 'journal' && note.journalDate
				? `${note.journalDate} ${formatJournalDate(note.journalDate)}`.toLowerCase()
				: '';
		const bodyText = syntax.plainText;
		const bodyLower = bodyText.toLowerCase();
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
