import { marked } from 'marked';

let purifyPromise: Promise<typeof import('dompurify').default> | undefined;

function getPurify() {
	purifyPromise ??= import('dompurify').then((module) => module.default);
	return purifyPromise;
}

export interface MarkdownHtmlOptions {
	/** Runs on the rendered HTML before it is sanitised. */
	transform?: (html: string) => string;
}

/** Renders Markdown to sanitised HTML for the preview, editor and print. */
export async function renderMarkdownHtml(
	markdown: string,
	options: MarkdownHtmlOptions = {}
): Promise<string> {
	const purify = await getPurify();
	const rendered = marked.parse(markdown) as string;
	const prepared = options.transform ? options.transform(rendered) : rendered;

	return purify.sanitize(prepared, {
		ADD_TAGS: ['input'],
		ADD_ATTR: ['checked', 'disabled', 'type', 'data-attachment-src', 'width', 'height']
	});
}
