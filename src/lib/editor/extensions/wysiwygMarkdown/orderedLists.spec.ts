import { describe, expect, it } from 'vitest';
import { markdownLanguage } from '@codemirror/lang-markdown';
import {
	normalizeOrderedListChanges,
	orderedListMarkInfo,
	type OrderedListNumberChange
} from './orderedLists';

function applyChanges(source: string, changes: OrderedListNumberChange[]): string {
	let result = source;
	for (const change of [...changes].sort((a, b) => b.from - a.from)) {
		result = result.slice(0, change.from) + change.insert + result.slice(change.to);
	}
	return result;
}

describe('normalizeOrderedListChanges', () => {
	it('renumbers each list and nesting level from one, preserving fence and delimiter style', () => {
		const source = [
			'1. one',
			'2. two',
			'',
			'7. seven',
			'   4. child',
			'   9. child two',
			'',
			'```',
			'1. code',
			'```',
			'',
			'3) paren',
			'5) paren two'
		].join('\n');

		const expected = [
			'1. one',
			'2. two',
			'',
			'3. seven',
			'   1. child',
			'   2. child two',
			'',
			'```',
			'1. code',
			'```',
			'',
			'1) paren',
			'2) paren two'
		].join('\n');

		expect(applyChanges(source, normalizeOrderedListChanges(source))).toBe(expected);
	});

	it('leaves already sequential lists untouched', () => {
		expect(normalizeOrderedListChanges('1. one\n2. two\n   1. child')).toEqual([]);
	});
});

describe('orderedListMarkInfo', () => {
	it('derives hierarchical display labels from list ancestry', () => {
		const source = [
			'1. one',
			'2. two',
			'3. three',
			'4. four',
			'   1. four one',
			'   2. four two',
			'      1. deep',
			'5. five'
		].join('\n');
		const tree = markdownLanguage.parser.parse(source);
		const labels: string[] = [];

		tree.iterate({
			enter(node) {
				if (node.name !== 'ListMark') return;
				const info = orderedListMarkInfo(node.node, source.slice(node.from, node.to));
				if (info) labels.push(info.label);
			}
		});

		expect(labels).toEqual(['1.', '2.', '3.', '4.', '4.1.', '4.2.', '4.2.1.', '5.']);
	});
});
