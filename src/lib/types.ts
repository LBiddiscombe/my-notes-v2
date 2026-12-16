export type NoteKind = 'page' | 'journal';

/**
 * A Note is either a Page Note or a Journal Entry.
 * `markdown` is always the source of truth.
 */
export interface Note {
	id?: number;
	kind: NoteKind;
	/** Page Notes only. */
	slug?: string;
	/** Journal Entries only, as YYYY-MM-DD. */
	journalDate?: string;
	markdown: string;
	bookmarked?: boolean;
	createdAt: Date;
	updatedAt: Date;
	deletedAt?: Date;
	/** Set when the Note was imported from v1. */
	legacyId?: string;
	importBatchId?: string;
}

export interface Attachment {
	/** UUID; also used in the stable Markdown path. */
	id: string;
	filename: string;
	mime: string;
	size: number;
	/** SHA-256 hex digest, used for deduplication. */
	hash: string;
	blob: Blob;
	createdAt: Date;
	/** Set when the stored content is replaced after creation. */
	updatedAt?: Date;
}

/** Editable source for a Whiteboard, keyed by its preview Attachment id. */
export interface Whiteboard {
	attachmentId: string;
	provider: string;
	version: number;
	source: unknown;
	updatedAt: Date;
}

export interface ImportBatch {
	id: string;
	createdAt: Date;
	status: 'completed' | 'undone';
	sourceFiles: string[];
	counts: {
		imported: number;
		skipped: number;
		attachments: number;
	};
}

/** A key/value app setting. */
export interface Setting {
	key: string;
	value: unknown;
}

export type ThemePreference = 'system' | 'light' | 'dark';
