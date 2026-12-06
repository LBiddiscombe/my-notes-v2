import type { Note } from '#lib/types';
import { isValidJournalDate, todayISO } from './date';
import { getTags } from './markdown';

export type TaskMarker = '-' | '*' | '+';

/** A task line as written in Markdown, before it is attached to a Note. */
export interface ParsedTask {
	/** 0-based line number in the Note's Markdown. */
	line: number;
	/** 0-based ordinal among the Note's tasks. */
	taskIndex: number;
	indent: string;
	marker: TaskMarker;
	checked: boolean;
	/** Task text with the date tokens removed. */
	text: string;
	dueDate?: string;
	completedDate?: string;
}

export interface Task extends ParsedTask {
	/** Stable-ish identity: the source Note key plus the line number. */
	key: string;
	note: Note;
	tags: string[];
	/** The Journal Date of the containing Journal Entry. */
	plannedDay?: string;
}

export type TaskBucket = 'today' | 'upcoming' | 'no-date' | 'completed';

const TASK_LINE_RE = /^(\s*)([-*+])\s+\[([ xX])\](?:[ \t]+(.*))?$/;
const DUE_RE = /@due\((\d{4}-\d{2}-\d{2})\)/g;
const COMPLETED_RE = /@completed\((\d{4}-\d{2}-\d{2})\)/g;
const DUE_TOKEN_RE = /\s*@due\((\d{4}-\d{2}-\d{2})\)/g;
const COMPLETED_TOKEN_RE = /\s*@completed\((\d{4}-\d{2}-\d{2})\)/g;
const FENCE_RE = /^ {0,3}(`{3,}|~{3,})(.*)$/;

/**
 * Parses task-list lines, ignoring anything inside fenced code blocks.
 * `@due(...)` and `@completed(...)` are read from anywhere in the task line.
 */
export function parseTaskLines(markdown: string): ParsedTask[] {
	const lines = markdown.split(/\r?\n/);
	const fenced = fencedLineMask(lines);
	const tasks: ParsedTask[] = [];

	lines.forEach((line, lineIndex) => {
		if (fenced[lineIndex]) return;

		const match = line.match(TASK_LINE_RE);
		if (!match) return;

		const [, indent, marker, state, rest = ''] = match;

		tasks.push({
			line: lineIndex,
			taskIndex: tasks.length,
			indent,
			marker: marker as TaskMarker,
			checked: state.toLowerCase() === 'x',
			text: stripDateTokens(rest),
			dueDate: extractDate(rest, DUE_RE),
			completedDate: extractDate(rest, COMPLETED_RE)
		});
	});

	return tasks;
}

/** All tasks in one Note, with its Journal Date as the Planned Day. */
export function getNoteTasks(note: Note): Task[] {
	const noteKey = getNoteKey(note);
	const tags = getTags(note.markdown);
	const plannedDay = note.kind === 'journal' ? note.journalDate : undefined;

	return parseTaskLines(note.markdown).map((task) => ({
		...task,
		key: `${noteKey}:${task.line}`,
		note,
		tags,
		plannedDay
	}));
}

/** All tasks across active Notes; Trashed Notes are excluded. */
export function collectTasks(notes: Note[]): Task[] {
	return notes.filter((note) => !note.deletedAt).flatMap(getNoteTasks);
}

export function isOverdue(task: Task, today = todayISO()): boolean {
	return !task.checked && task.dueDate !== undefined && task.dueDate < today;
}

/**
 * An incomplete task from an earlier Journal day with no Due Date.
 * Tasks with a Due Date are shown by their Due Date instead.
 */
export function isCarriedOver(task: Task, today = todayISO()): boolean {
	return (
		!task.checked &&
		task.plannedDay !== undefined &&
		task.plannedDay < today &&
		task.dueDate === undefined
	);
}

/**
 * Assigns a task to one of the Tasks view filters. Completion wins, then the
 * Due Date, then the Planned Day. Unfinished past-due and past-planned tasks
 * stay in Today.
 */
export function getTaskBucket(task: Task, today = todayISO()): TaskBucket {
	if (task.checked) return 'completed';

	if (task.dueDate) return task.dueDate <= today ? 'today' : 'upcoming';
	if (task.plannedDay) return task.plannedDay <= today ? 'today' : 'upcoming';

	return 'no-date';
}

function getNoteKey(note: Note): string {
	if (note.id !== undefined) return `note:${note.id}`;
	if (note.slug) return `slug:${note.slug}`;
	if (note.journalDate) return `journal:${note.journalDate}`;
	return 'note';
}

function extractDate(text: string, pattern: RegExp): string | undefined {
	for (const match of text.matchAll(pattern)) {
		if (isValidJournalDate(match[1])) return match[1];
	}
	return undefined;
}

/** Removes valid date tokens from the display text, leaving invalid ones visible. */
function stripDateTokens(text: string): string {
	return text
		.replace(DUE_TOKEN_RE, (match, date: string) => (isValidJournalDate(date) ? '' : match))
		.replace(COMPLETED_TOKEN_RE, (match, date: string) => (isValidJournalDate(date) ? '' : match))
		.replace(/\s+/g, ' ')
		.trim();
}

/** Marks every line that belongs to a fenced code block, fences included. */
function fencedLineMask(lines: string[]): boolean[] {
	const mask = new Array<boolean>(lines.length).fill(false);
	let fence: { marker: string; length: number } | null = null;

	lines.forEach((line, index) => {
		const match = line.match(FENCE_RE);

		if (!fence) {
			if (!match) return;
			fence = { marker: match[1][0], length: match[1].length };
			mask[index] = true;
			return;
		}

		mask[index] = true;
		if (
			match &&
			match[1][0] === fence.marker &&
			match[1].length >= fence.length &&
			match[2].trim() === ''
		) {
			fence = null;
		}
	});

	return mask;
}
