import { attachmentFilename, attachmentId } from '#lib/attachments/path';
import type { Attachment, Note } from '#lib/types';
import { isInlineImageMime, normalizeAttachmentMime } from './attachmentTypes';
import type { SyntaxAccessor } from './librarySelectors';
import { noteTitle } from './noteSummary';

export type AttachmentKindFilter = 'all' | 'images' | 'files';
export type AttachmentSort = 'recent' | 'oldest' | 'name' | 'used';

export interface AttachmentEntry {
	attachment: Attachment;
	activeNotes: Note[];
	trashedNotes: Note[];
	shared: boolean;
}

export interface MissingAttachmentEntry {
	id: string;
	paths: string[];
	filename: string;
	notes: Note[];
}

export interface AttachmentsIndex {
	/** Stored Attachments referenced by at least one active Note. */
	active: AttachmentEntry[];
	/** Stored Attachments with no active reference (Trash-only or unused). */
	inactive: AttachmentEntry[];
	/** Attachment ids referenced by active Notes but not stored. */
	missing: MissingAttachmentEntry[];
}

export interface AttachmentFilterOptions {
	query: string;
	kind: AttachmentKindFilter;
	sharedOnly: boolean;
	sort: AttachmentSort;
	syntaxFor: SyntaxAccessor;
}

export function buildAttachmentsIndex(
	attachments: Attachment[],
	notes: Note[],
	syntaxFor: SyntaxAccessor
): AttachmentsIndex {
	const stored = new Map(attachments.map((attachment) => [attachment.id, attachment]));
	const usage = new Map<string, { active: Set<Note>; trashed: Set<Note> }>();
	const missing = new Map<string, { paths: Set<string>; notes: Set<Note> }>();

	for (const note of notes) {
		const trashed = Boolean(note.deletedAt);
		const seen = new Set<string>();

		for (const reference of syntaxFor(note).attachments) {
			const id = attachmentId(reference.path);
			if (!id) continue;

			if (!stored.has(id)) {
				if (trashed) continue;
				let entry = missing.get(id);
				if (!entry) {
					entry = { paths: new Set(), notes: new Set() };
					missing.set(id, entry);
				}
				entry.paths.add(reference.path);
				entry.notes.add(note);
				continue;
			}

			if (seen.has(id)) continue;
			seen.add(id);
			let entry = usage.get(id);
			if (!entry) {
				entry = { active: new Set(), trashed: new Set() };
				usage.set(id, entry);
			}
			(trashed ? entry.trashed : entry.active).add(note);
		}
	}

	const active: AttachmentEntry[] = [];
	const inactive: AttachmentEntry[] = [];

	for (const attachment of attachments) {
		const entry = usage.get(attachment.id);
		const activeNotes = entry ? [...entry.active] : [];
		const trashedNotes = entry ? [...entry.trashed] : [];
		const item: AttachmentEntry = {
			attachment,
			activeNotes,
			trashedNotes,
			shared: activeNotes.length > 1
		};
		(activeNotes.length > 0 ? active : inactive).push(item);
	}

	return {
		active,
		inactive,
		missing: [...missing.entries()].map(([id, entry]) => {
			const paths = [...entry.paths];
			return {
				id,
				paths,
				filename: attachmentFilename(paths[0] ?? ''),
				notes: [...entry.notes]
			};
		})
	};
}

export function attachmentUpdatedAt(
	attachment: Pick<Attachment, 'createdAt' | 'updatedAt'>
): number {
	return (attachment.updatedAt ?? attachment.createdAt).getTime();
}

export function isAttachmentImage(attachment: Pick<Attachment, 'mime'>): boolean {
	return isInlineImageMime(attachment.mime);
}

export function isTrashOnly(entry: AttachmentEntry): boolean {
	return entry.activeNotes.length === 0 && entry.trashedNotes.length > 0;
}

export function isUnreferenced(entry: AttachmentEntry): boolean {
	return entry.activeNotes.length === 0 && entry.trashedNotes.length === 0;
}

function matchesQuery(query: string, values: Array<string | undefined>): boolean {
	const needle = query.trim().toLowerCase();
	if (!needle) return true;
	return values.some((value) => value?.toLowerCase().includes(needle));
}

function compareNames(a: string, b: string): number {
	return a.localeCompare(b, undefined, { sensitivity: 'base' });
}

function sortStored(entries: AttachmentEntry[], sort: AttachmentSort): AttachmentEntry[] {
	return [...entries].sort((a, b) => {
		if (sort === 'name') {
			return (
				compareNames(a.attachment.filename, b.attachment.filename) ||
				a.attachment.id.localeCompare(b.attachment.id)
			);
		}
		if (sort === 'used') {
			const used =
				b.activeNotes.length +
				b.trashedNotes.length -
				(a.activeNotes.length + a.trashedNotes.length);
			if (used !== 0) return used;
		}
		const aTime = attachmentUpdatedAt(a.attachment);
		const bTime = attachmentUpdatedAt(b.attachment);
		if (sort === 'oldest') {
			if (aTime !== bTime) return aTime - bTime;
		} else if (aTime !== bTime) {
			return bTime - aTime;
		}
		return compareNames(a.attachment.filename, b.attachment.filename);
	});
}

export function filterStoredAttachments(
	entries: AttachmentEntry[],
	options: AttachmentFilterOptions
): AttachmentEntry[] {
	const filtered = entries.filter((entry) => {
		const image = isAttachmentImage(entry.attachment);
		if (options.kind === 'images' && !image) return false;
		if (options.kind === 'files' && image) return false;
		if (options.sharedOnly && !entry.shared) return false;

		return matchesQuery(options.query, [
			entry.attachment.filename,
			...entry.activeNotes.map((note) => noteTitle(note, options.syntaxFor(note))),
			...entry.trashedNotes.map((note) => noteTitle(note, options.syntaxFor(note)))
		]);
	});

	return sortStored(filtered, options.sort);
}

function missingLooksLikeImage(filename: string): boolean {
	return isInlineImageMime(normalizeAttachmentMime(undefined, filename));
}

function missingSortTime(entry: MissingAttachmentEntry): number {
	return Math.max(0, ...entry.notes.map((note) => note.updatedAt.getTime()));
}

export function filterMissingAttachments(
	entries: MissingAttachmentEntry[],
	options: AttachmentFilterOptions
): MissingAttachmentEntry[] {
	const filtered = entries.filter((entry) => {
		const image = missingLooksLikeImage(entry.filename);
		if (options.kind === 'images' && !image) return false;
		if (options.kind === 'files' && image) return false;
		if (options.sharedOnly && entry.notes.length < 2) return false;

		return matchesQuery(options.query, [
			entry.filename,
			...entry.paths,
			...entry.notes.map((note) => noteTitle(note, options.syntaxFor(note)))
		]);
	});

	return [...filtered].sort((a, b) => {
		if (options.sort === 'name') return compareNames(a.filename, b.filename);
		if (options.sort === 'used') {
			const used = b.notes.length - a.notes.length;
			if (used !== 0) return used;
		}
		if (options.sort === 'recent' || options.sort === 'oldest') {
			const delta = missingSortTime(a) - missingSortTime(b);
			if (delta !== 0) return options.sort === 'oldest' ? delta : -delta;
		}
		return compareNames(a.filename, b.filename);
	});
}
