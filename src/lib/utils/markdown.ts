/** Returns the first H1 in a Page Note's Markdown, if present. */
export function getExplicitTitle(markdown: string): string | undefined {
	return markdown.match(/^#\s+(.+)$/m)?.[1]?.trim() || undefined;
}

/** Returns the first H1 in a Page Note's Markdown, or a fallback. */
export function getTitle(markdown: string, fallback = 'Untitled Note'): string {
	return getExplicitTitle(markdown) ?? fallback;
}

/** Replaces the first H1, or prepends one if the Markdown has no title. */
export function setTitle(markdown: string, title: string): string {
	const cleanTitle = title.trim();
	if (/^#\s+.*$/m.test(markdown)) {
		return markdown.replace(/^#\s+.*$/m, `# ${cleanTitle}`);
	}
	return `# ${cleanTitle}\n\n${markdown}`.trimEnd() + '\n';
}

function escapeRegExp(value: string): string {
	return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Rewrites Markdown links that point at /notes/<oldSlug>. */
export function rewriteInternalLinks(markdown: string, oldSlug: string, newSlug: string): string {
	const pattern = new RegExp(`\\(/notes/${escapeRegExp(oldSlug)}(?=[)#?\\s]|$)`, 'g');
	return markdown.replace(pattern, `(/notes/${newSlug}`);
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
