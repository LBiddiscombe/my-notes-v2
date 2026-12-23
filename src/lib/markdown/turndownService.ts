import TurndownService from 'turndown';
import tables from './turndownTables';

function trimListContent(content: string): string {
	return content.replace(/^\n+/, '').replace(/\n+$/, '').replace(/\n/gm, '\n    ');
}

function directTaskCheckbox(node: HTMLElement): HTMLInputElement | null {
	const inputs = [...node.querySelectorAll<HTMLInputElement>('input')];
	return (
		inputs.find(
			(input) => input.type.toLowerCase() === 'checkbox' && input.closest('li') === node
		) ?? null
	);
}

export interface MarkdownTurndownOptions {
	/** Trailing characters emitted before a `<br>` newline; defaults to Turndown's two spaces. */
	br?: string;
	/** Preserve whitespace inside inline code spans as well as `<pre>` blocks. */
	preformattedCode?: boolean;
}

/**
 * Creates the shared Turndown service used by both v1 import and clipboard paste.
 * It owns the canonical Markdown spelling; callers add source-specific rules and
 * preprocessing on top.
 */
export function createMarkdownTurndown(options: MarkdownTurndownOptions = {}): TurndownService {
	const service = new TurndownService({
		headingStyle: 'atx',
		bulletListMarker: '-',
		codeBlockStyle: 'fenced',
		emDelimiter: '*',
		...(options.br === undefined ? {} : { br: options.br }),
		...(options.preformattedCode === undefined
			? {}
			: { preformattedCode: options.preformattedCode })
	});

	service.addRule('strikethrough', {
		filter: (node) => ['DEL', 'S', 'STRIKE'].includes(node.nodeName),
		replacement: (content) => (content.trim() ? `~~${content}~~` : '')
	});

	service.addRule('listItem', {
		filter: 'li',
		replacement: (content, node, turndownOptions) => {
			const nextContent = trimListContent(content);
			let prefix = `${turndownOptions.bulletListMarker} `;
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
		filter: (node) => node.nodeName === 'LI' && directTaskCheckbox(node) !== null,
		replacement: (content, node, turndownOptions) => {
			const checkbox = directTaskCheckbox(node)!;
			const checked = checkbox.hasAttribute('checked');
			const nextContent = trimListContent(content).replace(/^[ \t]+/, '');
			const prefix = `${turndownOptions.bulletListMarker} [${checked ? 'x' : ' '}] `;
			return `${prefix}${nextContent}${node.nextSibling && !/\n$/.test(nextContent) ? '\n' : ''}`;
		}
	});

	service.addRule('highlight', {
		filter: 'mark',
		// Highlight is inline syntax; block content inside a mark tag (common in
		// messy web HTML) would otherwise leave `==` markers on their own lines.
		replacement: (content) => {
			if (!content.trim()) return '';
			return content.includes('\n') ? content : `==${content}==`;
		}
	});

	service.addRule('subscript', {
		filter: 'sub',
		replacement: (content) => (content.trim() ? `~${content}~` : '')
	});

	service.addRule('superscript', {
		filter: 'sup',
		replacement: (content) => (content.trim() ? `^${content}^` : '')
	});

	service.use([tables]);
	return service;
}
