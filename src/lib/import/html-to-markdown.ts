import TurndownService from 'turndown';
import { dataUrlToBlob, mimeExtension, sanitizeFilename } from '#lib/db/attachments';
import { todayISO } from '#lib/utils/date';
import type { PreparedAttachment } from './v1-types';
import tables from '#lib/markdown/turndownTables';

export interface ConvertContext {
	resolveMention: (id: string, label: string) => string;
	getAttachment: (blob: Blob, filename: string) => Promise<PreparedAttachment>;
}

function trimContent(content: string) {
	return content.replace(/^\n+/, '').replace(/\n+$/, '').replace(/\n/gm, '\n    ');
}

function escapeAttribute(value: string) {
	return value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
}

/** Separates a converted image from text that follows it without whitespace. */
function imageSeparator(node: Node): string {
	const next = node.nextSibling;
	if (!next) return '';
	if (next.nodeType === 1) return ' ';
	return /^\s/.test(next.textContent ?? '') ? '' : ' ';
}

/**
 * v1 embedded small icons inside running text. The editor renders each image as a
 * block, so leaving an image mid-paragraph collapses the surrounding line. Split
 * prose images onto their own blocks; table and list cells keep theirs inline.
 */
function separateInlineImages(document: Document) {
	for (const paragraph of [...document.querySelectorAll('p')]) {
		if (paragraph.closest('li, td, th, blockquote')) continue;
		const images = paragraph.querySelectorAll(':scope > img');
		if (images.length === 0) continue;

		const hasProse = [...paragraph.childNodes].some((node) =>
			node.nodeType === 3
				? Boolean(node.textContent?.trim())
				: node.nodeType === 1 && (node as Element).nodeName !== 'IMG'
		);
		// A lone image already occupies its own line.
		if (!hasProse && images.length === 1) continue;

		const blocks: HTMLElement[] = [];
		let current = document.createElement('p');

		const flush = () => {
			if (current.textContent?.trim() || current.querySelector('img')) blocks.push(current);
			current = document.createElement('p');
		};

		for (const child of [...paragraph.childNodes]) {
			if (child.nodeType === 1 && (child as Element).nodeName === 'IMG') {
				flush();
				const imageBlock = document.createElement('p');
				imageBlock.append(child);
				blocks.push(imageBlock);
			} else {
				current.append(child);
			}
		}
		flush();

		paragraph.replaceWith(...blocks);
	}
}

/**
 * v1 stored diagrams and boards as empty custom elements, so Turndown sees them as
 * blank and drops their attributes. Rewrite them as `<pre>` blocks first, where the
 * payload lives in text content and the rules below can pick it up.
 */
function expandCustomBlocks(document: Document) {
	for (const node of [...document.querySelectorAll('svelte-mermaid-component')]) {
		const pre = document.createElement('pre');
		pre.setAttribute('data-import-mermaid', '');
		pre.textContent = node.getAttribute('code') ?? '';
		node.replaceWith(pre);
	}

	for (const node of [...document.querySelectorAll('svelte-kanban-component')]) {
		const board = node.getAttribute('board');
		let markdown = 'Unable to parse kanban board';
		if (board) {
			try {
				markdown = kanbanAsTable(board);
			} catch {
				// A corrupt board should not abort the whole note.
			}
		}

		const pre = document.createElement('pre');
		pre.setAttribute('data-import-kanban', '');
		pre.textContent = markdown;
		node.replaceWith(pre);
	}
}

async function extractImages(document: Document, context: ConvertContext) {
	const images = [...document.querySelectorAll('img[src^="data:"]')];
	for (const image of images) {
		const src = image.getAttribute('src');
		if (!src) continue;

		const decoded = dataUrlToBlob(src);
		if (!decoded) continue;

		const alt = image.getAttribute('alt')?.trim() || 'image';
		const filename = sanitizeFilename(`${alt}.${mimeExtension(decoded.mime)}`);
		const attachment = await context.getAttachment(decoded.blob, filename);
		image.setAttribute('src', attachment.path);
	}
}

function kanbanAsTable(boardString: string): string {
	const board = JSON.parse(boardString) as {
		columns: Array<{ title: string; cards: Array<{ title: string }> }>;
	};

	const rowCount = Math.max(...board.columns.map((column) => column.cards.length), 0);
	const headings = `|${board.columns.map((column) => column.title).join('|')}|`;
	const dividers = `|${board.columns
		.map((column) => '-'.repeat(Math.max(column.title.length, 3)))
		.join('|')}|`;

	const rows: string[] = [];
	for (let index = 0; index < rowCount; index += 1) {
		rows.push(`|${board.columns.map((column) => column.cards[index]?.title ?? '').join('|')}|`);
	}

	return `${headings}\n${dividers}\n${rows.join('\n')}\n\n`;
}

function createTurndownService(context: ConvertContext) {
	const service = new TurndownService({
		headingStyle: 'atx',
		bulletListMarker: '-',
		codeBlockStyle: 'fenced',
		emDelimiter: '*'
	});

	service.addRule('strikethrough', {
		filter: ['del', 's'],
		replacement: (content) => `~~${content}~~`
	});

	service.addRule('listItem', {
		filter: 'li',
		replacement: (content, node, options) => {
			const nextContent = trimContent(content);
			let prefix = `${options.bulletListMarker} `;
			const parent = node.parentNode as HTMLElement;

			if (parent?.nodeName === 'OL') {
				const start = parent.getAttribute('start');
				const index = Array.prototype.indexOf.call(parent.children, node);
				prefix = `${start ? Number(start) + index : index + 1}. `;
			}

			return `${prefix}${nextContent}${node.nextSibling && !/\n$/.test(nextContent) ? '\n' : ''}`;
		}
	});

	service.addRule('taskListItem', {
		filter: (node) => node.nodeName === 'LI' && node.dataset.type === 'taskItem',
		replacement: (content, node) => {
			const element = node;
			const checked = element.dataset.checked === 'true';
			const nextContent = trimContent(content);
			const prefix = checked ? '- [x]' : '- [ ]';
			let suffix = '';

			if (checked && !nextContent.includes('@completed(')) {
				const completedRaw = element.dataset.todoCompleted;
				const completed = completedRaw ? new Date(completedRaw) : undefined;
				if (completed && !Number.isNaN(completed.getTime())) {
					suffix = ` @completed(${todayISO(completed)})`;
				}
			}

			return `${prefix} ${nextContent}${suffix}${node.nextSibling && !/\n$/.test(nextContent) ? '\n' : ''}`;
		}
	});

	service.addRule('mention', {
		filter: (node) => node.nodeName === 'SPAN' && node.dataset.type === 'mention',
		replacement: (_content, node) => {
			const element = node;
			const id = element.dataset.id ?? '';
			const label = (element.dataset.label ?? element.textContent ?? '').replace(/^@/, '').trim();
			return context.resolveMention(id, label || 'Note');
		}
	});

	service.addRule('image', {
		filter: 'img',
		replacement: (_content, node) => {
			const element = node;
			const src = element.getAttribute('src') ?? '';
			const alt = element.getAttribute('alt') ?? '';
			const width = element.getAttribute('width');

			if (width) {
				return `<img src="${escapeAttribute(src)}" alt="${escapeAttribute(alt)}" width="${escapeAttribute(width)}">${imageSeparator(node)}`;
			}

			// Keep a trailing space so a sentence that followed a v1 icon does not
			// start glued to the new attachment link.
			return `![${alt}](${src})${imageSeparator(node)}`;
		}
	});

	service.addRule('mermaid', {
		filter: (node) => node.nodeName === 'PRE' && node.hasAttribute('data-import-mermaid'),
		replacement: (_content, node) => {
			const code = node.textContent?.trim() ?? '';
			return `\n\n\`\`\`mermaid\n${code}\n\`\`\`\n\n`;
		}
	});

	service.addRule('kanban', {
		filter: (node) => node.nodeName === 'PRE' && node.hasAttribute('data-import-kanban'),
		replacement: (_content, node) => `\n\n${node.textContent?.trim() ?? ''}\n\n`
	});

	service.addRule('dateComponent', {
		filter: (node) => node.nodeName === 'SVELTE-DATE-COMPONENT',
		replacement: (_content, node) => {
			const element = node;
			return element.getAttribute('date') ?? element.textContent ?? '';
		}
	});

	service.use([tables]);
	return service;
}

function tidy(markdown: string) {
	const output: string[] = [];
	const lines = markdown.split('\n');
	let isInList = false;
	let previous = '';
	let next = '';

	const isListItem = (line: string) => /^[-*+]|^\d+\.\s/.test(line.trim());

	lines.forEach((line, index) => {
		next = lines[index + 1];
		isInList = isListItem(line) || isListItem(previous);

		if (isInList) {
			if (line.trim() !== '' || !isListItem(next)) output.push(line);
		} else {
			output.push(line);
		}

		previous = line;
	});

	return output.join('\n');
}

export async function htmlToMarkdown(html: string, context: ConvertContext): Promise<string> {
	const document = new DOMParser().parseFromString(html, 'text/html');
	separateInlineImages(document);
	expandCustomBlocks(document);
	await extractImages(document, context);
	const service = createTurndownService(context);
	return tidy(service.turndown(document.body.innerHTML)).trim();
}
