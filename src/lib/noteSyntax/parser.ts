import { parser, GFM } from '@lezer/markdown';
import type { SyntaxNode } from '@lezer/common';
import { isMermaidInfo } from '#lib/utils/mermaidPresentation';
import { lineBreakEnd, lineContentEnd, lineNumberAt, lineStarts } from './lines';

export interface Range {
	from: number;
	to: number;
}

export interface ParsedHeading extends Range {
	text: string;
}

export interface ParsedLink extends Range {
	kind: 'link' | 'image';
	label: string;
	href: string;
	urlFrom: number;
	urlTo: number;
}

export interface ParsedUrl extends Range {
	href: string;
}

export interface ParsedTask extends Range {
	line: number;
	lineFrom: number;
	lineContentTo: number;
	lineBreakTo: number;
	markerFrom: number;
	markerTo: number;
	bodyFrom: number;
	bodyTo: number;
	indent: string;
	marker: '-' | '*' | '+';
	checked: boolean;
}

export interface ParsedMermaidFence extends Range {
	infoFrom: number;
	infoTo: number;
	info: string;
}

export interface Structure {
	title?: ParsedHeading;
	codeRanges: Range[];
	mermaidFences: ParsedMermaidFence[];
	markRanges: Range[];
	urlRanges: Range[];
	htmlRanges: Range[];
	imageRanges: Range[];
	linkReferenceRanges: Range[];
	links: ParsedLink[];
	bareUrls: ParsedUrl[];
	definitionUrls: ParsedUrl[];
	tasks: ParsedTask[];
}

export interface HtmlReference {
	/** The attribute value range. */
	from: number;
	to: number;
	raw: string;
	path: string;
	kind: 'image' | 'file';
	tagFrom: number;
	tagTo: number;
	tagName: 'img' | 'a';
}

const markdownParser = parser.configure(GFM);

const CODE_NAMES = new Set(['FencedCode', 'CodeBlock', 'InlineCode']);
const MARK_NAMES = new Set([
	'HeaderMark',
	'LinkMark',
	'EmphasisMark',
	'StrikethroughMark',
	'CodeMark',
	'TaskMarker',
	'ListMark',
	'QuoteMark',
	'TableDelimiter',
	'MarkMark'
]);
const HTML_NAMES = new Set(['HTMLBlock', 'HTMLTag', 'CommentBlock', 'ProcessingInstructionBlock']);
const LINK_CONTENT_ANCESTORS = new Set(['Link', 'Image']);
const REFERENCE_ANCESTORS = new Set(['LinkReference']);
const HTML_TAG_RE = /<(img|a)\b[^>]*>/gi;
const HTML_ATTR_RE = /\b(src|href)\s*=\s*("([^"]*)"|'([^']*)')/gi;

export function parseStructure(markdown: string): Structure {
	const structure: Structure = {
		codeRanges: [],
		mermaidFences: [],
		markRanges: [],
		urlRanges: [],
		htmlRanges: [],
		imageRanges: [],
		linkReferenceRanges: [],
		links: [],
		bareUrls: [],
		definitionUrls: [],
		tasks: []
	};
	const starts = lineStarts(markdown);

	markdownParser.parse(markdown).iterate({
		enter(node) {
			const name = node.name;
			const from = node.from;
			const to = node.to;

			if (name === 'ATXHeading1' || name === 'SetextHeading1') {
				structure.title ??= readHeading(node.node, markdown, name);
				return;
			}

			if (CODE_NAMES.has(name)) structure.codeRanges.push({ from, to });
			if (name === 'FencedCode') {
				const infoNode = node.node.getChild('CodeInfo');
				if (infoNode) {
					const info = markdown.slice(infoNode.from, infoNode.to);
					if (isMermaidInfo(info)) {
						structure.mermaidFences.push({
							from,
							to,
							infoFrom: infoNode.from,
							infoTo: infoNode.to,
							info
						});
					}
				}
			}
			if (MARK_NAMES.has(name)) structure.markRanges.push({ from, to });
			if (HTML_NAMES.has(name)) structure.htmlRanges.push({ from, to });
			if (name === 'LinkReference') structure.linkReferenceRanges.push({ from, to });

			if (name === 'URL') {
				structure.urlRanges.push({ from, to });
				const url = { from, to, href: markdown.slice(from, to) };

				if (hasAncestor(node.node, LINK_CONTENT_ANCESTORS)) {
					// Inline link and image destinations.
				} else if (hasAncestor(node.node, REFERENCE_ANCESTORS)) {
					structure.definitionUrls.push(url);
				} else {
					structure.bareUrls.push(url);
				}
			}

			if (name === 'Link') {
				const link = readLink(node.node, markdown, 'link', from, to);
				if (link) structure.links.push(link);
			}

			if (name === 'Image') {
				structure.imageRanges.push({ from, to });
				const image = readLink(node.node, markdown, 'image', from, to);
				if (image) structure.links.push(image);
			}

			if (name === 'Task') {
				const task = readTask(node.node, markdown, starts, from, to);
				if (task) structure.tasks.push(task);
			}
		}
	});

	return structure;
}

/** All attachment references in inline HTML tags and HTML blocks. */
export function htmlAttachmentReferences(markdown: string, ranges: Range[]): HtmlReference[] {
	const references: HtmlReference[] = [];

	for (const range of ranges) {
		const source = markdown.slice(range.from, range.to);

		for (const tag of source.matchAll(HTML_TAG_RE)) {
			const tagText = tag[0];
			const tagName = tag[1].toLowerCase() as 'img' | 'a';
			const tagFrom = range.from + (tag.index ?? 0);

			for (const attribute of tagText.matchAll(HTML_ATTR_RE)) {
				const raw = attribute[3] ?? attribute[4] ?? '';
				if (!raw.startsWith('attachments/')) continue;

				const valueOffset = (attribute.index ?? 0) + attribute[0].indexOf(raw);
				const from = range.from + (tag.index ?? 0) + valueOffset;

				references.push({
					from,
					to: from + raw.length,
					raw,
					path: raw.split(/[?#]/)[0],
					kind: tagName === 'img' ? 'image' : 'file',
					tagFrom,
					tagTo: tagFrom + tagText.length,
					tagName
				});
			}
		}
	}

	return references;
}

/** The first HTML <img> whose src matches the given Attachment path. */
export function findHtmlImage(
	markdown: string,
	ranges: Range[],
	path: string
): { from: number; to: number; srcFrom: number; srcTo: number } | undefined {
	for (const reference of htmlAttachmentReferences(markdown, ranges)) {
		if (reference.tagName !== 'img') continue;
		if (reference.raw !== path && reference.path !== path) continue;
		return {
			from: reference.tagFrom,
			to: reference.tagTo,
			srcFrom: reference.from,
			srcTo: reference.to
		};
	}

	return undefined;
}

function readHeading(node: SyntaxNode, markdown: string, name: string): ParsedHeading {
	const marks = node.getChildren('HeaderMark');

	if (name === 'SetextHeading1') {
		const underline = marks[marks.length - 1];
		return {
			from: node.from,
			to: node.to,
			text: markdown.slice(node.from, underline ? underline.from : node.to).trim()
		};
	}

	const open = marks[0];
	const close =
		marks.length > 1 && marks[marks.length - 1].from > (open?.to ?? node.from)
			? marks[marks.length - 1]
			: undefined;

	return {
		from: node.from,
		to: node.to,
		text: markdown.slice(open ? open.to : node.from, close ? close.from : node.to).trim()
	};
}

function readLink(
	node: SyntaxNode,
	markdown: string,
	kind: 'link' | 'image',
	from: number,
	to: number
): ParsedLink | undefined {
	const url = node.getChild('URL');
	if (!url) return undefined;

	const marks = node.getChildren('LinkMark');
	const label = marks.length >= 2 ? markdown.slice(marks[0].to, marks[1].from) : '';

	return {
		from,
		to,
		kind,
		label,
		href: markdown.slice(url.from, url.to),
		urlFrom: url.from,
		urlTo: url.to
	};
}

function readTask(
	node: SyntaxNode,
	markdown: string,
	starts: number[],
	from: number,
	to: number
): ParsedTask | undefined {
	const listItem = node.parent;
	const list = listItem?.parent;
	if (!listItem || list?.name !== 'BulletList') return undefined;

	const listMark = listItem.getChild('ListMark');
	const markerNode = node.getChild('TaskMarker');
	if (!listMark || !markerNode) return undefined;

	const marker = markdown[listMark.from];
	if (marker !== '-' && marker !== '*' && marker !== '+') return undefined;

	const line = lineNumberAt(starts, from);
	const lineFrom = starts[line];
	const lineContentTo = lineContentEnd(markdown, lineFrom);
	const bodyTo = Math.min(to, lineContentTo);
	const indent = markdown.slice(lineFrom, listMark.from);
	if (!/^[ \t]*$/.test(indent)) return undefined;

	return {
		from,
		to,
		line,
		lineFrom,
		lineContentTo,
		lineBreakTo: lineBreakEnd(markdown, lineFrom),
		markerFrom: markerNode.from,
		markerTo: markerNode.to,
		bodyFrom: markerNode.to,
		bodyTo,
		indent,
		marker,
		checked: markdown.slice(markerNode.from, markerNode.to).toLowerCase().includes('x')
	};
}

function hasAncestor(node: SyntaxNode, names: Set<string>): boolean {
	let parent = node.parent;

	while (parent) {
		if (names.has(parent.name)) return true;
		parent = parent.parent;
	}

	return false;
}
