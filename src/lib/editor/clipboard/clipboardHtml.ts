import DOMPurify from 'dompurify';
import { createMarkdownTurndown } from '#lib/markdown/turndownService';
import { isInlineImageMime } from '#lib/utils/attachmentTypes';

export interface ClipboardHtmlContext {
	/** Plain-text flavour from the clipboard, used to tell markup from boilerplate. */
	plainText?: string;
	/** Whether the clipboard also carries an image file that can be saved as an Attachment. */
	hasImageFile?: boolean;
}

export interface PreparedClipboardHtml {
	document: Document;
	meaningful: boolean;
}

/** Saves an embedded image and resolves the stable `attachments/<id>/<filename>` path. */
export type ClipboardImageSaver = (dataUrl: string, alt: string) => Promise<string | undefined>;

export interface ClipboardConversionOptions {
	saveImage?: ClipboardImageSaver;
}

export interface ClipboardConversionResult {
	markdown: string;
	failedImages: number;
	savedImages: number;
}

const UNWANTED_TAGS = [
	'script',
	'style',
	'noscript',
	'template',
	'iframe',
	'frame',
	'frameset',
	'video',
	'audio',
	'embed',
	'object',
	'canvas',
	'svg',
	'math',
	'button',
	'select',
	'textarea',
	'option',
	'optgroup',
	'progress',
	'meter',
	'dialog',
	'map'
];

const UNWRAP_TAGS = ['form', 'fieldset', 'legend', 'details', 'summary'];

const HIGHLIGHT_BLOCK_TAGS = new Set([
	'P',
	'DIV',
	'SECTION',
	'ARTICLE',
	'HEADER',
	'FOOTER',
	'MAIN',
	'ASIDE',
	'NAV',
	'BODY',
	'TABLE',
	'THEAD',
	'TBODY',
	'TFOOT',
	'TR',
	'TD',
	'TH',
	'UL',
	'OL',
	'LI',
	'BLOCKQUOTE',
	'PRE',
	'H1',
	'H2',
	'H3',
	'H4',
	'H5',
	'H6',
	'FIGURE',
	'FIGCAPTION',
	'DL',
	'DT',
	'DD',
	'FORM'
]);

const BLOCK_BREAK_TAGS = new Set([
	'P',
	'DIV',
	'LI',
	'H1',
	'H2',
	'H3',
	'H4',
	'H5',
	'H6',
	'BLOCKQUOTE',
	'PRE',
	'TR',
	'SECTION',
	'ARTICLE',
	'HEADER',
	'FOOTER',
	'MAIN',
	'ASIDE',
	'FIGURE',
	'FIGCAPTION',
	'DL',
	'DT',
	'DD',
	'TABLE',
	'UL',
	'OL'
]);

function removeComments(document: Document) {
	const comments: Node[] = [];
	const walker = document.createTreeWalker(document.body, 128);
	while (walker.nextNode()) comments.push(walker.currentNode);
	for (const comment of comments) comment.parentNode?.removeChild(comment);
}

function removeUnwantedNodes(document: Document) {
	for (const element of [...document.querySelectorAll(UNWANTED_TAGS.join(','))]) {
		element.remove();
	}

	for (const input of [...document.querySelectorAll('input')]) {
		const type = (input.getAttribute('type') ?? 'text').toLowerCase();
		const isTaskCheckbox = type === 'checkbox' && input.closest('li') !== null;
		if (!isTaskCheckbox) input.remove();
	}

	for (const element of [...document.querySelectorAll(UNWRAP_TAGS.join(','))]) {
		element.replaceWith(...element.childNodes);
	}
}

function isHiddenElement(element: Element): boolean {
	if (element.hasAttribute('hidden') || element.getAttribute('aria-hidden') === 'true') {
		return true;
	}
	const style = element.getAttribute('style') ?? '';
	return /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden|mso-hide\s*:\s*all)\b/i.test(
		style
	);
}

function removeHiddenElements(document: Document) {
	for (const element of [...document.querySelectorAll('body *')]) {
		if (!element.parentNode) continue;
		if (isHiddenElement(element)) element.remove();
	}
}

function preformattedText(node: Node): string {
	let text = '';
	for (const child of [...node.childNodes]) {
		if (child.nodeType === 3 || child.nodeType === 4) {
			text += child.nodeValue ?? '';
			continue;
		}
		if (child.nodeType !== 1) continue;
		const element = child as Element;
		if (element.nodeName === 'BR') {
			text += '\n';
			continue;
		}
		text += preformattedText(child);
		if (element.nodeName === 'DIV' || element.nodeName === 'P') text += '\n';
	}
	return text;
}

function languageFromElement(element: Element | null): string | undefined {
	if (!element) return undefined;
	for (const attr of ['data-lang', 'data-language']) {
		const value = element.getAttribute(attr)?.trim();
		if (value) return value;
	}
	const className = element.getAttribute('class') ?? '';
	for (const token of className.split(/\s+/)) {
		const match = /^(?:language|lang)-([a-z0-9_+#.-]+)$/i.exec(token);
		if (match) return match[1];
	}
	return undefined;
}

function normalizePreformattedBlocks(document: Document) {
	for (const pre of [...document.querySelectorAll('pre')]) {
		const code = pre.querySelector('code');
		const language = languageFromElement(code) ?? languageFromElement(pre);
		const text = preformattedText(pre).replace(/\r\n?/g, '\n');
		const replacement = document.createElement('code');
		if (language) replacement.setAttribute('class', `language-${language}`);
		replacement.textContent = text;
		pre.replaceChildren(replacement);
	}

	for (const code of [...document.querySelectorAll('code')]) {
		if (code.parentElement?.nodeName === 'PRE') continue;
		const text = preformattedText(code).replace(/\r\n?/g, '\n');
		code.textContent = text;
	}
}

function unwrapLayoutTables(document: Document) {
	for (const table of [...document.querySelectorAll('table')]) {
		if (!table.parentNode) continue;
		if (table.rows.length === 1 && table.rows[0].cells.length === 1) {
			const cell = table.rows[0].cells[0];
			table.replaceWith(...cell.childNodes);
		}
	}
}

function unwrapSingleParagraphListItems(document: Document) {
	for (const item of [...document.querySelectorAll('li')]) {
		const paragraphs = [...item.children].filter((child) => child.tagName === 'P');
		if (paragraphs.length !== 1) continue;
		const paragraph = paragraphs[0];
		if (paragraph.querySelector('ul,ol,table,blockquote,pre,div,p,h1,h2,h3,h4,h5,h6')) continue;
		paragraph.replaceWith(...paragraph.childNodes);
	}
}

function parseInlineStyle(element: Element): Map<string, string> {
	const styles = new Map<string, string>();
	const raw = element.getAttribute('style') ?? '';
	for (const part of raw.split(';')) {
		const separator = part.indexOf(':');
		if (separator < 0) continue;
		const property = part.slice(0, separator).trim().toLowerCase();
		const value = part
			.slice(separator + 1)
			.trim()
			.toLowerCase()
			.replace(/\s*!important\s*$/, '')
			.trim();
		if (property && value) styles.set(property, value);
	}
	return styles;
}

function weightFlag(value: string | undefined): boolean | undefined {
	if (!value) return undefined;
	if (/^(?:bold|bolder)$/.test(value)) return true;
	if (/^(?:normal|lighter|initial|inherit|unset)$/.test(value)) return false;
	const numeric = Number.parseFloat(value);
	if (Number.isFinite(numeric)) return numeric >= 600;
	return undefined;
}

function italicFlag(value: string | undefined): boolean | undefined {
	if (!value) return undefined;
	if (/^(?:italic|oblique)$/.test(value)) return true;
	if (/^(?:normal|initial|inherit|unset)$/.test(value)) return false;
	return undefined;
}

function strikeFlag(value: string | undefined): boolean | undefined {
	if (!value) return undefined;
	if (value.includes('line-through')) return true;
	if (value.includes('none') || value.includes('underline') || value.includes('overline')) {
		return false;
	}
	return undefined;
}

function highlightFlag(value: string | undefined): boolean {
	if (!value) return false;
	if (value.includes('url(')) return false;
	if (/^(?:transparent|none|initial|inherit|unset|white|#fff|#ffffff|currentcolor)$/.test(value)) {
		return false;
	}
	if (/^rgba?\([^)]*,\s*0(?:\.0+)?\s*\)$/.test(value)) return false;
	if (/^rgb\(\s*255\s*,\s*255\s*,\s*255\s*\)$/.test(value)) return false;
	return true;
}

function verticalAlignFlag(value: string | undefined): 'sub' | 'sup' | undefined {
	if (!value) return undefined;
	if (value === 'sub') return 'sub';
	if (value === 'super' || value === 'sup') return 'sup';
	return undefined;
}

function hasAncestorTag(element: Element, names: readonly string[]): boolean {
	for (let ancestor = element.parentElement; ancestor; ancestor = ancestor.parentElement) {
		if (names.includes(ancestor.tagName)) return true;
	}
	return false;
}

function canApplyInlineHighlight(
	element: HTMLElement,
	tag: string,
	styles: Map<string, string>
): boolean {
	if (HIGHLIGHT_BLOCK_TAGS.has(tag)) return false;
	const display = styles.get('display');
	if (
		display &&
		/^(?:block|flex|grid|table|list-item|flow-root|contents)$/.test(display.split(/\s+/)[0])
	) {
		return false;
	}
	return !element.querySelector(
		'p,div,section,article,header,footer,main,aside,nav,table,ul,ol,li,blockquote,pre,h1,h2,h3,h4,h5,h6,figure,figcaption,dl,dt,dd,form'
	);
}

function renameToSpan(element: Element, document: Document): HTMLElement {
	const span = document.createElement('span');
	const style = element.getAttribute('style');
	if (style !== null) span.setAttribute('style', style);
	while (element.firstChild) span.appendChild(element.firstChild);
	element.replaceWith(span);
	return span;
}

function applyInlineStyles(document: Document) {
	const styled = [...document.querySelectorAll<HTMLElement>('[style]')];
	for (const original of styled) {
		if (!original.parentNode) continue;
		if (original.closest('code, pre')) continue;

		let element = original;
		let styles = parseInlineStyle(element);
		let weight = weightFlag(styles.get('font-weight'));
		let italic = italicFlag(styles.get('font-style'));
		let strike = strikeFlag(styles.get('text-decoration-line') ?? styles.get('text-decoration'));

		const tag = element.tagName;
		if ((tag === 'B' || tag === 'STRONG') && weight === false) {
			element = renameToSpan(element, document);
			styles = parseInlineStyle(element);
			weight = weightFlag(styles.get('font-weight'));
		}
		if ((tag === 'I' || tag === 'EM') && italic === false) {
			element = renameToSpan(element, document);
			styles = parseInlineStyle(element);
			italic = italicFlag(styles.get('font-style'));
		}
		if ((tag === 'S' || tag === 'STRIKE' || tag === 'DEL') && strike === false) {
			element = renameToSpan(element, document);
			styles = parseInlineStyle(element);
			strike = strikeFlag(styles.get('text-decoration-line') ?? styles.get('text-decoration'));
		}

		if (!element.textContent?.trim()) continue;

		const currentTag = element.tagName;
		const inHeading = Boolean(element.closest('h1,h2,h3,h4,h5,h6,th'));
		const boldByTag = currentTag === 'B' || currentTag === 'STRONG';
		const italicByTag = currentTag === 'I' || currentTag === 'EM';
		const strikeByTag = currentTag === 'S' || currentTag === 'STRIKE' || currentTag === 'DEL';
		const markByTag = currentTag === 'MARK';
		const subByTag = currentTag === 'SUB';
		const supByTag = currentTag === 'SUP';

		const needsBold =
			weight === true && !boldByTag && !inHeading && !hasAncestorTag(element, ['B', 'STRONG']);
		const needsItalic = italic === true && !italicByTag && !hasAncestorTag(element, ['I', 'EM']);
		const needsStrike =
			strike === true && !strikeByTag && !hasAncestorTag(element, ['S', 'STRIKE', 'DEL']);
		const background = styles.get('background-color') ?? styles.get('background');
		const needsHighlight =
			highlightFlag(background) &&
			!markByTag &&
			!hasAncestorTag(element, ['MARK']) &&
			canApplyInlineHighlight(element, currentTag, styles);
		const vertical = verticalAlignFlag(styles.get('vertical-align'));
		const needsSub = vertical === 'sub' && !subByTag && !hasAncestorTag(element, ['SUB', 'SUP']);
		const needsSup = vertical === 'sup' && !supByTag && !hasAncestorTag(element, ['SUB', 'SUP']);

		const wrappers: string[] = [];
		if (needsBold) wrappers.push('strong');
		if (needsItalic) wrappers.push('em');
		if (needsStrike) wrappers.push('s');
		if (needsHighlight) wrappers.push('mark');
		if (needsSub) wrappers.push('sub');
		if (needsSup) wrappers.push('sup');
		if (wrappers.length === 0) continue;

		let nodes: Node[] = [...element.childNodes];
		for (let index = wrappers.length - 1; index >= 0; index -= 1) {
			const wrapper = document.createElement(wrappers[index]);
			wrapper.append(...nodes);
			nodes = [wrapper];
		}
		element.replaceChildren(...nodes);
	}
}

function isAllowedLink(href: string): boolean {
	if (!href) return false;
	if (/^https?:\/\//i.test(href)) return true;
	if (/^(?:mailto|tel):/i.test(href)) return true;
	if (/^\/(?:notes|journal)(?:[/?#]|$)/.test(href)) return true;
	if (/^#/.test(href)) return true;
	return false;
}

function cleanLinks(document: Document) {
	for (const link of [...document.querySelectorAll('a[href]')]) {
		const href = (link.getAttribute('href') ?? '').trim();
		if (!isAllowedLink(href)) {
			link.removeAttribute('href');
			continue;
		}
		link.setAttribute('href', href);
	}
}

function normalizeTextWhitespace(document: Document) {
	const nodes: Text[] = [];
	const walker = document.createTreeWalker(document.body, 4);
	while (walker.nextNode()) nodes.push(walker.currentNode as Text);

	for (const node of nodes) {
		if (node.parentElement?.closest('pre, code')) continue;
		const value = node.nodeValue ?? '';
		if (value.includes('\u00a0')) node.nodeValue = value.replace(/\u00a0/g, ' ');
	}
}

function normalizeClipboardDocument(document: Document) {
	removeComments(document);
	removeUnwantedNodes(document);
	removeHiddenElements(document);
	normalizePreformattedBlocks(document);
	unwrapLayoutTables(document);
	unwrapSingleParagraphListItems(document);
	applyInlineStyles(document);
	cleanLinks(document);
	normalizeTextWhitespace(document);
}

function dataImageMime(src: string): string | undefined {
	const match = /^data:([^;,]+)?(?:;[^,]*)?,/i.exec(src.trim());
	return match?.[1]?.toLowerCase();
}

function isEmbeddedDataImageSrc(src: string): boolean {
	const mime = dataImageMime(src);
	return Boolean(mime && isInlineImageMime(mime));
}

function domTextWithBreaks(node: Node): string {
	if (node.nodeType === 3 || node.nodeType === 4) return node.nodeValue ?? '';
	if (node.nodeType !== 1) return '';
	if ((node as Element).nodeName === 'BR') return '\n';

	let inner = '';
	for (const child of [...node.childNodes]) inner += domTextWithBreaks(child);
	const element = node as Element;
	return BLOCK_BREAK_TAGS.has(element.nodeName) ? `\n${inner}\n` : inner;
}

function nonEmptyLineCount(text: string): number {
	return text
		.replace(/\u00a0/g, ' ')
		.split(/\r?\n/)
		.map((line) => line.trim())
		.filter(Boolean).length;
}

function hasLooseBlockStructure(document: Document, plainText: string): boolean {
	const domLines = nonEmptyLineCount(domTextWithBreaks(document.body));
	const plainLines = nonEmptyLineCount(plainText);
	return domLines > Math.max(1, plainLines);
}

const SEMANTIC_SELECTOR = [
	'h1',
	'h2',
	'h3',
	'h4',
	'h5',
	'h6',
	'ul',
	'ol',
	'table',
	'blockquote',
	'pre',
	'code',
	'a[href]',
	'strong',
	'b',
	'em',
	'i',
	's',
	'strike',
	'del',
	'mark',
	'sub',
	'sup',
	'hr',
	'input[type="checkbox"]'
].join(',');

function hasMeaningfulStructure(document: Document, context: ClipboardHtmlContext): boolean {
	const body = document.body;
	const semantic = [...body.querySelectorAll(SEMANTIC_SELECTOR)].some((element) => {
		if (element.tagName === 'INPUT') return element.closest('li') !== null;
		if (element.tagName === 'HR') return true;
		if (element.tagName === 'TABLE') return (element as HTMLTableElement).rows.length > 0;
		if (element.tagName === 'A') {
			return Boolean(element.textContent?.trim() || element.querySelector('img'));
		}
		return Boolean(element.textContent?.trim() || element.querySelector('img'));
	});
	if (semantic) return true;

	const images = [...body.querySelectorAll('img')];
	if (images.length > 0) {
		const anyEmbedded = images.some((image) =>
			isEmbeddedDataImageSrc(image.getAttribute('src') ?? '')
		);
		if (context.hasImageFile && !anyEmbedded) return false;
		return (
			anyEmbedded ||
			images.some(
				(image) =>
					Boolean((image.getAttribute('alt') ?? '').trim()) || image.closest('a[href]') !== null
			)
		);
	}

	return hasLooseBlockStructure(document, context.plainText ?? '');
}

/**
 * Sanitises and normalises clipboard HTML and reports whether it carries
 * structure that plain-text paste would lose.
 */
export function prepareClipboardHtml(
	html: string,
	context: ClipboardHtmlContext = {}
): PreparedClipboardHtml | null {
	if (!html || typeof DOMParser === 'undefined') return null;
	const sanitized = DOMPurify.sanitize(html);
	const document = new DOMParser().parseFromString(sanitized, 'text/html');
	if (!document.body) return null;
	normalizeClipboardDocument(document);
	return { document, meaningful: hasMeaningfulStructure(document, context) };
}

function fallbackImageLabel(image: HTMLImageElement, alt: string, src: string): string {
	if (alt) return alt;
	const anchor = image.closest('a[href]');
	if (anchor) {
		if (/^https?:\/\//i.test(src)) return src;
		const href = anchor.getAttribute('href')?.trim();
		if (href) return href;
	}
	return '';
}

async function resolveClipboardImages(
	document: Document,
	saveImage?: ClipboardImageSaver
): Promise<{ failedImages: number; savedImages: number }> {
	const cache = new Map<string, Promise<string | undefined>>();
	let failedImages = 0;
	let savedImages = 0;

	for (const image of [...document.querySelectorAll<HTMLImageElement>('img')]) {
		if (!image.parentNode) continue;
		const src = (image.getAttribute('src') ?? '').trim();
		const alt = (image.getAttribute('alt') ?? '').trim();

		if (isEmbeddedDataImageSrc(src)) {
			let path: string | undefined;
			if (saveImage) {
				let pending = cache.get(src);
				if (!pending) {
					pending = saveImage(src, alt || 'image').catch(() => undefined);
					cache.set(src, pending);
				}
				path = await pending;
			}
			if (path) {
				image.setAttribute('src', path);
				if (!alt) image.setAttribute('alt', 'image');
				savedImages += 1;
				continue;
			}
			failedImages += 1;
		}

		const fallback = fallbackImageLabel(image, alt, src);
		if (fallback) image.replaceWith(document.createTextNode(fallback));
		else image.remove();
	}

	return { failedImages, savedImages };
}

/** Trims prose lines and collapses blank-line runs without touching fenced code. */
export function normalizeClipboardMarkdown(markdown: string): string {
	const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
	const output: string[] = [];
	let fenceChar = '';
	let fenceLength = 0;

	for (const line of lines) {
		const fence = /^\s*(`{3,}|~{3,})/.exec(line);
		if (!fenceChar && fence) {
			fenceChar = fence[1][0];
			fenceLength = fence[1].length;
			output.push(line);
			continue;
		}
		if (fenceChar && fence && fence[1][0] === fenceChar && fence[1].length >= fenceLength) {
			fenceChar = '';
			fenceLength = 0;
			output.push(line);
			continue;
		}
		if (fenceChar) {
			output.push(line);
			continue;
		}

		const trimmed = line.replace(/[ \t]+$/, '');
		if (!trimmed) {
			if (output.length > 0 && output[output.length - 1] !== '') output.push('');
			continue;
		}
		output.push(trimmed);
	}

	while (output[0] === '') output.shift();
	while (output[output.length - 1] === '') output.pop();
	return output.join('\n');
}

/** Converts prepared clipboard HTML into Markdown, resolving embedded images to Attachments. */
export async function convertPreparedClipboardHtml(
	prepared: PreparedClipboardHtml,
	options: ClipboardConversionOptions = {}
): Promise<ClipboardConversionResult> {
	const { failedImages, savedImages } = await resolveClipboardImages(
		prepared.document,
		options.saveImage
	);
	const service = createMarkdownTurndown({ br: '', preformattedCode: true });
	const markdown = normalizeClipboardMarkdown(service.turndown(prepared.document.body));
	return { markdown, failedImages, savedImages };
}

/** Convenience entry point for callers that do not need to inspect `meaningful` first. */
export async function convertClipboardHtml(
	html: string,
	context: ClipboardHtmlContext = {},
	options: ClipboardConversionOptions = {}
): Promise<ClipboardConversionResult | null> {
	const prepared = prepareClipboardHtml(html, context);
	if (!prepared) return null;
	return convertPreparedClipboardHtml(prepared, options);
}
