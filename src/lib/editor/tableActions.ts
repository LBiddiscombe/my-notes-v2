import { EditorSelection } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import {
	deleteTableColumn,
	deleteTableRow,
	duplicateTableRow,
	insertTableColumn,
	insertTableRow,
	moveTableColumn,
	moveTableRow,
	setTableColumnAlignment,
	type TableAlignment,
	type TableEditResult
} from '#lib/noteSyntax';

export type TableAction =
	| { type: 'insertRow'; where: 'above' | 'below' }
	| { type: 'deleteRow' }
	| { type: 'duplicateRow' }
	| { type: 'moveRow'; direction: -1 | 1 }
	| { type: 'insertColumn'; side: 'left' | 'right' }
	| { type: 'deleteColumn' }
	| { type: 'moveColumn'; direction: -1 | 1 }
	| { type: 'setAlignment'; alignment: TableAlignment };

export function runTableAction(
	markdown: string,
	offset: number,
	action: TableAction
): TableEditResult {
	switch (action.type) {
		case 'insertRow':
			return insertTableRow(markdown, offset, action.where);
		case 'deleteRow':
			return deleteTableRow(markdown, offset);
		case 'duplicateRow':
			return duplicateTableRow(markdown, offset);
		case 'moveRow':
			return moveTableRow(markdown, offset, action.direction);
		case 'insertColumn':
			return insertTableColumn(markdown, offset, action.side);
		case 'deleteColumn':
			return deleteTableColumn(markdown, offset);
		case 'moveColumn':
			return moveTableColumn(markdown, offset, action.direction);
		case 'setAlignment':
			return setTableColumnAlignment(markdown, offset, action.alignment);
	}
}

/** Applies one structural table action as a single isolated CodeMirror transaction. */
export function applyTableAction(view: EditorView, action: TableAction): boolean {
	const state = view.state;
	const result = runTableAction(state.doc.toString(), state.selection.main.head, action);
	if (result.changes.length === 0) return false;

	const caret =
		result.caret === undefined
			? undefined
			: Math.max(0, Math.min(result.caret, result.markdown.length));

	view.dispatch(
		state.update({
			changes: result.changes,
			...(caret === undefined ? {} : { selection: EditorSelection.cursor(caret) }),
			scrollIntoView: true,
			userEvent: 'table.edit'
		})
	);
	return true;
}
