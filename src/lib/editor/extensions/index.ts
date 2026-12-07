import {
	keymap,
	highlightSpecialChars,
	drawSelection,
	dropCursor,
	rectangularSelection,
	crosshairCursor,
	EditorView
} from '@codemirror/view';
import { type Extension, EditorState } from '@codemirror/state';
import { indentOnInput, bracketMatching, foldKeymap } from '@codemirror/language';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { searchKeymap, highlightSelectionMatches } from '@codemirror/search';
import {
	autocompletion,
	completionKeymap,
	closeBrackets,
	closeBracketsKeymap
} from '@codemirror/autocomplete';
import { lintKeymap } from '@codemirror/lint';

import { wysiwygMarkdown } from './wysiwygMarkdown';

const editorConfig: Extension = (() => [
	highlightSpecialChars(),
	history(),
	dropCursor(),
	EditorView.lineWrapping,
	EditorState.allowMultipleSelections.of(true),
	indentOnInput(),
	drawSelection(),
	bracketMatching(),
	closeBrackets(),
	// Completion sources are local and synchronous. The default 75ms
	// interaction delay rejects Enter when the picker has only just opened,
	// which drops the keypress into a newline (see the [[ picker race).
	autocompletion({ /* closeOnBlur: false, */ aboveCursor: true, interactionDelay: 0 }),
	rectangularSelection(),
	crosshairCursor(),
	highlightSelectionMatches(),
	keymap.of([
		indentWithTab,
		...closeBracketsKeymap,
		...defaultKeymap,
		...searchKeymap,
		...historyKeymap,
		...foldKeymap,
		...completionKeymap,
		...lintKeymap
	])
])();

export const extensions = [...wysiwygMarkdown(), editorConfig];
