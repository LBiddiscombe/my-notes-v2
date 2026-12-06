import { syntaxTree } from '@codemirror/language';
import type { Extension } from '@codemirror/state';
import { RangeSetBuilder } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { Decoration, ViewPlugin } from '@codemirror/view';

const codeBlockDecoration = Decoration.line({ attributes: { class: 'cm-codeblock group' } });
const codeBlockOpenDecoration = Decoration.line({ attributes: { class: 'cm-codeblock-open' } });
const codeBlockCloseDecoration = Decoration.line({ attributes: { class: 'cm-codeblock-close' } });
const codeDecoration = Decoration.mark({ attributes: { class: 'cm-code' } });
const codeOpenDecoration = Decoration.mark({ attributes: { class: 'cm-code cm-code-open' } });
const codeCloseDecoration = Decoration.mark({ attributes: { class: 'cm-code cm-code-close' } });

const codeBlockPlugin = ViewPlugin.define(
	(view: EditorView) => {
		return {
			update: () => {
				return decorate(view);
			}
		};
	},
	{ decorations: (plugin) => plugin.update() }
);

const decorate = (view: EditorView) => {
	const ranges: Array<{ from: number; to: number; decoration: Decoration }> = [];

	for (const visibleRange of view.visibleRanges) {
		for (let position = visibleRange.from; position < visibleRange.to;) {
			const line = view.state.doc.lineAt(position);

			syntaxTree(view.state).iterate({
				from: line.from,
				to: line.to,
				enter({ type, from, to }) {
					if (type.name === 'FencedCode' || type.name === 'CodeBlock') {
						ranges.push({ from: line.from, to: line.from, decoration: codeBlockDecoration });

						const openLine = view.state.doc.lineAt(from);
						const closeLine = view.state.doc.lineAt(to);

						if (openLine.number === line.number) {
							ranges.push({
								from: line.from,
								to: line.from,
								decoration: codeBlockOpenDecoration
							});
						}

						if (closeLine.number === line.number) {
							ranges.push({
								from: line.from,
								to: line.from,
								decoration: codeBlockCloseDecoration
							});
						}

						return false;
					}

					if (type.name === 'InlineCode') {
						const inlineCode = { from, to, innerFrom: from, innerTo: to };

						syntaxTree(view.state).iterate({
							from: inlineCode.from,
							to: inlineCode.to,
							enter({ type: markType, from: markFrom, to: markTo }) {
								if (markType.name === 'CodeMark') {
									if (markFrom === inlineCode.from) {
										inlineCode.innerFrom = markTo;

										ranges.push({
											from: markFrom,
											to: markTo,
											decoration: codeOpenDecoration
										});
									} else if (markTo === inlineCode.to) {
										inlineCode.innerTo = markFrom;

										ranges.push({
											from: inlineCode.innerFrom,
											to: inlineCode.innerTo,
											decoration: codeDecoration
										});
										ranges.push({
											from: markFrom,
											to: markTo,
											decoration: codeCloseDecoration
										});
									}
								}
							}
						});
					}
				}
			});

			position = line.to + 1;
		}
	}

	ranges.sort((a, b) => a.from - b.from || a.decoration.startSide - b.decoration.startSide);

	const builder = new RangeSetBuilder<Decoration>();
	for (const { from, to, decoration } of ranges) builder.add(from, to, decoration);
	return builder.finish();
};

export const code = (): Extension => {
	return [codeBlockPlugin];
};
