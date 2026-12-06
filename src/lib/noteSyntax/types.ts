export type NoteLinkKind = 'note' | 'journal' | 'external';

/** The derived structure of a Note's Markdown. It is never stored. */
export interface NoteSyntax {
	/** The first H1, ATX or setext. Undefined when the Markdown has no H1. */
	title?: string;
	/** Normalised, deduplicated Tags in first-seen order. */
	tags: string[];
	/** Internal and external links in document order. */
	links: NoteLink[];
	/** Referenced Attachments in first-seen order, deduplicated by path. */
	attachments: AttachmentRef[];
	/** Tasks in document order, excluding fenced code. */
	tasks: TaskSyntax[];
	/** Body text without the Title, with Markdown markup removed. */
	plainText: string;
}

export interface NoteLink {
	kind: NoteLinkKind;
	label: string;
	href: string;
	/** Note and Journal href without query or hash. */
	path?: string;
}

export interface AttachmentRef {
	/** Stable path such as `attachments/<id>/<filename>`. */
	path: string;
	kind: 'image' | 'file';
}

export interface TaskSyntax {
	/** Ordinal among Tasks in document order. */
	index: number;
	/** 0-based line number in the Note's Markdown. */
	line: number;
	indent: string;
	marker: '-' | '*' | '+';
	checked: boolean;
	/** Task text with valid `@due` and `@completed` tokens removed. */
	text: string;
	dueDate?: string;
	completedDate?: string;
}

export interface TextChange {
	from: number;
	to: number;
	insert: string;
}

export interface EditResult {
	markdown: string;
	changes: TextChange[];
}

export interface TaskEditResult extends EditResult {
	/** The removed task line, present when takeTask removed one. */
	line?: string;
}
