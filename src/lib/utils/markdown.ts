import {
	readNote,
	rewriteInternalLinks as rewriteInternalLinksEdit,
	setTitle as setTitleEdit,
	toggleTask as toggleTaskEdit
} from '#lib/noteSyntax';

/** Returns the first H1 in a Page Note's Markdown, if present. */
export function getExplicitTitle(markdown: string): string | undefined {
	return readNote(markdown).title;
}

/** Returns the first H1 in a Page Note's Markdown, or a fallback. */
export function getTitle(markdown: string, fallback = 'Untitled Note'): string {
	return getExplicitTitle(markdown) ?? fallback;
}

/** Replaces the first H1, or prepends one if the Markdown has no title. */
export function setTitle(markdown: string, title: string): string {
	return setTitleEdit(markdown, title).markdown;
}

/** Rewrites Markdown links that point at /notes/<oldSlug>. */
export function rewriteInternalLinks(markdown: string, oldSlug: string, newSlug: string): string {
	return rewriteInternalLinksEdit(markdown, oldSlug, newSlug).markdown;
}

/** Toggles the nth task checkbox in a Markdown document. */
export function toggleTaskAtIndex(markdown: string, taskIndex: number): string {
	return toggleTaskEdit(markdown, taskIndex).markdown;
}

/** Extracts inline #tags, ignoring code and link destinations. */
export function getTags(markdown: string): string[] {
	return readNote(markdown).tags;
}

/** A short plain-text preview for the notes list. */
export function getExcerpt(markdown: string, maxLength = 160): string {
	return readNote(markdown).plainText.slice(0, maxLength);
}
