function escapeRegExp(value: string) {
	return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function imageHtml(path: string, alt: string, width: number) {
	return `<img src="${path}" alt="${alt.replace(/"/g, '&quot;')}" width="${width}">`;
}

/** Rewrites the first matching image reference to a sized HTML image. */
export function replaceAttachmentImageWidth(
	markdown: string,
	path: string,
	width: number,
	alt: string
): string {
	const escaped = escapeRegExp(path);
	const markdownImage = new RegExp(`!\\[[^\\]]*\\]\\(${escaped}(?:\\s+"[^"]*")?\\)`);
	const htmlImage = new RegExp(`<img\\b[^>]*src=["']${escaped}["'][^>]*>`, 'i');
	const html = imageHtml(path, alt, width);

	let next = markdown.replace(markdownImage, html);
	if (next === markdown) next = markdown.replace(htmlImage, html);
	return next;
}
