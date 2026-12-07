import { expect, test, type Page } from '@playwright/test';

interface StoredNote {
	id: number;
	slug: string;
	markdown: string;
}

async function storedNotes(page: Page): Promise<StoredNote[]> {
	return page.evaluate(
		() =>
			new Promise<StoredNote[]>((resolve, reject) => {
				const request = indexedDB.open('my-notes-v2');
				request.onsuccess = () => {
					const transaction = request.result.transaction('notes', 'readonly');
					const all = transaction.objectStore('notes').getAll();
					all.onsuccess = () => resolve(all.result);
					all.onerror = () => reject(new Error(String(all.error)));
				};
				request.onerror = () => reject(new Error(String(request.error)));
			})
	);
}

test('the [[ picker links notes and backlinks appear', async ({ page }) => {
	await page.goto('/notes');
	await page.getByRole('button', { name: 'New Note' }).first().click();
	await page.locator('#note-title').fill('Link Target');
	await page.getByRole('button', { name: 'Create note' }).click();
	await expect(page).toHaveURL(/\/notes\/link-target\?focus=1$/);
	await expect(page.locator('.cm-content')).toBeVisible();

	await page.goto('/notes/welcome-to-my-notes?focus=1');
	await expect(page.locator('.cm-content')).toBeVisible();
	await page.locator('.cm-content').click();
	await page.keyboard.press('ControlOrMeta+End');
	await page.keyboard.type('\n\n[[Link Target');

	await expect(page.locator('.cm-tooltip-autocomplete')).toContainText('Link Target');
	await page.keyboard.press('Enter');
	await expect(page.getByText('Saved', { exact: true })).toBeVisible();

	const notes = await storedNotes(page);
	const welcome = notes.find((note) => note.slug === 'welcome-to-my-notes');
	expect(welcome?.markdown).toContain('[Link Target](/notes/link-target)');
	expect(welcome?.markdown).not.toContain('[[Link Target');
	expect(notes.filter((note) => note.slug === 'link-target')).toHaveLength(1);
	expect(notes.some((note) => note.slug === 'link-target-2')).toBe(false);

	await page.goto('/notes/link-target');
	await expect(page.locator('section[aria-label="Backlinks"]')).toContainText(
		'Welcome to My Notes'
	);
});
