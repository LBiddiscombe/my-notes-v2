import { browser } from '$app/env';
import { liveQuery } from 'dexie';
import { db } from '#lib/db/db';
import { readNote, type NoteSyntax } from '#lib/noteSyntax';
import type { Note } from '#lib/types';
import { perfEnd, perfStart } from '#lib/utils/perf';
import {
	activeNotesOf,
	bookmarksOf,
	journalByDateOf,
	journalNotesOf,
	pageNotesOf,
	tagSummariesOf,
	tasksOf,
	trashedNotesOf
} from '#lib/utils/librarySelectors';

const state = $state<{
	notes: Note[];
	loading: boolean;
	error?: string;
}>({
	notes: [],
	loading: true
});

let started = false;
// The cache is intentionally non-reactive; only the library snapshot is observable.
// eslint-disable-next-line svelte/prefer-svelte-reactivity
const syntaxCache = new Map<string, NoteSyntax>();

function cacheKey(note: Note): string {
	return `${note.id ?? 'unknown'}:${note.updatedAt.getTime()}`;
}

function pruneSyntaxCache(notes: Note[]): void {
	const keys = new Set(notes.map(cacheKey));

	for (const key of syntaxCache.keys()) {
		if (!keys.has(key)) syntaxCache.delete(key);
	}
}

function syntaxFor(note: Note): NoteSyntax {
	const key = cacheKey(note);
	const cached = syntaxCache.get(key);
	if (cached) return cached;

	const syntax = readNote(note.markdown);
	syntaxCache.set(key, syntax);
	return syntax;
}

export const library = {
	get notes() {
		return state.notes;
	},
	get loading() {
		return state.loading;
	},
	get error() {
		return state.error;
	},
	get activeNotes() {
		return activeNotesOf(state.notes);
	},
	get pageNotes() {
		return pageNotesOf(state.notes);
	},
	get journalNotes() {
		return journalNotesOf(state.notes);
	},
	get journalByDate() {
		return journalByDateOf(state.notes);
	},
	get bookmarks() {
		return bookmarksOf(state.notes);
	},
	get trashedNotes() {
		return trashedNotesOf(state.notes);
	},
	get tagSummaries() {
		return tagSummariesOf(state.notes, syntaxFor);
	},
	get tasks() {
		return tasksOf(state.notes, syntaxFor);
	},
	noteBySlug(slug: string) {
		return activeNotesOf(state.notes).find((note) => note.slug === slug);
	},
	journalEntry(date: string) {
		return journalNotesOf(state.notes).find((note) => note.journalDate === date);
	},
	syntaxFor
};

export function startLibrary(): void {
	if (started || !browser) return;
	started = true;

	liveQuery(async () => {
		const read = perfStart('library:read');
		const notes = await db.notes.toArray();
		perfEnd('library:read', read);
		return notes;
	}).subscribe({
		next: (notes) => {
			const snapshot = perfStart('library:snapshot');
			state.notes = [...notes].sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
			state.loading = false;
			state.error = undefined;
			pruneSyntaxCache(state.notes);
			perfEnd('library:snapshot', snapshot);
		},
		error: (error) => {
			state.error = String(error);
			state.loading = false;
		}
	});
}
