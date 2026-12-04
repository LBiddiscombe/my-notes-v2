import { expect, test } from '@playwright/test';

async function readNoteMarkdown(page: import('@playwright/test').Page, slug: string) {
	return page.evaluate(async (noteSlug) => {
		return new Promise<string | undefined>((resolve, reject) => {
			const request = indexedDB.open('my-notes-v2');
			request.onerror = () =>
				reject(new Error(request.error?.message ?? 'Could not open the database'));
			request.onsuccess = () => {
				const db = request.result;
				const transaction = db.transaction('notes', 'readonly');
				const store = transaction.objectStore('notes');
				const all = store.getAll();
				all.onerror = () => reject(new Error(all.error?.message ?? 'Could not read notes'));
				all.onsuccess = () => {
					const note = (all.result as Array<{ slug?: string; markdown: string }>).find(
						(candidate) => candidate.slug === noteSlug
					);
					resolve(note?.markdown);
				};
			};
		});
	}, slug);
}

test('Ctrl/Cmd+Enter cycles list → unchecked → checked → list', async ({ page }) => {
	await page.goto('/notes');
	await page.getByRole('button', { name: 'New Note' }).first().click();
	await page.getByLabel('Title').fill('Task Cycle Test');
	await page.getByRole('button', { name: 'Create note' }).click();
	await expect(page).toHaveURL(/\/notes\/task-cycle-test/);

	const editor = page.locator('.cm-content');
	await editor.click();
	await page.keyboard.type('- a task');

	await page.keyboard.press('ControlOrMeta+Enter');
	await page.waitForTimeout(900);
	expect(await readNoteMarkdown(page, 'task-cycle-test')).toContain('- [ ] a task');

	await page.keyboard.press('ControlOrMeta+Enter');
	await page.waitForTimeout(900);
	expect(await readNoteMarkdown(page, 'task-cycle-test')).toMatch(
		/- \[x\] a task @completed\(\d{4}-\d{2}-\d{2}\)/
	);

	await page.keyboard.press('ControlOrMeta+Enter');
	await page.waitForTimeout(900);
	const markdown = await readNoteMarkdown(page, 'task-cycle-test');
	expect(markdown).toContain('- a task');
	expect(markdown).not.toContain('@completed');
});
