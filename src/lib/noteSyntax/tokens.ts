import { isValidJournalDate } from '#lib/utils/date';

const DUE_RE = /@due\((\d{4}-\d{2}-\d{2})\)/g;
const COMPLETED_RE = /@completed\((\d{4}-\d{2}-\d{2})\)/g;
const DUE_TOKEN_RE = /\s*@due\((\d{4}-\d{2}-\d{2})\)/g;
const COMPLETED_TOKEN_RE = /\s*@completed\((\d{4}-\d{2}-\d{2})\)/g;

/** Removes any Due Date token, including malformed ones. */
export const DUE_ANY_RE = /\s*@due\([^)]*\)/g;
/** Removes any Completed Date token, including malformed ones. */
export const COMPLETED_ANY_RE = /\s*@completed\([^)]*\)/g;
/** Removes a well-formed Completed Date token, matching the old toggle behaviour. */
export const COMPLETED_SHAPE_RE = /\s*@completed\(\d{4}-\d{2}-\d{2}\)/g;

export function extractDueDate(text: string): string | undefined {
	return extractDate(text, DUE_RE);
}

export function extractCompletedDate(text: string): string | undefined {
	return extractDate(text, COMPLETED_RE);
}

/** Removes valid date tokens from display text, leaving invalid ones visible. */
export function stripDateTokens(text: string): string {
	return text
		.replace(DUE_TOKEN_RE, (match, date: string) => (isValidJournalDate(date) ? '' : match))
		.replace(COMPLETED_TOKEN_RE, (match, date: string) => (isValidJournalDate(date) ? '' : match))
		.replace(/\s+/g, ' ')
		.trim();
}

function extractDate(text: string, pattern: RegExp): string | undefined {
	for (const match of text.matchAll(pattern)) {
		if (isValidJournalDate(match[1])) return match[1];
	}
	return undefined;
}
