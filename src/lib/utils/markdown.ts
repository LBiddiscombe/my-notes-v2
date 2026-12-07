import { readNote } from '#lib/noteSyntax';
import { todayISO } from './date';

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

const TASK_LINE_RE = /^(\s*)([-*+]) \[([ xX])\](.*)$/;
const COMPLETED_RE = /\s*@completed\(\d{4}-\d{2}-\d{2}\)/g;

/** Toggles the nth task checkbox in a Markdown document. */
export function toggleTaskAtIndex(markdown: string, taskIndex: number): string {
	let index = -1;

	return markdown
		.split('\n')
		.map((line) => {
			const match = line.match(TASK_LINE_RE);
			if (!match) return line;

			index += 1;
			if (index !== taskIndex) return line;

			const [, indent, bullet, state, rest] = match;
			const nextChecked = state.toLowerCase() !== 'x';
			let content = rest.replace(COMPLETED_RE, '');
			if (nextChecked) content = `${content.trimEnd()} @completed(${todayISO()})`;

			return `${indent}${bullet} [${nextChecked ? 'x' : ' '}]${content}`;
		})
		.join('\n');
}

/** Extracts inline #tags, ignoring code and link destinations. */
export function getTags(markdown: string): string[] {
	return readNote(markdown).tags;
}

/** A short plain-text preview for the notes list. */
export function getExcerpt(markdown: string, maxLength = 160): string {
	return readNote(markdown).plainText.slice(0, maxLength);
}
