import type TurndownService from 'turndown';

type Rule = {
	filter: string | string[] | ((node: HTMLElement & HTMLTableElement) => boolean);
	replacement: (content: string, node: HTMLElement, options: TurndownService.Options) => string;
};

const indexOf = Array.prototype.indexOf;

/** Spreadsheet and v1 HTML tables have no header markup, so the first row is the header. */
function isFirstRow(tr: HTMLElement) {
	const table = tr.closest('table');
	return Boolean(table && table.rows[0] === tr);
}

function cell(content: string, node: HTMLElement) {
	// Multi-line cell content (v1 allowed lists inside cells) cannot survive a
	// Markdown table row, so flatten it to inline breaks.
	const trimmed = content
		.replace(/^\n+|\n+$/g, '')
		.replace(/\s*\n+\s*/g, '<br>')
		.replace(/\|/g, '\\|');
	const index = indexOf.call(node.parentNode?.childNodes, node);
	const prefix = index === 0 ? '| ' : ' ';
	return prefix + trimmed + ' |';
}

const rules: Record<string, Rule | undefined> = {
	tableCell: {
		filter: ['th', 'td'],
		replacement: (content, node) => cell(content, node)
	},
	tableRow: {
		filter: 'tr',
		replacement: (content, node) => {
			let borderCells = '';
			const alignMap: Record<string, string> = { left: ':--', right: '--:', center: ':-:' };

			if (isFirstRow(node)) {
				for (let index = 0; index < node.children.length; index += 1) {
					let border = '---';
					const align = (node.children[index].getAttribute('align') || 'left').toLowerCase();
					if (align) border = alignMap[align] || border;
					borderCells += cell(border, node.childNodes[index] as HTMLElement);
				}
			}

			return '\n' + content + (borderCells ? '\n' + borderCells : '');
		}
	},
	table: {
		filter: (node) => node.nodeName === 'TABLE' && Boolean(node.rows[0]),
		replacement: (content) => {
			content = content.replace('\n\n', '\n');
			return '\n\n' + content + '\n\n';
		}
	},
	tableSection: {
		filter: ['thead', 'tbody', 'tfoot'],
		replacement: (content) => content
	}
};

export default function tables(turndownService: TurndownService) {
	for (const key in rules) {
		const rule = rules[key];
		if (rule) turndownService.addRule(key, rule as TurndownService.Rule);
	}
}
