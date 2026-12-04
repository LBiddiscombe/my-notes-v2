import Dexie, { type Table } from 'dexie';
import type { Note } from '#lib/types';

class MyNotesDB extends Dexie {
	notes!: Table<Note, number>;

	constructor() {
		super('my-notes-v2');

		this.version(1).stores({
			notes: '++id,&slug,&journalDate,updatedAt,deletedAt,bookmarked,legacyId,importBatchId'
		});
	}
}

export const db = new MyNotesDB();
