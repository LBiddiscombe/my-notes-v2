import { appendTask, takeTask } from '#lib/noteSyntax';
import type { Task } from '#lib/utils/tasks';
import { isValidJournalDate } from '#lib/utils/date';
import { db } from './db';
import { getJournalEntry, saveJournalEntry } from './notes';

const TASK_LINE_RE = /^[-*+]\s+\[[ xX]\]/;

/**
 * Moves a Journal task's Markdown line to another Journal day, creating that
 * day's entry when it does not exist yet. The source entry is removed if the
 * moved task was its only content.
 */
export async function rescheduleTask(task: Task, targetDate: string): Promise<void> {
	if (task.note.kind !== 'journal' || !task.note.journalDate) {
		throw new Error('Only Journal tasks can be rescheduled.');
	}
	if (!isValidJournalDate(targetDate)) throw new Error('Choose a valid Journal day.');
	if (task.note.journalDate === targetDate) return;
	if (task.note.id === undefined) throw new Error('The source Journal Entry is not saved.');

	const sourceId = task.note.id;

	await db.transaction('rw', db.notes, async () => {
		const source = await db.notes.get(sourceId);
		if (!source) throw new Error('The source Journal Entry no longer exists.');

		const taken = takeTask(source.markdown, task.taskIndex);
		if (taken.line === undefined) {
			throw new Error('The task could not be found in its Journal Entry.');
		}

		const target = await getJournalEntry(targetDate);
		const targetMarkdown = appendTask(target?.markdown ?? '', taken.line).markdown;
		const now = new Date();

		if (target?.id !== undefined) {
			await db.notes.update(target.id, {
				markdown: targetMarkdown,
				updatedAt: now,
				deletedAt: undefined
			});
		} else {
			await db.notes.add({
				kind: 'journal',
				journalDate: targetDate,
				markdown: targetMarkdown,
				createdAt: now,
				updatedAt: now
			});
		}

		if (taken.markdown.trim() === '') {
			await db.notes.delete(sourceId);
		} else {
			await db.notes.update(sourceId, {
				markdown: taken.markdown,
				updatedAt: now
			});
		}
	});
}

/** Appends a new unchecked task to the Journal Entry for a date. */
export async function addTaskToJournal(date: string, text: string): Promise<void> {
	const clean = text.trim();
	if (!clean) throw new Error('Enter a task.');
	if (!isValidJournalDate(date)) throw new Error('Choose a valid Journal day.');

	const line = TASK_LINE_RE.test(clean) ? clean : `- [ ] ${clean}`;
	const existing = await getJournalEntry(date);
	await saveJournalEntry(date, appendTask(existing?.markdown ?? '', line).markdown);
}
