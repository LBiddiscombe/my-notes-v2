import type { Note } from '#lib/types';
import { isValidJournalDate, shiftISODate, todayISO } from './date';
import { getTags } from './markdown';
import { normalizeTag } from './tags';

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
export type CompletedRange = 'any' | '7' | '30';

export interface TodayTaskGroups {
	overdue: Task[];
	dueToday: Task[];
	plannedToday: Task[];
	carriedOver: Task[];
	completedToday: Task[];
}

export interface UpcomingTaskGroup {
	date: string;
	tasks: Task[];
}

const TASK_LINE_RE = /^(\s*)([-*+])\s+\[([ xX])\](?:[ \t]+(.*))?$/;
const DUE_RE = /@due\((\d{4}-\d{2}-\d{2})\)/g;
const COMPLETED_RE = /@completed\((\d{4}-\d{2}-\d{2})\)/g;
const DUE_TOKEN_RE = /\s*@due\((\d{4}-\d{2}-\d{2})\)/g;
const COMPLETED_TOKEN_RE = /\s*@completed\((\d{4}-\d{2}-\d{2})\)/g;
const DUE_ANY_RE = /\s*@due\([^)]*\)/g;
const COMPLETED_ANY_RE = /\s*@completed\([^)]*\)/g;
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

/** Sets, replaces or clears a task's Due Date. */
export function setTaskDueDate(markdown: string, taskIndex: number, date: string | null): string {
	return updateTaskAtIndex(markdown, taskIndex, (rest) => withTaskDate(rest, 'due', date));
}

/** Sets, replaces or clears a task's Completed Date. */
export function setTaskCompletedDate(
	markdown: string,
	taskIndex: number,
	date: string | null
): string {
	return updateTaskAtIndex(markdown, taskIndex, (rest) => withTaskDate(rest, 'completed', date));
}

/**
 * Removes a task line from Markdown and returns it, ready to be appended to
 * another Journal Entry. The remaining body is tidied but not otherwise changed.
 */
export function takeTaskAtIndex(
	markdown: string,
	taskIndex: number
): { line: string; markdown: string } | undefined {
	const parsed = parseTaskLines(markdown)[taskIndex];
	if (!parsed) return undefined;

	const lines = markdown.split(/\r?\n/);
	const [line] = lines.splice(parsed.line, 1);
	if (line === undefined) return undefined;

	return { line, markdown: tidyJournalMarkdown(lines.join('\n')) };
}

/** Appends a task line to a Journal body with a blank line between blocks. */
export function appendTaskLine(markdown: string, line: string): string {
	const body = markdown.trim();
	return body ? `${body}\n\n${line.trim()}\n` : `${line.trim()}\n`;
}

/** The date a task is grouped under: its Due Date, else its Planned Day. */
export function getTaskDate(task: Task): string | undefined {
	return task.dueDate ?? task.plannedDay;
}

/** Narrows tasks by the Tags of their containing Notes, using AND. */
export function filterTasksByTags(tasks: Task[], tags: string[]): Task[] {
	const required = tags.map(normalizeTag).filter(Boolean);
	if (required.length === 0) return tasks;

	return tasks.filter((task) => required.every((tag) => task.tags.includes(tag)));
}

/** Every Tag carried by the containing Notes, for the Tasks tag filter. */
export function getTaskTags(tasks: Task[]): string[] {
	return [...new Set(tasks.flatMap((task) => task.tags))].sort();
}

/**
 * The Today filter: overdue work, tasks due or planned today, and unfinished
 * tasks carried over from earlier Journal days. Completed tasks participate
 * only when `includeCompleted` is set.
 */
export function groupTasksForToday(
	tasks: Task[],
	today = todayISO(),
	options: { includeCompleted?: boolean } = {}
): TodayTaskGroups {
	const groups: TodayTaskGroups = {
		overdue: [],
		dueToday: [],
		plannedToday: [],
		carriedOver: [],
		completedToday: []
	};
	const includeCompleted = options.includeCompleted ?? false;

	for (const task of tasks) {
		if (task.checked) {
			if (!includeCompleted) continue;
			if (task.dueDate === today) groups.dueToday.push(task);
			else if (!task.dueDate && task.plannedDay === today) groups.plannedToday.push(task);
			else if (task.completedDate === today) groups.completedToday.push(task);
			continue;
		}

		if (task.dueDate) {
			if (task.dueDate < today) groups.overdue.push(task);
			else if (task.dueDate === today) groups.dueToday.push(task);
			continue;
		}

		if (task.plannedDay === today) groups.plannedToday.push(task);
		else if (task.plannedDay !== undefined && task.plannedDay < today) {
			groups.carriedOver.push(task);
		}
	}

	groups.overdue.sort((a, b) => compareDates(a.dueDate, b.dueDate) || compareText(a, b));
	groups.dueToday.sort(compareText);
	groups.plannedToday.sort(compareText);
	groups.carriedOver.sort((a, b) => compareDates(a.plannedDay, b.plannedDay) || compareText(a, b));
	groups.completedToday.sort(compareText);

	return groups;
}

/** The Upcoming filter, grouped by the task's Due Date or Planned Day. */
export function groupUpcomingTasks(
	tasks: Task[],
	today = todayISO(),
	options: { includeCompleted?: boolean } = {}
): UpcomingTaskGroup[] {
	const includeCompleted = options.includeCompleted ?? false;
	const groups = new Map<string, Task[]>();

	for (const task of tasks) {
		if (task.checked && !includeCompleted) continue;

		const date = getTaskDate(task);
		if (!date || date <= today) continue;

		const group = groups.get(date) ?? [];
		group.push(task);
		groups.set(date, group);
	}

	return [...groups.entries()]
		.sort(([a], [b]) => a.localeCompare(b))
		.map(([date, group]) => ({ date, tasks: group.sort(compareText) }));
}

/** Incomplete tasks with neither a Due Date nor a Planned Day. */
export function getNoDateTasks(tasks: Task[]): Task[] {
	return tasks
		.filter((task) => !task.checked && !task.dueDate && !task.plannedDay)
		.sort(compareText);
}

/** Checked tasks, newest Completed Date first; unknown dates sort last. */
export function getCompletedTasks(
	tasks: Task[],
	range: CompletedRange = 'any',
	today = todayISO()
): Task[] {
	const days = range === 'any' ? 0 : Number(range);
	const cutoff = days > 0 ? shiftISODate(today, -(days - 1)) : undefined;

	return tasks
		.filter(
			(task) =>
				task.checked &&
				(!cutoff || (task.completedDate !== undefined && task.completedDate >= cutoff))
		)
		.sort(
			(a, b) => (b.completedDate ?? '').localeCompare(a.completedDate ?? '') || compareText(a, b)
		);
}

function compareDates(a: string | undefined, b: string | undefined): number {
	return (a ?? '').localeCompare(b ?? '');
}

function compareText(a: Task, b: Task): number {
	return a.text.localeCompare(b.text);
}

function updateTaskAtIndex(
	markdown: string,
	taskIndex: number,
	update: (rest: string) => string
): string {
	const parsed = parseTaskLines(markdown)[taskIndex];
	if (!parsed) return markdown;

	const lines = markdown.split(/\r?\n/);
	const line = lines[parsed.line];
	const match = line?.match(TASK_LINE_RE);
	if (line === undefined || !match) return markdown;

	const rest = match[4] ?? '';
	const prefix = line.slice(0, line.length - rest.length);
	lines[parsed.line] = `${prefix}${update(rest)}`.trimEnd();
	return lines.join('\n');
}

function withTaskDate(rest: string, kind: 'due' | 'completed', date: string | null): string {
	if (date !== null && !isValidJournalDate(date)) return rest;

	const pattern = kind === 'due' ? DUE_ANY_RE : COMPLETED_ANY_RE;
	const text = rest.replace(pattern, '').trim();
	return date ? `${text} @${kind}(${date})`.trim() : text;
}

function tidyJournalMarkdown(markdown: string): string {
	return markdown.replace(/\n{3,}/g, '\n\n').trim();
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
