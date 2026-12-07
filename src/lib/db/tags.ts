import { db } from './db';
import { removeTag, renameTag as renameTagEdit } from '#lib/noteSyntax';
import { normalizeTag } from '#lib/utils/tags';

export async function renameTag(from: string, to: string): Promise<number> {
	const source = normalizeTag(from);
	const target = normalizeTag(to);
	if (!source || !target || source === target) return 0;

	let changed = 0;

	await db.transaction('rw', db.notes, async () => {
		const notes = await db.notes.toArray();
		for (const note of notes) {
			if (!note.id) continue;
			const markdown = renameTagEdit(note.markdown, source, target).markdown;
			if (markdown === note.markdown) continue;
			await db.notes.update(note.id, { markdown, updatedAt: new Date() });
			changed += 1;
		}
	});

	return changed;
}

export async function deleteTag(tag: string): Promise<number> {
	const source = normalizeTag(tag);
	if (!source) return 0;

	let changed = 0;

	await db.transaction('rw', db.notes, async () => {
		const notes = await db.notes.toArray();
		for (const note of notes) {
			if (!note.id) continue;
			const markdown = removeTag(note.markdown, source).markdown;
			if (markdown === note.markdown) continue;
			await db.notes.update(note.id, { markdown, updatedAt: new Date() });
			changed += 1;
		}
	});

	return changed;
}
