function escapeRegExp(value: string) {
	return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function imageHtml(path: string, alt: string, width: number, height?: number) {
	const dimensions = height ? ` width="${width}" height="${height}"` : ` width="${width}"`;
	return `<img src="${path}" alt="${alt.replace(/"/g, '&quot;')}"${dimensions}>`;
}

/**
 * Rewrites the first matching image reference to a sized HTML image. Height is optional so
 * width-only images and older notes keep working.
 */
export function replaceAttachmentImageSize(
	markdown: string,
	path: string,
	width: number,
	height: number | undefined,
	alt: string
): string {
	const escaped = escapeRegExp(path);
	const markdownImage = new RegExp(`!\\[[^\\]]*\\]\\(${escaped}(?:\\s+"[^"]*")?\\)`);
	const htmlImage = new RegExp(`<img\\b[^>]*src=["']${escaped}["'][^>]*>`, 'i');
	const html = imageHtml(path, alt, width, height);

	let next = markdown.replace(markdownImage, html);
	if (next === markdown) next = markdown.replace(htmlImage, html);
	return next;
}

/** Rewrites the first matching image reference to a width-only HTML image. */
export function replaceAttachmentImageWidth(
	markdown: string,
	path: string,
	width: number,
	alt: string
): string {
	return replaceAttachmentImageSize(markdown, path, width, undefined, alt);
}

/** Replaces every reference to an attachment path, preserving its Markdown context. */
export function replaceAttachmentPath(markdown: string, oldPath: string, newPath: string): string {
	if (!oldPath || oldPath === newPath) return markdown;
	return markdown.split(oldPath).join(newPath);
}
