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
	removeTag,
	renameTag,
	replaceAttachmentPath,
	rewriteInternalLinks,
	setAttachmentImageSize,
	setTaskCompletedDate,
	setTaskDueDate,
	setTitle,
	takeTask,
	toggleTask
} from './edit';
