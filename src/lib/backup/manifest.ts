import type { Attachment, ImportBatch, Note, Setting } from '#lib/types';
import { isValidJournalDate, toDate } from '#lib/utils/date';

export interface WhiteboardManifestEntry {
	attachmentId: string;
	provider: string;
	version: number;
	updatedAt: Date;
}

export interface BackupManifest {
	version: 1;
	exportedAt: string;
	notes: Note[];
	attachments: Array<Omit<Attachment, 'blob'>>;
	whiteboards?: WhiteboardManifestEntry[];
	importBatches: ImportBatch[];
	settings?: Setting[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function malformed(message: string): never {
	throw new Error(`The backup manifest is malformed: ${message}.`);
}

function requireString(value: unknown, label: string): string {
	if (typeof value !== 'string') malformed(`${label} must be text`);
	return value;
}

function optionalString(value: unknown, label: string): string | undefined {
	if (value === undefined || value === null) return undefined;
	if (typeof value !== 'string') malformed(`${label} must be text`);
	return value;
}

function requireDate(value: unknown, label: string): Date {
	const date = toDate(value);
	if (!date) malformed(`${label} is not a valid date`);
	return date;
}

function optionalDate(value: unknown, label: string): Date | undefined {
	if (value === undefined || value === null) return undefined;
	return requireDate(value, label);
}

function optionalInteger(value: unknown, label: string): number | undefined {
	if (value === undefined || value === null) return undefined;
	if (typeof value !== 'number' || !Number.isInteger(value)) {
		malformed(`${label} must be a whole number`);
	}
	return value;
}

function optionalBoolean(value: unknown, label: string): boolean {
	if (value === undefined || value === null) return false;
	if (typeof value !== 'boolean') malformed(`${label} must be true or false`);
	return value;
}

function validateNote(value: unknown, index: number): Note {
	if (!isRecord(value)) malformed(`note ${index + 1} is not an object`);

	const kind = value.kind;
	if (kind !== 'page' && kind !== 'journal') {
		malformed(`note ${index + 1} has an unknown kind`);
	}

	const slug = optionalString(value.slug, `note ${index + 1} slug`);
	const journalDate = optionalString(value.journalDate, `note ${index + 1} journal date`);
	const label =
		kind === 'page' ? (slug ?? `note ${index + 1}`) : (journalDate ?? `note ${index + 1}`);

	if (kind === 'page') {
		if (!slug?.trim()) malformed(`Page Note ${label} has no slug`);
		if (journalDate) malformed(`Page Note "${slug}" also has a journal date`);
	} else {
		if (!journalDate || !isValidJournalDate(journalDate)) {
			malformed(`Journal Entry ${label} has an invalid journal date`);
		}
		if (slug) malformed(`Journal Entry ${journalDate} should not have a slug`);
	}

	return {
		id: optionalInteger(value.id, `note ${index + 1} id`),
		kind,
		slug: kind === 'page' ? slug : undefined,
		journalDate: kind === 'journal' ? journalDate : undefined,
		markdown: requireString(value.markdown, `note ${index + 1} markdown`),
		bookmarked: optionalBoolean(value.bookmarked, `note ${index + 1} bookmarked`),
		createdAt: requireDate(value.createdAt, `note ${index + 1} created date`),
		updatedAt: requireDate(value.updatedAt, `note ${index + 1} updated date`),
		deletedAt: optionalDate(value.deletedAt, `note ${index + 1} deleted date`),
		legacyId: optionalString(value.legacyId, `note ${index + 1} legacy id`),
		importBatchId: optionalString(value.importBatchId, `note ${index + 1} import batch id`)
	};
}

function validateAttachment(value: unknown, index: number): Omit<Attachment, 'blob'> {
	if (!isRecord(value)) malformed(`attachment ${index + 1} is not an object`);

	const id = requireString(value.id, `attachment ${index + 1} id`).trim();
	if (!id || id.includes('/') || id.includes('\\')) {
		malformed(`attachment ${index + 1} has an invalid id`);
	}

	const filename = requireString(value.filename, `attachment ${index + 1} filename`).trim();
	if (!filename || filename.includes('/') || filename.includes('\\')) {
		malformed(`attachment ${index + 1} has an invalid filename`);
	}

	const size = value.size;
	if (typeof size !== 'number' || !Number.isFinite(size) || size < 0) {
		malformed(`attachment ${index + 1} size must be a positive number`);
	}

	return {
		id,
		filename,
		mime: requireString(value.mime, `attachment ${index + 1} MIME type`),
		size,
		hash: requireString(value.hash, `attachment ${index + 1} hash`),
		createdAt: requireDate(value.createdAt, `attachment ${index + 1} created date`),
		updatedAt: optionalDate(value.updatedAt, `attachment ${index + 1} updated date`)
	};
}

function validateBatch(value: unknown, index: number): ImportBatch {
	if (!isRecord(value)) malformed(`import batch ${index + 1} is not an object`);

	const status = value.status;
	if (status !== 'completed' && status !== 'undone') {
		malformed(`import batch ${index + 1} has an unknown status`);
	}

	const counts = value.counts;
	if (!isRecord(counts)) malformed(`import batch ${index + 1} has no counts`);
	const numericCount = (key: string) => {
		const count = counts[key];
		if (typeof count !== 'number' || !Number.isFinite(count)) {
			malformed(`import batch ${index + 1} count "${key}" must be a number`);
		}
		return count;
	};

	const sourceFiles: string[] = [];
	if (!Array.isArray(value.sourceFiles)) {
		malformed(`import batch ${index + 1} source files must be a list of filenames`);
	}
	for (const file of value.sourceFiles) {
		if (typeof file !== 'string') {
			malformed(`import batch ${index + 1} source files must be a list of filenames`);
		}
		sourceFiles.push(file);
	}

	return {
		id: requireString(value.id, `import batch ${index + 1} id`),
		createdAt: requireDate(value.createdAt, `import batch ${index + 1} created date`),
		status,
		sourceFiles,
		counts: {
			imported: numericCount('imported'),
			skipped: numericCount('skipped'),
			attachments: numericCount('attachments')
		}
	};
}

function validateWhiteboardEntry(value: unknown, index: number): WhiteboardManifestEntry {
	if (!isRecord(value)) malformed(`whiteboard ${index + 1} is not an object`);

	const attachmentId = requireString(
		value.attachmentId,
		`whiteboard ${index + 1} attachment id`
	).trim();
	if (!attachmentId || attachmentId.includes('/') || attachmentId.includes('\\')) {
		malformed(`whiteboard ${index + 1} has an invalid attachment id`);
	}

	const provider = requireString(value.provider, `whiteboard ${index + 1} provider`).trim();
	if (!provider) malformed(`whiteboard ${index + 1} has no provider`);

	const version = value.version;
	if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
		malformed(`whiteboard ${index + 1} version must be a positive whole number`);
	}

	return {
		attachmentId,
		provider,
		version,
		updatedAt: requireDate(value.updatedAt, `whiteboard ${index + 1} updated date`)
	};
}

function validateSettings(value: unknown): Setting[] {
	if (!Array.isArray(value)) malformed('"settings" must be a list');

	const keys = new Set<string>();
	return value.map((entry, index) => {
		if (!isRecord(entry)) malformed(`setting ${index + 1} is not an object`);
		const key = requireString(entry.key, `setting ${index + 1} key`).trim();
		if (!key) malformed(`setting ${index + 1} has an empty key`);
		if (keys.has(key)) malformed(`setting "${key}" appears more than once`);
		keys.add(key);
		return { key, value: entry.value };
	});
}

/** Validates a backup manifest before any current data is cleared. */
export function validateBackupManifest(input: unknown): BackupManifest {
	if (!isRecord(input)) {
		throw new Error('The backup database.json is not a JSON object.');
	}

	if (input.version !== 1) {
		if (typeof input.version === 'number') {
			throw new Error(`This backup uses version ${input.version}; this app supports version 1.`);
		}
		malformed('"version" must be 1');
	}

	if (input.exportedAt !== undefined && typeof input.exportedAt !== 'string') {
		malformed('"exportedAt" must be text');
	}

	if (!Array.isArray(input.notes)) malformed('"notes" must be a list');
	if (input.attachments !== undefined && !Array.isArray(input.attachments)) {
		malformed('"attachments" must be a list');
	}
	if (input.importBatches !== undefined && !Array.isArray(input.importBatches)) {
		malformed('"importBatches" must be a list');
	}
	if (input.whiteboards !== undefined && !Array.isArray(input.whiteboards)) {
		malformed('"whiteboards" must be a list');
	}

	const notes = input.notes.map(validateNote);
	const slugs = new Set<string>();
	const journalDates = new Set<string>();
	const noteIds = new Set<number>();

	for (const note of notes) {
		if (note.slug) {
			if (slugs.has(note.slug)) malformed(`more than one Note uses the slug "${note.slug}"`);
			slugs.add(note.slug);
		}
		if (note.journalDate) {
			if (journalDates.has(note.journalDate)) {
				malformed(`more than one Journal Entry uses the date "${note.journalDate}"`);
			}
			journalDates.add(note.journalDate);
		}
		if (note.id !== undefined) {
			if (noteIds.has(note.id)) malformed(`more than one Note uses the id ${note.id}`);
			noteIds.add(note.id);
		}
	}

	const attachments = (input.attachments ?? []).map(validateAttachment);
	const attachmentIds = new Set<string>();
	for (const attachment of attachments) {
		if (attachmentIds.has(attachment.id)) {
			malformed(`more than one attachment uses the id "${attachment.id}"`);
		}
		attachmentIds.add(attachment.id);
	}

	const importBatches = (input.importBatches ?? []).map(validateBatch);
	const batchIds = new Set<string>();
	for (const batch of importBatches) {
		if (batchIds.has(batch.id)) {
			malformed(`more than one import batch uses the id "${batch.id}"`);
		}
		batchIds.add(batch.id);
	}

	const whiteboards =
		input.whiteboards === undefined ? undefined : input.whiteboards.map(validateWhiteboardEntry);
	if (whiteboards) {
		const whiteboardIds = new Set<string>();
		for (const whiteboard of whiteboards) {
			if (whiteboardIds.has(whiteboard.attachmentId)) {
				malformed(`more than one whiteboard uses the attachment id "${whiteboard.attachmentId}"`);
			}
			whiteboardIds.add(whiteboard.attachmentId);
		}
	}

	return {
		version: 1,
		exportedAt: typeof input.exportedAt === 'string' ? input.exportedAt : '',
		notes,
		attachments,
		whiteboards,
		importBatches,
		settings: input.settings === undefined ? undefined : validateSettings(input.settings)
	};
}
