import { db } from '#lib/db/db';
import {
	attachmentPath,
	cleanupOrphanAttachments,
	hashBlob,
	sanitizeFilename
} from '#lib/db/attachments';
import type { Attachment, ImportBatch } from '#lib/types';
import { readNote } from '#lib/noteSyntax';
import { normalizeAttachmentMime } from '#lib/utils/attachmentTypes';
import { slugify } from '#lib/utils/slug';
import { todayISO, toDate } from '#lib/utils/date';
import { parseDexieExport } from './dexie-export';
import { htmlToMarkdown } from './html-to-markdown';
import { validateV1NoteRow, v1NoteLabel } from './validation';
import type {
	PreparedAttachment,
	PreparedV1Note,
	PreparedV1Source,
	V1ImportFailure,
	V1ImportPreview,
	V1ImportResult,
	V1ImportSkip,
	V1ImportedNote,
	V1Note,
	V1SlugCollision,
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

function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

interface ParsedSources {
	sources: V1Source[];
	failures: V1ImportFailure[];
	failuresBySource: number[];
	warnings: string[];
}

function parseSources(files: SourceFile[]): ParsedSources {
	const failures: V1ImportFailure[] = [];
	const failuresBySource: number[] = [];
	const warnings: string[] = [];

	const sources = files.map((file, sourceIndex) => {
		let parsed: unknown;
		try {
			parsed = JSON.parse(file.text);
		} catch {
			throw new Error(`${file.name} is not valid JSON.`);
		}

		let exportData;
		try {
			exportData = parseDexieExport(parsed);
		} catch (error) {
			throw new Error(`${file.name}: ${errorMessage(error)}`, { cause: error });
		}

		const rows = exportData.tables.get('notes') ?? [];
		const notes: V1Note[] = [];
		failuresBySource[sourceIndex] = 0;

		rows.forEach((row, rowIndex) => {
			try {
				notes.push(normalizeDates(validateV1NoteRow(row)));
			} catch (error) {
				const subject =
					typeof row.subject === 'string' && row.subject.trim() ? row.subject.trim() : undefined;
				failures.push({
					sourceFileName: file.name,
					item: subject ? `${subject} (row ${rowIndex + 1})` : `Note row ${rowIndex + 1}`,
					message: errorMessage(error)
				});
				failuresBySource[sourceIndex] += 1;
			}
		});

		const spaceName = deriveSpaceName(exportData.databaseName);
		const streakCount = exportData.tables.get('streaks')?.length ?? 0;
		if (streakCount > 0) {
			warnings.push(
				`Streaks from ${spaceName} were not imported (${streakCount} record${streakCount === 1 ? '' : 's'}).`
			);
		}

		return {
			fileName: file.name,
			databaseName: exportData.databaseName,
			spaceName,
			defaultTag: deriveDefaultTag(exportData.databaseName),
			notes
		};
	});

	return {
		sources,
		failures,
		failuresBySource,
		warnings: [...new Set(warnings)]
	};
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
	// Match the leading ATX heading so we can remove or demote just that line.
	const match = trimmed.match(/^#\s+(.*?)(?:\s+#+\s*)?(?:\r?\n|$)/);
	if (!match) return trimmed;

	const heading = readNote(trimmed).title;
	if (!heading || heading !== match[1].trim()) return trimmed;

	if (heading.toLowerCase() === title.toLowerCase()) {
		return trimmed.slice(match[0].length).replace(/^\n+/, '');
	}

	return `## ${heading}${trimmed.slice(match[0].length)}`;
}

function addSpaceTag(markdown: string, tag: string, kind: 'page' | 'journal'): string {
	const rawTag = tag.trim();
	if (!rawTag) return markdown;

	const cleanTag = slugify(rawTag);
	if (!cleanTag || readNote(markdown).tags.includes(cleanTag)) return markdown;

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

	const parsedSources = parseSources(files);
	const sources = parsedSources.sources;
	const existingNotes = await db.notes.toArray();
	const usedSlugs = new Set(
		existingNotes.map((note) => note.slug).filter((slug): slug is string => Boolean(slug))
	);
	const existingLegacyIds = new Set(
		existingNotes
			.map((note) => note.legacyId)
			.filter((legacyId): legacyId is string => Boolean(legacyId))
	);
	const existingJournalDates = new Set(
		existingNotes
			.map((note) => note.journalDate)
			.filter((journalDate): journalDate is string => Boolean(journalDate))
	);

	const preparedNotes: PreparedV1Note[] = [];
	const preparedAttachments: PreparedAttachment[] = [];
	const preparedByHash = new Map<string, PreparedAttachment>();
	const preparedSources: PreparedV1Source[] = [];
	const skippedNotes: V1ImportSkip[] = [];
	const slugCollisions: V1SlugCollision[] = [];
	const failures = parsedSources.failures;
	const warnings = [...parsedSources.warnings];
	const warned = new Set(warnings);
	const warnedMentions = new Set<string>();
	const seenLegacyIds = new Set<string>();
	const preparedJournalDates = new Set<string>();

	const addWarning = (message: string) => {
		if (warned.has(message)) return;
		warned.add(message);
		warnings.push(message);
	};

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
			mime: normalizeAttachmentMime(blob.type, filename),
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
			skippedDuplicate: 0,
			failed: parsedSources.failuresBySource[sourceIndex] ?? 0
		};

		for (const [noteIndex, note] of source.notes.entries()) {
			const legacyId = `${source.databaseName}:${note.id ?? 'unknown'}`;
			const noteKind = note.dailyNoteDate ? 'journal' : 'page';
			const noteLabel = v1NoteLabel(note, noteIndex);

			if (!hasContent(note)) {
				sourceSummary.skippedEmpty += 1;
				skippedNotes.push({
					sourceFileName: source.fileName,
					legacyId,
					title: noteLabel,
					kind: noteKind,
					reason: 'empty'
				});
				continue;
			}

			if (existingLegacyIds.has(legacyId) || seenLegacyIds.has(legacyId)) {
				sourceSummary.skippedDuplicate += 1;
				skippedNotes.push({
					sourceFileName: source.fileName,
					legacyId,
					title: noteLabel,
					kind: noteKind,
					reason: 'duplicate'
				});
				continue;
			}
			seenLegacyIds.add(legacyId);

			const oldSlug = note.slug?.trim() || slugify(note.subject ?? `imported-${note.id ?? 0}`);
			const resolvedSlug = (note as V1Note & { resolvedSlug?: string }).resolvedSlug;
			const resolvedTitle = (note as V1Note & { resolvedTitle?: string }).resolvedTitle;
			const journalDate = note.dailyNoteDate ? todayISO(note.dailyNoteDate) : undefined;
			const title = journalDate
				? `Journal ${journalDate}`
				: (resolvedTitle ?? note.subject?.trim() ?? titleFromSlug(oldSlug) ?? 'Untitled');

			const resolveMention = (id: string, label: string) => {
				const route = sourceRoutes[sourceIndex].get(id) ?? globalRoutes.get(id);
				if (route) return `[${label}](${route.route})`;
				if (!warnedMentions.has(id)) {
					warnedMentions.add(id);
					addWarning(`Unknown mention target "${id}" was imported as plain text.`);
				}
				return label;
			};

			if (note.html?.includes('<svelte-kanban-component')) {
				addWarning(`A Kanban board in "${title}" was converted to a table.`);
			}
			if (note.todos?.some((todo) => todo.checked && todo.completedDate)) {
				addWarning('Task completion times were reduced to calendar dates.');
			}

			const html = note.html?.trim();
			let body: string;

			try {
				body = html
					? await htmlToMarkdown(html, { resolveMention, getAttachment })
					: textToMarkdown(note.text);
			} catch (error) {
				sourceSummary.failed += 1;
				failures.push({
					sourceFileName: source.fileName,
					item: `${title} (${legacyId})`,
					message: errorMessage(error)
				});
				continue;
			}

			body = body.trim();

			const createdAt = note.createdDate ?? new Date();
			const updatedAt = note.lastUpdated ?? createdAt;

			if (journalDate) {
				if (!body) {
					sourceSummary.skippedEmpty += 1;
					skippedNotes.push({
						sourceFileName: source.fileName,
						legacyId,
						title,
						kind: 'journal',
						reason: 'empty'
					});
					continue;
				}

				if (existingJournalDates.has(journalDate) || preparedJournalDates.has(journalDate)) {
					sourceSummary.skippedDuplicate += 1;
					skippedNotes.push({
						sourceFileName: source.fileName,
						legacyId,
						title,
						kind: 'journal',
						reason: 'duplicate-date'
					});
					continue;
				}
				preparedJournalDates.add(journalDate);

				preparedNotes.push({
					legacyId,
					sourceIndex,
					kind: 'journal',
					title,
					journalDate,
					markdown: body,
					bookmarked: Boolean(note.bookmarked),
					createdAt,
					updatedAt
				});
				sourceSummary.journalCount += 1;
				continue;
			}

			const slug = resolvedSlug ?? uniqueSlug(oldSlug, usedSlugs);
			if (slug !== oldSlug) {
				slugCollisions.push({
					sourceFileName: source.fileName,
					title,
					requestedSlug: oldSlug,
					resolvedSlug: slug
				});
			}
			body = normalizeLeadingH1(body, title);

			if (!body) {
				sourceSummary.skippedEmpty += 1;
				skippedNotes.push({
					sourceFileName: source.fileName,
					legacyId,
					title,
					kind: 'page',
					reason: 'empty'
				});
				continue;
			}

			preparedNotes.push({
				legacyId,
				sourceIndex,
				kind: 'page',
				title,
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
		skipped: skippedNotes,
		failures,
		slugCollisions,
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
	const importedNotes: V1ImportedNote[] = [];
	const runtimeSkipped: V1ImportSkip[] = [];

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
			const sourceFileName = preview.sources[note.sourceIndex]?.fileName ?? 'Unknown source';
			const existing = await db.notes.where('legacyId').equals(note.legacyId).first();
			if (existing) {
				skipped += 1;
				runtimeSkipped.push({
					sourceFileName,
					legacyId: note.legacyId,
					title: note.title,
					kind: note.kind,
					reason: 'duplicate'
				});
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
			importedNotes.push({
				sourceFileName,
				legacyId: note.legacyId,
				title: note.title,
				kind: note.kind
			});
		}

		await db.importBatches.add({
			id: batchId,
			createdAt,
			status: 'completed',
			sourceFiles: preview.sources.map((source) => source.fileName),
			counts: { imported, skipped, attachments }
		});
	});

	return {
		batchId,
		imported,
		skipped,
		attachments,
		importedNotes,
		skippedNotes: [...preview.skipped, ...runtimeSkipped],
		failures: preview.failures,
		warnings: preview.warnings
	};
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
