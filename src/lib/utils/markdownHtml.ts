import { LanguageDescription } from '@codemirror/language';
import { languages } from '@codemirror/language-data';
import { highlightCode } from '@lezer/highlight';
import { Marked, type MarkedExtension, type Token, type Tokens } from 'marked';
import { staticCodeHighlighter } from '#lib/markdown/appearance';
import { isMermaidInfo } from '#lib/utils/mermaidPresentation';
import { parseTaskDateToken, taskDateLabel, type TaskDateKind } from '#lib/utils/taskDates';

let purifyPromise: Promise<typeof import('dompurify').default> | undefined;

function escapeHtml(value: string): string {
	return value
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;');
}

interface HighlightedCode extends Tokens.Code {
	highlighted?: string;
}

async function highlightFence(code: string, lang?: string): Promise<string | undefined> {
	const name = (lang ?? '').trim().split(/\s+/)[0];
	if (!name || name.toLowerCase() === 'mermaid') return undefined;

	const description = LanguageDescription.matchLanguageName(languages, name, true);
	if (!description) return undefined;

	try {
		const support = await description.load();
		const source = code.replace(/\n$/, '');
		const tree = support.language.parser.parse(source);
		let html = '';

		highlightCode(
			source,
			tree,
			staticCodeHighlighter,
			(text, classes) => {
				const safe = escapeHtml(text);
				html += classes ? `<span class="${classes}">${safe}</span>` : safe;
			},
			() => {
				html += '\n';
			}
		);

		return `${html}\n`;
	} catch {
		return undefined;
	}
}

interface TaskDateMarkedToken extends Tokens.Generic {
	kind: TaskDateKind;
	date: string;
}

/**
 * Task dates share the editor's chip treatment. Invalid or malformed tokens
 * fall through to plain text, matching the editor and the Tasks view.
 */
const taskDates: MarkedExtension = {
	extensions: [
		{
			name: 'taskDate',
			level: 'inline',
			start(src) {
				// Only jump to real task-date prefixes. Jumping to every `@`
				// would split bare email autolinks before marked sees them.
				const match = /@(?:due|completed)\(/.exec(src);
				return match ? match.index : undefined;
			},
			tokenizer(src) {
				const token = parseTaskDateToken(src);
				if (!token) return undefined;

				return {
					type: 'taskDate',
					raw: token.raw,
					kind: token.kind,
					date: token.date
				};
			},
			renderer(token) {
				const taskToken = token as TaskDateMarkedToken;
				if (!taskToken.kind || !taskToken.date) return false;

				const label = escapeHtml(taskDateLabel(taskToken.kind, taskToken.date));
				return `<span class="md-task-date" data-task-date="${taskToken.kind}" title="${taskToken.date}">${label}</span>`;
			}
		}
	]
};

/**
 * Only ATX `#` headings are supported. Disabling `lheading` keeps a line of
 * `---` or `===` below a paragraph from becoming a heading, so the editor and
 * the Read-only Render treat the same source the same way.
 */
const atxHeadingsOnly: MarkedExtension = {
	tokenizer: {
		lheading() {
			return undefined;
		}
	}
};

/**
 * Subscript and superscript are enabled in the editor's Lezer parser. Render
 * them here too, and treat a single `~` as subscript rather than strikethrough.
 */
const subsup: MarkedExtension = {
	extensions: [
		{
			name: 'subscript',
			level: 'inline',
			start(src) {
				const index = src.indexOf('~');
				return index < 0 ? undefined : index;
			},
			tokenizer(src) {
				const match = /^~(?=[^\s~])([^\n~]+?)~(?=[^~]|$)/.exec(src);
				if (!match) return undefined;

				return {
					type: 'subscript',
					raw: match[0],
					tokens: this.lexer.inlineTokens(match[1])
				};
			},
			renderer(token) {
				if (!token.tokens) return false;

				return `<sub>${this.parser.parseInline(token.tokens)}</sub>`;
			}
		},
		{
			name: 'superscript',
			level: 'inline',
			start(src) {
				const index = src.indexOf('^');
				return index < 0 ? undefined : index;
			},
			tokenizer(src) {
				const match = /^\^(?=[^\s^])([^\n^]+?)\^(?=[^^]|$)/.exec(src);
				if (!match) return undefined;

				return {
					type: 'superscript',
					raw: match[0],
					tokens: this.lexer.inlineTokens(match[1])
				};
			},
			renderer(token) {
				if (!token.tokens) return false;

				return `<sup>${this.parser.parseInline(token.tokens)}</sup>`;
			}
		}
	]
};

/**
 * `==text==` is a custom editor extension; render it here so the Read-only
 * Render and print show the same highlight instead of the raw delimiters.
 */
const highlights: MarkedExtension = {
	extensions: [
		{
			name: 'highlight',
			level: 'inline',
			start(src) {
				const index = src.indexOf('==');
				return index < 0 ? undefined : index;
			},
			tokenizer(src) {
				const match = /^==([^\n]+?)==/.exec(src);
				if (!match) return undefined;

				return {
					type: 'highlight',
					raw: match[0],
					tokens: this.lexer.inlineTokens(match[1])
				};
			},
			renderer(token) {
				if (!token.tokens) return false;

				return `<mark class="md-mark">${this.parser.parseInline(token.tokens)}</mark>`;
			}
		}
	]
};

const highlighting: MarkedExtension = {
	async: true,
	// The editor keeps every source line; GFM breaks make the static render do
	// the same instead of collapsing a single newline to a space.
	breaks: true,
	walkTokens: async (token: Token) => {
		if (token.type !== 'code') return;
		const code = token as HighlightedCode;
		code.highlighted = await highlightFence(code.text, code.lang);
	},
	renderer: {
		code(token: Tokens.Code) {
			const code = token as HighlightedCode;
			const rawInfo = (token.lang ?? '').trim();
			const language = rawInfo.split(/\s+/)[0];
			const className = language ? ` class="language-${escapeHtml(language)}"` : '';
			const mermaidInfo = isMermaidInfo(rawInfo)
				? ` data-mermaid-info="${escapeHtml(rawInfo)}"`
				: '';
			const body = code.highlighted ?? (token.escaped ? token.text : escapeHtml(token.text));
			return `<pre${mermaidInfo}><code${className}>${body}</code></pre>\n`;
		},
		checkbox(token: Tokens.Checkbox) {
			// Keep the gap via CSS margin so there is no soft wrap opportunity
			// between the checkbox and a long unbroken first word.
			return `<input ${token.checked ? 'checked="" ' : ''}disabled="" type="checkbox">`;
		}
	}
};

/**
 * The editor shows every empty source line as a 1.75rem line box. The Read-only
 * Render uses one of these spacers per empty line so the two surfaces keep the
 * same vertical rhythm.
 */
const blankLines: MarkedExtension = {
	renderer: {
		space(token: Tokens.Space) {
			const lines = Math.max(0, token.raw.split('\n').length - 2);
			return '<div class="md-blank"></div>'.repeat(lines);
		}
	}
};

function createMarked(preserveBlankLines: boolean) {
	const instance = new Marked();
	instance.use(highlighting);
	instance.use(taskDates);
	instance.use(highlights);
	instance.use(subsup);
	instance.use(atxHeadingsOnly);
	if (preserveBlankLines) instance.use(blankLines);
	return instance;
}

const fragmentMarked = createMarked(false);
const documentMarked = createMarked(true);

const orderedItem = /^(\s*)(\d+)[.)]\s+/;
const listItem = /^\s*(?:[-*+]|\d+[.)])\s+/;

/**
 * Marked treats a list that follows another list and starts with a number
 * other than 1 as a continuation, losing the authored start value. Insert a
 * comment (stripped by DOMPurify) between the lists so the start survives.
 * This only affects rendering; the stored Markdown is unchanged.
 */
function separateOrderedListStarts(markdown: string): string {
	const lines = markdown.split('\n');
	const output: string[] = [];
	let lastNonBlank = '';
	let lastNonBlankIndex = -1;
	let inFence = false;

	for (const line of lines) {
		if (/^\s*(```|~~~)/.test(line)) inFence = !inFence;

		const ordered = orderedItem.exec(line);
		const blank = line.trim() === '';

		if (
			!inFence &&
			ordered &&
			Number(ordered[2]) !== 1 &&
			ordered[1].length === 0 &&
			lastNonBlank &&
			listItem.test(lastNonBlank) &&
			output.length > lastNonBlankIndex + 1
		) {
			output.splice(lastNonBlankIndex + 1, 0, '<!-- list-start -->');
			lastNonBlankIndex += 1;
		}

		output.push(line);
		if (!blank) {
			lastNonBlank = line;
			lastNonBlankIndex = output.length - 1;
		}
	}

	return output.join('\n');
}

function getPurify() {
	purifyPromise ??= import('dompurify').then((module) => module.default);
	return purifyPromise;
}

export interface MarkdownHtmlOptions {
	/** Runs on the rendered HTML before it is sanitised. */
	transform?: (html: string) => string;
	/** Renders source blank lines as spacers so the result matches the editor. */
	preserveBlankLines?: boolean;
}

/** Renders Markdown to sanitised HTML for the preview, editor and print. */
export async function renderMarkdownHtml(
	markdown: string,
	options: MarkdownHtmlOptions = {}
): Promise<string> {
	const purify = await getPurify();
	const instance = options.preserveBlankLines ? documentMarked : fragmentMarked;
	const rendered = await instance.parse(separateOrderedListStarts(markdown));
	const prepared = options.transform ? options.transform(rendered) : rendered;

	return purify.sanitize(prepared, {
		ADD_TAGS: ['input'],
		ADD_ATTR: [
			'checked',
			'disabled',
			'type',
			'data-attachment-src',
			'data-mermaid-info',
			'width',
			'height'
		]
	});
}
