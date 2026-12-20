import {
	EditorSelection,
	type EditorState,
	type StateCommand,
	type Transaction
} from '@codemirror/state';
import { insertTableRow, tableAt, type TableTarget } from '#lib/noteSyntax';

interface SelectionRange {
	from: number;
	to: number;
}

function sameRange(range: SelectionRange, candidate: SelectionRange): boolean {
	return range.from === candidate.from && range.to === candidate.to;
}

interface CellPosition {
	lineKind: 'header' | 'body';
	bodyRow: number | null;
	column: number;
	to: number;
}

function cellsInOrder(target: TableTarget): CellPosition[] {
	const positions: CellPosition[] = [];
	target.table.header.cells.forEach((cell, index) => {
		positions.push({ lineKind: 'header', bodyRow: null, column: index, to: cell.to });
	});
	target.table.body.forEach((row, bodyRow) => {
		row.cells.forEach((cell, index) => {
			positions.push({ lineKind: 'body', bodyRow, column: index, to: cell.to });
		});
	});
	return positions;
}

function insertRowAndFocusFirstCell(
	state: EditorState,
	dispatch: (transaction: Transaction) => void,
	target: TableTarget,
	head: number
): boolean {
	const result = insertTableRow(state.doc.toString(), head, 'below');
	if (result.changes.length === 0) return true;

	let anchor = result.caret ?? head;
	const found = tableAt(result.markdown, target.table.from);
	if (found) {
		const newRow = found.table.body[found.table.body.length - 1];
		const firstCell = newRow?.cells[0];
		if (firstCell) anchor = firstCell.to;
		else if (newRow) anchor = newRow.lineContentTo;
	}
	anchor = Math.max(0, Math.min(anchor, result.markdown.length));

	dispatch(
		state.update({
			changes: result.changes,
			selection: EditorSelection.cursor(anchor),
			scrollIntoView: true,
			userEvent: 'table.edit'
		})
	);
	return true;
}

function moveTableCell(direction: -1 | 1): StateCommand {
	return ({ state, dispatch }) => {
		if (state.readOnly) return false;
		if (state.selection.ranges.length !== 1) return false;
		const range = state.selection.main;
		if (!range.empty) return false;

		const target = tableAt(state.doc.toString(), range.head);
		if (!target) return false;

		const { table, lineKind, bodyRow, column } = target;

		if (lineKind === 'delimiter') {
			if (direction > 0) {
				const firstBodyCell = table.body[0]?.cells[0];
				if (firstBodyCell) {
					dispatch(
						state.update({
							selection: EditorSelection.cursor(firstBodyCell.to),
							scrollIntoView: true,
							userEvent: 'select'
						})
					);
					return true;
				}
				return insertRowAndFocusFirstCell(state, dispatch, target, range.head);
			}
			const lastHeaderCell = table.header.cells[table.header.cells.length - 1];
			if (lastHeaderCell) {
				dispatch(
					state.update({
						selection: EditorSelection.cursor(lastHeaderCell.to),
						scrollIntoView: true,
						userEvent: 'select'
					})
				);
			}
			return true;
		}

		const row = lineKind === 'header' ? table.header : table.body[bodyRow!];
		if (!row || row.cells.length === 0) return true;
		const currentColumn = Math.max(0, Math.min(column, row.cells.length - 1));
		const cells = cellsInOrder(target);
		const index = cells.findIndex(
			(cell) =>
				cell.lineKind === lineKind && cell.bodyRow === bodyRow && cell.column === currentColumn
		);
		if (index < 0) return true;

		const next = cells[index + direction];
		if (!next) {
			if (direction < 0) return true;
			return insertRowAndFocusFirstCell(state, dispatch, target, range.head);
		}

		dispatch(
			state.update({
				selection: EditorSelection.cursor(next.to),
				scrollIntoView: true,
				userEvent: 'select'
			})
		);
		return true;
	};
}

/** Moves to the next cell, adding a body row when leaving the last cell. */
export const tableNextCell = moveTableCell(1);

/** Moves to the previous cell and stays put on the first cell. */
export const tablePreviousCell = moveTableCell(-1);

/**
 * Expands Mod-A through cell content, row, table and whole document.
 * Empty cells skip straight to their row, mirroring empty fenced blocks.
 */
export const selectTable: StateCommand = ({ state, dispatch }) => {
	if (state.selection.ranges.length !== 1) return false;
	const range = state.selection.main;
	const docRange = { from: 0, to: state.doc.length };
	if (sameRange(range, docRange)) return true;

	const target = tableAt(state.doc.toString(), range.from);
	if (!target) return false;

	const { table, lineKind, bodyRow, column } = target;
	const row =
		lineKind === 'header'
			? table.header
			: lineKind === 'delimiter'
				? table.delimiter
				: table.body[bodyRow ?? -1];
	if (!row) return false;

	const cell = row.cells[Math.max(0, Math.min(column, row.cells.length - 1))];
	const cellRange = cell && cell.from < cell.to ? { from: cell.from, to: cell.to } : null;
	const rowRange = { from: row.lineFrom, to: row.lineContentTo };
	const tableRange = { from: table.from, to: table.to };

	if (cellRange && sameRange(range, cellRange)) {
		dispatch(state.update({ selection: EditorSelection.single(rowRange.from, rowRange.to) }));
		return true;
	}

	if (sameRange(range, rowRange)) {
		dispatch(state.update({ selection: EditorSelection.single(tableRange.from, tableRange.to) }));
		return true;
	}

	if (sameRange(range, tableRange)) {
		dispatch(state.update({ selection: EditorSelection.single(docRange.from, docRange.to) }));
		return true;
	}

	const next = cellRange ?? rowRange;
	dispatch(state.update({ selection: EditorSelection.single(next.from, next.to) }));
	return true;
};
