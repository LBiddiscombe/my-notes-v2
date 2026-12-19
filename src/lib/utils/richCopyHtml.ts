import {
	attachmentFilename,
	isAttachmentPath,
	parseAttachmentReference
} from '#lib/attachments/path';
import { renderMarkdownHtml } from '#lib/utils/markdownHtml';

export interface RichCopyDeps {
	resolveImageDataUrl: (path: string) => Promise<string | undefined>;
	renderMermaidDataUrl: (code: string) => Promise<string | undefined>;
}

export interface RichCopy {
	html: string;
	text: string;
}

function escapeHtml(value: string): string {
	return value
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;');
}

const NAMED_ENTITIES: Record<string, string> = {
	amp: '&',
	lt: '<',
	gt: '>',
	quot: '"',
	apos: "'",
	nbsp: ' '
};

/** Decodes the entities produced by marked and the sanitizer. */
export function decodeEntities(value: string): string {
	return value
		.replace(/&#x([0-9a-f]+);/gi, (_, hex: string) =>
			String.fromCodePoint(Number.parseInt(hex, 16))
		)
		.replace(/&#(\d+);/g, (_, decimal: string) =>
			String.fromCodePoint(Number.parseInt(decimal, 10))
		)
		.replace(/&([a-z]+);/gi, (match, name: string) => NAMED_ENTITIES[name.toLowerCase()] ?? match);
}

function getAttribute(attributes: string, name: string): string | undefined {
	const match = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(attributes);
	if (!match) return undefined;
	return match[1] ?? match[2] ?? '';
}

async function replaceAsync(
	input: string,
	pattern: RegExp,
	replacer: (match: RegExpExecArray) => Promise<string>
): Promise<string> {
	const matches = [...input.matchAll(pattern)];
	if (matches.length === 0) return input;

	let result = '';
	let cursor = 0;
	for (const match of matches) {
		const index = match.index ?? 0;
		result += input.slice(cursor, index);
		result += await replacer(match);
		cursor = index + match[0].length;
	}
	return result + input.slice(cursor);
}

function stripClassAttributes(html: string): string {
	return html.replace(/\sclass=(?:"[^"]*"|'[^']*')/gi, '');
}

function unwrapSpans(html: string): string {
	let current = html;
	for (let pass = 0; pass < 3; pass += 1) {
		const next = current.replace(/<span\b[^>]*>([\s\S]*?)<\/span>/gi, '$1');
		if (next === current) break;
		current = next;
	}
	return current;
}

function checkboxGlyph(attributes: string): string {
	return /\bchecked\b/i.test(attributes) ? '☑ ' : '☐ ';
}

/**
 * Turns the Read-only Render output into a clean semantic fragment suitable for
 * pasting into Word, Teams and similar editors.
 */
export async function cleanRenderedHtml(html: string, deps: RichCopyDeps): Promise<string> {
	let result = html;

	// Mermaid blocks are rendered to inline SVG images before classes are stripped.
	result = await replaceAsync(
		result,
		/<pre(?:\s+[^>]*)?><code\s+class="language-mermaid">([\s\S]*?)<\/code><\/pre>/gi,
		async (match) => {
			const code = decodeEntities(match[1]);
			let dataUrl: string | undefined;
			try {
				dataUrl = await deps.renderMermaidDataUrl(code);
			} catch {
				dataUrl = undefined;
			}
			if (dataUrl) return `<img src="${dataUrl}" alt="Mermaid diagram">`;
			return `<pre><code>${match[1]}</code></pre>`;
		}
	);

	// Attachment images become data URLs so they survive leaving the app.
	result = await replaceAsync(result, /<img\b([^>]*)>/gi, async (match) => {
		const attributes = match[1];
		const rawSrc = getAttribute(attributes, 'src');
		if (!rawSrc) return match[0];

		const src = decodeEntities(rawSrc);
		if (!isAttachmentPath(src)) return match[0];

		const path = parseAttachmentReference(src)?.path ?? src.split(/[?#]/)[0];
		const alt = decodeEntities(getAttribute(attributes, 'alt') ?? '');
		let dataUrl: string | undefined;
		try {
			dataUrl = await deps.resolveImageDataUrl(path);
		} catch {
			dataUrl = undefined;
		}

		if (dataUrl) {
			return `<img src="${escapeHtml(dataUrl)}" alt="${escapeHtml(alt)}">`;
		}
		return escapeHtml(alt);
	});

	// Links: internal destinations become their label, file attachments their filename.
	result = result.replace(
		/<a\b([^>]*)>([\s\S]*?)<\/a>/gi,
		(match, attributes: string, inner: string) => {
			const href = decodeEntities(getAttribute(attributes, 'href') ?? '');
			if (href.startsWith('/') && !href.startsWith('//')) return inner;
			if (isAttachmentPath(href)) return escapeHtml(attachmentFilename(href));
			return `<a${stripClassAttributes(attributes)}>${inner}</a>`;
		}
	);

	// Task list items use visible glyphs rather than form controls.
	result = result.replace(
		/<li\b([^>]*)>\s*<input\b([^>]*)>/gi,
		(_match, liAttributes: string, inputAttributes: string) => {
			const cleanedLi = stripClassAttributes(liAttributes);
			const style = /\bstyle\s*=/i.test(cleanedLi) ? '' : ' style="list-style-type:none"';
			return `<li${cleanedLi}${style}>${checkboxGlyph(inputAttributes)}`;
		}
	);
	result = result.replace(/<input\b([^>]*type="checkbox"[^>]*)>/gi, (_match, attributes: string) =>
		checkboxGlyph(attributes)
	);

	result = unwrapSpans(result);
	result = result.replace(/<div\b[^>]*class="md-blank"[^>]*><\/div>/gi, '');
	result = stripClassAttributes(result);
	return result.trim();
}

/** Converts the cleaned HTML fragment into a readable plain-text fallback. */
export function htmlToPlainText(html: string): string {
	const text = html
		.replace(/<li\b[^>]*style="list-style-type:none"[^>]*>/gi, '\n')
		.replace(/<li\b[^>]*>/gi, '\n• ')
		.replace(/<br\s*\/?>/gi, '\n')
		.replace(/<\/t[dh]>/gi, '\t')
		.replace(/<hr\b[^>]*>/gi, '\n')
		.replace(/<\/p>/gi, '\n\n')
		.replace(/<\/(div|h[1-6]|blockquote|pre|ul|ol|table|tr)>/gi, '\n\n')
		.replace(/<[^>]+>/g, '');

	return decodeEntities(text)
		.replace(/[ \t]+\n/g, '\n')
		.replace(/\n{3,}/g, '\n\n')
		.trim();
}

/** Renders and cleans Markdown for the rich clipboard flavour. */
export async function buildRichCopy(markdown: string, deps: RichCopyDeps): Promise<RichCopy> {
	const rendered = await renderMarkdownHtml(markdown, { preserveBlankLines: false });
	const html = await cleanRenderedHtml(rendered, deps);
	return { html, text: htmlToPlainText(html) };
}
