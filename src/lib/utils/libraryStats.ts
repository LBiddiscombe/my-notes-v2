import { attachmentId } from '#lib/attachments/reference';
import { readNote, type NoteLink, type NoteSyntax } from '#lib/noteSyntax';
import type { Attachment, Note } from '#lib/types';
import { todayISO } from './date';

/** Aggregate facts about the Library. It never includes Note text, titles, Tag names or filenames. */
export interface LibraryStats {
	schemaVersion: 1;
	generatedAt: string;
	notes: {
		total: number;
		pages: number;
		journals: number;
		active: number;
		trashed: number;
		bookmarked: number;
		importBatches: number;
		/** Markdown length in characters across every Note, including Trash. */
		markdownChars: NumericSummary;
		/** Markdown length in characters across active Page Notes. */
		pageMarkdownChars: NumericSummary;
		/** Markdown length in characters across active Journal Entries. */
		journalMarkdownChars: NumericSummary;
	};
	dates: {
		earliestCreatedAt: string | null;
		latestCreatedAt: string | null;
		earliestUpdatedAt: string | null;
		latestUpdatedAt: string | null;
		earliestJournalDate: string | null;
		latestJournalDate: string | null;
		journalSpanDays: number;
		/** Journal Entries divided by the calendar days in the Journal span. */
		journalCoverage: number;
	};
	tasks: {
		total: number;
		open: number;
		completed: number;
		withDueDate: number;
		withCompletedDate: number;
		withPlannedDay: number;
		openOverdue: number;
		openCarriedOver: number;
		notesWithTasks: number;
		/** Tasks per Note, over active Notes that have at least one Task. */
		perNote: NumericSummary;
	};
	tags: {
		unique: number;
		notesWithTags: number;
		assignments: number;
		singleUse: number;
		/** Tags per Note, over active Notes that have at least one Tag. */
		perNote: NumericSummary;
		/** Notes per Tag, across every Tag. */
		usage: NumericSummary;
		/** The ten highest Notes-per-Tag counts, without the Tag names. */
		topCounts: number[];
	};
	links: {
		internal: number;
		external: number;
		unresolved: number;
		notesWithLinks: number;
		uniqueTargets: number;
		resolvedTargets: number;
		/** Distinct source Notes per resolved target, across every target. */
		targetFanout: NumericSummary;
		/** The ten highest backlink counts, without the target names. */
		topTargetCounts: number[];
		notesWithBacklinks: number;
		/** Internal links per Note, over active Notes that have at least one internal link. */
		perNote: NumericSummary;
	};
	attachments: {
		count: number;
		totalBytes: number;
		uniqueHashes: number;
		duplicateHashes: number;
		referenced: number;
		referencedBytes: number;
		orphaned: number;
		missingReferences: number;
		notesWithAttachments: number;
		sizes: NumericSummary;
	};
	content: {
		notesWithFencedCode: number;
		notesWithTables: number;
		notesWithMermaid: number;
		notesWithImages: number;
		notesWithHtml: number;
	};
}

export interface NumericSummary {
	count: number;
	sum: number;
	min: number;
	max: number;
	mean: number;
	p50: number;
	p90: number;
	p99: number;
}

export type LibraryStatsSyntaxAccessor = (note: Note) => NoteSyntax;

export interface LibraryStatsOptions {
	/** Journal date used for overdue and carried-over Tasks. Defaults to today. */
	today?: string;
	importBatches?: number;
	/** Lets callers reuse the library's Note Syntax cache. */
	syntaxFor?: LibraryStatsSyntaxAccessor;
}

const defaultSyntaxFor: LibraryStatsSyntaxAccessor = (note) => readNote(note.markdown);

/**
 * Computes a shareable summary of the Library without exposing any content.
 * It scans every Note once and only emits counts, dates and distributions.
 */
export function computeLibraryStats(
	notes: Note[],
	attachments: Attachment[],
	options: LibraryStatsOptions = {}
): LibraryStats {
	const today = options.today ?? todayISO();
	const syntaxFor = options.syntaxFor ?? defaultSyntaxFor;
	const syntaxByNote = new Map<Note, NoteSyntax>();
	for (const note of notes) syntaxByNote.set(note, syntaxFor(note));

	const activeNotes = notes.filter((note) => !note.deletedAt);
	const pageNotes = activeNotes.filter((note) => note.kind === 'page');
	const journalNotes = activeNotes.filter(
		(note) => note.kind === 'journal' && Boolean(note.journalDate)
	);
	const trashedNotes = notes.filter((note) => Boolean(note.deletedAt));

	const taskTotals = summariseTasks(activeNotes, syntaxByNote, today);
	const tagTotals = summariseTags(activeNotes, syntaxByNote);
	const linkTotals = summariseLinks(activeNotes, syntaxByNote);
	const attachmentTotals = summariseAttachments(notes, attachments, syntaxByNote);
	const contentTotals = summariseContent(notes, syntaxByNote);
	const journalDates = journalNotes
		.map((note) => note.journalDate ?? '')
		.filter(Boolean)
		.sort();
	const journalSpanDays =
		journalDates.length === 0
			? 0
			: journalDayNumber(journalDates[journalDates.length - 1]) -
				journalDayNumber(journalDates[0]) +
				1;
	const created = dateRange(notes.map((note) => note.createdAt));
	const updated = dateRange(notes.map((note) => note.updatedAt));

	return {
		schemaVersion: 1,
		generatedAt: new Date().toISOString(),
		notes: {
			total: notes.length,
			pages: pageNotes.length,
			journals: journalNotes.length,
			active: activeNotes.length,
			trashed: trashedNotes.length,
			bookmarked: activeNotes.filter((note) => note.bookmarked).length,
			importBatches: options.importBatches ?? 0,
			markdownChars: summarise(notes.map((note) => note.markdown.length)),
			pageMarkdownChars: summarise(pageNotes.map((note) => note.markdown.length)),
			journalMarkdownChars: summarise(journalNotes.map((note) => note.markdown.length))
		},
		dates: {
			earliestCreatedAt: created.earliest,
			latestCreatedAt: created.latest,
			earliestUpdatedAt: updated.earliest,
			latestUpdatedAt: updated.latest,
			earliestJournalDate: journalDates[0] ?? null,
			latestJournalDate: journalDates[journalDates.length - 1] ?? null,
			journalSpanDays,
			journalCoverage: journalSpanDays > 0 ? journalDates.length / journalSpanDays : 0
		},
		tasks: taskTotals,
		tags: tagTotals,
		links: linkTotals,
		attachments: attachmentTotals,
		content: contentTotals
	};
}

function summariseTasks(
	activeNotes: Note[],
	syntaxByNote: Map<Note, NoteSyntax>,
	today: string
): LibraryStats['tasks'] {
	let total = 0;
	let completed = 0;
	let withDueDate = 0;
	let withCompletedDate = 0;
	let withPlannedDay = 0;
	let openOverdue = 0;
	let openCarriedOver = 0;
	const tasksPerNote: number[] = [];

	for (const note of activeNotes) {
		const tasks = syntaxByNote.get(note)?.tasks ?? [];
		if (tasks.length > 0) tasksPerNote.push(tasks.length);

		const plannedDay = note.kind === 'journal' ? note.journalDate : undefined;

		for (const task of tasks) {
			total += 1;
			if (task.checked) completed += 1;
			if (task.dueDate) withDueDate += 1;
			if (task.completedDate) withCompletedDate += 1;
			if (plannedDay) withPlannedDay += 1;

			if (!task.checked) {
				if (task.dueDate && task.dueDate < today) openOverdue += 1;
				if (!task.dueDate && plannedDay && plannedDay < today) openCarriedOver += 1;
			}
		}
	}

	return {
		total,
		open: total - completed,
		completed,
		withDueDate,
		withCompletedDate,
		withPlannedDay,
		openOverdue,
		openCarriedOver,
		notesWithTasks: tasksPerNote.length,
		perNote: summarise(tasksPerNote)
	};
}

function summariseTags(
	activeNotes: Note[],
	syntaxByNote: Map<Note, NoteSyntax>
): LibraryStats['tags'] {
	const counts = new Map<string, number>();
	const tagsPerNote: number[] = [];
	let assignments = 0;

	for (const note of activeNotes) {
		const tags = syntaxByNote.get(note)?.tags ?? [];
		if (tags.length > 0) tagsPerNote.push(tags.length);
		assignments += tags.length;

		for (const tag of tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
	}

	const usage = [...counts.values()];

	return {
		unique: counts.size,
		notesWithTags: tagsPerNote.length,
		assignments,
		singleUse: usage.filter((count) => count === 1).length,
		perNote: summarise(tagsPerNote),
		usage: summarise(usage),
		topCounts: [...usage].sort((a, b) => b - a).slice(0, 10)
	};
}

function summariseLinks(
	activeNotes: Note[],
	syntaxByNote: Map<Note, NoteSyntax>
): LibraryStats['links'] {
	const activeSlugs = new Set(
		activeNotes
			.filter((note) => note.kind === 'page' && note.slug)
			.map((note) => note.slug as string)
	);
	const activeJournalDates = new Set(
		activeNotes
			.filter((note) => note.kind === 'journal' && note.journalDate)
			.map((note) => note.journalDate as string)
	);
	const targetNoteByKey = new Map<string, Note>();
	for (const note of activeNotes) {
		const key = noteKey(note);
		if (key) targetNoteByKey.set(key, note);
	}

	const targetSources = new Map<string, Set<Note>>();
	const targetKeys = new Set<string>();
	const resolvedTargets = new Set<string>();
	const linksPerNote: number[] = [];
	let internal = 0;
	let external = 0;
	let unresolved = 0;

	for (const note of activeNotes) {
		let internalInNote = 0;

		for (const link of syntaxByNote.get(note)?.links ?? []) {
			if (link.kind === 'external') {
				external += 1;
				continue;
			}

			internal += 1;
			internalInNote += 1;

			const key = linkTargetKey(link);
			if (!key) {
				unresolved += 1;
				continue;
			}
			targetKeys.add(key);

			const exists = link.kind === 'note' ? activeSlugs.has(key) : activeJournalDates.has(key);
			if (!exists) {
				unresolved += 1;
				continue;
			}
			resolvedTargets.add(key);

			// A Note linking to itself is not a Backlink.
			if (targetNoteByKey.get(key) === note) continue;

			const sources = targetSources.get(key) ?? new Set<Note>();
			sources.add(note);
			targetSources.set(key, sources);
		}

		if (internalInNote > 0) linksPerNote.push(internalInNote);
	}

	const fanout = [...targetSources.values()].map((sources) => sources.size);

	return {
		internal,
		external,
		unresolved,
		notesWithLinks: linksPerNote.length,
		uniqueTargets: targetKeys.size,
		resolvedTargets: resolvedTargets.size,
		targetFanout: summarise(fanout),
		topTargetCounts: [...fanout].sort((a, b) => b - a).slice(0, 10),
		notesWithBacklinks: targetSources.size,
		perNote: summarise(linksPerNote)
	};
}

function summariseAttachments(
	notes: Note[],
	attachments: Attachment[],
	syntaxByNote: Map<Note, NoteSyntax>
): LibraryStats['attachments'] {
	const referencedIds = new Set<string>();
	let notesWithAttachments = 0;

	for (const note of notes) {
		const references = syntaxByNote.get(note)?.attachments ?? [];
		if (references.length > 0) notesWithAttachments += 1;
		for (const reference of references) {
			const id = attachmentId(reference.path);
			if (id) referencedIds.add(id);
		}
	}

	const attachmentIds = new Set(attachments.map((attachment) => attachment.id));
	const referenced = attachments.filter((attachment) => referencedIds.has(attachment.id));
	const sizes = attachments.map((attachment) => attachment.size);
	const uniqueHashes = new Set(attachments.map((attachment) => attachment.hash)).size;

	return {
		count: attachments.length,
		totalBytes: sizes.reduce((total, size) => total + size, 0),
		uniqueHashes,
		duplicateHashes: attachments.length - uniqueHashes,
		referenced: referenced.length,
		referencedBytes: referenced.reduce((total, attachment) => total + attachment.size, 0),
		orphaned: attachments.length - referenced.length,
		missingReferences: [...referencedIds].filter((id) => !attachmentIds.has(id)).length,
		notesWithAttachments,
		sizes: summarise(sizes)
	};
}

function summariseContent(
	notes: Note[],
	syntaxByNote: Map<Note, NoteSyntax>
): LibraryStats['content'] {
	let notesWithFencedCode = 0;
	let notesWithTables = 0;
	let notesWithMermaid = 0;
	let notesWithImages = 0;
	let notesWithHtml = 0;

	for (const note of notes) {
		const markdown = note.markdown;
		if (/(^|\n)```/.test(markdown)) notesWithFencedCode += 1;
		if (/(^|\n)\|[^\n]*\|/.test(markdown)) notesWithTables += 1;
		if (/```mermaid\b/.test(markdown)) notesWithMermaid += 1;
		if ((syntaxByNote.get(note)?.attachments ?? []).some((ref) => ref.kind === 'image')) {
			notesWithImages += 1;
		}
		if (/<[a-z][a-z0-9]*(?:\s[^>]*)?>/i.test(markdown)) notesWithHtml += 1;
	}

	return { notesWithFencedCode, notesWithTables, notesWithMermaid, notesWithImages, notesWithHtml };
}

function noteKey(note: Note): string | undefined {
	if (note.kind === 'page') return note.slug;
	if (note.kind === 'journal') return note.journalDate;
	return undefined;
}

function linkTargetKey(link: NoteLink): string | undefined {
	const path = link.path;
	if (!path) return undefined;

	if (link.kind === 'note') {
		const prefix = '/notes/';
		if (!path.startsWith(prefix)) return undefined;
		return decodeSegment(path.slice(prefix.length).split('/')[0]);
	}

	if (link.kind === 'journal') {
		const prefix = '/journal/';
		if (!path.startsWith(prefix)) return undefined;
		return path.slice(prefix.length).split('/')[0];
	}

	return undefined;
}

function decodeSegment(segment: string): string {
	try {
		return decodeURIComponent(segment);
	} catch {
		return segment;
	}
}

function dateRange(dates: Date[]): { earliest: string | null; latest: string | null } {
	let earliest = Number.POSITIVE_INFINITY;
	let latest = Number.NEGATIVE_INFINITY;

	for (const date of dates) {
		const time = date.getTime();
		if (!Number.isFinite(time)) continue;
		if (time < earliest) earliest = time;
		if (time > latest) latest = time;
	}

	return {
		earliest: Number.isFinite(earliest) ? new Date(earliest).toISOString() : null,
		latest: Number.isFinite(latest) ? new Date(latest).toISOString() : null
	};
}

function journalDayNumber(iso: string): number {
	const [year, month, day] = iso.split('-').map(Number);
	return Date.UTC(year, month - 1, day) / (24 * 60 * 60 * 1000);
}

function summarise(values: number[]): NumericSummary {
	if (values.length === 0) {
		return { count: 0, sum: 0, min: 0, max: 0, mean: 0, p50: 0, p90: 0, p99: 0 };
	}

	const sorted = [...values].sort((a, b) => a - b);
	const sum = values.reduce((total, value) => total + value, 0);

	return {
		count: values.length,
		sum,
		min: sorted[0],
		max: sorted[sorted.length - 1],
		mean: sum / values.length,
		p50: percentile(sorted, 0.5),
		p90: percentile(sorted, 0.9),
		p99: percentile(sorted, 0.99)
	};
}

function percentile(sorted: number[], fraction: number): number {
	const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(fraction * sorted.length) - 1));
	return sorted[index];
}
