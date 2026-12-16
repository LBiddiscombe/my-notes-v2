import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { findReferencedAttachmentIds, formatAttachmentPath } from '#lib/attachments/reference';
import { db } from '#lib/db/db';
import { recordBackup, LOCAL_ONLY_SETTING_KEYS } from '#lib/db/settings';
import { readNote } from '#lib/noteSyntax';
import type { Attachment, Whiteboard } from '#lib/types';
import { todayISO } from '#lib/utils/date';
import { downloadBlob } from '#lib/utils/download';
import { validateBackupManifest, type BackupManifest } from './manifest';

export interface RestoreResult {
	notes: number;
	attachments: number;
	whiteboards: number;
	batches: number;
}

export interface PreparedRestore {
	manifest: BackupManifest;
	attachments: Attachment[];
	whiteboards: Whiteboard[];
}

function backupFilename(prefix = 'my-notes-backup'): string {
	const now = new Date();
	const time = `${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;
	return `${prefix}-${todayISO(now)}-${time}.zip`;
}

export async function createBackupBlob(): Promise<Blob> {
	const [notes, attachments, whiteboards, importBatches, settings] = await Promise.all([
		db.notes.toArray(),
		db.attachments.toArray(),
		db.whiteboards.toArray(),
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
			createdAt: attachment.createdAt,
			updatedAt: attachment.updatedAt
		})),
		whiteboards: whiteboards.map((whiteboard) => ({
			attachmentId: whiteboard.attachmentId,
			provider: whiteboard.provider,
			version: whiteboard.version,
			updatedAt: whiteboard.updatedAt
		})),
		importBatches,
		settings
	};

	const files: Record<string, Uint8Array> = {
		'database.json': strToU8(JSON.stringify(manifest, null, 2))
	};

	for (const attachment of attachments) {
		files[formatAttachmentPath(attachment)] = new Uint8Array(await attachment.blob.arrayBuffer());
	}

	for (const whiteboard of whiteboards) {
		files[`whiteboards/${whiteboard.attachmentId}.json`] = strToU8(
			JSON.stringify(whiteboard.source)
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
		for (const id of findReferencedAttachmentIds(note.markdown)) {
			referencedIds.add(id);
		}
	}

	const files: Record<string, Uint8Array> = {};
	const metadata = notes.map((note) => ({
		kind: note.kind,
		slug: note.slug,
		journalDate: note.journalDate,
		title: note.kind === 'page' ? readNote(note.markdown).title : undefined,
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
		files[formatAttachmentPath(attachment)] = new Uint8Array(await attachment.blob.arrayBuffer());
	}

	const zipped = zipSync(files, { level: 6 });
	return new Blob([zipped], { type: 'application/zip' });
}

export async function downloadMarkdownExport(): Promise<void> {
	const blob = await createMarkdownExportBlob();
	downloadBlob(blob, `my-notes-markdown-${todayISO()}.zip`);
}

export async function prepareRestore(file: File): Promise<PreparedRestore> {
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

	let parsed: unknown;
	try {
		parsed = JSON.parse(strFromU8(databaseBytes));
	} catch {
		throw new Error('The backup database.json is not valid JSON.');
	}

	const manifest = validateBackupManifest(parsed);
	const attachments: Attachment[] = [];

	for (const record of manifest.attachments) {
		const path = formatAttachmentPath(record);
		const data = unzipped[path];
		if (!data) {
			throw new Error(`The backup is missing attachment "${record.filename}".`);
		}
		attachments.push({
			...record,
			blob: new Blob([data.buffer as ArrayBuffer], { type: record.mime })
		});
	}

	const attachmentIds = new Set(attachments.map((attachment) => attachment.id));
	const whiteboards: Whiteboard[] = [];
	for (const entry of manifest.whiteboards ?? []) {
		if (!attachmentIds.has(entry.attachmentId)) continue;

		const sourceBytes = unzipped[`whiteboards/${entry.attachmentId}.json`];
		if (!sourceBytes) {
			throw new Error(`The backup is missing whiteboard source for "${entry.attachmentId}".`);
		}

		let source: unknown;
		try {
			source = JSON.parse(strFromU8(sourceBytes));
		} catch {
			throw new Error(`The whiteboard source for "${entry.attachmentId}" is not valid JSON.`);
		}
		if (!source || typeof source !== 'object') {
			throw new Error(`The whiteboard source for "${entry.attachmentId}" is not valid JSON.`);
		}

		whiteboards.push({
			attachmentId: entry.attachmentId,
			provider: entry.provider,
			version: entry.version,
			source,
			updatedAt: entry.updatedAt
		});
	}

	return { manifest, attachments, whiteboards };
}

export async function applyRestore({
	manifest,
	attachments,
	whiteboards
}: PreparedRestore): Promise<RestoreResult> {
	await db.transaction(
		'rw',
		db.notes,
		db.attachments,
		db.whiteboards,
		db.importBatches,
		db.settings,
		async () => {
			await Promise.all([
				db.notes.clear(),
				db.attachments.clear(),
				db.whiteboards.clear(),
				db.importBatches.clear()
			]);
			if (manifest.notes.length > 0) await db.notes.bulkAdd(manifest.notes);
			if (attachments.length > 0) await db.attachments.bulkAdd(attachments);
			if (whiteboards.length > 0) await db.whiteboards.bulkAdd(whiteboards);
			if (manifest.importBatches.length > 0) await db.importBatches.bulkAdd(manifest.importBatches);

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
		}
	);

	return {
		notes: manifest.notes.length,
		attachments: attachments.length,
		whiteboards: whiteboards.length,
		batches: manifest.importBatches.length
	};
}

export async function restoreBackup(file: File): Promise<RestoreResult> {
	return applyRestore(await prepareRestore(file));
}
