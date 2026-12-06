import { isValidJournalDate } from '#lib/utils/date';
import { htmlAttachmentReferences, parseStructure, type Range, type Structure } from './parser';
import { normalizeTag, TAG_PATTERN } from './tags';
import { extractCompletedDate, extractDueDate, stripDateTokens } from './tokens';
import type { AttachmentRef, NoteLink, NoteLinkKind, NoteSyntax, TaskSyntax } from './types';

export function readNote(markdown: string): NoteSyntax {
	const structure = parseStructure(markdown);

	return {
		title: structure.title?.text || undefined,
		tags: readTags(markdown, structure),
		links: readLinks(structure),
		attachments: readAttachments(markdown, structure),
		tasks: readTasks(markdown, structure),
		plainText: readPlainText(markdown, structure)
	};
}

function readTags(markdown: string, structure: Structure): string[] {
	const masked = maskedText(markdown, [
		...structure.codeRanges,
		...structure.imageRanges,
		...structure.urlRanges,
		...structure.htmlRanges,
		...structure.linkReferenceRanges
	]);
	const tags = new Set<string>();

	for (const match of masked.matchAll(TAG_PATTERN)) {
		const tag = normalizeTag(match[2]);
		if (tag) tags.add(tag);
	}

	return [...tags];
}

function readLinks(structure: Structure): NoteLink[] {
	const candidates = [
		...structure.links
			.filter((link) => link.kind === 'link')
			.map((link) => ({ from: link.from, label: link.label, href: link.href })),
		...structure.bareUrls.map((url) => ({ from: url.from, label: url.href, href: url.href }))
	].sort((a, b) => a.from - b.from);

	const links: NoteLink[] = [];

	for (const candidate of candidates) {
		const kind = classifyHref(candidate.href);
		if (kind === 'attachment') continue;

		links.push({
			kind,
			label: candidate.label,
			href: candidate.href,
			path: kind === 'external' ? undefined : candidate.href.split(/[?#]/)[0]
		});
	}

	return links;
}

function readAttachments(markdown: string, structure: Structure): AttachmentRef[] {
	const candidates: Array<{ from: number; path: string; kind: 'image' | 'file' }> = [];

	for (const link of structure.links) {
		if (!link.href.startsWith('attachments/')) continue;
		candidates.push({
			from: link.from,
			path: link.href.split(/[?#]/)[0],
			kind: link.kind === 'image' ? 'image' : 'file'
		});
	}

	// Reference-style definitions still point at real attachments even though the
	// reference link node itself has no URL child.
	for (const definition of structure.definitionUrls) {
		if (!definition.href.startsWith('attachments/')) continue;
		candidates.push({
			from: definition.from,
			path: definition.href.split(/[?#]/)[0],
			kind: 'file'
		});
	}

	for (const reference of htmlAttachmentReferences(markdown, structure.htmlRanges)) {
		candidates.push({ from: reference.from, path: reference.path, kind: reference.kind });
	}

	candidates.sort((a, b) => a.from - b.from);

	const byPath = new Map<string, AttachmentRef>();

	for (const candidate of candidates) {
		const existing = byPath.get(candidate.path);
		if (existing) {
			if (candidate.kind === 'image') existing.kind = 'image';
			continue;
		}
		byPath.set(candidate.path, { path: candidate.path, kind: candidate.kind });
	}

	return [...byPath.values()];
}

function readTasks(markdown: string, structure: Structure): TaskSyntax[] {
	return structure.tasks.map((task, index) => {
		const body = markdown.slice(task.bodyFrom, task.bodyTo);

		return {
			index,
			line: task.line,
			indent: task.indent,
			marker: task.marker,
			checked: task.checked,
			text: stripDateTokens(body),
			dueDate: extractDueDate(body),
			completedDate: extractCompletedDate(body)
		};
	});
}

function readPlainText(markdown: string, structure: Structure): string {
	const ranges: Range[] = [
		...structure.codeRanges,
		...structure.imageRanges,
		...structure.urlRanges,
		...structure.htmlRanges,
		...structure.linkReferenceRanges,
		...structure.markRanges
	];

	if (structure.title) ranges.push({ from: structure.title.from, to: structure.title.to });

	return maskedText(markdown, ranges).replace(/#/g, ' ').replace(/\s+/g, ' ').trim();
}

function classifyHref(href: string): NoteLinkKind | 'attachment' {
	if (href.startsWith('attachments/')) return 'attachment';
	if (href.startsWith('/notes/')) return 'note';

	const journal = href.match(/^\/journal\/(\d{4}-\d{2}-\d{2})(?:[?#]|$)/);
	if (journal && isValidJournalDate(journal[1])) return 'journal';

	return 'external';
}

function maskedText(markdown: string, ranges: Range[]): string {
	const mask = new Uint8Array(markdown.length);

	for (const range of ranges) {
		const from = Math.max(0, range.from);
		const to = Math.min(markdown.length, range.to);
		for (let index = from; index < to; index += 1) mask[index] = 1;
	}

	const characters = new Array<string>(markdown.length);
	for (let index = 0; index < markdown.length; index += 1) {
		characters[index] = mask[index] ? ' ' : markdown[index];
	}

	return characters.join('');
}
