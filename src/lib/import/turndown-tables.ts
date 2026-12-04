import type TurndownService from 'turndown';

function trimContent(content: string) {
	return content.replace(/^\n+/, '').replace(/\n+$/, '').replace(/\n/gm, '\n    ');
}

type Rule = {
	filter: string | string[] | ((node: HTMLElement & HTMLTableElement) => boolean);
	replacement: (content: string, node: HTMLElement, options: TurndownService.Options) => string;
};

const indexOf = Array.prototype.indexOf;
const every = Array.prototype.every;

function isHeadingRow(tr: HTMLElement) {
	const parentElement = tr.parentElement as HTMLElement;
	return (
		parentElement?.nodeName === 'THEAD' ||
		(parentElement?.firstChild === tr &&
			(parentElement.nodeName === 'TABLE' || isFirstTbody(parentElement)) &&
			every.call(tr.childNodes, (node: Node) => node.nodeName === 'TH'))
	);
}

function isFirstTbody(element: HTMLElement) {
	const previousSibling = element.previousSibling;
	return (
		element.nodeName === 'TBODY' &&
		(!previousSibling ||
			(previousSibling.nodeName === 'THEAD' &&
				/^\s*$/i.test(previousSibling.textContent as string)))
	);
}

function cell(content: string, node: HTMLElement) {
	const trimmed = trimContent(content);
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

			if (isHeadingRow(node)) {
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
		filter: (node) =>
			node.nodeName === 'TABLE' && Boolean(node.rows[0] && isHeadingRow(node.rows[0])),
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
	turndownService.keep((node) => {
		const table = node as HTMLTableElement;
		return table.nodeName === 'TABLE' && !(table.rows[0] && isHeadingRow(table.rows[0]));
	});

	for (const key in rules) {
		const rule = rules[key];
		if (rule) turndownService.addRule(key, rule as TurndownService.Rule);
	}
}
