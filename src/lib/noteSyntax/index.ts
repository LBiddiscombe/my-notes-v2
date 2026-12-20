export type {
	AttachmentRef,
	EditResult,
	NoteLink,
	NoteLinkKind,
	NoteSyntax,
	TaskEditResult,
	TaskSyntax,
	TextChange
} from './types';
export type {
	TableAlignment,
	TableCellInfo,
	TableEditResult,
	TableInfo,
	TableLineKind,
	TableRowInfo,
	TableTarget
} from './tables';

export { applyChanges } from './changes';
export { readNote } from './read';
export {
	deleteTableColumn,
	deleteTableRow,
	duplicateTableRow,
	insertTableColumn,
	insertTableRow,
	moveTableColumn,
	moveTableRow,
	setTableColumnAlignment,
	tableAt
} from './tables';
export {
	appendTask,
	insertAttachment,
	removeAttachmentReferences,
	removeTag,
	renameTag,
	replaceAttachmentPath,
	replaceAttachmentReferences,
	rewriteInternalLinks,
	setAttachmentImagePresentation,
	setMermaidPresentation,
	setTaskCompletedDate,
	setTaskDueDate,
	setTitle,
	takeTask,
	toggleTask
} from './edit';
