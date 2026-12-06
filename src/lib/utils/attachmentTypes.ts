const MIME_PATTERN = /^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/i;

const EXTENSION_MIME: Record<string, string> = {
	png: 'image/png',
	jpg: 'image/jpeg',
	jpeg: 'image/jpeg',
	gif: 'image/gif',
	webp: 'image/webp',
	avif: 'image/avif',
	svg: 'image/svg+xml',
	pdf: 'application/pdf',
	txt: 'text/plain',
	md: 'text/markdown',
	csv: 'text/csv',
	json: 'application/json',
	zip: 'application/zip'
};

/** Image types the app is willing to render inline. */
export const INLINE_IMAGE_MIME_TYPES = new Set([
	'image/png',
	'image/jpeg',
	'image/gif',
	'image/webp',
	'image/avif',
	'image/svg+xml'
]);

/**
 * File types that are safe to open directly from a Blob URL. Everything else is treated
 * as a download-only attachment, including HTML, SVG and unknown or executable types.
 */
export const SAFE_OPEN_MIME_TYPES = new Set([
	'application/pdf',
	'application/json',
	'application/zip',
	'text/plain',
	'text/markdown',
	'text/csv',
	'image/png',
	'image/jpeg',
	'image/gif',
	'image/webp',
	'image/avif'
]);

export const DANGEROUS_MIME_TYPES = new Set([
	'text/html',
	'application/xhtml+xml',
	'application/xml',
	'text/xml',
	'text/javascript',
	'application/javascript',
	'application/x-javascript',
	'image/svg+xml'
]);

function cleanMime(mime: string | undefined): string | undefined {
	const value = mime?.split(';')[0]?.trim().toLowerCase();
	return value && MIME_PATTERN.test(value) ? value : undefined;
}

/** Normalises a declared MIME type, falling back to the filename extension and then a safe binary type. */
export function normalizeAttachmentMime(mime: string | undefined, filename: string): string {
	const declared = cleanMime(mime);
	if (declared) return declared;

	const extension = filename.split('.').pop()?.toLowerCase() ?? '';
	return EXTENSION_MIME[extension] ?? 'application/octet-stream';
}

export function isInlineImageMime(mime: string | undefined): boolean {
	const normalized = cleanMime(mime);
	return normalized ? INLINE_IMAGE_MIME_TYPES.has(normalized) : false;
}

export function canOpenAttachmentMime(mime: string | undefined): boolean {
	const normalized = cleanMime(mime);
	if (!normalized || DANGEROUS_MIME_TYPES.has(normalized)) return false;
	return SAFE_OPEN_MIME_TYPES.has(normalized);
}
