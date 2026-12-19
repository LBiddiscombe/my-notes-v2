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

export { applyChanges } from './changes';
export { readNote } from './read';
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
