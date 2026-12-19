import { attachmentId } from '#lib/attachments/path';
import { isValidJournalDate, todayISO } from '#lib/utils/date';
import type { ImagePresentation } from '#lib/utils/imagePresentation';
import { imageUrlWithPresentation } from '#lib/utils/imagePresentation';
import { applyChanges, editResult, minimalChange } from './changes';
import { documentLineEnding, isAtLineEnd } from './lines';
import { htmlAttachmentReferences, parseStructure, type ParsedTask, type Range } from './parser';
import { isValidTag, normalizeTag, TAG_PATTERN } from './tags';
import {
	mermaidInfoWithPresentation,
	type MermaidPresentation
} from '#lib/utils/mermaidPresentation';
import { COMPLETED_ANY_RE, COMPLETED_SHAPE_RE, DUE_ANY_RE } from './tokens';
import type { EditResult, TaskEditResult, TextChange } from './types';

export function setTitle(markdown: string, title: string): EditResult {
	const structure = parseStructure(markdown);
	const cleanTitle = title.trim();

	if (structure.title) {
		return editResult(markdown, [
			{ from: structure.title.from, to: structure.title.to, insert: `# ${cleanTitle}` }
		]);
	}

	const eol = documentLineEnding(markdown);
	const insert = markdown.trim() === '' ? `# ${cleanTitle}${eol}` : `# ${cleanTitle}${eol}${eol}`;
	return editResult(markdown, [{ from: 0, to: 0, insert }]);
}

export function toggleTask(markdown: string, index: number): EditResult {
	const task = findTask(markdown, index);
	if (!task) return noop(markdown);

	const { leading, body } = splitBody(markdown.slice(task.bodyFrom, task.bodyTo));
	const nextChecked = !task.checked;
	let nextBody = body.replace(COMPLETED_SHAPE_RE, '').trimEnd();

	if (nextChecked) {
		nextBody = nextBody ? `${nextBody} @completed(${todayISO()})` : `@completed(${todayISO()})`;
	}

	const separator = nextBody ? leading || ' ' : '';

	return editResult(markdown, [
		{
			from: task.markerFrom,
			to: task.bodyTo,
			insert: `${nextChecked ? '[x]' : '[ ]'}${separator}${nextBody}`
		}
	]);
}

export function setTaskDueDate(markdown: string, index: number, date: string | null): EditResult {
	return setTaskDate(markdown, index, 'due', date);
}

export function setTaskCompletedDate(
	markdown: string,
	index: number,
	date: string | null
): EditResult {
	return setTaskDate(markdown, index, 'completed', date);
}

export function takeTask(markdown: string, index: number): TaskEditResult {
	const task = findTask(markdown, index);
	if (!task) return { ...noop(markdown), line: undefined };

	const line = markdown.slice(task.lineFrom, task.lineContentTo);
	const removed = applyChanges(markdown, [
		{ from: task.lineFrom, to: task.lineBreakTo, insert: '' }
	]);
	const next = tidyJournal(removed, documentLineEnding(markdown));

	if (next === markdown) return { ...noop(markdown), line };

	return {
		markdown: next,
		changes: [minimalChange(markdown, next)],
		line
	};
}

export function appendTask(markdown: string, line: string): EditResult {
	const cleanLine = line.trim();
	if (!cleanLine) return noop(markdown);

	const eol = documentLineEnding(markdown);
	const body = markdown.trim();
	const next = body ? `${body}${eol}${eol}${cleanLine}${eol}` : `${cleanLine}${eol}`;

	if (next === markdown) return noop(markdown);

	return {
		markdown: next,
		changes: [minimalChange(markdown, next)]
	};
}

export function renameTag(markdown: string, from: string, to: string): EditResult {
	const source = normalizeTag(from);
	const target = normalizeTag(to);
	if (!source || !target || source === target || !isValidTag(target)) return noop(markdown);

	return rewriteTags(markdown, source, target);
}

export function removeTag(markdown: string, tag: string): EditResult {
	const source = normalizeTag(tag);
	if (!source) return noop(markdown);

	return rewriteTags(markdown, source, null);
}

export function rewriteInternalLinks(
	markdown: string,
	oldSlug: string,
	newSlug: string
): EditResult {
	if (!oldSlug || oldSlug === newSlug) return noop(markdown);

	const structure = parseStructure(markdown);
	const prefix = `/notes/${oldSlug}`;
	const changes: TextChange[] = [];

	for (const link of structure.links) {
		if (link.kind !== 'link') continue;

		const suffix = link.href.startsWith(prefix) ? link.href.slice(prefix.length) : undefined;
		if (suffix === undefined) continue;
		if (suffix !== '' && suffix[0] !== '?' && suffix[0] !== '#') continue;

		changes.push({
			from: link.urlFrom,
			to: link.urlTo,
			insert: `/notes/${newSlug}${suffix}`
		});
	}

	return editResult(markdown, changes);
}

export function replaceAttachmentPath(
	markdown: string,
	oldPath: string,
	newPath: string
): EditResult {
	if (!oldPath || oldPath === newPath) return noop(markdown);

	const structure = parseStructure(markdown);
	const changes: TextChange[] = [];
	const clean = (value: string) => value.split(/[?#]/)[0];

	for (const link of structure.links) {
		if (clean(link.href) !== oldPath) continue;
		const suffix = link.href.slice(clean(link.href).length);
		changes.push({ from: link.urlFrom, to: link.urlTo, insert: `${newPath}${suffix}` });
	}

	for (const definition of structure.definitionUrls) {
		if (clean(definition.href) !== oldPath) continue;
		const suffix = definition.href.slice(clean(definition.href).length);
		changes.push({ from: definition.from, to: definition.to, insert: `${newPath}${suffix}` });
	}

	for (const reference of htmlAttachmentReferences(markdown, structure.htmlRanges)) {
		if (clean(reference.raw) !== oldPath) continue;
		const suffix = reference.raw.slice(clean(reference.raw).length);
		changes.push({ from: reference.from, to: reference.to, insert: `${newPath}${suffix}` });
	}

	return editResult(markdown, changes);
}

/** Rewrites every reference to an attachment id to a new stable path. */
export function replaceAttachmentReferences(
	markdown: string,
	id: string,
	newPath: string
): EditResult {
	if (!id || !newPath) return noop(markdown);

	const structure = parseStructure(markdown);
	const changes: TextChange[] = [];
	const clean = (value: string) => value.split(/[?#]/)[0];
	const matches = (href: string) => attachmentId(clean(href)) === id;
	const rewrite = (raw: string, from: number, to: number) => {
		if (!matches(raw)) return;
		const suffix = raw.slice(clean(raw).length);
		const insert = `${newPath}${suffix}`;
		if (insert === raw) return;
		changes.push({ from, to, insert });
	};

	for (const link of structure.links) {
		rewrite(link.href, link.urlFrom, link.urlTo);
	}

	for (const definition of structure.definitionUrls) {
		rewrite(definition.href, definition.from, definition.to);
	}

	for (const reference of htmlAttachmentReferences(markdown, structure.htmlRanges)) {
		rewrite(reference.raw, reference.from, reference.to);
	}

	return editResult(markdown, changes);
}

/** Removes every reference to an attachment id from Markdown, HTML and reference definitions. */
export function removeAttachmentReferences(markdown: string, id: string): EditResult {
	if (!id) return noop(markdown);

	const structure = parseStructure(markdown);
	const clean = (value: string) => value.split(/[?#]/)[0];
	const matches = (href: string) => attachmentId(clean(href)) === id;
	const ranges: Range[] = [];

	for (const link of structure.links) {
		if (matches(link.href)) ranges.push(lineOrTokenRange(markdown, link.from, link.to));
	}

	for (const definition of structure.definitionUrls) {
		if (matches(definition.href))
			ranges.push(fullLineRange(markdown, definition.from, definition.to));
	}

	for (const reference of htmlAttachmentReferences(markdown, structure.htmlRanges)) {
		if (matches(reference.raw)) {
			ranges.push(lineOrTokenRange(markdown, reference.tagFrom, reference.tagTo));
		}
	}

	const changes = ranges
		.sort((a, b) => a.from - b.from || a.to - b.to)
		.filter((range, index, sorted) => index === 0 || range.from >= sorted[index - 1].to)
		.map((range) => ({ from: range.from, to: range.to, insert: '' }));

	return editResult(markdown, changes);
}

function lineOrTokenRange(markdown: string, from: number, to: number): Range {
	const lineStart = markdown.lastIndexOf('\n', from - 1) + 1;
	const newline = markdown.indexOf('\n', to);
	const lineEnd = newline === -1 ? markdown.length : newline;
	const contentEnd = lineEnd > lineStart && markdown[lineEnd - 1] === '\r' ? lineEnd - 1 : lineEnd;

	if (
		markdown.slice(lineStart, from).trim() === '' &&
		markdown.slice(to, contentEnd).trim() === ''
	) {
		return { from: lineStart, to: newline === -1 ? markdown.length : lineEnd + 1 };
	}

	return { from, to };
}

function fullLineRange(markdown: string, from: number, to: number): Range {
	const lineStart = markdown.lastIndexOf('\n', from - 1) + 1;
	const newline = markdown.indexOf('\n', to);
	if (newline === -1) return { from: lineStart, to: markdown.length };
	return { from: lineStart, to: newline + 1 };
}

export function setAttachmentImagePresentation(
	markdown: string,
	path: string,
	presentation: ImagePresentation
): EditResult {
	const structure = parseStructure(markdown);
	const clean = (value: string) => value.split(/[?#]/)[0];
	const image = structure.links.find(
		(link) => link.kind === 'image' && clean(link.href) === clean(path)
	);
	if (!image) return noop(markdown);

	const nextUrl = imageUrlWithPresentation(image.href, presentation);
	if (nextUrl === image.href) return noop(markdown);

	return editResult(markdown, [{ from: image.urlFrom, to: image.urlTo, insert: nextUrl }]);
}

export function setMermaidPresentation(
	markdown: string,
	fenceFrom: number,
	presentation: MermaidPresentation
): EditResult {
	const structure = parseStructure(markdown);
	const fence = structure.mermaidFences.find(
		(candidate) => candidate.from <= fenceFrom && fenceFrom <= candidate.to
	);
	if (!fence) return noop(markdown);

	const nextInfo = mermaidInfoWithPresentation(fence.info, presentation);
	if (nextInfo === fence.info) return noop(markdown);

	return editResult(markdown, [{ from: fence.infoFrom, to: fence.infoTo, insert: nextInfo }]);
}

export function insertAttachment(
	markdown: string,
	at: number,
	reference: { path: string; kind: 'image' | 'file'; label: string }
): EditResult {
	const offset = Math.min(Math.max(0, at), markdown.length);
	const token =
		reference.kind === 'image'
			? `![${reference.label}](${reference.path})`
			: `[${reference.label}](${reference.path})`;
	const insert = token + (isAtLineEnd(markdown, offset) ? documentLineEnding(markdown) : '');

	return editResult(markdown, [{ from: offset, to: offset, insert }]);
}

function setTaskDate(
	markdown: string,
	index: number,
	kind: 'due' | 'completed',
	date: string | null
): EditResult {
	const task = findTask(markdown, index);
	if (!task) return noop(markdown);
	if (date !== null && !isValidJournalDate(date)) return noop(markdown);

	const { leading, body } = splitBody(markdown.slice(task.bodyFrom, task.bodyTo));
	const pattern = kind === 'due' ? DUE_ANY_RE : COMPLETED_ANY_RE;
	const text = body.replace(pattern, '').trim();
	const nextBody = date ? `${text} @${kind}(${date})`.trim() : text;
	const separator = nextBody ? leading || ' ' : '';

	return editResult(markdown, [
		{ from: task.bodyFrom, to: task.bodyTo, insert: `${separator}${nextBody}` }
	]);
}

function rewriteTags(markdown: string, source: string, target: string | null): EditResult {
	const structure = parseStructure(markdown);
	const excluded: Range[] = [
		...structure.codeRanges,
		...structure.imageRanges,
		...structure.urlRanges,
		...structure.htmlRanges,
		...structure.linkReferenceRanges
	];
	const changes: TextChange[] = [];

	for (const match of markdown.matchAll(TAG_PATTERN)) {
		const prefix = match[1];
		const tag = match[2];
		const from = match.index ?? 0;
		const tagStart = from + prefix.length;

		if (tag.toLowerCase() !== source) continue;
		if (isMasked(tagStart, excluded)) continue;

		const removeLineBreak = target === null && prefix === '\n' && markdown[from - 1] === '\r';

		changes.push({
			from: removeLineBreak ? from - 1 : from,
			to: from + match[0].length,
			insert: removeLineBreak
				? '\r\n'
				: target === null
					? removedTagPrefix(prefix)
					: `${prefix}#${target}`
		});
	}

	return editResult(markdown, changes);
}

function findTask(markdown: string, index: number): ParsedTask | undefined {
	return parseStructure(markdown).tasks[index];
}

function splitBody(raw: string): { leading: string; body: string } {
	const leading = raw.match(/^[ \t]*/)?.[0] ?? '';
	return { leading, body: raw.slice(leading.length) };
}

function isMasked(index: number, ranges: Range[]): boolean {
	return ranges.some((range) => index >= range.from && index < range.to);
}

function removedTagPrefix(prefix: string): string {
	if (prefix === '(') return '(';
	if (prefix.includes('\n') || prefix.includes('\r')) return prefix;
	return '';
}

function tidyJournal(markdown: string, eol: '\r\n' | '\n'): string {
	return markdown.replace(/(?:\r?\n){3,}/g, eol + eol).trim();
}

function noop(markdown: string): EditResult {
	return { markdown, changes: [] };
}
