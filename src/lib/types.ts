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
