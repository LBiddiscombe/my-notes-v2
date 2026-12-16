import { readNote, type NoteSyntax } from '#lib/noteSyntax';
import type { Note } from '#lib/types';
import { shiftISODate, todayISO } from './date';
import { perfEnd, perfStart } from './perf';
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

/** How long a toggled row lingers on screen after its new state removes it from the view. */
export const TASK_COOL_OFF_MS = 5000;

/** Where a cooling task row was pinned when it was toggled. */
export interface CoolingPlacement {
	key: string;
	section: string;
	/** Key of the row shown immediately above it, or null for the top of the section. */
	after: string | null;
	seq: number;
}

export interface TaskEntry {
	task: Task;
	cooling: boolean;
}

/**
 * Merges live section tasks with cooling rows pinned to their pre-toggle
 * positions. A task renders once: as its pinned row while cooling, otherwise
 * in its live position.
 */
export function mergeCoolingTasks(
	liveTasks: Task[],
	section: string,
	cooling: readonly CoolingPlacement[],
	byKey: ReadonlyMap<string, Task>
): TaskEntry[] {
	const coolingKeys = new Set(cooling.map((entry) => entry.key));
	const liveEntries = liveTasks
		.filter((task) => !coolingKeys.has(task.key))
		.map((task) => ({ task, cooling: false }));
	const ghosts = cooling
		.filter((entry) => entry.section === section && byKey.has(entry.key))
		.sort((a, b) => a.seq - b.seq);

	if (ghosts.length === 0) return liveEntries;

	const nodes = new Map<string, { entry: TaskEntry; children: string[] }>();
	for (const entry of liveEntries) {
		nodes.set(entry.task.key, { entry, children: [] });
	}
	for (const ghost of ghosts) {
		const task = byKey.get(ghost.key);
		if (!task) continue;
		nodes.set(ghost.key, { entry: { task, cooling: true }, children: [] });
	}

	const roots: string[] = [];
	for (const ghost of ghosts) {
		const anchor =
			ghost.after !== null && ghost.after !== ghost.key && nodes.has(ghost.after)
				? ghost.after
				: null;
		if (anchor === null) roots.push(ghost.key);
		else nodes.get(anchor)!.children.push(ghost.key);
	}

	const ordered: TaskEntry[] = [];
	const emitted = new Set<string>();
	const emit = (key: string) => {
		if (emitted.has(key)) return;
		const node = nodes.get(key);
		if (!node) return;
		emitted.add(key);
		ordered.push(node.entry);
		for (const child of node.children) emit(child);
	};

	for (const key of roots) emit(key);
	for (const entry of liveEntries) emit(entry.task.key);
	for (const ghost of ghosts) emit(ghost.key);

	return ordered;
}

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

/** All tasks in one Note, with its Journal Date as the Planned Day. */
export function getNoteTasks(note: Note, syntax?: NoteSyntax): Task[] {
	const noteKey = getNoteKey(note);
	const noteSyntax = syntax ?? readNote(note.markdown);
	const plannedDay = note.kind === 'journal' ? note.journalDate : undefined;

	return noteSyntax.tasks.map((task) => ({
		line: task.line,
		taskIndex: task.index,
		indent: task.indent,
		marker: task.marker,
		checked: task.checked,
		text: task.text,
		dueDate: task.dueDate,
		completedDate: task.completedDate,
		key: `${noteKey}:${task.line}`,
		note,
		tags: noteSyntax.tags,
		plannedDay
	}));
}

/** All tasks across active Notes; Trashed Notes are excluded. */
export function collectTasks(
	notes: Note[],
	syntaxFor: (note: Note) => NoteSyntax = (note) => readNote(note.markdown)
): Task[] {
	if (notes.length === 0) return [];

	const collect = perfStart('tasks:collect');

	try {
		return notes
			.filter((note) => !note.deletedAt)
			.flatMap((note) => getNoteTasks(note, syntaxFor(note)));
	} finally {
		perfEnd('tasks:collect', collect);
	}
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

function getNoteKey(note: Note): string {
	if (note.id !== undefined) return `note:${note.id}`;
	if (note.slug) return `slug:${note.slug}`;
	if (note.journalDate) return `journal:${note.journalDate}`;
	return 'note';
}
