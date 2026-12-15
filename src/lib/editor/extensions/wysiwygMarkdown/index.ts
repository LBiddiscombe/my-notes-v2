import { EditorView, drawSelection, keymap } from '@codemirror/view';
import { languages } from '@codemirror/language-data';
import { syntaxHighlighting } from '@codemirror/language';
import { markdown, markdownLanguage, markdownKeymap } from '@codemirror/lang-markdown';
import { mermaidLanguageDescription } from 'codemirror-lang-mermaid';

import { wysiwygDecorations } from './decorations';
import { wysiwygKeymap } from './keyMap';
import { wysiwygCompletions } from './completions';
import { noteLinkCompletions } from './noteLinks';
import { dueDateCompletions } from './dueDates';
import { Mark, TaskDate } from './lezerExtensions';
import { code } from './codePlugin';
import { orderedListNumbering } from './orderedLists';
import { theme, wysiwygStyle } from './theme';

const collapsedLineClick = EditorView.domEventHandlers({
	mousedown(event, view) {
		const target = event.target;
		if (!(target instanceof HTMLElement)) return false;

		const line = target.closest<HTMLElement>(
			'.cm-line.cm-hr-collapsed, .cm-line.cm-reference-collapsed'
		);
		if (!line) return false;

		const pos = view.posAtDOM(line);
		if (pos < 0) return false;

		view.dispatch({ selection: { anchor: pos } });
		view.focus();
		event.preventDefault();
		return true;
	}
});

export function wysiwygMarkdown() {
	return [
		theme,
		drawSelection(),
		code(),
		orderedListNumbering,
		collapsedLineClick,
		syntaxHighlighting(wysiwygStyle),
		wysiwygDecorations(),
		markdown({
			codeLanguages: [...languages, mermaidLanguageDescription],
			base: markdownLanguage,
			// Only ATX `#` headings are supported. Setext underlines (`---` or
			// `===` below a paragraph) would otherwise turn the previous line
			// into a heading while the user is starting a list or highlight.
			extensions: [Mark, TaskDate, { remove: ['SetextHeading'] }]
		}),
		markdownLanguage.data.of({
			autocomplete: wysiwygCompletions
		}),
		markdownLanguage.data.of({
			autocomplete: noteLinkCompletions
		}),
		markdownLanguage.data.of({
			autocomplete: dueDateCompletions
		}),
		keymap.of([...wysiwygKeymap, ...markdownKeymap])
	];
}
