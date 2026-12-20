import { expect, test } from '@playwright/test';

async function setup(page: import('@playwright/test').Page, markdown: string) {
	await page.goto('/journal');
	const editor = page.locator('.cm-content').first();
	await expect(editor).toBeVisible();
	await editor.click();
	await page.keyboard.insertText(markdown);
	await page.waitForTimeout(150);
}

function selectedText(page: import('@playwright/test').Page) {
	return page.evaluate(() => window.getSelection()?.toString());
}

test('select all expands from fenced code to fences to whole note', async ({ page }) => {
	const markdown = 'before\n\n```ts\nconst a = 1;\nconst b = 2;\n```\n\nafter';
	await setup(page, markdown);

	// Cursor at the end of the closing fence still counts as inside the block.
	await page.locator('.cm-line').filter({ hasText: 'const b = 2;' }).click();
	await page.keyboard.press('ArrowDown');
	await page.keyboard.press('End');
	await page.keyboard.press('ControlOrMeta+a');
	expect(await selectedText(page)).toBe('const a = 1;\nconst b = 2;');

	await page.keyboard.press('ControlOrMeta+a');
	expect(await selectedText(page)).toBe('```ts\nconst a = 1;\nconst b = 2;\n```');

	await page.keyboard.press('ControlOrMeta+a');
	const wholeNote = await selectedText(page);
	expect(wholeNote).toContain('before');
	expect(wholeNote).toContain('after');
	expect(wholeNote).not.toContain('```');

	// Pressing again stays on the whole note.
	await page.keyboard.press('ControlOrMeta+a');
	expect(await selectedText(page)).toBe(wholeNote);

	// Outside a code block it goes straight to the whole note.
	await page.locator('.cm-line').filter({ hasText: 'before' }).click();
	await page.keyboard.press('ControlOrMeta+a');
	expect(await selectedText(page)).toBe(wholeNote);

	// The raised selection layer must not intercept pointer events.
	await page.locator('.cm-line').filter({ hasText: 'before' }).click();
	await expect(page.locator('.cm-selectionBackground')).toHaveCount(0);
});

test('fenced code blocks have no copy button; Mod-A selects the code for copying', async ({
	page
}) => {
	const markdown = 'before\n\n```ts\nconst a = 1;\n```\n\nafter';
	await setup(page, markdown);

	const copyButton = page.getByRole('button', { name: 'Copy', exact: true });
	const codeLine = page.locator('.cm-line').filter({ hasText: 'const a = 1;' });
	await expect(codeLine).toBeVisible();
	await expect(copyButton).toHaveCount(0);

	await codeLine.click();
	await expect(copyButton).toHaveCount(0);
	await page.keyboard.press('ControlOrMeta+a');
	expect(await selectedText(page)).toBe('const a = 1;');
});

test('select all handles empty and unclosed fenced blocks', async ({ page }) => {
	await setup(page, 'before\n\n```js\n```');
	await page.keyboard.press('ControlOrMeta+a');
	expect(await selectedText(page)).toBe('```js\n```');
	await page.keyboard.press('ControlOrMeta+a');
	expect(await selectedText(page)).toContain('before');

	await page.reload();
	await page.waitForTimeout(150);
	await setup(page, 'before\n\n```js\nconst a = 1;');
	const codeLine = page.locator('.cm-line').filter({ hasText: 'const a = 1;' });
	await expect(codeLine).toBeVisible();
	await codeLine.click();
	await page.keyboard.press('ControlOrMeta+a');
	expect(await selectedText(page)).toBe('const a = 1;');
	await page.keyboard.press('ControlOrMeta+a');
	expect(await selectedText(page)).toBe('```js\nconst a = 1;');
});
