import TurndownService from 'turndown';
import { dataUrlToBlob, mimeExtension, sanitizeFilename } from '#lib/db/attachments';
import { todayISO } from '#lib/utils/date';
import type { PreparedAttachment } from './v1-types';
import tables from './turndown-tables';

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
				return `<img src="${escapeAttribute(src)}" alt="${escapeAttribute(alt)}" width="${escapeAttribute(width)}">`;
			}

			return `![${alt}](${src})`;
		}
	});

	service.addRule('mermaid', {
		filter: (node) => node.nodeName === 'SVELTE-MERMAID-COMPONENT',
		replacement: (_content, node) => {
			const code = node.getAttribute('code') ?? '';
			return `\n\n\`\`\`mermaid\n${code}\n\`\`\`\n\n`;
		}
	});

	service.addRule('kanban', {
		filter: (node) => node.nodeName === 'SVELTE-KANBAN-COMPONENT',
		replacement: (_content, node) => {
			const boardString = node.getAttribute('board');
			if (!boardString) return '\n\nUnable to parse kanban board\n\n';
			try {
				return `\n\n${kanbanAsTable(boardString)}\n`;
			} catch {
				return '\n\nUnable to parse kanban board\n\n';
			}
		}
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
	await extractImages(document, context);
	const service = createTurndownService(context);
	return tidy(service.turndown(document.body.innerHTML)).trim();
}
