import type { EditResult, TextChange } from './types';

export function sortChanges(changes: TextChange[]): TextChange[] {
	return [...changes].sort((a, b) => a.from - b.from || a.to - b.to);
}

/** The smallest single change that turns one string into another. */
export function minimalChange(before: string, after: string): TextChange {
	let prefix = 0;
	const max = Math.min(before.length, after.length);

	while (prefix < max && before[prefix] === after[prefix]) prefix += 1;

	let suffix = 0;
	while (
		suffix < max - prefix &&
		before[before.length - 1 - suffix] === after[after.length - 1 - suffix]
	) {
		suffix += 1;
	}

	return {
		from: prefix,
		to: before.length - suffix,
		insert: after.slice(prefix, after.length - suffix)
	};
}

/** Applies sorted, non-overlapping changes to a Markdown string. */
export function applyChanges(markdown: string, changes: TextChange[]): string {
	const sorted = sortChanges(changes);
	let result = '';
	let cursor = 0;

	for (const change of sorted) {
		if (change.from < cursor) {
			throw new Error('Text changes overlap.');
		}
		result += markdown.slice(cursor, change.from);
		result += change.insert;
		cursor = change.to;
	}

	return result + markdown.slice(cursor);
}

/** Builds an EditResult, discarding no-op changes. */
export function editResult(markdown: string, changes: TextChange[]): EditResult {
	const effective = sortChanges(
		changes.filter((change) => change.from !== change.to || change.insert !== '')
	);

	if (effective.length === 0) return { markdown, changes: [] };

	return {
		markdown: applyChanges(markdown, effective),
		changes: effective
	};
}
