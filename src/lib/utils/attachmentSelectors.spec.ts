import { describe, expect, it } from 'vitest';
import { readNote } from '#lib/noteSyntax';
import type { Attachment, Note } from '#lib/types';
import {
	buildAttachmentsIndex,
	filterMissingAttachments,
	filterStoredAttachments,
	isTrashOnly,
	isUnreferenced
} from './attachmentSelectors';

function note(overrides: Partial<Note> & Pick<Note, 'markdown'>): Note {
	return {
		id: 1,
		kind: 'page',
		slug: 'note',
		createdAt: new Date(2026, 0, 1),
		updatedAt: new Date(2026, 0, 1),
		...overrides
	};
}

function attachment(
	overrides: Partial<Attachment> & Pick<Attachment, 'id' | 'filename'>
): Attachment {
	return {
		mime: 'image/png',
		size: 100,
		hash: `hash-${overrides.id}`,
		blob: new Blob(['x']),
		createdAt: new Date(2026, 0, 1),
		...overrides
	};
}

const syntaxFor = (item: Note) => readNote(item.markdown);

const notes: Note[] = [
	note({
		id: 1,
		slug: 'first',
		updatedAt: new Date(2026, 0, 3),
		markdown: [
			'# First Note',
			'',
			'![Diagram](attachments/img/diagram.png)',
			'![Duplicate](attachments/img/diagram.png?w=50)',
			'[Broken](attachments/gone/pic.png?w=50)',
			'[Bad](attachments/malformed)'
		].join('\n')
	}),
	note({
		id: 2,
		slug: 'second',
		updatedAt: new Date(2026, 0, 2),
		markdown: ['# Second Note', '', '![Again](attachments/img/diagram.png)'].join('\n')
	}),
	note({
		id: 3,
		slug: 'third',
		updatedAt: new Date(2026, 0, 1),
		markdown: ['# Third Note', '', '[Report](attachments/doc/report.pdf)'].join('\n')
	}),
	note({
		id: 4,
		kind: 'journal',
		slug: undefined,
		journalDate: '2026-12-04',
		markdown: ['Text', '![Missing again](attachments/gone/renamed.png)'].join('\n')
	}),
	note({
		id: 5,
		slug: 'trashed',
		deletedAt: new Date(2026, 0, 5),
		markdown: [
			'# Trashed Note',
			'',
			'[Trash file](attachments/trash-file/old.txt)',
			'[Trash missing](attachments/trash-gone/nope.png)'
		].join('\n')
	})
];

const attachments: Attachment[] = [
	attachment({
		id: 'img',
		filename: 'diagram.png',
		createdAt: new Date(2026, 0, 1),
		updatedAt: new Date(2026, 0, 4)
	}),
	attachment({
		id: 'doc',
		filename: 'report.pdf',
		mime: 'application/pdf',
		createdAt: new Date(2026, 0, 2)
	}),
	attachment({
		id: 'trash-file',
		filename: 'old.txt',
		mime: 'text/plain',
		createdAt: new Date(2026, 0, 3)
	}),
	attachment({
		id: 'unused',
		filename: 'unused.png',
		createdAt: new Date(2026, 0, 5)
	})
];

const options = {
	query: '',
	kind: 'all' as const,
	sharedOnly: false,
	sort: 'recent' as const,
	syntaxFor
};

describe('attachment selectors', () => {
	it('builds usage buckets for active, Trash-only, unreferenced and missing attachments', () => {
		const index = buildAttachmentsIndex(attachments, notes, syntaxFor);

		expect(index.active.map((entry) => entry.attachment.id)).toEqual(['img', 'doc']);
		expect(index.inactive.map((entry) => entry.attachment.id)).toEqual(['trash-file', 'unused']);

		const shared = index.active.find((entry) => entry.attachment.id === 'img');
		expect(shared?.activeNotes.map((item) => item.id)).toEqual([1, 2]);
		expect(shared?.trashedNotes).toEqual([]);
		expect(shared?.shared).toBe(true);

		const doc = index.active.find((entry) => entry.attachment.id === 'doc');
		expect(doc?.shared).toBe(false);

		const trashOnly = index.inactive.find((entry) => entry.attachment.id === 'trash-file');
		expect(isTrashOnly(trashOnly!)).toBe(true);
		expect(isUnreferenced(trashOnly!)).toBe(false);
		expect(trashOnly?.trashedNotes.map((item) => item.id)).toEqual([5]);

		const unused = index.inactive.find((entry) => entry.attachment.id === 'unused');
		expect(isTrashOnly(unused!)).toBe(false);
		expect(isUnreferenced(unused!)).toBe(true);

		expect(index.missing).toHaveLength(1);
		expect(index.missing[0]).toMatchObject({ id: 'gone', filename: 'pic.png' });
		expect(index.missing[0].paths).toEqual([
			'attachments/gone/pic.png',
			'attachments/gone/renamed.png'
		]);
		expect(index.missing[0].notes.map((item) => item.id)).toEqual([1, 4]);
	});

	it('filters stored attachments by kind, shared state and Note text', () => {
		const index = buildAttachmentsIndex(attachments, notes, syntaxFor);

		expect(
			filterStoredAttachments(index.active, { ...options, kind: 'images' }).map(
				(entry) => entry.attachment.id
			)
		).toEqual(['img']);
		expect(
			filterStoredAttachments(index.active, { ...options, kind: 'files' }).map(
				(entry) => entry.attachment.id
			)
		).toEqual(['doc']);
		expect(
			filterStoredAttachments(index.active, { ...options, sharedOnly: true }).map(
				(entry) => entry.attachment.id
			)
		).toEqual(['img']);
		expect(
			filterStoredAttachments(index.active, { ...options, query: 'third note' }).map(
				(entry) => entry.attachment.id
			)
		).toEqual(['doc']);
		expect(
			filterStoredAttachments(index.active, { ...options, query: 'diagram' }).map(
				(entry) => entry.attachment.id
			)
		).toEqual(['img']);
		expect(
			filterStoredAttachments(index.inactive, { ...options, query: 'trashed' }).map(
				(entry) => entry.attachment.id
			)
		).toEqual(['trash-file']);
	});

	it('sorts stored attachments by recent update, oldest, name and usage', () => {
		const index = buildAttachmentsIndex(attachments, notes, syntaxFor);
		const stored = [...index.active, ...index.inactive];

		expect(
			filterStoredAttachments(stored, { ...options, sort: 'recent' }).map(
				(entry) => entry.attachment.id
			)
		).toEqual(['unused', 'img', 'trash-file', 'doc']);
		expect(
			filterStoredAttachments(stored, { ...options, sort: 'oldest' }).map(
				(entry) => entry.attachment.id
			)
		).toEqual(['doc', 'trash-file', 'img', 'unused']);
		expect(
			filterStoredAttachments(stored, { ...options, sort: 'name' }).map(
				(entry) => entry.attachment.id
			)
		).toEqual(['img', 'trash-file', 'doc', 'unused']);
		expect(
			filterStoredAttachments(stored, { ...options, sort: 'used' }).map(
				(entry) => entry.attachment.id
			)
		).toEqual(['img', 'trash-file', 'doc', 'unused']);
	});

	it('filters missing references by inferred kind, sharing and query', () => {
		const index = buildAttachmentsIndex(attachments, notes, syntaxFor);

		expect(
			filterMissingAttachments(index.missing, { ...options, kind: 'images' }).map(
				(entry) => entry.id
			)
		).toEqual(['gone']);
		expect(filterMissingAttachments(index.missing, { ...options, kind: 'files' })).toHaveLength(0);
		expect(
			filterMissingAttachments(index.missing, { ...options, sharedOnly: true }).map(
				(entry) => entry.id
			)
		).toEqual(['gone']);
		expect(
			filterMissingAttachments(index.missing, { ...options, query: 'first' }).map(
				(entry) => entry.id
			)
		).toEqual(['gone']);
	});
});
