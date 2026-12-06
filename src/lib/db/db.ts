import Dexie, { type Table } from 'dexie';
import type { Attachment, ImportBatch, Note, Setting } from '#lib/types';

class MyNotesDB extends Dexie {
	notes!: Table<Note, number>;
	attachments!: Table<Attachment, string>;
	importBatches!: Table<ImportBatch, string>;
	settings!: Table<Setting, string>;

	constructor() {
		super('my-notes-v2');

		this.version(1).stores({
			notes: '++id,&slug,&journalDate,updatedAt,deletedAt,bookmarked,legacyId,importBatchId'
		});

		this.version(2).stores({
			notes: '++id,&slug,&journalDate,updatedAt,deletedAt,bookmarked,legacyId,importBatchId',
			attachments: 'id,hash',
			importBatches: 'id,createdAt'
		});

		this.version(3).stores({
			notes: '++id,&slug,&journalDate,updatedAt,deletedAt,bookmarked,legacyId,importBatchId',
			attachments: 'id,hash',
			importBatches: 'id,createdAt',
			settings: 'key'
		});
	}
}

export const db = new MyNotesDB();
