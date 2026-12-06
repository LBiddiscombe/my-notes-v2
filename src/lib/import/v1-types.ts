import type { Attachment, NoteKind } from '#lib/types';

export interface PreparedAttachment extends Attachment {
	/** Stable Markdown path, e.g. attachments/<id>/<filename>. */
	path: string;
}

export interface V1Todo {
	checked?: boolean;
	completedDate?: Date;
	level?: number;
	text?: string;
	todoId?: string;
}

export interface V1Note {
	id?: number;
	slug?: string;
	subject?: string;
	dailyNoteDate?: Date;
	text?: string;
	html?: string;
	todos?: V1Todo[];
	bookmarked?: boolean;
	createdDate?: Date;
	lastUpdated?: Date;
}

export interface V1Source {
	fileName: string;
	databaseName: string;
	spaceName: string;
	defaultTag: string;
	notes: V1Note[];
}

export interface PreparedV1Note {
	legacyId: string;
	sourceIndex: number;
	kind: NoteKind;
	title: string;
	slug?: string;
	journalDate?: string;
	markdown: string;
	bookmarked: boolean;
	createdAt: Date;
	updatedAt: Date;
}

export interface PreparedV1Source {
	fileName: string;
	databaseName: string;
	spaceName: string;
	defaultTag: string;
	pageCount: number;
	journalCount: number;
	skippedEmpty: number;
	skippedDuplicate: number;
	failed: number;
}

export type V1SkipReason = 'empty' | 'duplicate' | 'duplicate-date';

export interface V1ImportSkip {
	sourceFileName: string;
	legacyId: string;
	title: string;
	kind: NoteKind;
	reason: V1SkipReason;
}

export interface V1ImportFailure {
	sourceFileName: string;
	item: string;
	message: string;
}

export interface V1SlugCollision {
	sourceFileName: string;
	title: string;
	requestedSlug: string;
	resolvedSlug: string;
}

export interface V1ImportedNote {
	sourceFileName: string;
	legacyId: string;
	title: string;
	kind: NoteKind;
}

export interface V1ImportPreview {
	sources: PreparedV1Source[];
	notes: PreparedV1Note[];
	attachments: PreparedAttachment[];
	skipped: V1ImportSkip[];
	failures: V1ImportFailure[];
	slugCollisions: V1SlugCollision[];
	warnings: string[];
}

export interface V1ImportResult {
	batchId: string;
	imported: number;
	skipped: number;
	attachments: number;
	importedNotes: V1ImportedNote[];
	skippedNotes: V1ImportSkip[];
	failures: V1ImportFailure[];
	warnings: string[];
}
