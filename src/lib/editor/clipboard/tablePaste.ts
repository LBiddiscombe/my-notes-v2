import DOMPurify from 'dompurify';
import TurndownService from 'turndown';
import tables from '#lib/markdown/turndownTables';

export interface ClipboardTableInput {
	html?: string;
	text?: string;
}

function getTableService(): TurndownService {
	const service = new TurndownService({
		headingStyle: 'atx',
		bulletListMarker: '-',
		codeBlockStyle: 'fenced',
		emDelimiter: '*'
	});
	service.use([tables]);
	return service;
}

function escapeTableCell(value: string): string {
	return value
		.trim()
		.replace(/\r\n?|\n/g, '<br>')
		.replace(/\|/g, '\\|');
}

function formatMarkdownTable(rows: string[][]): string {
	const width = rows[0].length;
	const divider = `| ${Array.from({ length: width }, () => '---').join(' | ')} |`;
	const lines = rows.map((row) => `| ${row.map(escapeTableCell).join(' | ')} |`);
	lines.splice(1, 0, divider);
	return lines.join('\n');
}

function parseTsv(input: string): string[][] {
	const rows: string[][] = [];
	let row: string[] = [];
	let field = '';
	let quoted = false;

	const finishRow = () => {
		row.push(field);
		field = '';
		rows.push(row);
		row = [];
	};

	for (let index = 0; index < input.length; index += 1) {
		const char = input[index];

		if (quoted) {
			if (char === '"') {
				if (input[index + 1] === '"') {
					field += '"';
					index += 1;
				} else {
					quoted = false;
				}
			} else if (char === '\r') {
				if (input[index + 1] === '\n') index += 1;
				field += '\n';
			} else {
				field += char;
			}
			continue;
		}

		if (char === '"' && field === '') {
			quoted = true;
		} else if (char === '\t') {
			row.push(field);
			field = '';
		} else if (char === '\r' || char === '\n') {
			if (char === '\r' && input[index + 1] === '\n') index += 1;
			finishRow();
		} else {
			field += char;
		}
	}

	if (field !== '' || row.length > 0) finishRow();
	return rows;
}

/** Converts tab-separated clipboard text from spreadsheet apps into a GFM table. */
export function tsvToMarkdownTable(text: string): string | undefined {
	if (!text.includes('\t')) return undefined;

	const rows = parseTsv(text);
	while (rows.length > 0 && rows[rows.length - 1].length === 1 && rows[rows.length - 1][0] === '') {
		rows.pop();
	}

	if (rows.length === 0) return undefined;
	const width = rows[0].length;
	if (width < 2) return undefined;
	if (rows.some((row) => row.length !== width)) return undefined;
	if (rows.every((row) => row.every((cell) => cell.trim() === ''))) return undefined;

	return formatMarkdownTable(rows);
}

function topLevelTables(document: Document): HTMLTableElement[] {
	return [...document.body.querySelectorAll<HTMLTableElement>('table')].filter(
		(table) => !table.parentElement?.closest('table')
	);
}

/** Converts tables in pasted HTML (Excel, Numbers, Sheets, web) into GFM tables. */
export function htmlTableToMarkdown(html: string): string | undefined {
	if (!html || !/<table[\s>]/i.test(html) || typeof DOMParser === 'undefined') return undefined;

	const sanitized = DOMPurify.sanitize(html);
	const document = new DOMParser().parseFromString(sanitized, 'text/html');
	const service = getTableService();
	const parts: string[] = [];

	for (const table of topLevelTables(document)) {
		if (table.rows.length === 0) continue;

		// A one-cell layout table is just pasted inline content, not a table.
		if (table.rows.length === 1 && table.rows[0].cells.length === 1) {
			const value = service.turndown(table.rows[0].cells[0].innerHTML).trim();
			if (value) parts.push(value);
			continue;
		}

		const markdown = service.turndown(table.outerHTML).trim();
		if (markdown) parts.push(markdown);
	}

	return parts.length > 0 ? parts.join('\n\n') : undefined;
}

/** Prefers a table in the HTML flavour and falls back to spreadsheet TSV text. */
export function clipboardTableToMarkdown({ html, text }: ClipboardTableInput): string | undefined {
	if (html) {
		const fromHtml = htmlTableToMarkdown(html);
		if (fromHtml) return fromHtml;
	}
	if (text) return tsvToMarkdownTable(text);
	return undefined;
}

export interface MarkdownBlockInsertion {
	changes: { from: number; to: number; insert: string };
	anchor: number;
}

function leadingBlockSeparator(before: string): string {
	if (!before) return '';
	if (/\r?\n\r?\n$/.test(before)) return '';
	return /\r?\n$/.test(before) ? '\n' : '\n\n';
}

function trailingBlockSeparator(after: string): string {
	if (!after) return '\n';
	if (/^\r?\n\r?\n/.test(after)) return '';
	return /^\r?\n/.test(after) ? '\n' : '\n\n';
}

/** Replaces a selection with a block, keeping blank lines around it. */
export function insertMarkdownBlock(
	markdown: string,
	from: number,
	to: number,
	block: string
): MarkdownBlockInsertion {
	const start = Math.min(Math.max(0, from), markdown.length);
	const end = Math.min(Math.max(start, to), markdown.length);
	const before = markdown.slice(0, start);
	const after = markdown.slice(end);
	const insert = leadingBlockSeparator(before) + block + trailingBlockSeparator(after);

	return {
		changes: { from: start, to: end, insert },
		anchor: start + insert.length
	};
}
