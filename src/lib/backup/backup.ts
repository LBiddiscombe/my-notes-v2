import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { db } from '#lib/db/db';
import type { Attachment, ImportBatch, Note } from '#lib/types';
import { todayISO } from '#lib/utils/date';

interface BackupManifest {
	version: 1;
	exportedAt: string;
	notes: Note[];
	attachments: Array<Omit<Attachment, 'blob'>>;
	importBatches: ImportBatch[];
}

export interface RestoreResult {
	notes: number;
	attachments: number;
	batches: number;
}

function backupFilename(prefix = 'my-notes-backup'): string {
	const now = new Date();
	const time = `${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;
	return `${prefix}-${todayISO(now)}-${time}.zip`;
}

export function downloadBlob(blob: Blob, filename: string) {
	const url = URL.createObjectURL(blob);
	const link = document.createElement('a');
	link.href = url;
	link.download = filename;
	document.body.appendChild(link);
	link.click();
	link.remove();
	setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function createBackupBlob(): Promise<Blob> {
	const [notes, attachments, importBatches] = await Promise.all([
		db.notes.toArray(),
		db.attachments.toArray(),
		db.importBatches.toArray()
	]);

	const manifest: BackupManifest = {
		version: 1,
		exportedAt: new Date().toISOString(),
		notes,
		attachments: attachments.map((attachment) => ({
			id: attachment.id,
			filename: attachment.filename,
			mime: attachment.mime,
			size: attachment.size,
			hash: attachment.hash,
			createdAt: attachment.createdAt
		})),
		importBatches
	};

	const files: Record<string, Uint8Array> = {
		'database.json': strToU8(JSON.stringify(manifest, null, 2))
	};

	for (const attachment of attachments) {
		files[`attachments/${attachment.id}/${attachment.filename}`] = new Uint8Array(
			await attachment.blob.arrayBuffer()
		);
	}

	const zipped = zipSync(files, { level: 6 });
	return new Blob([zipped], { type: 'application/zip' });
}

export async function downloadBackup(prefix?: string): Promise<void> {
	const blob = await createBackupBlob();
	downloadBlob(blob, backupFilename(prefix));
}

function reviveNote(row: Note): Note {
	return {
		...row,
		createdAt: new Date(row.createdAt),
		updatedAt: new Date(row.updatedAt),
		deletedAt: row.deletedAt ? new Date(row.deletedAt) : undefined
	};
}

function reviveBatch(row: ImportBatch): ImportBatch {
	return { ...row, createdAt: new Date(row.createdAt) };
}

export async function restoreBackup(file: File): Promise<RestoreResult> {
	const bytes = new Uint8Array(await file.arrayBuffer());
	let unzipped: Record<string, Uint8Array>;

	try {
		unzipped = unzipSync(bytes);
	} catch {
		throw new Error('This file is not a valid backup ZIP.');
	}

	const databaseBytes = unzipped['database.json'];
	if (!databaseBytes) {
		throw new Error('The backup is missing database.json.');
	}

	let manifest: BackupManifest;
	try {
		manifest = JSON.parse(strFromU8(databaseBytes)) as BackupManifest;
	} catch {
		throw new Error('The backup database.json is not valid JSON.');
	}

	if (manifest.version !== 1 || !Array.isArray(manifest.notes)) {
		throw new Error('This backup version is not supported.');
	}

	const notes = manifest.notes.map(reviveNote);
	const attachments: Attachment[] = [];
	const batches = (manifest.importBatches ?? []).map(reviveBatch);

	for (const record of manifest.attachments ?? []) {
		const path = `attachments/${record.id}/${record.filename}`;
		const data = unzipped[path];
		if (!data) {
			throw new Error(`The backup is missing attachment ${record.filename}.`);
		}
		attachments.push({
			...record,
			createdAt: new Date(record.createdAt),
			blob: new Blob([data.buffer as ArrayBuffer], { type: record.mime })
		});
	}

	await db.transaction('rw', db.notes, db.attachments, db.importBatches, async () => {
		await Promise.all([db.notes.clear(), db.attachments.clear(), db.importBatches.clear()]);
		if (notes.length > 0) await db.notes.bulkAdd(notes);
		if (attachments.length > 0) await db.attachments.bulkAdd(attachments);
		if (batches.length > 0) await db.importBatches.bulkAdd(batches);
	});

	return {
		notes: notes.length,
		attachments: attachments.length,
		batches: batches.length
	};
}
