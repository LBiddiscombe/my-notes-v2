import { db } from '#lib/db/db';
import {
	attachmentPath,
	cleanupOrphanAttachments,
	hashBlob,
	sanitizeFilename
} from '#lib/db/attachments';
import type { Attachment, ImportBatch } from '#lib/types';
import { getTags } from '#lib/utils/markdown';
import { slugify } from '#lib/utils/slug';
import { todayISO } from '#lib/utils/date';
import { parseDexieExport, toDate } from './dexie-export';
import { htmlToMarkdown } from './html-to-markdown';
import type {
	PreparedAttachment,
	PreparedV1Note,
	PreparedV1Source,
	V1ImportPreview,
	V1ImportResult,
	V1Note,
	V1Source
} from './v1-types';

interface SourceFile {
	name: string;
	text: string;
}

interface PreparedRoute {
	route: string;
}

function titleFromSlug(slug: string): string {
	return slug
		.replaceAll('-', ' ')
		.replaceAll('_', ' ')
		.replace(/\b\w/g, (character) => character.toUpperCase());
}

function deriveSpaceName(databaseName: string): string {
	if (databaseName === 'myNotesDB') return 'My Notes';
	const base = databaseName.replace(/_db$/i, '').replaceAll('_', ' ').replaceAll('-', ' ');
	return titleFromSlug(base);
}

function deriveDefaultTag(databaseName: string): string {
	return databaseName === 'myNotesDB' ? '' : slugify(deriveSpaceName(databaseName));
}

function normalizeDates(note: V1Note): V1Note {
	return {
		...note,
		dailyNoteDate: toDate(note.dailyNoteDate),
		createdDate: toDate(note.createdDate),
		lastUpdated: toDate(note.lastUpdated),
		todos: note.todos?.map((todo) => ({
			...todo,
			completedDate: toDate(todo.completedDate)
		}))
	};
}

function parseSources(files: SourceFile[]): V1Source[] {
	return files.map((file) => {
		let parsed: unknown;
		try {
			parsed = JSON.parse(file.text);
		} catch {
			throw new Error(`${file.name} is not valid JSON.`);
		}

		const exportData = parseDexieExport(parsed);
		const notes = (exportData.tables.get('notes') ?? []).map((row) =>
			normalizeDates(row as unknown as V1Note)
		);

		return {
			fileName: file.name,
			databaseName: exportData.databaseName,
			spaceName: deriveSpaceName(exportData.databaseName),
			defaultTag: deriveDefaultTag(exportData.databaseName),
			notes
		};
	});
}

function hasContent(note: V1Note): boolean {
	return Boolean(note.html?.trim() || note.text?.trim() || note.todos?.length);
}

function uniqueSlug(base: string, used: Set<string>): string {
	const cleanBase = base || 'untitled';
	let candidate = cleanBase;
	let suffix = 2;

	while (used.has(candidate)) {
		candidate = `${cleanBase}-${suffix++}`;
	}

	used.add(candidate);
	return candidate;
}

function textToMarkdown(text: string | undefined): string {
	if (!text) return '';
	return text
		.split(/\n{2,}/)
		.map((paragraph) => paragraph.trim())
		.filter(Boolean)
		.join('\n\n');
}

function normalizeLeadingH1(body: string, title: string): string {
	const trimmed = body.replace(/^\n+/, '');
	const match = trimmed.match(/^#\s+(.+)\n?/);
	if (!match) return trimmed;

	if (match[1].trim().toLowerCase() === title.toLowerCase()) {
		return trimmed.slice(match[0].length).replace(/^\n+/, '');
	}

	return `## ${match[1]}${trimmed.slice(match[0].length)}`;
}

function addSpaceTag(markdown: string, tag: string, kind: 'page' | 'journal'): string {
	const rawTag = tag.trim();
	if (!rawTag) return markdown;

	const cleanTag = slugify(rawTag);
	if (!cleanTag || getTags(markdown).includes(cleanTag)) return markdown;

	if (kind === 'journal') {
		return `#${cleanTag}\n\n${markdown}`;
	}

	const firstLineEnd = markdown.indexOf('\n');
	if (firstLineEnd === -1) return `${markdown}\n\n#${cleanTag}`;
	return `${markdown.slice(0, firstLineEnd)}\n\n#${cleanTag}\n${markdown.slice(firstLineEnd)}`;
}

export async function prepareV1Import(files: SourceFile[]): Promise<V1ImportPreview> {
	if (files.length === 0) {
		throw new Error('Choose at least one v1 backup file.');
	}

	const sources = parseSources(files);
	const existingNotes = await db.notes.toArray();
	const usedSlugs = new Set(
		existingNotes.map((note) => note.slug).filter((slug): slug is string => Boolean(slug))
	);
	const existingLegacyIds = new Set(
		existingNotes
			.map((note) => note.legacyId)
			.filter((legacyId): legacyId is string => Boolean(legacyId))
	);

	const preparedNotes: PreparedV1Note[] = [];
	const preparedAttachments: PreparedAttachment[] = [];
	const preparedByHash = new Map<string, PreparedAttachment>();
	const preparedSources: PreparedV1Source[] = [];
	const warnings: string[] = [];
	const warnedMentions = new Set<string>();

	const globalRoutes = new Map<string, PreparedRoute>();
	const sourceRoutes = sources.map(() => new Map<string, PreparedRoute>());

	// First pass: reserve Page Note slugs and build mention routes.
	for (let sourceIndex = 0; sourceIndex < sources.length; sourceIndex += 1) {
		const source = sources[sourceIndex];
		for (const note of source.notes) {
			if (!hasContent(note)) continue;

			const oldSlug = note.slug?.trim() || slugify(note.subject ?? `imported-${note.id ?? 0}`);
			const route = sourceRoutes[sourceIndex];

			if (note.dailyNoteDate) {
				const journalDate = todayISO(note.dailyNoteDate);
				route.set(oldSlug, { route: `/journal/${journalDate}` });
				if (!globalRoutes.has(oldSlug)) {
					globalRoutes.set(oldSlug, { route: `/journal/${journalDate}` });
				}
				continue;
			}

			const title = note.subject?.trim() || titleFromSlug(oldSlug) || 'Untitled Note';
			const newSlug = uniqueSlug(oldSlug, usedSlugs);
			route.set(oldSlug, { route: `/notes/${newSlug}` });
			if (!globalRoutes.has(oldSlug)) {
				globalRoutes.set(oldSlug, { route: `/notes/${newSlug}` });
			}
			// Keep the resolved slug available to the conversion pass.
			(note as V1Note & { resolvedSlug?: string }).resolvedSlug = newSlug;
			(note as V1Note & { resolvedTitle?: string }).resolvedTitle = title;
		}
	}

	const getAttachment = async (blob: Blob, filename: string): Promise<PreparedAttachment> => {
		const hash = await hashBlob(blob);
		const prepared = preparedByHash.get(hash);
		if (prepared) return prepared;

		const existing = await db.attachments.where('hash').equals(hash).first();
		if (existing) {
			return { ...existing, path: attachmentPath(existing) };
		}

		const attachment: Attachment = {
			id: crypto.randomUUID(),
			filename: sanitizeFilename(filename),
			mime: blob.type || 'application/octet-stream',
			size: blob.size,
			hash,
			blob,
			createdAt: new Date()
		};
		const preparedAttachment: PreparedAttachment = {
			...attachment,
			path: attachmentPath(attachment)
		};
		preparedByHash.set(hash, preparedAttachment);
		preparedAttachments.push(preparedAttachment);
		return preparedAttachment;
	};

	for (let sourceIndex = 0; sourceIndex < sources.length; sourceIndex += 1) {
		const source = sources[sourceIndex];
		const sourceSummary: PreparedV1Source = {
			fileName: source.fileName,
			databaseName: source.databaseName,
			spaceName: source.spaceName,
			defaultTag: source.defaultTag,
			pageCount: 0,
			journalCount: 0,
			skippedEmpty: 0,
			skippedDuplicate: 0
		};

		for (const note of source.notes) {
			if (!hasContent(note)) {
				sourceSummary.skippedEmpty += 1;
				continue;
			}

			const legacyId = `${source.databaseName}:${note.id ?? 'unknown'}`;
			if (existingLegacyIds.has(legacyId)) {
				sourceSummary.skippedDuplicate += 1;
				continue;
			}

			const oldSlug = note.slug?.trim() || slugify(note.subject ?? `imported-${note.id ?? 0}`);
			const resolvedSlug = (note as V1Note & { resolvedSlug?: string }).resolvedSlug;
			const resolvedTitle = (note as V1Note & { resolvedTitle?: string }).resolvedTitle;

			const resolveMention = (id: string, label: string) => {
				const route = sourceRoutes[sourceIndex].get(id) ?? globalRoutes.get(id);
				if (route) return `[${label}](${route.route})`;
				if (!warnedMentions.has(id)) {
					warnedMentions.add(id);
					warnings.push(`Unknown mention target "${id}" was imported as plain text.`);
				}
				return label;
			};

			const html = note.html?.trim();
			let body = html
				? await htmlToMarkdown(html, { resolveMention, getAttachment })
				: textToMarkdown(note.text);

			body = body.trim();

			const createdAt = note.createdDate ?? new Date();
			const updatedAt = note.lastUpdated ?? createdAt;

			if (note.dailyNoteDate) {
				if (!body) {
					sourceSummary.skippedEmpty += 1;
					continue;
				}

				preparedNotes.push({
					legacyId,
					sourceIndex,
					kind: 'journal',
					journalDate: todayISO(note.dailyNoteDate),
					markdown: body,
					bookmarked: Boolean(note.bookmarked),
					createdAt,
					updatedAt
				});
				sourceSummary.journalCount += 1;
				continue;
			}

			const title = resolvedTitle ?? note.subject?.trim() ?? titleFromSlug(oldSlug) ?? 'Untitled';
			const slug = resolvedSlug ?? uniqueSlug(oldSlug, usedSlugs);
			body = normalizeLeadingH1(body, title);

			if (!body) {
				sourceSummary.skippedEmpty += 1;
				continue;
			}

			preparedNotes.push({
				legacyId,
				sourceIndex,
				kind: 'page',
				slug,
				markdown: `# ${title}\n\n${body}`.trimEnd() + '\n',
				bookmarked: Boolean(note.bookmarked),
				createdAt,
				updatedAt
			});
			sourceSummary.pageCount += 1;
		}

		preparedSources.push(sourceSummary);
	}

	return {
		sources: preparedSources,
		notes: preparedNotes,
		attachments: preparedAttachments,
		warnings
	};
}

export async function applyV1Import(
	preview: V1ImportPreview,
	tagBySource: Record<number, string>
): Promise<V1ImportResult> {
	const batchId = crypto.randomUUID();
	const createdAt = new Date();
	let imported = 0;
	let skipped = 0;
	let attachments = 0;

	await db.transaction('rw', db.notes, db.attachments, db.importBatches, async () => {
		for (const attachment of preview.attachments) {
			const existing = await db.attachments.get(attachment.id);
			if (!existing) {
				const { path: ignoredPath, ...record } = attachment;
				void ignoredPath;
				await db.attachments.add(record);
				attachments += 1;
			}
		}

		for (const note of preview.notes) {
			const existing = await db.notes.where('legacyId').equals(note.legacyId).first();
			if (existing) {
				skipped += 1;
				continue;
			}

			const tag = tagBySource[note.sourceIndex] ?? '';
			const markdown = addSpaceTag(note.markdown, tag, note.kind);

			await db.notes.add({
				kind: note.kind,
				slug: note.slug,
				journalDate: note.journalDate,
				markdown,
				bookmarked: note.bookmarked,
				createdAt: note.createdAt,
				updatedAt: note.updatedAt,
				legacyId: note.legacyId,
				importBatchId: batchId
			});
			imported += 1;
		}

		await db.importBatches.add({
			id: batchId,
			createdAt,
			status: 'completed',
			sourceFiles: preview.sources.map((source) => source.fileName),
			counts: { imported, skipped, attachments }
		});
	});

	return { batchId, imported, skipped, attachments };
}

export async function undoImportBatch(batchId: string): Promise<number> {
	let removed = 0;

	await db.transaction('rw', db.notes, db.importBatches, async () => {
		const notes = await db.notes.where('importBatchId').equals(batchId).toArray();
		const ids = notes.map((note) => note.id).filter((id): id is number => typeof id === 'number');
		if (ids.length > 0) {
			await db.notes.bulkDelete(ids);
			removed = ids.length;
		}

		const batch = await db.importBatches.get(batchId);
		if (batch) {
			await db.importBatches.update(batchId, { status: 'undone' });
		}
	});

	await cleanupOrphanAttachments();
	return removed;
}

export async function getLatestImportBatch(): Promise<ImportBatch | undefined> {
	const batches = await db.importBatches.orderBy('createdAt').reverse().toArray();
	return batches.find((batch) => batch.status === 'completed');
}
