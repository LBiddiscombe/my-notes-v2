/** Returns the first H1 in a Page Note's Markdown, or a fallback. */
export function getTitle(markdown: string, fallback = 'Untitled Note'): string {
	const match = markdown.match(/^#\s+(.+)$/m);
	return match?.[1]?.trim() || fallback;
}

/** Extracts inline #tags, ignoring code and link destinations. */
export function getTags(markdown: string): string[] {
	const flattened = markdown
		.replace(/```[\s\S]*?```/g, '')
		.replace(/`[^`]*`/g, '')
		.replace(/\]\([^)]*\)/g, ']');

	const tags = new Set<string>();
	for (const match of flattened.matchAll(/(^|[\s(])#([\p{L}\p{N}_-]+)/gu)) {
		tags.add(match[2].toLowerCase());
	}
	return [...tags];
}

/** A short plain-text preview for the notes list. */
export function getExcerpt(markdown: string, maxLength = 160): string {
	return markdown
		.replace(/^#\s+.*$/m, '')
		.replace(/```[\s\S]*?```/g, ' ')
		.replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
		.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
		.replace(/[#>*_~`-]/g, ' ')
		.replace(/\s+/g, ' ')
		.trim()
		.slice(0, maxLength);
}
