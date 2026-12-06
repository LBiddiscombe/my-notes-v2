export const TAG_PATTERN = /(^|[\s(])#([\p{L}\p{N}_-]+)/gu;

/** Canonical form of a Tag: no leading #, trimmed and lower-case. */
export function normalizeTag(tag: string): string {
	return tag.trim().replace(/^#+/, '').toLowerCase();
}

export function isValidTag(tag: string): boolean {
	return /^[\p{L}\p{N}_-]+$/u.test(tag);
}
