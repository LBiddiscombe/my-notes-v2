import { expect, test, type Page } from '@playwright/test';

async function openJournalEditor(page: Page, markdown: string) {
	await page.goto('/journal');
	const editor = page.locator('.cm-content').first();
	await expect(editor).toBeVisible();
	await editor.click();
	await page.keyboard.insertText(markdown);
	await page.waitForTimeout(100);
}

async function readJournalMarkdown(page: Page): Promise<string> {
	return page.evaluate(
		() =>
			new Promise<string>((resolve, reject) => {
				const request = indexedDB.open('my-notes-v2');
				request.onerror = () => reject(request.error ?? new Error('Could not open database'));
				request.onsuccess = () => {
					const database = request.result;
					const transaction = database.transaction('notes', 'readonly');
					const getAll = transaction.objectStore('notes').getAll();
					getAll.onsuccess = () => {
						const notes = getAll.result as Array<{ kind: string; markdown: string }>;
						const journal = notes.filter((note) => note.kind === 'journal').at(-1);
						database.close();
						resolve(journal?.markdown ?? '');
					};
					getAll.onerror = () => {
						database.close();
						reject(getAll.error ?? new Error('Could not read notes'));
					};
				};
			})
	);
}

test('table toolbar edits raw Markdown and Tab adds rows', async ({ page }) => {
	const intro = 'Intro\n\n';
	const start = [intro + '| Name | Value |', '| --- | --- |', '| Ada | 42 |'].join('\n');
	await openJournalEditor(page, start);

	const toolbar = page.getByRole('toolbar', { name: 'Table actions' });
	await expect(toolbar).toBeVisible();
	await expect(page.locator('.cm-content')).toContainText('| Name | Value |');

	await page.keyboard.press('Tab');
	await page.keyboard.insertText('Grace');
	const withGrace = `${start}\n| Grace |  |`;
	await expect.poll(() => readJournalMarkdown(page)).toBe(withGrace);

	await toolbar.getByRole('button', { name: 'Insert column right' }).click();
	const withColumn = [
		intro + '| Name |  | Value |',
		'| --- | --- | --- |',
		'| Ada |  | 42 |',
		'| Grace |  |  |'
	].join('\n');
	await expect.poll(() => readJournalMarkdown(page)).toBe(withColumn);

	await toolbar.getByRole('button', { name: 'Row actions' }).click();
	await toolbar.getByRole('menuitem', { name: 'Duplicate row' }).click();
	await expect.poll(() => readJournalMarkdown(page)).toBe(`${withColumn}\n| Grace |  |  |`);

	await toolbar.getByRole('button', { name: 'Column alignment' }).click();
	await toolbar.getByRole('menuitemradio', { name: 'Center' }).click();
	const centered =
		withColumn.replace('| --- | --- | --- |', '| --- | :---: | --- |') + '\n| Grace |  |  |';
	await expect.poll(() => readJournalMarkdown(page)).toBe(centered);

	await toolbar.getByRole('button', { name: 'Delete column' }).click();
	const withoutColumn = [
		intro + '| Name | Value |',
		'| --- | --- |',
		'| Ada | 42 |',
		'| Grace |  |',
		'| Grace |  |'
	].join('\n');
	await expect.poll(() => readJournalMarkdown(page)).toBe(withoutColumn);

	await page.keyboard.press('Escape');
	await expect(toolbar).toHaveCount(0);
	await expect(page.locator('.cm-content')).toContainText('| Name | Value |');

	await page.locator('.cm-line', { hasText: 'Intro' }).click();
	await expect(page.locator('.cm-renderBlock table')).toBeVisible();
	await expect(toolbar).toHaveCount(0);
});

function selectedText(page: Page) {
	return page.evaluate(() => window.getSelection()?.toString());
}

test('select all expands from cell to row to table to whole note', async ({ page }) => {
	const note = 'before\n\n| Name | Value |\n| --- | --- |\n| Ada | 42 |';
	await openJournalEditor(page, note);
	const toolbar = page.getByRole('toolbar', { name: 'Table actions' });

	// The inserted caret ends in the last cell ("42").
	await page.keyboard.press('ControlOrMeta+a');
	expect(await selectedText(page)).toBe('42');

	await page.keyboard.press('ControlOrMeta+a');
	expect(await selectedText(page)).toBe('| Ada | 42 |');

	await page.keyboard.press('ControlOrMeta+a');
	expect(await selectedText(page)).toBe('| Name | Value |\n| --- | --- |\n| Ada | 42 |');

	await page.keyboard.press('ControlOrMeta+a');
	await expect(page.locator('.cm-renderBlock table')).toBeVisible();
	await expect(toolbar).toHaveCount(0);

	await page.keyboard.press('ControlOrMeta+a');
	await expect(page.locator('.cm-renderBlock table')).toBeVisible();
	await expect(toolbar).toHaveCount(0);
});

test('header and single-column guards disable invalid table actions', async ({ page }) => {
	const table = '| Name | Value |\n| --- | --- |';
	await openJournalEditor(page, table);

	const toolbar = page.getByRole('toolbar', { name: 'Table actions' });
	await expect(toolbar).toBeVisible();

	await page.keyboard.press('Home');
	await expect(toolbar.getByRole('button', { name: 'Delete row' })).toBeDisabled();
	await toolbar.getByRole('button', { name: 'Row actions' }).click();
	await expect(toolbar.getByRole('menuitem', { name: 'Insert row above' })).toBeDisabled();
	await expect(toolbar.getByRole('menuitem', { name: 'Duplicate row' })).toBeDisabled();
	await expect(toolbar.getByRole('menuitem', { name: 'Insert row below' })).toBeEnabled();

	// Header-only tables allow inserting a first body row through the toolbar.
	await page.keyboard.press('Escape');
	await page.locator('.cm-line', { hasText: '| Name | Value |' }).click();
	await toolbar.getByRole('button', { name: 'Insert row below' }).click();
	await expect.poll(() => readJournalMarkdown(page)).toBe(`${table}\n|  |  |`);
});
