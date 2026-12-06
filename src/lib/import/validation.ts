import type { DexieRow } from './dexie-export';
import type { V1Note } from './v1-types';
import { toDate } from '#lib/utils/date';

function malformed(message: string): never {
	throw new Error(`The note is malformed: ${message}.`);
}

function optionalString(value: unknown, field: string): void {
	if (value === undefined || value === null) return;
	if (typeof value !== 'string') malformed(`"${field}" must be text`);
}

function optionalDate(value: unknown, field: string): void {
	if (value === undefined || value === null) return;
	if (toDate(value) === undefined) malformed(`"${field}" is not a valid date`);
}

function validateTodo(value: unknown, index: number): void {
	if (!value || typeof value !== 'object' || Array.isArray(value)) {
		malformed(`task ${index + 1} is not an object`);
	}

	const todo = value as Record<string, unknown>;
	if (todo.checked !== undefined && typeof todo.checked !== 'boolean') {
		malformed(`task ${index + 1} "checked" must be true or false`);
	}
	optionalString(todo.text, `task ${index + 1} text`);
	optionalString(todo.todoId, `task ${index + 1} id`);
	if (
		todo.level !== undefined &&
		(typeof todo.level !== 'number' || !Number.isInteger(todo.level))
	) {
		malformed(`task ${index + 1} level must be a whole number`);
	}
	optionalDate(todo.completedDate, `task ${index + 1} completed date`);
}

/**
 * Validates one v1 notes-table row before conversion. Rows that fail are reported as import
 * failures rather than rejecting the whole backup.
 */
export function validateV1NoteRow(row: DexieRow): V1Note {
	if (typeof row.id !== 'number' || !Number.isInteger(row.id)) {
		malformed('"id" must be a whole number');
	}

	for (const field of ['slug', 'subject', 'text', 'html'] as const) {
		optionalString(row[field], field);
	}
	for (const field of ['dailyNoteDate', 'createdDate', 'lastUpdated'] as const) {
		optionalDate(row[field], field);
	}
	if (row.bookmarked !== undefined && typeof row.bookmarked !== 'boolean') {
		malformed('"bookmarked" must be true or false');
	}
	if (row.todos !== undefined && !Array.isArray(row.todos)) {
		malformed('"todos" must be a list');
	}
	if (Array.isArray(row.todos)) {
		row.todos.forEach((todo, todoIndex) => validateTodo(todo, todoIndex));
	}

	return row;
}

export function v1NoteLabel(note: V1Note, index: number): string {
	const subject = note.subject?.trim();
	if (subject) return subject;
	if (note.slug?.trim()) return note.slug.trim();
	return `Note row ${index + 1}`;
}
