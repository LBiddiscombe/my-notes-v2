import { EditorView } from '@codemirror/view';
import { EditorState, RangeSet, StateField, type Range } from '@codemirror/state';
import { Decoration, type DecorationSet } from '@codemirror/view';
import { syntaxTree } from '@codemirror/language';
import type { SyntaxNode } from '@lezer/common';

import {
	BlockWidget,
	MermaidWidget,
	TaskDateWidget,
	TaskMarkerWidget,
	LinkWidget,
	SubSupWidget,
	CopyCodeWidget,
	OrderedListWidget
} from './widgets';
import { orderedListMarkInfo } from './orderedLists';
import { isMermaidInfo } from '#lib/utils/mermaidPresentation';

// Decoration constants — created once, reused on every pass
const hidden = Decoration.replace({});
const hiddenMark = Decoration.mark({ class: 'sr-only' });
const strike = Decoration.mark({ class: 'line-through' });
const bullet = Decoration.mark({ class: 'cm-bullet' });
const ordered = Decoration.mark({ class: 'cm-ordered' });
const breakToken = Decoration.mark({ class: 'cm-break-token' });
const highlight = Decoration.mark({ class: 'md-mark' });

function normalizeLinkLabel(label: string): string {
	return label.trim().replace(/\s+/g, ' ').toLowerCase();
}

/** Resolves `[text][id]`, `[text][]` and `[text]` against block definitions. */
function linkDefinitions(state: EditorState): Map<string, string> {
	const definitions = new Map<string, string>();

	syntaxTree(state).iterate({
		enter(node) {
			if (node.name !== 'LinkReference') return;

			const labelNode = node.node.getChild('LinkLabel');
			const urlNode = node.node.getChild('URL');
			if (!labelNode || !urlNode) return false;

			const label = normalizeLinkLabel(state.sliceDoc(labelNode.from + 1, labelNode.to - 1));
			const href = state.sliceDoc(urlNode.from, urlNode.to).replace(/^<|>$/g, '');
			if (label && href && !definitions.has(label)) definitions.set(label, href);
			return false;
		}
	});

	return definitions;
}

function listDepth(node: SyntaxNode): number {
	let depth = 0;
	for (let parent = node.parent; parent; parent = parent.parent) {
		if (parent.name === 'BulletList' || parent.name === 'OrderedList') depth += 1;
	}
	return Math.max(0, depth - 1);
}

/** Raw marker syntax is shown only while a selection touches its characters. */
function markerIsActive(state: EditorState, from: number, to: number): boolean {
	return state.selection.ranges.some((range) =>
		range.empty ? range.from >= from && range.from <= to : range.from <= to && range.to >= from
	);
}

const tokenElement = new Set([
	'InlineCode',
	'Emphasis',
	'StrongEmphasis',
	'FencedCode',
	'Link',
	'Blockquote',
	'Strikethrough',
	'Mark',
	'Image'
]);

const tokenHidden = new Set([
	'HardBreak',
	'EmphasisMark',
	'StrikethroughMark',
	'CodeMark',
	'CodeInfo',
	'MarkMark'
]);

// Link markers sit inside a replaced widget; keep them in the DOM so
// CodeMirror can still resolve positions inside that range.
const tokenHiddenMark = new Set(['LinkMark']);

// Nodes that get replaced by a widget when the cursor is outside them
const blockReplace = new Set([
	'Table',
	'Blockquote',
	'FencedCode',
	'TaskMarker',
	'Link',
	'Image',
	'URL',
	'Superscript',
	'Subscript',
	'HTMLBlock'
]);

function buildDecorations(state: EditorState): Range<Decoration>[] {
	const widgets: Range<Decoration>[] = [];
	const [cursor] = state.selection.ranges;
	const definitions = linkDefinitions(state);

	syntaxTree(state).iterate({
		enter(node) {
			const name = node.type.name;

			// ── Heading line spacing ─────────────────────────────────────
			// The preview gives headings a proportional top margin; mirror it on
			// the editor line so both surfaces share the same vertical rhythm.
			const heading = /^ATXHeading([1-6])$/.exec(name);
			if (heading) {
				widgets.push(Decoration.line({ class: `cm-heading-${heading[1]}` }).range(node.from));
			}

			// ── Mark / Strikethrough styling ─────────────────────────────
			if (node.type.is('Mark')) {
				widgets.push(highlight.range(node.from, node.to));
			}

			if (node.type.is('Strikethrough')) {
				widgets.push(strike.range(node.from, node.to));
			}

			// ── Cursor inside: skip replacement, keep raw syntax visible ─
			if (
				(name.startsWith('ATXHeading') || tokenElement.has(name)) &&
				cursor.from >= node.from &&
				cursor.to <= node.to
			) {
				return false;
			}

			// ── Horizontal rule ──────────────────────────────────────────
			// Render the rule as a collapsed line so it has the same 1px height
			// and muted colour as the Read-only Render. The raw --- returns when
			// the cursor enters the line.
			if (name === 'HorizontalRule') {
				if (cursor.from >= node.from && cursor.to <= node.to) return false;

				widgets.push(Decoration.line({ class: 'cm-hr-collapsed' }).range(node.from));
				widgets.push(Decoration.replace({}).range(node.from, node.to));
				return false;
			}

			// ── List line hanging indent ──────────────────────────────────
			// Wrapped lines start at the content edge after the marker, while the
			// first line keeps its raw indentation and marker at the existing edge.
			if (name === 'ListMark') {
				const depth = listDepth(node.node);
				const lineStart = state.doc.lineAt(node.from).from;
				const leading = state.doc.sliceString(lineStart, node.from);
				const indent = [...leading].reduce(
					(sum, char) => sum + (char === '\t' ? 4 : char === ' ' ? 1 : 0),
					0
				);
				const item = node.node.parent;
				const ordered = node.matchContext(['OrderedList', 'ListItem']);
				const task = item?.getChild('Task') != null;

				let hang = 'calc(2.125rem - 0.333em)';
				let labelWidth: string | undefined;

				if (ordered) {
					const info = orderedListMarkInfo(node.node, state.sliceDoc(node.from, node.to));
					if (info) {
						// Marker labels are right-aligned in a fixed column per depth;
						// the line's content column comes from --cm-list-pad, so a
						// wider label grows leftward instead of moving the text.
						const digits = (info.label.match(/\d/g) ?? []).length;
						const other = info.label.length - digits;
						labelWidth = `${(digits * 0.633 + other * 0.211).toFixed(3)}em`;
						hang = `calc(1.25rem + ${labelWidth})`;
					}
				} else if (task) {
					hang = '2rem';
				}

				const style = [
					`--cm-list-depth:${depth}`,
					`--cm-list-indent:${indent}`,
					`--cm-list-hang:${hang}`,
					...(labelWidth
						? [
								`--cm-list-label-width:${labelWidth}`,
								`--cm-list-pad:calc(0.25rem + ${((depth + 1) * 1.625).toFixed(3)}em)`
							]
						: [])
				].join(';');

				widgets.push(
					Decoration.line({
						attributes: { class: 'cm-list-line', style }
					}).range(lineStart)
				);

				// Long unbroken tokens in a list item need break-all so they
				// start beside the marker instead of moving to the next line.
				const line = state.doc.lineAt(node.from);
				const longToken = /\S{32,}/g;
				for (let match = longToken.exec(line.text); match; match = longToken.exec(line.text)) {
					widgets.push(
						breakToken.range(line.from + match.index, line.from + match.index + match[0].length)
					);
				}
			}

			if (
				name === 'ListMark' &&
				node.matchContext(['BulletList', 'ListItem']) &&
				!markerIsActive(state, node.from, node.to)
			) {
				widgets.push(bullet.range(node.from, node.to));
			}

			if (name === 'ListMark' && node.matchContext(['OrderedList', 'ListItem'])) {
				const info = orderedListMarkInfo(node.node, state.sliceDoc(node.from, node.to));
				if (info) {
					if (markerIsActive(state, node.from, node.to)) {
						widgets.push(ordered.range(node.from, node.to));
					} else {
						widgets.push(
							Decoration.replace({
								widget: new OrderedListWidget(info.label)
							}).range(node.from, node.to)
						);
					}
				}
			}

			// ── Task list: hide the raw list mark when cursor is elsewhere ─
			if (name === 'Task' && cursor.from !== node.from && cursor.from !== node.from + 1) {
				const listMarkNode = node.node.prevSibling;
				if (listMarkNode && listMarkNode.name === 'ListMark') {
					widgets.push(hidden.range(listMarkNode.from, listMarkNode.to + 1));
				}
			}

			// ── Header / blockquote syntax marks ──────────────────────────
			if (['HeaderMark', 'QuoteMark'].includes(name)) {
				widgets.push(hidden.range(node.from, node.to + 1));
			}

			// ── Generic hidden marks ──────────────────────────────────────
			if (tokenHidden.has(name)) {
				widgets.push(hidden.range(node.from, node.to));
			}

			if (tokenHiddenMark.has(name)) {
				widgets.push(hiddenMark.range(node.from, node.to));
			}

			// Escaped punctuation renders as the punctuation itself. Hide only
			// the backslash; the caret inside the escape reveals it again.
			if (name === 'Escape') {
				if (cursor.from < node.from || cursor.to > node.to) {
					widgets.push(hidden.range(node.from, node.from + 1));
				}
				return;
			}

			// ── Task dates: chip until the caret enters the token ──────────
			if (name === 'TaskDate') {
				if (cursor.from >= node.from && cursor.to <= node.to) return false;

				widgets.push(
					Decoration.replace({
						widget: new TaskDateWidget(state.doc.sliceString(node.from, node.to), node.from),
						block: false
					}).range(node.from, node.to)
				);
				return false;
			}

			// ── Link reference definitions ───────────────────────────────
			// Definitions are metadata, not content. Collapse their lines while
			// the caret is elsewhere and reveal the raw source to edit.
			if (name === 'LinkReference') {
				if (cursor.from >= node.from && cursor.to <= node.to) return false;

				const firstLine = state.doc.lineAt(node.from).number;
				const lastLine = state.doc.lineAt(node.to).number;
				for (let line = firstLine; line <= lastLine; line += 1) {
					widgets.push(
						Decoration.line({ class: 'cm-reference-collapsed' }).range(state.doc.line(line).from)
					);
				}
				widgets.push(Decoration.replace({}).range(node.from, node.to));
				return false;
			}

			// ── Block replacements ────────────────────────────────────────
			if (!blockReplace.has(name)) return;

			// Copy button always appears on code blocks regardless of cursor
			if (name === 'FencedCode') {
				const codeNode = node.node.getChild('CodeText');
				if (codeNode) {
					widgets.push(
						Decoration.widget({
							widget: new CopyCodeWidget(state.doc.sliceString(codeNode.from, codeNode.to)),
							block: false
						}).range(node.from, node.from)
					);
				}
			}

			// Cursor inside — don't replace, let user edit raw markdown
			if (cursor.from >= node.from && cursor.to <= node.to) return false;

			switch (name) {
				case 'FencedCode': {
					const infoNode = node.node.getChild('CodeInfo');
					const codeNode = node.node.getChild('CodeText');
					const info = infoNode ? state.doc.sliceString(infoNode.from, infoNode.to) : '';
					if (codeNode && isMermaidInfo(info)) {
						widgets.push(
							Decoration.line({ class: 'cm-block-line' }).range(state.doc.lineAt(node.from).from)
						);
						widgets.push(
							Decoration.replace({
								widget: new MermaidWidget(state.doc.sliceString(codeNode.from, codeNode.to), info),
								block: true
							}).range(node.from, node.to)
						);
					}
					break;
				}

				case 'TaskMarker': {
					widgets.push(
						Decoration.replace({
							widget: new TaskMarkerWidget(state.doc.sliceString(node.from, node.to), node.from),
							block: false
						}).range(node.from, node.to)
					);
					break;
				}

				case 'HTMLBlock': {
					const source = state.doc.sliceString(node.from, node.to).trim();
					widgets.push(
						Decoration.line({ class: 'cm-block-line' }).range(state.doc.lineAt(node.from).from)
					);
					widgets.push(
						Decoration.replace({
							widget: new BlockWidget(source),
							block: false
						}).range(node.from, node.to)
					);
					break;
				}

				case 'Link': {
					const linkMarks = node.node.getChildren('LinkMark');
					const linkText =
						linkMarks.length >= 2 ? state.sliceDoc(linkMarks[0].to, linkMarks[1].from) : '';
					const urlNode = node.node.getChild('URL');
					let url = urlNode ? state.sliceDoc(urlNode.from, urlNode.to) : '';

					if (!url) {
						const labelNode = node.node.getChild('LinkLabel');
						let label = linkText;
						if (labelNode) {
							const rawLabel = state.sliceDoc(labelNode.from, labelNode.to);
							label = rawLabel === '[]' ? linkText : rawLabel.slice(1, -1);
						}
						url = definitions.get(normalizeLinkLabel(label)) ?? '';
						if (!url) break;
					}

					widgets.push(
						Decoration.replace({
							widget: new LinkWidget(linkText, url),
							block: false
						}).range(node.from, node.to)
					);
					break;
				}

				case 'URL': {
					const urlText = state.doc.sliceString(node.from, node.to);
					widgets.push(
						Decoration.replace({
							widget: new LinkWidget(urlText, urlText, true),
							block: false
						}).range(node.from, node.to)
					);
					break;
				}

				case 'Subscript':
				case 'Superscript': {
					widgets.push(
						Decoration.replace({
							widget: new SubSupWidget(
								state.doc.sliceString(node.from, node.to),
								name === 'Subscript' ? 'sub' : 'sup'
							),
							block: false
						}).range(node.from, node.to)
					);
					break;
				}

				default: {
					const preserveBlankLines = name === 'Blockquote';

					if (preserveBlankLines) {
						widgets.push(Decoration.line({ class: 'cm-blockquote-line' }).range(node.from));
					} else {
						widgets.push(
							Decoration.line({ class: 'cm-block-line' }).range(state.doc.lineAt(node.from).from)
						);
					}

					widgets.push(
						Decoration.replace({
							widget: new BlockWidget(state.doc.sliceString(node.from, node.to), {
								preserveBlankLines
							}),
							block: false
						}).range(node.from, node.to)
					);
					break;
				}
			}
		}
	});

	return widgets;
}

export function wysiwygDecorations() {
	return StateField.define<DecorationSet>({
		create(state) {
			return RangeSet.of(buildDecorations(state), true);
		},

		update(_, transaction) {
			return RangeSet.of(buildDecorations(transaction.state), true);
		},

		provide(field) {
			return EditorView.decorations.from(field);
		}
	});
}
