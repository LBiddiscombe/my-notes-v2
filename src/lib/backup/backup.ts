import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { db } from '#lib/db/db';
import { recordBackup, LOCAL_ONLY_SETTING_KEYS } from '#lib/db/settings';
import type { Attachment, ImportBatch, Note, Setting } from '#lib/types';
import { todayISO } from '#lib/utils/date';
import { getTitle } from '#lib/utils/markdown';

interface BackupManifest {
	version: 1;
	exportedAt: string;
	notes: Note[];
	attachments: Array<Omit<Attachment, 'blob'>>;
	importBatches: ImportBatch[];
	settings?: Setting[];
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
	const [notes, attachments, importBatches, settings] = await Promise.all([
		db.notes.toArray(),
		db.attachments.toArray(),
		db.importBatches.toArray(),
		db.settings.toArray()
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
		importBatches,
		settings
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

	try {
		await recordBackup();
	} catch (error) {
		console.error('Unable to record the backup time', error);
	}
}

export async function createMarkdownExportBlob(): Promise<Blob> {
	const allNotes = await db.notes.toArray();
	const notes = allNotes.filter((note) => !note.deletedAt);
	const attachments = await db.attachments.toArray();
	const referencedIds = new Set<string>();

	for (const note of notes) {
		for (const match of note.markdown.matchAll(/attachments\/([^/\s)"'<>]+)\//g)) {
			referencedIds.add(match[1]);
		}
	}

	const files: Record<string, Uint8Array> = {};
	const metadata = notes.map((note) => ({
		kind: note.kind,
		slug: note.slug,
		journalDate: note.journalDate,
		title: note.kind === 'page' ? getTitle(note.markdown) : undefined,
		bookmarked: Boolean(note.bookmarked),
		createdAt: note.createdAt.toISOString(),
		updatedAt: note.updatedAt.toISOString()
	}));

	files['mynotes-metadata.json'] = strToU8(
		JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), notes: metadata }, null, 2)
	);

	for (const note of notes) {
		if (note.kind === 'journal' && note.journalDate) {
			files[`journal/${note.journalDate}.md`] = strToU8(note.markdown);
			continue;
		}

		if (!note.slug) continue;
		files[`notes/${note.slug}.md`] = strToU8(note.markdown);
	}

	for (const attachment of attachments) {
		if (!referencedIds.has(attachment.id)) continue;
		files[`attachments/${attachment.id}/${attachment.filename}`] = new Uint8Array(
			await attachment.blob.arrayBuffer()
		);
	}

	const zipped = zipSync(files, { level: 6 });
	return new Blob([zipped], { type: 'application/zip' });
}

export async function downloadMarkdownExport(): Promise<void> {
	const blob = await createMarkdownExportBlob();
	downloadBlob(blob, `my-notes-markdown-${todayISO()}.zip`);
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

	await db.transaction('rw', db.notes, db.attachments, db.importBatches, db.settings, async () => {
		await Promise.all([db.notes.clear(), db.attachments.clear(), db.importBatches.clear()]);
		if (notes.length > 0) await db.notes.bulkAdd(notes);
		if (attachments.length > 0) await db.attachments.bulkAdd(attachments);
		if (batches.length > 0) await db.importBatches.bulkAdd(batches);

		// Older backups have no settings; keep the current ones rather than wiping them.
		if (Array.isArray(manifest.settings)) {
			const localOnly = await db.settings
				.filter((setting) => LOCAL_ONLY_SETTING_KEYS.has(setting.key))
				.toArray();
			const restoredSettings = manifest.settings.filter(
				(setting) => !LOCAL_ONLY_SETTING_KEYS.has(setting.key)
			);
			await db.settings.clear();
			const merged = [...localOnly, ...restoredSettings];
			if (merged.length > 0) await db.settings.bulkPut(merged);
		}
	});

	return {
		notes: notes.length,
		attachments: attachments.length,
		batches: batches.length
	};
}
