import type { V1ImportPreview, V1ImportResult, V1ImportSkip, V1ImportedNote } from './v1-types';
import { todayISO } from '#lib/utils/date';
import { downloadBlob } from '#lib/utils/download';

function escapeMarkdown(value: string): string {
	return value.replace(/[\\`*_{}[\]<>]/g, '\\$&');
}

function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
	return count === 1 ? singular : pluralForm;
}

function skipReason(reason: V1ImportSkip['reason']): string {
	switch (reason) {
		case 'empty':
			return 'Empty after conversion';
		case 'duplicate':
			return 'Already imported';
		case 'duplicate-date':
			return 'A Journal Entry already exists for this date';
	}
}

function importedLine(note: V1ImportedNote): string {
	const kind = note.kind === 'page' ? 'Page Note' : 'Journal Entry';
	return `- **${escapeMarkdown(note.title)}** — ${kind} · \`${note.legacyId}\` · ${escapeMarkdown(note.sourceFileName)}`;
}

function skippedLine(note: V1ImportSkip): string {
	const kind = note.kind === 'page' ? 'Page Note' : 'Journal Entry';
	return `- **${escapeMarkdown(note.title)}** — ${kind} · ${skipReason(note.reason)} · \`${note.legacyId}\` · ${escapeMarkdown(note.sourceFileName)}`;
}

function section(title: string, lines: string[]): string {
	return [`## ${title}`, '', ...(lines.length > 0 ? lines : ['_None._']), ''].join('\n');
}

/** Builds a human-readable Markdown report for an import preview or a completed import. */
export function buildV1ImportReport(preview: V1ImportPreview, result?: V1ImportResult): string {
	const imported: V1ImportedNote[] = result
		? result.importedNotes
		: preview.notes.map((note) => ({
				sourceFileName: preview.sources[note.sourceIndex]?.fileName ?? 'Unknown source',
				legacyId: note.legacyId,
				title: note.title,
				kind: note.kind
			}));
	const skipped = result ? result.skippedNotes : preview.skipped;
	const failures = result ? result.failures : preview.failures;
	const warnings = result ? result.warnings : preview.warnings;
	const status = result ? 'Imported' : 'Preview only — nothing written yet';

	const summary = [
		`Sources: ${preview.sources.length}`,
		`${result ? 'Imported' : 'Ready to import'}: ${imported.length}`,
		`Skipped: ${skipped.length}`,
		`Failures: ${failures.length}`,
		`Warnings: ${warnings.length}`
	];

	const sourceLines = preview.sources.map((source) => {
		const tag = source.defaultTag ? `#${source.defaultTag}` : 'no Space tag';
		return `- **${escapeMarkdown(source.fileName)}** — ${escapeMarkdown(source.databaseName)} → ${escapeMarkdown(source.spaceName)} (${tag}) · ${source.pageCount} Page ${plural(source.pageCount, 'Note')}, ${source.journalCount} Journal ${plural(source.journalCount, 'Entry', 'Entries')}, ${source.skippedEmpty} empty, ${source.skippedDuplicate} duplicate, ${source.failed} failed`;
	});

	const failureLines = failures.map(
		(failure) =>
			`- **${escapeMarkdown(failure.item)}** — ${escapeMarkdown(failure.sourceFileName)} · ${escapeMarkdown(failure.message)}`
	);
	const warningLines = warnings.map((warning) => `- ${escapeMarkdown(warning)}`);

	return [
		'# My Notes v1 import report',
		'',
		`Generated: ${new Date().toLocaleString()}`,
		'',
		`Status: ${status}`,
		'',
		...summary,
		'',
		section('Sources', sourceLines),
		section(result ? 'Imported' : 'Ready to import', imported.map(importedLine)),
		section('Skipped', skipped.map(skippedLine)),
		section('Warnings', warningLines),
		section('Failures', failureLines)
	].join('\n');
}

export function downloadV1ImportReport(preview: V1ImportPreview, result?: V1ImportResult): void {
	const report = buildV1ImportReport(preview, result);
	downloadBlob(
		new Blob([report], { type: 'text/markdown;charset=utf-8' }),
		`my-notes-import-report-${todayISO()}.md`
	);
}
