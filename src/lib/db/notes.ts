import { cleanupOrphanAttachments } from './attachments';
import { db } from './db';
import {
	readNote,
	rewriteInternalLinks as rewriteLinks,
	setTitle as editTitle
} from '#lib/noteSyntax';
import type { Note } from '#lib/types';
import { slugify } from '#lib/utils/slug';

const DAY_MS = 24 * 60 * 60 * 1000;
const TRASH_RETENTION_DAYS = 30;

export interface RenameResult {
	oldSlug: string;
	newSlug: string;
	oldTitle: string;
	newTitle: string;
	updatedNotes: number;
	renamed: boolean;
}

function noteTitle(markdown: string): string {
	return readNote(markdown).title ?? 'Untitled Note';
}

async function slugTaken(slug: string, noteId: number): Promise<boolean> {
	const existing = await db.notes.where('slug').equals(slug).first();
	return Boolean(existing && existing.id !== noteId);
}

export async function listNotes(): Promise<Note[]> {
	const notes = await db.notes.toArray();
	return notes
		.filter((note) => !note.deletedAt)
		.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
}

export async function getNoteBySlug(slug: string): Promise<Note | undefined> {
	return db.notes.where('slug').equals(slug).first();
}

export async function createPageNote(title: string): Promise<Note> {
	const cleanTitle = title.trim() || 'Untitled Note';
	const baseSlug = slugify(cleanTitle);
	let slug = baseSlug;
	let suffix = 2;

	while (await getNoteBySlug(slug)) {
		slug = `${baseSlug}-${suffix++}`;
	}

	const now = new Date();
	const note: Note = {
		kind: 'page',
		slug,
		markdown: `# ${cleanTitle}\n\n`,
		createdAt: now,
		updatedAt: now
	};

	const id = await db.notes.add(note);
	return { ...note, id };
}

export async function saveNoteMarkdown(id: number, markdown: string): Promise<void> {
	await db.notes.update(id, { markdown, updatedAt: new Date() });
}

export async function setNoteBookmarked(id: number, bookmarked: boolean): Promise<void> {
	await db.notes.update(id, { bookmarked, updatedAt: new Date() });
}

export async function getJournalEntry(date: string): Promise<Note | undefined> {
	return db.notes.where('journalDate').equals(date).first();
}

/**
 * Upserts a Journal Entry. Clearing the body removes the entry entirely,
 * because an empty Journal Entry has no meaning.
 */
export async function saveJournalEntry(date: string, markdown: string): Promise<Note | undefined> {
	const existing = await getJournalEntry(date);
	const now = new Date();

	if (markdown.trim() === '') {
		if (existing?.id) await db.notes.delete(existing.id);
		return undefined;
	}

	if (existing?.id) {
		await db.notes.update(existing.id, {
			markdown,
			updatedAt: now,
			deletedAt: undefined
		});
		return { ...existing, markdown, updatedAt: now, deletedAt: undefined };
	}

	const note: Note = {
		kind: 'journal',
		journalDate: date,
		markdown,
		createdAt: now,
		updatedAt: now
	};
	const id = await db.notes.add(note);
	return { ...note, id };
}

/**
 * Renames a Page Note, updates its H1, changes its Slug and rewrites every
 * internal link that pointed at the old Slug. Runs in one transaction.
 */
export async function renamePageNote(
	noteId: number,
	markdown: string,
	requestedTitle: string
): Promise<RenameResult> {
	const note = await db.notes.get(noteId);
	if (!note || note.kind !== 'page' || !note.slug) {
		throw new Error('Page Note not found');
	}

	const oldSlug = note.slug;
	const oldTitle = noteTitle(note.markdown);
	const newTitle = requestedTitle.trim() || oldTitle;
	const baseSlug = slugify(newTitle);
	let newSlug = baseSlug;
	let suffix = 2;

	while (await slugTaken(newSlug, noteId)) {
		newSlug = `${baseSlug}-${suffix++}`;
	}

	const nextMarkdown = editTitle(markdown, newTitle).markdown;

	if (newSlug === oldSlug) {
		await db.notes.update(noteId, { markdown: nextMarkdown, updatedAt: new Date() });
		return {
			oldSlug,
			newSlug,
			oldTitle,
			newTitle,
			updatedNotes: 0,
			renamed: nextMarkdown !== note.markdown
		};
	}

	let updatedNotes = 0;

	await db.transaction('rw', db.notes, async () => {
		await db.notes.update(noteId, {
			slug: newSlug,
			markdown: nextMarkdown,
			updatedAt: new Date()
		});

		const allNotes = await db.notes.toArray();
		for (const candidate of allNotes) {
			if (!candidate.id) continue;
			const rewritten = rewriteLinks(candidate.markdown, oldSlug, newSlug).markdown;
			if (rewritten !== candidate.markdown) {
				await db.notes.update(candidate.id, {
					markdown: rewritten,
					updatedAt: new Date()
				});
				updatedNotes += 1;
			}
		}
	});

	return { oldSlug, newSlug, oldTitle, newTitle, updatedNotes, renamed: true };
}

/** Reverses a Page Note rename, including link rewriting. */
export async function undoPageNoteRename(
	noteId: number,
	oldSlug: string,
	oldTitle: string
): Promise<RenameResult> {
	const note = await db.notes.get(noteId);
	if (!note || note.kind !== 'page' || !note.slug) {
		throw new Error('Page Note not found');
	}

	const currentSlug = note.slug;
	if (await slugTaken(oldSlug, noteId)) {
		throw new Error('The original URL is already in use');
	}

	const currentTitle = noteTitle(note.markdown);
	const nextMarkdown = editTitle(note.markdown, oldTitle).markdown;
	let updatedNotes = 0;

	await db.transaction('rw', db.notes, async () => {
		await db.notes.update(noteId, {
			slug: oldSlug,
			markdown: nextMarkdown,
			updatedAt: new Date()
		});

		if (currentSlug !== oldSlug) {
			const allNotes = await db.notes.toArray();
			for (const candidate of allNotes) {
				if (!candidate.id) continue;
				const rewritten = rewriteLinks(candidate.markdown, currentSlug, oldSlug).markdown;
				if (rewritten !== candidate.markdown) {
					await db.notes.update(candidate.id, {
						markdown: rewritten,
						updatedAt: new Date()
					});
					updatedNotes += 1;
				}
			}
		}
	});

	return {
		oldSlug: currentSlug,
		newSlug: oldSlug,
		oldTitle: currentTitle,
		newTitle: oldTitle,
		updatedNotes,
		renamed: currentSlug !== oldSlug
	};
}

export async function softDeleteNote(id: number): Promise<void> {
	await db.notes.update(id, { deletedAt: new Date() });
}

export async function listTrashedNotes(): Promise<Note[]> {
	const notes = await db.notes.toArray();
	return notes
		.filter((note) => note.deletedAt)
		.sort((a, b) => b.deletedAt!.getTime() - a.deletedAt!.getTime());
}

export async function restoreNote(id: number): Promise<Note | undefined> {
	await db.notes.update(id, { deletedAt: undefined });
	return db.notes.get(id);
}

/**
 * Permanently removes a Note and any Attachments no remaining Note references.
 * Trashed Notes still count as references until they are purged themselves.
 */
export async function permanentlyDeleteNote(id: number): Promise<number> {
	return db.transaction('rw', db.notes, db.attachments, db.whiteboards, async () => {
		await db.notes.delete(id);
		return cleanupOrphanAttachments();
	});
}

export interface PurgeResult {
	notes: number;
	attachments: number;
}

/** Permanently removes every Note in Trash. */
export async function emptyTrash(): Promise<PurgeResult> {
	return db.transaction('rw', db.notes, db.attachments, db.whiteboards, async () => {
		const trashed = await db.notes.filter((note) => Boolean(note.deletedAt)).toArray();
		const ids = trashed.flatMap((note) => (note.id === undefined ? [] : [note.id]));
		if (ids.length > 0) await db.notes.bulkDelete(ids);
		const attachments = await cleanupOrphanAttachments();
		return { notes: ids.length, attachments };
	});
}

/** Permanently removes Notes that have been in Trash for longer than the retention window. */
export async function purgeExpiredTrash(
	days = TRASH_RETENTION_DAYS,
	now = new Date()
): Promise<PurgeResult> {
	const cutoff = now.getTime() - days * DAY_MS;

	return db.transaction('rw', db.notes, db.attachments, db.whiteboards, async () => {
		const expired = await db.notes
			.filter((note) => note.deletedAt !== undefined && note.deletedAt.getTime() <= cutoff)
			.toArray();
		const ids = expired.flatMap((note) => (note.id === undefined ? [] : [note.id]));
		if (ids.length > 0) await db.notes.bulkDelete(ids);
		const attachments = await cleanupOrphanAttachments();
		return { notes: ids.length, attachments };
	});
}
