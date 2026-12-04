import { browser } from '$app/env';
import { liveQuery } from 'dexie';
import { db } from '#lib/db/db';
import type { Note } from '#lib/types';

export const notesState = $state<{
	notes: Note[];
	loading: boolean;
	error?: string;
}>({
	notes: [],
	loading: true
});

let started = false;

export function startNotes() {
	if (started || !browser) return;
	started = true;

	liveQuery(async () => {
		const notes = await db.notes.toArray();
		return notes
			.filter((note) => !note.deletedAt)
			.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
	}).subscribe({
		next: (notes) => {
			notesState.notes = notes;
			notesState.loading = false;
		},
		error: (error) => {
			notesState.error = String(error);
			notesState.loading = false;
		}
	});
}
