import { expect, test } from '@playwright/test';

async function createNote(page: import('@playwright/test').Page, title: string) {
	await page.goto('/notes');
	await page.getByRole('button', { name: 'New Note' }).first().click();
	await page.getByLabel('Title').fill(title);
	await page.getByRole('button', { name: 'Create note' }).click();
	await expect(page.locator('.cm-content')).toBeVisible();
}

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

test('renaming a Page Note updates its slug, links and undo', async ({ page }) => {
	await createNote(page, 'Rename Source');
	await page.goto('/notes');
	await createNote(page, 'Rename Target');

	const targetEditor = page.locator('.cm-content');
	await targetEditor.click();
	await page.keyboard.press('ControlOrMeta+End');
	await page.keyboard.type('See [Source](/notes/rename-source)');
	await page.waitForTimeout(900);

	await page.goto('/notes/rename-source');
	await expect(page.locator('.cm-content')).toContainText('Rename Source');

	const titleLine = page.locator('.cm-line').filter({ hasText: 'Rename Source' }).first();
	await titleLine.click();
	// Bare Home is not a reliable line-start key in CodeMirror on macOS.
	await page.keyboard.press('ControlOrMeta+Home');
	await page.keyboard.press('Shift+End');
	await page.keyboard.type('# Renamed Source');
	await page.keyboard.press('Enter');

	await expect(page).toHaveURL(/\/notes\/renamed-source/);
	await expect(page.getByRole('status')).toContainText('/notes/renamed-source');
	expect(await readNoteMarkdown(page, 'rename-target')).toContain('/notes/renamed-source');

	await page.getByRole('button', { name: 'Undo' }).click();
	await expect(page).toHaveURL(/\/notes\/rename-source/);
	expect(await readNoteMarkdown(page, 'rename-target')).toContain('/notes/rename-source');
});
