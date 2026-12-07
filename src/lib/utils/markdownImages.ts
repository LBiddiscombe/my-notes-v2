import {
	replaceAttachmentPath as replaceAttachmentPathEdit,
	setAttachmentImageSize
} from '#lib/noteSyntax';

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
	return setAttachmentImageSize(markdown, path, { width, height, alt }).markdown;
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
	return replaceAttachmentPathEdit(markdown, oldPath, newPath).markdown;
}
