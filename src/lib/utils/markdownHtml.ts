import { Marked, marked } from 'marked';

let purifyPromise: Promise<typeof import('dompurify').default> | undefined;

/**
 * The editor shows every empty source line as a 1.75rem line box. The Read-only
 * Render uses one of these spacers per empty line so the two surfaces keep the
 * same vertical rhythm.
 */
const blankLineMarked = new Marked();
blankLineMarked.use({
	renderer: {
		space(token) {
			const lines = Math.max(0, token.raw.split('\n').length - 2);
			return '<div class="md-blank"></div>'.repeat(lines);
		}
	}
});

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
	const rendered = (
		options.preserveBlankLines ? blankLineMarked.parse(markdown) : marked.parse(markdown)
	) as string;
	const prepared = options.transform ? options.transform(rendered) : rendered;

	return purify.sanitize(prepared, {
		ADD_TAGS: ['input'],
		ADD_ATTR: ['checked', 'disabled', 'type', 'data-attachment-src', 'width', 'height']
	});
}
